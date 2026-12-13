import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import db from '../../../../lib/db/client';
import { users } from '../../../../lib/db/schema';
import { getCustomerSession } from '../../../../lib/customer-auth';
import { getClientIp, logSecurityEvent, rateLimit } from '../../../../lib/security/rate-limit';
import { normalizePromoPhoneE164 } from '../../../../lib/ps5-promo/phone';
import {
  getOrderStickerInfo,
  getParticipantCardView,
  getPublicCampaignProgress,
  verifyGuestOrderOwnership,
} from '../../../../lib/ps5-promo/service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/ps5-promo/status
 * Публичная шкала «PS5 freischalten» + карточка авторизованного клиента (если есть cookie-сессия)
 * + опционально статус наклеек по конкретному заказу (?orderId= / ?orderNumber=).
 */
export async function GET(request: NextRequest) {
  try {
    const progress = await getPublicCampaignProgress();
    const { searchParams } = request.nextUrl;
    const orderId = searchParams.get('orderId') || undefined;
    const orderNumber = searchParams.get('orderNumber') || undefined;

    let myCard = null;
    const customerSession = getCustomerSession(request);
    if (customerSession?.userId) {
      try {
        const uRows = await db
          .select({ phoneNumber: users.phoneNumber })
          .from(users)
          .where(eq(users.id, customerSession.userId))
          .limit(1);
        const norm = normalizePromoPhoneE164(uRows[0]?.phoneNumber);
        if (norm) {
          myCard = await getParticipantCardView(norm, { includeHistory: true });
        }
      } catch {
        /* ignore if DB offline */
      }
    }

    let orderStickers = null;
    if (orderId || orderNumber) {
      orderStickers = await getOrderStickerInfo({ orderId, orderNumber });
    }

    return NextResponse.json(
      {
        success: true,
        ...progress,
        isAuthenticated: Boolean(customerSession?.userId),
        myCard,
        orderStickers,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error: any) {
    console.error('[api/ps5-promo/status] GET error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/ps5-promo/status
 * Гостевая проверка своей карточки без регистрации: требует пару (phone + orderNumber).
 * Защищена rateLimit и НЕ возвращает ФИО, адрес или состав заказов.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rlIp = rateLimit(`ps5-lookup-ip:${ip}`, 10, 60_000);
  if (!rlIp.allowed) {
    logSecurityEvent('ps5_lookup_rate_limited', { ip });
    return NextResponse.json(
      {
        success: false,
        error: 'Zu viele Anfragen. Bitte warte eine Minute und versuche es erneut.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rlIp.retryAfterSeconds) },
      }
    );
  }

  try {
    const body = await request.json();
    const phone = String(body?.phone || '').trim();
    const orderNumber = String(body?.orderNumber || '').trim();

    if (!phone || !orderNumber) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Bitte gib deine Telefonnummer und eine beliebige Bestellnummer von dir ein.',
        },
        { status: 400 }
      );
    }

    const normPhone = normalizePromoPhoneE164(phone);
    if (!normPhone) {
      return NextResponse.json(
        { success: false, error: 'Bitte gib eine gültige Telefonnummer ein.' },
        { status: 400 }
      );
    }

    const rlPhone = rateLimit(`ps5-lookup-phone:${normPhone}`, 6, 60_000);
    if (!rlPhone.allowed) {
      logSecurityEvent('ps5_lookup_phone_rate_limited', { ip });
      return NextResponse.json(
        {
          success: false,
          error: 'Zu viele Versuche für diese Nummer. Bitte warte kurz.',
        },
        { status: 429 }
      );
    }

    const verified = await verifyGuestOrderOwnership(phone, orderNumber);
    if (!verified.ok || !verified.phoneE164) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Kombination aus Telefonnummer und Bestellnummer wurde nicht gefunden. Bitte prüfe deine Eingabe.',
        },
        { status: 404 }
      );
    }

    const card = await getParticipantCardView(verified.phoneE164, { includeHistory: false });
    return NextResponse.json({ success: true, card });
  } catch (error: any) {
    console.error('[api/ps5-promo/status] POST error:', error);
    return NextResponse.json(
      { success: false, error: 'Fehler bei der Abfrage. Bitte versuche es später erneut.' },
      { status: 500 }
    );
  }
}
