import { NextResponse } from 'next/server';
import { connectToDatabase } from '../../../../../lib/models';
import { Promotion } from '../../../../../lib/models/promotion.model';
import { getSetting } from '../../../../../lib/settings';
import {
  ORDERS_DISABLED_MESSAGE,
  ORDERS_INTAKE_KEY,
  readOrdersIntake,
} from '../../../../../lib/orders/intake';
import { toPromotionPublicView } from '../../../../../lib/promotions/serialize';
import { isPromotionEffectivelyActive } from '../../../../../lib/promotions/status';
import { formatMinutesAsHHmm } from '../../../../../lib/order-acceptance-hours';
import {
  evaluateOrderHours,
  rangeEndMinutes,
  rangeStartMinutes,
  resolveWeeklySchedule,
} from '../../../../../lib/opening-schedule';
import { normalizeFreeDeliveryThreshold } from '../../../../../lib/delivery/delivery-fee';
import {
  WORKSHOPS,
  WORKSHOP_BLOCK_MESSAGE_KEY,
  activeWorkshopBlocks,
  buildWorkshopBlockMessage,
  formatBlockTemplate,
  readWorkshopBlocks,
  withGlobalBlock,
} from '../../../../../lib/kitchen/workshops';
import { getCategoryHours } from '../../../../../lib/categories/category-hours';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/bootstrap
 * Публичные настройки для мобильного приложения (без секретов).
 */
export async function GET() {
  try {
    await connectToDatabase();
    const s = (await getSetting<Record<string, any>>('storeSettings', {})) || {};

    const timeZone = (s.ordersTimeZone as string) || 'Europe/Berlin';
    const blockedUntil = s.ordersBlockedUntil ? new Date(s.ordersBlockedUntil as string) : null;
    const blockReason = (s.ordersBlockedReason as string) || 'Кухня переполнена. Попробуйте позже.';

    const now = new Date();
    const orderHours = evaluateOrderHours(s, now, {
      beforeOpen: 'Мы откроем в {time}',
      afterClose: 'Мы закрыты, вернемся к вам завтра.',
    });
    // Старые клиенты знают только «с/до» на день: отдаём границы СЕГОДНЯШНИХ
    // смен; выходной — 00:00/00:00 (их проверка «now >= end» даст «закрыто»).
    const todayRanges = orderHours.state.todayRanges;
    const startMinutes = todayRanges.length ? rangeStartMinutes(todayRanges[0]) : 0;
    const endMinutes = todayRanges.length ? rangeEndMinutes(todayRanges[todayRanges.length - 1]) : 0;

    const modalPromos = await Promotion.find({
      enabled: true,
      showInModal: true,
      validFrom: { $lte: now },
      validTo: { $gte: now },
      $or: [{ channel: 'all' }, { channel: 'app' }],
    })
      .sort({ priority: -1 })
      .limit(10)
      .lean();

    // Стоп по цехам не закрывает приём целиком — он режет только позиции цеха.
    const workshopBlocks = readWorkshopBlocks(s);
    const blockedWorkshops = activeWorkshopBlocks(workshopBlocks, now);
    const effectiveWorkshopBlocks = withGlobalBlock(workshopBlocks, s.ordersBlockedUntil);

    let acceptingOrders = true;
    let ordersClosedMessage: string | null = null;

    if (readOrdersIntake(await getSetting(ORDERS_INTAKE_KEY)).disabled) {
      acceptingOrders = false;
      ordersClosedMessage = ORDERS_DISABLED_MESSAGE;
    } else if (blockedUntil && blockedUntil.getTime() > now.getTime()) {
      acceptingOrders = false;
      // {minutes}/@ и {time} в тексте из админки.
      ordersClosedMessage = formatBlockTemplate(blockReason, blockedUntil.toISOString(), now);
    } else if (!orderHours.accepting) {
      acceptingOrders = false;
      ordersClosedMessage = orderHours.message;
    }

    const data = {
      siteName: (s.siteName as string) || 'Dumbos Pizza',
      ordersStartTime: formatMinutesAsHHmm(startMinutes),
      ordersEndTime: formatMinutesAsHHmm(endMinutes),
      // Старые клиенты: только час (не точно для :30)
      ordersStartHour: Math.floor(startMinutes / 60),
      ordersEndHour: Math.floor(endMinutes / 60) % 24,
      ordersTimeZone: timeZone,
      /** Недельный график: { mon: [{ start, end }, …], …, sun: [] } — пустой день = выходной. */
      ordersWeeklySchedule: resolveWeeklySchedule(s),
      /** Смены сегодня (по ordersTimeZone). */
      ordersTodayRanges: todayRanges,
      /** Ближайшее открытие, когда сейчас закрыто по графику. */
      ordersOpensAt: orderHours.state.nextOpening,
      ordersBlockedUntil: s.ordersBlockedUntil ?? null,
      ordersBlockedReason: (s.ordersBlockedReason as string) || null,
      ordersClosedMessageBeforeOpen: (s.ordersClosedMessageBeforeOpen as string) || null,
      ordersClosedMessageAfterClose: (s.ordersClosedMessageAfterClose as string) || null,
      // 0 — правило выключено, действует тариф зоны (настройка магазина).
      freeDeliveryThresholdEuro: normalizeFreeDeliveryThreshold(s.freeDeliveryThreshold),
      /** Можно ли сейчас оформить заказ (та же логика, что POST /api/orders) */
      acceptingOrders,
      /** Текст для пользователя, если acceptingOrders === false */
      ordersClosedMessage,
      /**
       * Остановленные цеха (стоп-бот): приём в целом открыт, но заказы с
       * позициями этих цехов сервер отклонит. Пусто — готовят всё.
       */
      // Срок с учётом глобального стопа: пока стоит весь приём, цех раньше него
      // ничего не отдаст — обещать более ранний срок нельзя.
      blockedWorkshops: blockedWorkshops.map((id) => ({
        id,
        label: WORKSHOPS[id].de,
        blockedUntil: effectiveWorkshopBlocks[id],
      })),
      blockedWorkshopsMessage:
        blockedWorkshops.length > 0
          ? buildWorkshopBlockMessage(blockedWorkshops, {
              blocks: effectiveWorkshopBlocks,
              now,
              template: s[WORKSHOP_BLOCK_MESSAGE_KEY] as string,
            })
          : null,
      /**
       * Время продажи категорий (бургеры 17–22): { categories: { [categoryId]: окно },
       * subcategories: { [subcategoryId]: окно } }, окно = { name, open, nextOpening,
       * lines }. Только категории с графиком; open=false — сервер такие позиции отклонит.
       */
      categoryHours: await getCategoryHours(),
      /** Активные акции для модального окна и бейджей в приложении */
      activePromotions: modalPromos
        .filter((p) => isPromotionEffectivelyActive(p as any, now))
        .map((p) => toPromotionPublicView(p as any)),
      promoModalDismissHours:
        typeof s.promoModalDismissHours === 'number' ? s.promoModalDismissHours : 24,
    };

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('mobile bootstrap:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
