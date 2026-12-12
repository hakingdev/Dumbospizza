import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '../../../../lib/models';
import { Order } from '../../../../lib/models/order.model';
import { User } from '../../../../lib/models/user.model';
import { isStaff, authOptions } from '../../../../lib/auth';
import { getServerSession } from 'next-auth';
import { getCustomerSession } from '../../../../lib/customer-auth';
import { authorizePos } from '../../../../lib/pos/auth';
import { verifyOrderAccessToken } from '../../../../lib/orders/access-token';
import { rateLimit, getClientIp, logSecurityEvent } from '../../../../lib/security/rate-limit';
import { sendOrderEtaNotification, sendOrderStatusNotification } from '../../../../lib/whatsapp';
import { earnForCompletedOrder, reverseOrder } from '../../../../lib/loyalty/service';
import {
  confirmStickersForCompletedOrder,
  reverseStickersForCancelledOrder,
} from '../../../../lib/ps5-promo/service';
import { syncOrderCardStatus } from '../../../../lib/telegram';
import { ETA_MAX_MINUTES, ETA_MIN_MINUTES, isValidEtaMinutes } from '../../../../lib/orders/delay';

interface Params {
  params: {
    id: string;
  };
}

function normalizePhone(value?: string | null) {
  return String(value || '').replace(/[^\d+]/g, '');
}

/**
 * Владелец заказа через клиентскую cookie-сессию (/account): userId берётся из
 * подписанного cookie (не из запроса). Легаси-заказы без user привязываем по
 * совпадению телефона аккаунта с телефоном заказа.
 */
async function isCustomerOwner(request: NextRequest, order: any): Promise<boolean> {
  const customer = getCustomerSession(request);
  if (!customer) return false;
  if (order.user && String(order.user) === customer.userId) return true;
  const user = await User.findById(customer.userId);
  return Boolean(
    user && normalizePhone(user.phoneNumber) === normalizePhone(order.phoneNumber)
  );
}

