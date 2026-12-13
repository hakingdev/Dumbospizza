import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { and, or, eq, ilike, inArray, ne, sql, desc } from 'drizzle-orm';
import db from '../../../../lib/db/client';
import {
  users,
  orders,
  loyaltyPrograms,
  promoStickerLedger,
} from '../../../../lib/db/schema';
import { authOptions, isStaff } from '../../../../lib/auth';
import { PENDING_PAYMENT_STATUS } from '../../../../lib/orders/payment-draft';
import { ownRevenueSqlFor } from '../../../../lib/orders/order-source';
import { normalizePromoPhoneE164 } from '../../../../lib/ps5-promo/phone';
import { computeTicketsCount } from '../../../../lib/ps5-promo/rules';
import { getOrCreatePs5Campaign } from '../../../../lib/ps5-promo/service';

// GET /api/admin/customers — список клиентов с числом заказов и балансом баллов
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !isStaff(session)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const q = request.nextUrl.searchParams.get('q')?.trim();
    const where = q
      ? and(
          eq(users.role, 'customer'),
          or(
            ilike(users.name, `%${q}%`),
            ilike(users.email, `%${q}%`),
            ilike(users.phoneNumber, `%${q}%`)
          )
        )
      : eq(users.role, 'customer');

    const customerRows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        phoneNumber: users.phoneNumber,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(200);

    const ids = customerRows.map((c) => c.id);
    const phones = customerRows.map((c) => c.phoneNumber);

    // Баланс баллов по пользователям.
    const balances = ids.length
      ? await db
          .select({ user: loyaltyPrograms.user, balance: loyaltyPrograms.balance })
          .from(loyaltyPrograms)
          .where(inArray(loyaltyPrograms.user, ids))
      : [];
    const balanceByUser = new Map(balances.map((b) => [b.user, Number(b.balance)]));

    // Число заказов и выручка по userId и по номеру телефона (без драфтов и без Lieferando).
    const orderAggRows =
      ids.length || phones.length
        ? await db
            .select({
              userId: orders.user,
              phoneNumber: orders.phoneNumber,
              count: sql<number>`count(*)::int`,
              spent: sql<number>`coalesce(sum(case when ${orders.status} = 'completed' then ${orders.total} else 0 end), 0)`,
            })
            .from(orders)
            .where(
              and(
                ne(orders.status, PENDING_PAYMENT_STATUS),
                ownRevenueSqlFor(orders.source)
              )
            )
            .groupBy(orders.user, orders.phoneNumber)
        : [];

    const aggByUser = new Map<string, { count: number; spent: number }>();
    const aggByPhoneE164 = new Map<string, { count: number; spent: number }>();
    for (const r of orderAggRows) {
      if (r.userId) {
        const cur = aggByUser.get(r.userId) || { count: 0, spent: 0 };
        cur.count += Number(r.count) || 0;
        cur.spent += Number(r.spent) || 0;
        aggByUser.set(r.userId, cur);
      }
      const norm = normalizePromoPhoneE164(r.phoneNumber);
      if (norm) {
        const cur = aggByPhoneE164.get(norm) || { count: 0, spent: 0 };
        cur.count += Number(r.count) || 0;
        cur.spent += Number(r.spent) || 0;
        aggByPhoneE164.set(norm, cur);
      }
    }

    // Стикеры и билеты акции PS5 по нормализованному номеру E.164
    let stickersPerTicket = 15;
    const ps5ByPhone = new Map<string, { confirmed: number; pending: number }>();
    try {
      const campaign = await getOrCreatePs5Campaign();
      stickersPerTicket = campaign.stickersPerTicket;
      const ledgerRows = await db
        .select({
          phoneE164: promoStickerLedger.phoneE164,
          status: promoStickerLedger.status,
          sum: sql<number>`coalesce(sum(${promoStickerLedger.delta}), 0)::int`,
        })
        .from(promoStickerLedger)
        .where(
          and(
            eq(promoStickerLedger.campaignId, campaign.id),
            inArray(promoStickerLedger.status, ['confirmed', 'pending'])
          )
        )
        .groupBy(promoStickerLedger.phoneE164, promoStickerLedger.status);

      for (const lr of ledgerRows) {
        const cur = ps5ByPhone.get(lr.phoneE164) || { confirmed: 0, pending: 0 };
        if (lr.status === 'confirmed') cur.confirmed = Math.max(0, Number(lr.sum) || 0);
        if (lr.status === 'pending') cur.pending = Math.max(0, Number(lr.sum) || 0);
        ps5ByPhone.set(lr.phoneE164, cur);
      }
    } catch {
      /* ignore if promo tables not ready */
    }

    const customers = customerRows.map((c) => {
      const norm = normalizePromoPhoneE164(c.phoneNumber);
      const byU = aggByUser.get(c.id);
      const byP = norm ? aggByPhoneE164.get(norm) : undefined;
      const ordersCount = Math.max(byU?.count ?? 0, byP?.count ?? 0);
      const totalSpentEur =
        Math.round(Math.max(byU?.spent ?? 0, byP?.spent ?? 0) * 100) / 100;
      const ps5 = norm ? ps5ByPhone.get(norm) : undefined;
      const ps5ConfirmedStickers = ps5?.confirmed ?? 0;
      const ps5PendingStickers = ps5?.pending ?? 0;
      const ps5Tickets = computeTicketsCount(ps5ConfirmedStickers, stickersPerTicket);

      return {
        id: c.id,
        name: c.name,
        email: c.email,
        phoneNumber: c.phoneNumber,
        createdAt: c.createdAt,
        points: balanceByUser.get(c.id) ?? 0,
        ordersCount,
        totalSpentEur,
        ps5ConfirmedStickers,
        ps5PendingStickers,
        ps5Tickets,
      };
    });

    return NextResponse.json({ success: true, customers });
  } catch (error: any) {
    console.error('admin/customers GET:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