// GET /api/orders/[id] - Get a specific order
export async function GET(request: NextRequest, { params }: Params) {
  try {
    await connectToDatabase();

    const session = await getServerSession(authOptions);
    const isStaffUser = Boolean(session && isStaff(session));

    // Rate-limit только неперсонал: перебор orderId/токена. Персонал (админка)
    // делает легитимно много запросов и лимиту не подлежит.
    if (!isStaffUser) {
      const ip = getClientIp(request);
      const rl = rateLimit(`order-get:${ip}`, 30, 60_000);
      if (!rl.allowed) {
        logSecurityEvent('order-get-rate-limited', { ip, orderId: params.id });
        return NextResponse.json(
          { success: false, error: 'Too many requests' },
          { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
        );
      }
    }

    const order = await Order.findById(params.id)
      .populate('user', 'name phoneNumber')
      .exec();

    if (!order) {
      return NextResponse.json(
        { success: false, error: 'Order not found' },
        { status: 404 }
      );
    }

    // Доступ: персонал (сессия) ИЛИ владелец-клиент (cookie) ИЛИ валидный
    // подписанный токен заказа. Номер телефона больше НЕ является ключом доступа.
    const token = request.nextUrl.searchParams.get('token');
    const authorized =
      isStaffUser ||
      verifyOrderAccessToken(params.id, token) ||
      (await isCustomerOwner(request, order));

    if (!authorized) {
      logSecurityEvent('order-get-denied', {
        ip: getClientIp(request),
        orderId: params.id,
        hadToken: Boolean(token),
      });
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    return NextResponse.json({ success: true, order });
  } catch (error: any) {
    console.error('Error fetching order:', error);
    return NextResponse.json({
      success: false,
      error: error.message
    }, { status: 500 });
  }
}

// PUT /api/orders/[id] - Update order status (staff only)
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    await connectToDatabase();

    // Verify staff authentication.
    //
    // Прибор (нативный терминал в pos-android) ходит ключом X-Pos-Key, а не
    // сессией персонала: у Compose-экранов нет браузерных кук. Для смены
    // статуса это тот же персонал у стойки — веб-терминал шлёт этот же PUT
    // из-под сессии. authorizePos сам логирует прибор и валидирует ключ.
    const session = await getServerSession(authOptions);
    let deviceActor: string | null = null;
    if (!session || !isStaff(session)) {
      const device = await authorizePos(request);
      if (!device.ok) {
        return NextResponse.json({
          success: false,
          error: 'Unauthorized'
        }, { status: 401 });
      }
      // В историю статусов пишем прибор: session ниже НЕЛЬЗЯ разыменовывать —
      // у входа по ключу её нет.
      deviceActor = `pos:${request.headers.get('x-pos-device') || 'device'}`;
    }
    
    const data = await request.json();
    const { status, notes, kitchenPrintStatus, customerPrintStatus, etaMinutes } = data;

    // Обещание времени готовности. Раньше его умел ставить только POST
    // .../delay, то есть СДВИНУТЬ уже существующее — а поставить первое,
    // принимая заказ, было нечем. Терминал кухни делает именно это.
    if (etaMinutes !== undefined && etaMinutes !== null && !isValidEtaMinutes(etaMinutes)) {
      return NextResponse.json(
        {
          success: false,
          error: `etaMinutes: целое число минут от ${ETA_MIN_MINUTES} до ${ETA_MAX_MINUTES}`,
        },
        { status: 400 }
      );
    }

    // Get the current order
    const order = await Order.findById(params.id);

    if (!order) {
      return NextResponse.json(
        { success: false, error: 'Order not found' },
        { status: 404 }
      );
    }

    const previousStatus = order.status;

    const statusChanged = Boolean(status && status !== previousStatus);

    // Update status if provided and actually changed. Re-sending the same
    // status should be idempotent: no duplicate history or WhatsApp message.
    if (statusChanged) {
      order.status = status;
      
      // Add status update to history
      order.statusUpdates = order.statusUpdates || [];
      order.statusUpdates.push({
        status,
        timestamp: new Date(),
        updatedBy: deviceActor || (session?.user as { id?: string })?.id || session?.user?.email || session?.user?.name || 'system'
      });
    }
    
    // Update other fields if provided
    if (notes !== undefined) {
      order.notes = notes;
    }
    
    if (kitchenPrintStatus) {
      order.kitchenPrintStatus = kitchenPrintStatus;
    }
    
    if (customerPrintStatus) {
      order.customerPrintStatus = customerPrintStatus;
    }

    // etaSetAt двигаем вместе с минутами: обещание читается как «столько-то от
    // ЭТОГО момента», и без отметки времени оно молча состарится.
    //
    // Гостю о времени сообщаем только когда оно ИЗМЕНИЛОСЬ: каждое сообщение
    // платное и читается как «время опять сдвинули». Та же защита стоит у кнопки
    // «⏱ Время готовности» в Telegram.
    const etaAnnounced = isValidEtaMinutes(etaMinutes) && order.etaMinutes !== Number(etaMinutes);
    if (isValidEtaMinutes(etaMinutes)) {
      order.etaMinutes = Number(etaMinutes);
      order.etaSetAt = new Date();
    }
    
    // Save updates
    await order.save();

    // Бонусы лояльности по переходу статуса (не валим ответ при ошибке):
    //  - completed: начислить баллы (идемпотентно);
    //  - cancelled: реверс начисления + возврат списанных баллов.
    if (statusChanged) {
      if (status === 'completed') {
        await earnForCompletedOrder(order).catch((e) =>
          console.error('Loyalty earn on completion:', e)
        );
        await confirmStickersForCompletedOrder(order).catch((e) =>
          console.error('PS5 stickers confirm on completion:', e)
        );
      } else if (status === 'cancelled') {
        await reverseOrder(order).catch((e) =>
          console.error('Loyalty reverse on cancel:', e)
        );
        await reverseStickersForCancelledOrder(order).catch((e) =>
          console.error('PS5 stickers reverse on cancel:', e)
        );
      }
    }

    /**
     * Время готовности гостю — ровно здесь, а не при создании заказа.
     *
     * Раньше обещание уходило сразу после оформления, посчитанное ИИ: гость
     * получал «через 30 минут» до того, как кухня вообще увидела заказ, а потом
     * ещё раз — когда кухня называла настоящее время. Теперь обещание одно и
     * даёт его тот, кто будет готовить.
     */
    if (etaAnnounced) {
      await sendOrderEtaNotification(
        { phoneNumber: order.phoneNumber, orderNumber: order.orderNumber },
        Number(etaMinutes)
      ).catch((e) => console.error('WhatsApp eta notification:', e));
    }

    if (statusChanged) {
      sendOrderStatusNotification(
        {
          phoneNumber: order.phoneNumber,
          orderNumber: order.orderNumber,
          // Подпись статуса гостю зависит от типа: «Unterwegs» / «Abholbereit».
          deliveryType: order.deliveryType,
        },
        status
      ).catch((e) => console.error('WhatsApp status notification:', e));

      // Карточка в Telegram-форуме должна переехать в тему нового статуса и
      // при смене статуса из админки, иначе она «застрянет» в прошлой теме.
      // Дожидаемся (serverless): после ответа функция замораживается.
      await syncOrderCardStatus(order, status);
    }

    return NextResponse.json({ success: true, order });
  } catch (error: any) {
    console.error('Error updating order:', error);
    return NextResponse.json({ 
      success: false, 
      error: error.message 
    }, { status: 500 });
  }
}
