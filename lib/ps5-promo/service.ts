import crypto from 'crypto';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import db from '../db/client';
import { genObjectId } from '../db/object-id';
import {
  coupons,
  loyaltyPrograms,
  orders,
  promoCampaigns,
  promoCouponBindings,
  promoDraws,
  promoStickerLedger,
  users,
  type PromoCampaign,
  type PromoDrawRow,
} from '../db/schema';
import { getLoyaltyRules } from '../loyalty/config';
import { PENDING_PAYMENT_STATUS } from '../orders/payment-draft';
import { isLieferandoOrder, ownRevenueSqlFor } from '../orders/order-source';
import { composeSmsText } from '../sms/segments';
import { getSmsUnsubscribeSet } from '../sms/suppression';
import { getTwilioSmsConfig, sendSms } from '../sms/twilio';
import {
  abbreviateWinnerName,
  maskPhoneE164,
  normalizePromoPhoneE164,
  phoneDigitsSuffix,
} from './phone';
import {
  DEFAULT_PS5_CAMPAIGN_SLUG,
  buildTicketPool,
  computeEligibleOrderAmountEur,
  computeOrderStickers,
  computeTicketsCount,
  getDefaultPs5CampaignConfig,
  isCompletionBeforeCutoff,
  isOrderInCollectionWindow,
  resolveDrawPrizeType,
  type Ps5CampaignConfig,
  type TicketPoolEntry,
} from './rules';

let tablesVerified = false;
let ensureTablesPromise: Promise<void> | null = null;
let publicProgressCache: { expiresAt: number; value: PublicCampaignProgress } | null = null;

export function invalidatePublicProgressCache(): void {
  publicProgressCache = null;
}

/**
 * Идемпотентно создаёт таблицы акции (только если они ещё не существуют).
 * В проде таблицы уже созданы: быстрая read-only проверка information_schema (~20 мс)
 * полностью исключает DDL-блокировки и NOTICE-спам при холодных стартах Vercel.
 */
export async function ensurePs5PromoTables(): Promise<void> {
  if (tablesVerified) return;
  if (!ensureTablesPromise) {
    ensureTablesPromise = (async () => {
      const check = await db.execute(sql`
        SELECT count(*)::int AS cnt
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN (
            'promo_campaigns',
            'promo_sticker_ledger',
            'promo_draws',
            'promo_coupon_bindings'
          )
      `);
      const existingCount = Number((check as any)?.[0]?.cnt ?? 0);
      if (existingCount >= 4) {
        tablesVerified = true;
        return;
      }

      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "promo_campaigns" (
          "id" text PRIMARY KEY NOT NULL,
          "slug" text NOT NULL,
          "title" text NOT NULL,
          "is_active" boolean DEFAULT false NOT NULL,
          "show_in_modal" boolean DEFAULT true NOT NULL,
          "starts_at" timestamp with time zone NOT NULL,
          "collect_ends_at" timestamp with time zone NOT NULL,
          "completion_cutoff_at" timestamp with time zone NOT NULL,
          "draw_at" timestamp with time zone NOT NULL,
          "ps5_unlock_tickets" integer DEFAULT 15 NOT NULL,
          "prize_title" text DEFAULT 'Sony PlayStation 5 Digital Edition (Slim)' NOT NULL,
          "fallback_voucher_count" integer DEFAULT 4 NOT NULL,
          "fallback_voucher_amount_eur" double precision DEFAULT 25 NOT NULL,
          "fallback_valid_from" timestamp with time zone NOT NULL,
          "fallback_valid_to" timestamp with time zone NOT NULL,
          "eur_per_sticker" double precision DEFAULT 30 NOT NULL,
          "min_order_eur" double precision DEFAULT 30 NOT NULL,
          "stickers_per_ticket" integer DEFAULT 15 NOT NULL,
          "first_order_bonus" integer DEFAULT 1 NOT NULL,
          "consolation_min_stickers" integer DEFAULT 3 NOT NULL,
          "consolation_discount_pct" double precision DEFAULT 10 NOT NULL,
          "consolation_valid_from" timestamp with time zone NOT NULL,
          "consolation_valid_to" timestamp with time zone NOT NULL,
          "instagram_handle" text DEFAULT '' NOT NULL,
          "popup_image_url" text DEFAULT '/images/ps5-aktion-hero.jpg' NOT NULL,
          "popup_image_is_symbolbild" boolean DEFAULT true NOT NULL,
          "excluded_phones_e164" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "consolation_issued_at" timestamp with time zone,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "promo_campaigns_slug_uq" ON "promo_campaigns" ("slug");`
      );
      await db.execute(
        sql`ALTER TABLE "promo_campaigns" ALTER COLUMN "is_active" SET DEFAULT false;`
      );
      await db.execute(
        sql`ALTER TABLE "promo_campaigns" ALTER COLUMN "stickers_per_ticket" SET DEFAULT 15;`
      );
      await db.execute(
        sql`UPDATE "promo_campaigns" SET "popup_image_url" = '/images/ps5-aktion-hero.jpg' WHERE "popup_image_url" = '/images/ps5-aktion-symbolbild.svg';`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "promo_sticker_ledger" (
          "id" text PRIMARY KEY NOT NULL,
          "campaign_id" text NOT NULL,
          "phone_e164" text NOT NULL,
          "order_id" text,
          "order_number" text,
          "customer_name" text,
          "delta" integer NOT NULL,
          "reason" text NOT NULL,
          "status" text DEFAULT 'pending' NOT NULL,
          "eligible_amount_eur" double precision,
          "created_by" text,
          "note" text,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS "promo_ledger_order_reason_uq"
          ON "promo_sticker_ledger" ("campaign_id", "order_id", "reason")
          WHERE "order_id" IS NOT NULL AND "reason" IN ('order', 'first_order_bonus', 'cancel');
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS "promo_ledger_first_bonus_phone_uq"
          ON "promo_sticker_ledger" ("campaign_id", "phone_e164")
          WHERE "reason" = 'first_order_bonus' AND "status" <> 'void';
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS "promo_ledger_campaign_phone_idx"
          ON "promo_sticker_ledger" ("campaign_id", "phone_e164", "status");
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS "promo_ledger_campaign_order_idx"
          ON "promo_sticker_ledger" ("campaign_id", "order_id");
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "promo_draws" (
          "id" text PRIMARY KEY NOT NULL,
          "campaign_id" text NOT NULL,
          "executed_at" timestamp with time zone DEFAULT now() NOT NULL,
          "executed_by" text NOT NULL,
          "random_source" text NOT NULL,
          "random_proof_note" text,
          "total_tickets" integer NOT NULL,
          "ps5_threshold_at_draw" integer NOT NULL,
          "winner_ticket_no" integer NOT NULL,
          "winner_phone_e164" text NOT NULL,
          "winner_display_name" text,
          "publish_name_consent" boolean DEFAULT false NOT NULL,
          "prize_type" text NOT NULL,
          "voucher_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "tickets_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "status" text DEFAULT 'done' NOT NULL,
          "redraw_reason" text,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS "promo_draws_campaign_idx"
          ON "promo_draws" ("campaign_id", "executed_at");
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "promo_coupon_bindings" (
          "id" text PRIMARY KEY NOT NULL,
          "campaign_id" text NOT NULL,
          "coupon_code" text NOT NULL,
          "phone_e164" text NOT NULL,
          "kind" text NOT NULL,
          "sms_sent_at" timestamp with time zone,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS "promo_coupon_bindings_code_uq"
          ON "promo_coupon_bindings" ("coupon_code");
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS "promo_coupon_bindings_phone_idx"
          ON "promo_coupon_bindings" ("campaign_id", "phone_e164");
      `);
      tablesVerified = true;
    })().catch((err) => {
      ensureTablesPromise = null;
      throw err;
    });
  }
  return ensureTablesPromise;
}

function rowToConfig(row: PromoCampaign): Ps5CampaignConfig {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    isActive: row.isActive,
    showInModal: row.showInModal,
    startsAt: new Date(row.startsAt),
    collectEndsAt: new Date(row.collectEndsAt),
    completionCutoffAt: new Date(row.completionCutoffAt),
    drawAt: new Date(row.drawAt),
    ps5UnlockTickets: row.ps5UnlockTickets,
    prizeTitle: row.prizeTitle,
    fallbackVoucherCount: row.fallbackVoucherCount,
    fallbackVoucherAmountEur: row.fallbackVoucherAmountEur,
    fallbackValidFrom: new Date(row.fallbackValidFrom),
    fallbackValidTo: new Date(row.fallbackValidTo),
    eurPerSticker: row.eurPerSticker,
    minOrderEur: row.minOrderEur,
    stickersPerTicket: row.stickersPerTicket,
    firstOrderBonus: row.firstOrderBonus,
    consolationMinStickers: row.consolationMinStickers,
    consolationDiscountPct: row.consolationDiscountPct,
    consolationValidFrom: new Date(row.consolationValidFrom),
    consolationValidTo: new Date(row.consolationValidTo),
    instagramHandle: row.instagramHandle || '',
    popupImageUrl:
      !row.popupImageUrl || row.popupImageUrl === '/images/ps5-aktion-symbolbild.svg'
        ? '/images/ps5-aktion-hero.jpg'
        : row.popupImageUrl,
    popupImageIsSymbolbild: row.popupImageIsSymbolbild,
    excludedPhonesE164: Array.isArray(row.excludedPhonesE164) ? row.excludedPhonesE164 : [],
    consolationIssuedAt: row.consolationIssuedAt ? new Date(row.consolationIssuedAt) : null,
  };
}

/** Получить (или создать при первом вызове) основную кампанию акции PS5. */
export async function getOrCreatePs5Campaign(): Promise<Ps5CampaignConfig> {
  await ensurePs5PromoTables();
  const existing = await db
    .select()
    .from(promoCampaigns)
    .where(eq(promoCampaigns.slug, DEFAULT_PS5_CAMPAIGN_SLUG))
    .limit(1);
  if (existing[0]) return rowToConfig(existing[0]);

  const def = getDefaultPs5CampaignConfig();
  const inserted = await db
    .insert(promoCampaigns)
    .values({
      id: genObjectId(),
      slug: def.slug,
      title: def.title,
      isActive: def.isActive,
      showInModal: def.showInModal,
      startsAt: def.startsAt,
      collectEndsAt: def.collectEndsAt,
      completionCutoffAt: def.completionCutoffAt,
      drawAt: def.drawAt,
      ps5UnlockTickets: def.ps5UnlockTickets,
      prizeTitle: def.prizeTitle,
      fallbackVoucherCount: def.fallbackVoucherCount,
      fallbackVoucherAmountEur: def.fallbackVoucherAmountEur,
      fallbackValidFrom: def.fallbackValidFrom,
      fallbackValidTo: def.fallbackValidTo,
      eurPerSticker: def.eurPerSticker,
      minOrderEur: def.minOrderEur,
      stickersPerTicket: def.stickersPerTicket,
      firstOrderBonus: def.firstOrderBonus,
      consolationMinStickers: def.consolationMinStickers,
      consolationDiscountPct: def.consolationDiscountPct,
      consolationValidFrom: def.consolationValidFrom,
      consolationValidTo: def.consolationValidTo,
      instagramHandle: def.instagramHandle,
      popupImageUrl: def.popupImageUrl,
      popupImageIsSymbolbild: def.popupImageIsSymbolbild,
      excludedPhonesE164: def.excludedPhonesE164,
    })
    .onConflictDoNothing()
    .returning();

  if (inserted[0]) return rowToConfig(inserted[0]);

  const again = await db
    .select()
    .from(promoCampaigns)
    .where(eq(promoCampaigns.slug, DEFAULT_PS5_CAMPAIGN_SLUG))
    .limit(1);
  return again[0] ? rowToConfig(again[0]) : def;
}

/** Проверить, исключён ли номер сотрудника (users.role admin/staff или список исключений кампании). */
export async function isExcludedStaffPhone(
  phoneE164: string,
  campaign: Pick<Ps5CampaignConfig, 'excludedPhonesE164'>
): Promise<boolean> {
  if (campaign.excludedPhonesE164.includes(phoneE164)) return true;

  const staffUsers = await db
    .select({ phoneNumber: users.phoneNumber })
    .from(users)
    .where(inArray(users.role, ['admin', 'staff']));

  return staffUsers.some((u) => normalizePromoPhoneE164(u.phoneNumber) === phoneE164);
}

/** Множество всех исключённых E.164 номеров сотрудников для быстрых агрегаций. */
export async function getExcludedStaffPhoneSet(
  campaign: Pick<Ps5CampaignConfig, 'excludedPhonesE164'>
): Promise<Set<string>> {
  const set = new Set<string>(campaign.excludedPhonesE164);
  const staffUsers = await db
    .select({ phoneNumber: users.phoneNumber })
    .from(users)
    .where(inArray(users.role, ['admin', 'staff']));
  for (const u of staffUsers) {
    const norm = normalizePromoPhoneE164(u.phoneNumber);
    if (norm) set.add(norm);
  }
  return set;
}

/**
 * Был ли у нормализованного номера хотя бы один completed-заказ (вне Lieferando)
 * ДО указанного заказа? Сравнивает по последним 8 цифрам в SQL + точной E.164 нормализации в JS.
 */
export async function hasPriorCompletedOrderForPhone(
  phoneE164: string,
  excludeOrderId: string,
  beforeDate?: Date
): Promise<boolean> {
  const suffix = phoneDigitsSuffix(phoneE164, 8);
  if (!suffix) return false;

  const rows = await db
    .select({
      id: orders.id,
      phoneNumber: orders.phoneNumber,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(
      and(
        eq(orders.status, 'completed'),
        ownRevenueSqlFor(orders.source),
        ne(orders.id, excludeOrderId),
        sql`right(regexp_replace(${orders.phoneNumber}, '[^0-9]', '', 'g'), 8) = ${suffix}`
      )
    );

  for (const r of rows) {
    if (normalizePromoPhoneE164(r.phoneNumber) !== phoneE164) continue;
    if (beforeDate && r.createdAt && new Date(r.createdAt) >= beforeDate) continue;
    return true;
  }
  return false;
}

/**
 * Найти зарегистрированного пользователя сайта (таблица users, role = 'customer') для заказа.
 * По правилам акции участвуют ТОЛЬКО зарегистрированные пользователи dumbospizza.de.
 * Гостевые заказы без аккаунта возвращают null и не получают стикеров.
 */
async function resolveRegisteredCustomerForOrder(
  order: any,
  orderCreatedAt: Date
): Promise<{
  userId: string;
  name: string;
  email: string | null;
  phoneE164: string;
} | null> {
  const rawUserId =
    typeof order.user === 'string' && order.user
      ? order.user
      : order.user && typeof order.user === 'object' && order.user.id
        ? String(order.user.id)
        : null;

  if (rawUserId) {
    const uRows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        phoneNumber: users.phoneNumber,
        role: users.role,
      })
      .from(users)
      .where(eq(users.id, rawUserId))
      .limit(1);
    const u = uRows[0];
    if (!u || u.role !== 'customer') return null;
    const phoneE164 =
      normalizePromoPhoneE164(u.phoneNumber) || normalizePromoPhoneE164(order.phoneNumber);
    if (!phoneE164) return null;
    return { userId: u.id, name: u.name, email: u.email, phoneE164 };
  }

  // Страховка на случай, если у УЖЕ зарегистрированного клиента истекла сессия в браузере:
  // ищем аккаунт с тем же E.164 телефоном, созданный НЕ ПОЗЖЕ момента оформления заказа.
  const orderPhoneE164 = normalizePromoPhoneE164(order.phoneNumber);
  if (!orderPhoneE164) return null;
  const suffix = phoneDigitsSuffix(orderPhoneE164, 8);
  if (!suffix) return null;

  const candidates = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phoneNumber: users.phoneNumber,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(
      and(
        eq(users.role, 'customer'),
        sql`right(regexp_replace(${users.phoneNumber}, '[^0-9]', '', 'g'), 8) = ${suffix}`
      )
    );

  for (const u of candidates) {
    if (normalizePromoPhoneE164(u.phoneNumber) !== orderPhoneE164) continue;
    // Гостевой заказ, сделанный ДО регистрации аккаунта, задним числом не засчитывается
    if (u.createdAt && new Date(u.createdAt).getTime() > orderCreatedAt.getTime() + 60_000) {
      continue;
    }
    return { userId: u.id, name: u.name, email: u.email, phoneE164: orderPhoneE164 };
  }

  return null;
}

async function computeBreakdownForOrder(order: any, campaign: Ps5CampaignConfig) {
  let pointValueEuro = 1;
  try {
    const loyaltyRules = await getLoyaltyRules();
    if (loyaltyRules?.pointValueEuro) pointValueEuro = loyaltyRules.pointValueEuro;
  } catch {
    /* default 1 € */
  }

  const orderId = String(order._id || order.id || '');
  if (!orderId) return null;

  const orderCreatedAt = order.createdAt ? new Date(order.createdAt) : new Date();
  if (!isOrderInCollectionWindow(orderCreatedAt, campaign)) return null;
  if (isLieferandoOrder(order)) return null;
  if (order.source && order.source !== 'website') return null;

  // Участвуют ТОЛЬКО зарегистрированные пользователи dumbospizza.de
  const registeredUser = await resolveRegisteredCustomerForOrder(order, orderCreatedAt);
  if (!registeredUser) return null;

  const phoneE164 = registeredUser.phoneE164;
  if (await isExcludedStaffPhone(phoneE164, campaign)) return null;

  const eligibleAmountEur = computeEligibleOrderAmountEur({
    ...order,
    isRegisteredUser: true,
    pointValueEuro,
  });

  // Есть ли уже не-void бонус первого заказа в журнале этой кампании?
  const existingBonus = await db
    .select({ id: promoStickerLedger.id, orderId: promoStickerLedger.orderId })
    .from(promoStickerLedger)
    .where(
      and(
        eq(promoStickerLedger.campaignId, campaign.id),
        eq(promoStickerLedger.phoneE164, phoneE164),
        eq(promoStickerLedger.reason, 'first_order_bonus'),
        ne(promoStickerLedger.status, 'void')
      )
    )
    .limit(1);

  const alreadyHasBonusOnOtherOrder =
    existingBonus.length > 0 && existingBonus[0]!.orderId !== orderId;

  const hadPriorCompleted = alreadyHasBonusOnOtherOrder
    ? true
    : await hasPriorCompletedOrderForPhone(phoneE164, orderId, orderCreatedAt);

  const breakdown = computeOrderStickers({
    eligibleAmountEur,
    isFirstOrderEver: !hadPriorCompleted,
    config: campaign,
  });

  return {
    orderId,
    orderNumber: order.orderNumber ? String(order.orderNumber) : null,
    customerName: registeredUser.name || (order.customerName ? String(order.customerName) : null),
    phoneE164,
    breakdown,
  };
}

/**
 * Записать ожидаемые ('pending') наклейки сразу после оформления/оплаты заказа.
 * Идемпотентно благодаря partial unique индексам.
 */
export async function recordPendingStickersForOrder(order: any): Promise<number> {
  const campaign = await getOrCreatePs5Campaign();
  const info = await computeBreakdownForOrder(order, campaign);
  if (!info || info.breakdown.totalStickers <= 0) return 0;

  await db
    .insert(promoStickerLedger)
    .values({
      id: genObjectId(),
      campaignId: campaign.id,
      phoneE164: info.phoneE164,
      orderId: info.orderId,
      orderNumber: info.orderNumber,
      customerName: info.customerName,
      delta: info.breakdown.baseStickers,
      reason: 'order',
      status: 'pending',
      eligibleAmountEur: info.breakdown.eligibleAmountEur,
      note: info.orderNumber ? `Bestellung #${info.orderNumber}` : null,
    })
    .onConflictDoNothing();

  if (info.breakdown.bonusStickers > 0) {
    await db
      .insert(promoStickerLedger)
      .values({
        id: genObjectId(),
        campaignId: campaign.id,
        phoneE164: info.phoneE164,
        orderId: info.orderId,
        orderNumber: info.orderNumber,
        customerName: info.customerName,
        delta: info.breakdown.bonusStickers,
        reason: 'first_order_bonus',
        status: 'pending',
        eligibleAmountEur: info.breakdown.eligibleAmountEur,
        note: 'Neukunden-Bonus (+1 Sticker)',
      })
      .onConflictDoNothing();
  }

  return info.breakdown.totalStickers;
}

/**
 * Подтвердить наклейки при переходе заказа в статус 'completed' (доставлен / выдан).
 * Идемпотентно: повторный вызов не задваивает наклейки.
 */
export async function confirmStickersForCompletedOrder(
  order: any,
  completedAt: Date = new Date()
): Promise<{ earned: number; totalConfirmed: number; tickets: number } | null> {
  const campaign = await getOrCreatePs5Campaign();
  const orderId = String(order._id || order.id || '');
  if (!orderId) return null;

  // Если заказ завершён ПОСЛЕ дедлайна перед розыгрышем — pending аннулируем.
  if (!isCompletionBeforeCutoff(completedAt, campaign)) {
    await db
      .update(promoStickerLedger)
      .set({ status: 'void', note: 'Завершён после дедлайна перед розыгрышем' })
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.orderId, orderId),
          eq(promoStickerLedger.status, 'pending')
        )
      );
    return null;
  }

  const info = await computeBreakdownForOrder(order, campaign);
  if (!info || info.breakdown.totalStickers <= 0) {
    // На случай если клиента пометили сотрудником уже после оформления заказа
    await db
      .update(promoStickerLedger)
      .set({ status: 'void' })
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.orderId, orderId),
          eq(promoStickerLedger.status, 'pending')
        )
      );
    return null;
  }

  // Уже подтверждено ранее?
  const existingConfirmed = await db
    .select({ id: promoStickerLedger.id, delta: promoStickerLedger.delta })
    .from(promoStickerLedger)
    .where(
      and(
        eq(promoStickerLedger.campaignId, campaign.id),
        eq(promoStickerLedger.orderId, orderId),
        eq(promoStickerLedger.status, 'confirmed'),
        inArray(promoStickerLedger.reason, ['order', 'first_order_bonus'])
      )
    );

  let newlyConfirmed = false;

  if (existingConfirmed.length === 0) {
    const promoted = await db
      .update(promoStickerLedger)
      .set({
        status: 'confirmed',
        customerName: info.customerName,
        orderNumber: info.orderNumber,
      })
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.orderId, orderId),
          eq(promoStickerLedger.status, 'pending')
        )
      )
      .returning({ id: promoStickerLedger.id });

    if (promoted.length > 0) {
      newlyConfirmed = true;
    } else {
      // Если pending не создавался (напр. телефонный заказ сразу закрыли в completed)
      const insOrder = await db
        .insert(promoStickerLedger)
        .values({
          id: genObjectId(),
          campaignId: campaign.id,
          phoneE164: info.phoneE164,
          orderId: info.orderId,
          orderNumber: info.orderNumber,
          customerName: info.customerName,
          delta: info.breakdown.baseStickers,
          reason: 'order',
          status: 'confirmed',
          eligibleAmountEur: info.breakdown.eligibleAmountEur,
          note: info.orderNumber ? `Bestellung #${info.orderNumber}` : null,
        })
        .onConflictDoNothing()
        .returning({ id: promoStickerLedger.id });

      if (insOrder.length > 0) newlyConfirmed = true;

      if (info.breakdown.bonusStickers > 0) {
        await db
          .insert(promoStickerLedger)
          .values({
            id: genObjectId(),
            campaignId: campaign.id,
            phoneE164: info.phoneE164,
            orderId: info.orderId,
            orderNumber: info.orderNumber,
            customerName: info.customerName,
            delta: info.breakdown.bonusStickers,
            reason: 'first_order_bonus',
            status: 'confirmed',
            eligibleAmountEur: info.breakdown.eligibleAmountEur,
            note: 'Neukunden-Bonus (+1 Sticker)',
          })
          .onConflictDoNothing();
      }
    }
  }

  const summary = await getParticipantBalance(campaign.id, info.phoneE164, campaign.stickersPerTicket);

  // Отправка SMS о наклейках — СТРОГО только при согласии на SMS-маркетинг (UWG § 7 Abs. 2)
  if (newlyConfirmed && order.smsMarketingConsent === true) {
    maybeSendStickerSms({
      phoneE164: info.phoneE164,
      earned: info.breakdown.totalStickers,
      confirmedStickers: summary.confirmedStickers,
      tickets: summary.tickets,
      stickersPerTicket: campaign.stickersPerTicket,
    }).catch((err) => console.error('[ps5-promo] sticker SMS error:', err));
  }

  return {
    earned: info.breakdown.totalStickers,
    totalConfirmed: summary.confirmedStickers,
    tickets: summary.tickets,
  };
}

async function maybeSendStickerSms(params: {
  phoneE164: string;
  earned: number;
  confirmedStickers: number;
  tickets: number;
  stickersPerTicket: number;
}): Promise<void> {
  const twilio = getTwilioSmsConfig();
  if (!twilio) return;
  const unsubscribed = await getSmsUnsubscribeSet();
  if (unsubscribed.has(params.phoneE164)) return;

  const rem = params.confirmedStickers % params.stickersPerTicket;
  const needed = rem === 0 && params.confirmedStickers > 0 ? 0 : params.stickersPerTicket - rem;
  const progressHint =
    needed === 0
      ? `Karte voll (${params.tickets} Los${params.tickets === 1 ? '' : 'e'})!`
      : `Noch ${needed} bis zum Los.`;
  const body = composeSmsText(
    `Dumbos Pizza: +${params.earned} PS5-Sticker! Stand: ${params.confirmedStickers} Sticker (${params.tickets} Lose). ${progressHint} Infos: dumbospizza.de/aktion-ps5`
  );
  await sendSms(twilio, params.phoneE164, body);
}

/**
 * Реверс наклеек при отмене заказа ('cancelled'):
 *  - pending -> void (освобождает first_order_bonus слот);
 *  - confirmed -> компенсирующая отрицательная строка 'cancel' (идемпотентно) + void на first_order_bonus.
 */
export async function reverseStickersForCancelledOrder(order: any): Promise<void> {
  const campaign = await getOrCreatePs5Campaign();
  const orderId = String(order._id || order.id || '');
  if (!orderId) return;

  await db.transaction(async (tx) => {
    await tx
      .update(promoStickerLedger)
      .set({ status: 'void', note: 'Bestellung storniert (vor Abschluss)' })
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.orderId, orderId),
          eq(promoStickerLedger.status, 'pending')
        )
      );

    const confirmedRows = await tx
      .select()
      .from(promoStickerLedger)
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.orderId, orderId),
          eq(promoStickerLedger.status, 'confirmed')
        )
      );

    const alreadyCancelled = confirmedRows.some((r) => r.reason === 'cancel');
    if (alreadyCancelled) return;

    const orderRows = confirmedRows.filter(
      (r) => r.reason === 'order' || r.reason === 'first_order_bonus'
    );
    if (orderRows.length === 0) return;

    // Если среди подтверждённых был first_order_bonus, переводим его в void,
    // а компенсируем только 'order'-строку, чтобы баланс ровно вернулся в 0 и бонус освободился.
    const bonusRow = orderRows.find((r) => r.reason === 'first_order_bonus');
    if (bonusRow) {
      await tx
        .update(promoStickerLedger)
        .set({ status: 'void', note: 'Bestellung storniert (Neukunden-Bonus freigegeben)' })
        .where(eq(promoStickerLedger.id, bonusRow.id));
    }

    const baseSum = orderRows
      .filter((r) => r.reason === 'order')
      .reduce((acc, r) => acc + r.delta, 0);

    if (baseSum > 0) {
      const ref = orderRows[0]!;
      await tx
        .insert(promoStickerLedger)
        .values({
          id: genObjectId(),
          campaignId: campaign.id,
          phoneE164: ref.phoneE164,
          orderId,
          orderNumber: ref.orderNumber,
          customerName: ref.customerName,
          delta: -baseSum,
          reason: 'cancel',
          status: 'confirmed',
          note: ref.orderNumber
            ? `Stornierung Bestellung #${ref.orderNumber}`
            : 'Stornierung Bestellung',
        })
        .onConflictDoNothing();
    }
  });
}

export async function getParticipantBalance(
  campaignId: string,
  phoneE164: string,
  stickersPerTicket = 15
): Promise<{
  confirmedStickers: number;
  pendingStickers: number;
  tickets: number;
  stickersInCurrentCard: number;
  stickersNeededForNextTicket: number;
}> {
  const rows = await db
    .select({
      status: promoStickerLedger.status,
      sum: sql<number>`coalesce(sum(${promoStickerLedger.delta}), 0)::int`,
    })
    .from(promoStickerLedger)
    .where(
      and(
        eq(promoStickerLedger.campaignId, campaignId),
        eq(promoStickerLedger.phoneE164, phoneE164),
        inArray(promoStickerLedger.status, ['confirmed', 'pending'])
      )
    )
    .groupBy(promoStickerLedger.status);

  let confirmed = 0;
  let pending = 0;
  for (const r of rows) {
    if (r.status === 'confirmed') confirmed = Math.max(0, Number(r.sum) || 0);
    if (r.status === 'pending') pending = Math.max(0, Number(r.sum) || 0);
  }

  const per = Math.max(1, Math.floor(stickersPerTicket));
  const tickets = computeTicketsCount(confirmed, per);
  const stickersInCurrentCard = confirmed % per;
  const stickersNeededForNextTicket = per - stickersInCurrentCard;

  return {
    confirmedStickers: confirmed,
    pendingStickers: pending,
    tickets,
    stickersInCurrentCard,
    stickersNeededForNextTicket,
  };
}

export interface PublicCampaignProgress {
  campaign: {
    slug: string;
    title: string;
    isActive: boolean;
    showInModal: boolean;
    startsAt: string;
    collectEndsAt: string;
    completionCutoffAt: string;
    drawAt: string;
    ps5UnlockTickets: number;
    prizeTitle: string;
    fallbackVoucherCount: number;
    fallbackVoucherAmountEur: number;
    eurPerSticker: number;
    minOrderEur: number;
    stickersPerTicket: number;
    firstOrderBonus: number;
    consolationMinStickers: number;
    consolationDiscountPct: number;
    instagramHandle: string;
    popupImageUrl: string;
    popupImageIsSymbolbild: boolean;
  };
  totalConfirmedTickets: number;
  ticketsRemainingForPs5: number;
  ps5Unlocked: boolean;
  /** Видна ли акция сейчас на витрине (включена в админке И наступила дата старта / есть розыгрыш). */
  isVisibleOnStorefront: boolean;
  /** Начисляются ли прямо сейчас стикеры за новые заказы (включена И внутри окна startsAt..collectEndsAt). */
  isAcceptingOrdersNow: boolean;
  activeDraw: {
    executedAt: string;
    totalTickets: number;
    winnerTicketNo: number;
    winnerPublicLabel: string;
    prizeType: string;
    randomSource: string;
  } | null;
}

/** Публичное состояние акции и общей шкалы «PS5 freischalten» (без ПДн участников). */
export async function getPublicCampaignProgress(): Promise<PublicCampaignProgress> {
  const now = Date.now();
  if (publicProgressCache && publicProgressCache.expiresAt > now) {
    return publicProgressCache.value;
  }

  try {
    const campaign = await getOrCreatePs5Campaign();
    const excluded = await getExcludedStaffPhoneSet(campaign);

    const participantRows = await db
      .select({
        phoneE164: promoStickerLedger.phoneE164,
        confirmed: sql<number>`coalesce(sum(${promoStickerLedger.delta}), 0)::int`,
      })
      .from(promoStickerLedger)
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.status, 'confirmed')
        )
      )
      .groupBy(promoStickerLedger.phoneE164);

    let totalConfirmedTickets = 0;
    if (participantRows.length > 0) {
      const registeredCustomerPhones = await db
        .select({ phoneNumber: users.phoneNumber })
        .from(users)
        .where(eq(users.role, 'customer'));

      const registeredSet = new Set<string>();
      for (const u of registeredCustomerPhones) {
        const norm = normalizePromoPhoneE164(u.phoneNumber);
        if (norm) registeredSet.add(norm);
      }

      for (const r of participantRows) {
        if (excluded.has(r.phoneE164) || !registeredSet.has(r.phoneE164)) continue;
        totalConfirmedTickets += computeTicketsCount(
          Math.max(0, Number(r.confirmed) || 0),
          campaign.stickersPerTicket
        );
      }
    }

    const draws = await db
      .select()
      .from(promoDraws)
      .where(and(eq(promoDraws.campaignId, campaign.id), eq(promoDraws.status, 'done')))
      .orderBy(desc(promoDraws.executedAt))
      .limit(1);

    const draw = draws[0] || null;
    const ticketsRemainingForPs5 = Math.max(
      0,
      campaign.ps5UnlockTickets - totalConfirmedTickets
    );
    const nowMs = Date.now();
    const notEnded = nowMs <= campaign.collectEndsAt.getTime();
    // Владелец включает акцию вручную из админки: пока isActive = true, она сразу видна на витрине.
    const isAcceptingOrdersNow = campaign.isActive && notEnded;
    const isVisibleOnStorefront = campaign.isActive;

    const payload: PublicCampaignProgress = {
      campaign: {
        slug: campaign.slug,
        title: campaign.title,
        isActive: campaign.isActive,
        showInModal: campaign.showInModal,
        startsAt: campaign.startsAt.toISOString(),
        collectEndsAt: campaign.collectEndsAt.toISOString(),
        completionCutoffAt: campaign.completionCutoffAt.toISOString(),
        drawAt: campaign.drawAt.toISOString(),
        ps5UnlockTickets: campaign.ps5UnlockTickets,
        prizeTitle: campaign.prizeTitle,
        fallbackVoucherCount: campaign.fallbackVoucherCount,
        fallbackVoucherAmountEur: campaign.fallbackVoucherAmountEur,
        eurPerSticker: campaign.eurPerSticker,
        minOrderEur: campaign.minOrderEur,
        stickersPerTicket: campaign.stickersPerTicket,
        firstOrderBonus: campaign.firstOrderBonus,
        consolationMinStickers: campaign.consolationMinStickers,
        consolationDiscountPct: campaign.consolationDiscountPct,
        instagramHandle: campaign.instagramHandle,
        popupImageUrl: campaign.popupImageUrl,
        popupImageIsSymbolbild: campaign.popupImageIsSymbolbild,
      },
      totalConfirmedTickets,
      ticketsRemainingForPs5,
      ps5Unlocked: totalConfirmedTickets >= campaign.ps5UnlockTickets,
      isVisibleOnStorefront,
      isAcceptingOrdersNow,
      activeDraw: draw
        ? {
            executedAt: new Date(draw.executedAt).toISOString(),
            totalTickets: draw.totalTickets,
            winnerTicketNo: draw.winnerTicketNo,
            winnerPublicLabel:
              draw.publishNameConsent && draw.winnerDisplayName
                ? `Los #${draw.winnerTicketNo} (${draw.winnerDisplayName})`
                : `Los #${draw.winnerTicketNo}`,
            prizeType: draw.prizeType,
            randomSource: draw.randomSource,
          }
        : null,
    };
    publicProgressCache = { expiresAt: Date.now() + 5_000, value: payload };
    return payload;
  } catch (error) {
    console.error('[ps5-promo] fallback public progress (DB unavailable):', error);
    const def = getDefaultPs5CampaignConfig();
    return {
      campaign: {
        slug: def.slug,
        title: def.title,
        isActive: def.isActive,
        showInModal: def.showInModal,
        startsAt: def.startsAt.toISOString(),
        collectEndsAt: def.collectEndsAt.toISOString(),
        completionCutoffAt: def.completionCutoffAt.toISOString(),
        drawAt: def.drawAt.toISOString(),
        ps5UnlockTickets: def.ps5UnlockTickets,
        prizeTitle: def.prizeTitle,
        fallbackVoucherCount: def.fallbackVoucherCount,
        fallbackVoucherAmountEur: def.fallbackVoucherAmountEur,
        eurPerSticker: def.eurPerSticker,
        minOrderEur: def.minOrderEur,
        stickersPerTicket: def.stickersPerTicket,
        firstOrderBonus: def.firstOrderBonus,
        consolationMinStickers: def.consolationMinStickers,
        consolationDiscountPct: def.consolationDiscountPct,
        instagramHandle: def.instagramHandle,
        popupImageUrl: def.popupImageUrl,
        popupImageIsSymbolbild: def.popupImageIsSymbolbild,
      },
      totalConfirmedTickets: 0,
      ticketsRemainingForPs5: def.ps5UnlockTickets,
      ps5Unlocked: false,
      isVisibleOnStorefront: false,
      isAcceptingOrdersNow: false,
      activeDraw: null,
    };
  }
}

/**
 * Проверка владения номером телефона для гостя без аккаунта:
 * гость обязан знать номер телефона И номер любого своего заказа (orderNumber).
 */
export async function verifyGuestOrderOwnership(
  rawPhone: string,
  rawOrderNumber: string
): Promise<{ ok: boolean; phoneE164?: string }> {
  const phoneE164 = normalizePromoPhoneE164(rawPhone);
  const cleanOrderNo = String(rawOrderNumber || '')
    .trim()
    .replace(/^#/, '');
  if (!phoneE164 || !cleanOrderNo) return { ok: false };

  const found = await db
    .select({ phoneNumber: orders.phoneNumber })
    .from(orders)
    .where(sql`lower(${orders.orderNumber}) = lower(${cleanOrderNo})`)
    .limit(5);

  const matched = found.some((o) => normalizePromoPhoneE164(o.phoneNumber) === phoneE164);
  if (!matched) return { ok: false };
  return { ok: true, phoneE164 };
}

export interface ParticipantCardView {
  phoneMasked: string;
  confirmedStickers: number;
  pendingStickers: number;
  tickets: number;
  stickersPerTicket: number;
  stickersInCurrentCard: number;
  stickersNeededForNextTicket: number;
  consolationEligible: boolean;
  personalCoupons: Array<{
    code: string;
    kind: string;
    discountType: string;
    discountValue: number;
    minOrderAmount: number | null;
    validFrom: string;
    validTo: string;
    used: boolean;
  }>;
  history?: Array<{
    id: string;
    createdAt: string;
    delta: number;
    reason: string;
    status: string;
    orderNumber: string | null;
  }>;
}

/**
 * Получить карточку участника.
 *  - includeHistory = false (для гостевой проверки на /aktion-ps5): строго без ФИО, адресов и списка заказов.
 *  - includeHistory = true (для авторизованного клиента в Mein Konto): добавляет историю начислений.
 */
export async function getParticipantCardView(
  phoneE164: string,
  options: { includeHistory?: boolean } = {}
): Promise<ParticipantCardView> {
  const campaign = await getOrCreatePs5Campaign();
  const bal = await getParticipantBalance(campaign.id, phoneE164, campaign.stickersPerTicket);

  const bindings = await db
    .select({
      code: promoCouponBindings.couponCode,
      kind: promoCouponBindings.kind,
      discountType: coupons.discountType,
      discountValue: coupons.discountValue,
      minOrderAmount: coupons.minOrderAmount,
      validFrom: coupons.validFrom,
      validTo: coupons.validTo,
      usageCount: coupons.usageCount,
      usageLimit: coupons.usageLimit,
      active: coupons.active,
    })
    .from(promoCouponBindings)
    .innerJoin(coupons, eq(coupons.code, promoCouponBindings.couponCode))
    .where(
      and(
        eq(promoCouponBindings.campaignId, campaign.id),
        eq(promoCouponBindings.phoneE164, phoneE164)
      )
    );

  const personalCoupons = bindings
    .filter((b) => b.active)
    .map((b) => ({
      code: b.code,
      kind: b.kind,
      discountType: b.discountType,
      discountValue: b.discountValue,
      minOrderAmount: b.minOrderAmount,
      validFrom: new Date(b.validFrom).toISOString(),
      validTo: new Date(b.validTo).toISOString(),
      used: b.usageLimit != null ? b.usageCount >= b.usageLimit : false,
    }));

  let history: ParticipantCardView['history'] = undefined;
  if (options.includeHistory) {
    const ledgerRows = await db
      .select()
      .from(promoStickerLedger)
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.phoneE164, phoneE164),
          ne(promoStickerLedger.status, 'void')
        )
      )
      .orderBy(desc(promoStickerLedger.createdAt))
      .limit(50);

    history = ledgerRows.map((r) => ({
      id: r.id,
      createdAt: new Date(r.createdAt).toISOString(),
      delta: r.delta,
      reason: r.reason,
      status: r.status,
      orderNumber: r.orderNumber,
    }));
  }

  return {
    phoneMasked: maskPhoneE164(phoneE164),
    confirmedStickers: bal.confirmedStickers,
    pendingStickers: bal.pendingStickers,
    tickets: bal.tickets,
    stickersPerTicket: campaign.stickersPerTicket,
    stickersInCurrentCard: bal.stickersInCurrentCard,
    stickersNeededForNextTicket: bal.stickersNeededForNextTicket,
    consolationEligible: bal.confirmedStickers >= campaign.consolationMinStickers,
    personalCoupons,
    history,
  };
}

/** Наклейки по конкретному заказу (для страницы подтверждения и /track). */
export async function getOrderStickerInfo(orderIdOrNumber: {
  orderId?: string;
  orderNumber?: string;
}): Promise<{ stickers: number; status: 'pending' | 'confirmed' | null } | null> {
  try {
    const campaign = await getOrCreatePs5Campaign();
    const cond = orderIdOrNumber.orderId
      ? eq(promoStickerLedger.orderId, orderIdOrNumber.orderId)
      : orderIdOrNumber.orderNumber
        ? eq(promoStickerLedger.orderNumber, orderIdOrNumber.orderNumber)
        : null;
    if (!cond) return null;

    const rows = await db
      .select()
      .from(promoStickerLedger)
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          cond,
          ne(promoStickerLedger.status, 'void')
        )
      );

    if (rows.length === 0) return null;
    const confirmedSum = rows
      .filter((r) => r.status === 'confirmed')
      .reduce((s, r) => s + r.delta, 0);
    const pendingSum = rows
      .filter((r) => r.status === 'pending')
      .reduce((s, r) => s + r.delta, 0);

    if (confirmedSum > 0) return { stickers: confirmedSum, status: 'confirmed' };
    if (pendingSum > 0) return { stickers: pendingSum, status: 'pending' };
    return null;
  } catch {
    return null;
  }
}

/**
 * Проверка телефонной привязки персонального купона акции PS5 (25 € или -10 %).
 * Если купон НЕ является персональным купоном акции — возвращает { allowed: true }.
 */
export async function validatePromoCouponPhoneBinding(
  couponCode: string,
  rawOrderPhone?: string | null
): Promise<{ allowed: boolean; errorDe?: string }> {
  try {
    await ensurePs5PromoTables();
    const cleanCode = String(couponCode || '')
      .trim()
      .toUpperCase();
    if (!cleanCode) return { allowed: true };

    const rows = await db
      .select()
      .from(promoCouponBindings)
      .where(eq(promoCouponBindings.couponCode, cleanCode))
      .limit(1);

    if (!rows[0]) return { allowed: true };

    // На шаге корзины телефон может быть ещё не введён — окончательная проверка на POST /api/orders
    if (!rawOrderPhone) return { allowed: true };

    const norm = normalizePromoPhoneE164(rawOrderPhone);
    if (!norm || norm !== rows[0].phoneE164) {
      return {
        allowed: false,
        errorDe:
          'Dieser persönliche Aktionsgutschein ist an eine andere Telefonnummer gebunden.',
      };
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

// =====================================================================
// Админские методы (/admin/ps5-aktion)
// =====================================================================

export async function updatePs5CampaignSettings(
  patch: Partial<{
    title: string;
    isActive: boolean;
    showInModal: boolean;
    startsAt: string | Date;
    collectEndsAt: string | Date;
    completionCutoffAt: string | Date;
    drawAt: string | Date;
    ps5UnlockTickets: number;
    prizeTitle: string;
    fallbackVoucherCount: number;
    fallbackVoucherAmountEur: number;
    fallbackValidFrom: string | Date;
    fallbackValidTo: string | Date;
    eurPerSticker: number;
    minOrderEur: number;
    stickersPerTicket: number;
    firstOrderBonus: number;
    consolationMinStickers: number;
    consolationDiscountPct: number;
    consolationValidFrom: string | Date;
    consolationValidTo: string | Date;
    instagramHandle: string;
    popupImageUrl: string;
    popupImageIsSymbolbild: boolean;
    /** Если true — включает акцию и сдвигает startsAt на текущий момент (если startsAt был в будущем). */
    launchNow?: boolean;
  }>
): Promise<Ps5CampaignConfig> {
  const current = await getOrCreatePs5Campaign();
  const updateData: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  // Проверяем, были ли уже реально выданы стикеры за заказы в этой кампании
  const existingOrderStickers = await db
    .select({ id: promoStickerLedger.id })
    .from(promoStickerLedger)
    .where(
      and(
        eq(promoStickerLedger.campaignId, current.id),
        ne(promoStickerLedger.status, 'void'),
        inArray(promoStickerLedger.reason, ['order', 'first_order_bonus'])
      )
    )
    .limit(1);
  const hasIssuedOrderStickers = existingOrderStickers.length > 0;

  if (patch.title !== undefined) updateData.title = String(patch.title).trim();
  if (patch.isActive !== undefined) {
    const nextActive = Boolean(patch.isActive);
    updateData.isActive = nextActive;
    // Если акцию включают вручную (не авто-старт по расписанию), фиксируем точный момент включения:
    // - всегда, если дата старта была в будущем;
    // - а также если акция была выключена и ещё ни один заказ не получал стикеры (напр. после тестового включения попапа).
    if (nextActive && patch.startsAt === undefined && patch.launchNow !== false) {
      const now = new Date();
      if (!current.isActive && !hasIssuedOrderStickers) {
        updateData.startsAt = now;
      } else if (current.startsAt.getTime() > now.getTime()) {
        updateData.startsAt = now;
      }
    }
  }
  if (patch.launchNow) {
    updateData.isActive = true;
    const now = new Date();
    if ((!current.isActive && !hasIssuedOrderStickers) || current.startsAt.getTime() > now.getTime()) {
      updateData.startsAt = now;
    }
  }
  if (patch.showInModal !== undefined) updateData.showInModal = Boolean(patch.showInModal);
  if (patch.startsAt !== undefined) updateData.startsAt = new Date(patch.startsAt);
  if (patch.collectEndsAt !== undefined) updateData.collectEndsAt = new Date(patch.collectEndsAt);
  if (patch.completionCutoffAt !== undefined)
    updateData.completionCutoffAt = new Date(patch.completionCutoffAt);
  if (patch.drawAt !== undefined) updateData.drawAt = new Date(patch.drawAt);
  if (patch.ps5UnlockTickets !== undefined)
    updateData.ps5UnlockTickets = Math.max(1, Math.floor(Number(patch.ps5UnlockTickets) || 15));
  if (patch.prizeTitle !== undefined) updateData.prizeTitle = String(patch.prizeTitle).trim();
  if (patch.fallbackVoucherCount !== undefined)
    updateData.fallbackVoucherCount = Math.max(
      1,
      Math.floor(Number(patch.fallbackVoucherCount) || 4)
    );
  if (patch.fallbackVoucherAmountEur !== undefined)
    updateData.fallbackVoucherAmountEur = Math.max(
      1,
      Number(patch.fallbackVoucherAmountEur) || 25
    );
  if (patch.fallbackValidFrom !== undefined)
    updateData.fallbackValidFrom = new Date(patch.fallbackValidFrom);
  if (patch.fallbackValidTo !== undefined)
    updateData.fallbackValidTo = new Date(patch.fallbackValidTo);
  if (patch.eurPerSticker !== undefined)
    updateData.eurPerSticker = Math.max(1, Number(patch.eurPerSticker) || 30);
  if (patch.minOrderEur !== undefined)
    updateData.minOrderEur = Math.max(1, Number(patch.minOrderEur) || 30);
  if (patch.stickersPerTicket !== undefined)
    updateData.stickersPerTicket = Math.max(
      1,
      Math.floor(Number(patch.stickersPerTicket) || 15)
    );
  if (patch.firstOrderBonus !== undefined)
    updateData.firstOrderBonus = Math.max(0, Math.floor(Number(patch.firstOrderBonus) || 0));
  if (patch.consolationMinStickers !== undefined)
    updateData.consolationMinStickers = Math.max(
      1,
      Math.floor(Number(patch.consolationMinStickers) || 3)
    );
  if (patch.consolationDiscountPct !== undefined)
    updateData.consolationDiscountPct = Math.max(
      1,
      Math.min(100, Number(patch.consolationDiscountPct) || 10)
    );
  if (patch.consolationValidFrom !== undefined)
    updateData.consolationValidFrom = new Date(patch.consolationValidFrom);
  if (patch.consolationValidTo !== undefined)
    updateData.consolationValidTo = new Date(patch.consolationValidTo);
  if (patch.instagramHandle !== undefined)
    updateData.instagramHandle = String(patch.instagramHandle).trim();
  if (patch.popupImageUrl !== undefined)
    updateData.popupImageUrl =
      String(patch.popupImageUrl).trim() || '/images/ps5-aktion-hero.jpg';
  if (patch.popupImageIsSymbolbild !== undefined)
    updateData.popupImageIsSymbolbild = Boolean(patch.popupImageIsSymbolbild);

  await db.update(promoCampaigns).set(updateData).where(eq(promoCampaigns.id, current.id));
  invalidatePublicProgressCache();
  return getOrCreatePs5Campaign();
}

export interface AdminParticipantSummary {
  userId: string | null;
  isRegistered: boolean;
  email: string | null;
  registeredAt: string | null;
  phoneE164: string;
  phoneMasked: string;
  rawPhone: string;
  customerName: string;
  /** Все заказы клиента на сайте за всё время (справочно, до/вне акции) */
  totalSiteOrdersCount: number;
  /** Общая сумма завершённых заказов клиента на сайте за всё время (€) */
  totalSiteSpentEur: number;
  /** Баланс бонусных баллов Treueprogramm (справочно) */
  loyaltyPoints: number;
  /** Подтверждённые стикеры акции PS5 (с момента включения акции) */
  confirmedStickers: number;
  /** Ожидаемые стикеры по заказам в доставке */
  pendingStickers: number;
  /** Заработанные лотерейные билеты (floor(confirmed / 15)) */
  tickets: number;
  /** Подтверждённых заказов, выполнивших условия акции PS5 (≥ 30 € чистыми) */
  ordersCount: number;
  /** Чистая сумма товаров в подтверждённых заказах по условиям акции PS5 (€) */
  eligibleRevenueEur: number;
  /** Заказов по условиям акции PS5, находящихся сейчас в доставке (pending) */
  pendingOrdersCount: number;
  /** Чистая сумма товаров по заказам акции PS5 в доставке (€) */
  pendingEligibleRevenueEur: number;
  /** Всего заказов, выполнивших условия акции (подтверждённые + в доставке) */
  qualifyingPromoOrdersTotal: number;
  /** Общая чистая сумма товаров по условиям акции (подтверждённые + в доставке, €) */
  qualifyingPromoRevenueTotalEur: number;
  /** Все заказы этого зарег. пользователя на сайте за период активной акции (включая < 30 €) */
  promoWindowSiteOrdersCount: number;
  /** Сумма всех заказов этого зарег. пользователя на сайте за период активной акции (€) */
  promoWindowSiteSpentEur: number;
  /** Заказы за время активной акции, которые НЕ прошли по условиям (< 30 € чистыми) */
  promoNonQualifyingOrdersCount: number;
  /** Выданные персональные купоны акции PS5 */
  issuedCouponsCount: number;
  isExcludedStaff: boolean;
  lastActivityAt: string;
}

export async function getAdminParticipantsAndStats(): Promise<{
  campaign: Ps5CampaignConfig;
  participants: AdminParticipantSummary[];
  ticketPool: TicketPoolEntry[];
  draws: PromoDrawRow[];
  stats: {
    hasPromoStarted: boolean;
    totalRegisteredUsers: number;
    /** Зарег. пользователи, сделавшие покупки ПО УСЛОВИЯМ АКЦИИ (с момента включения) */
    totalParticipants: number;
    /** Из них с уже доставленными/подтверждёнными заказами по условиям */
    confirmedQualifyingUsers: number;
    /** Зарег. пользователи, делавшие любые заказы на сайте во время акции (включая < 30 €) */
    registeredOrderedDuringPromo: number;
    /** Зарег. пользователи, заказывавшие во время акции ТОЛЬКО ниже порога (< 30 €, 0 стикеров) */
    registeredBelowThresholdOnly: number;
    participantsWithTicket: number;
    participantsConsolationEligible: number;
    totalConfirmedStickers: number;
    totalPendingStickers: number;
    totalConfirmedTickets: number;
    ps5UnlockTickets: number;
    ps5Unlocked: boolean;
    projectedTicketsAtEnd: number;
    promoOrdersCount: number;
    promoPendingOrdersCount: number;
    promoEligibleRevenueEur: number;
    promoPendingEligibleRevenueEur: number;
    promoAvgCheckEur: number;
    baselineAvgCheckEur: number;
    baselineOrdersPerDay: number;
    promoOrdersPerDay: number;
  };
}> {
  const campaign = await getOrCreatePs5Campaign();
  const excludedSet = await getExcludedStaffPhoneSet(campaign);
  const nowMs = Date.now();

  // 1. Все зарегистрированные пользователи сайта (users), их баллы (loyalty_programs),
  //    история заказов (orders), журнал стикеров PS5 и выданные купоны.
  const [registeredUsers, loyaltyRows, siteOrdersAgg, ledgerRows, couponBindingRows] =
    await Promise.all([
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          phoneNumber: users.phoneNumber,
          role: users.role,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt)),
      db
        .select({
          user: loyaltyPrograms.user,
          balance: loyaltyPrograms.balance,
        })
        .from(loyaltyPrograms),
      db
        .select({
          userId: orders.user,
          phoneNumber: orders.phoneNumber,
          status: orders.status,
          cnt: sql<number>`count(*)::int`,
          spent: sql<number>`coalesce(sum(case when ${orders.status} = 'completed' then ${orders.total} else 0 end), 0)`,
        })
        .from(orders)
        .where(and(ne(orders.status, PENDING_PAYMENT_STATUS), ownRevenueSqlFor(orders.source)))
        .groupBy(orders.user, orders.phoneNumber, orders.status),
      db
        .select()
        .from(promoStickerLedger)
        .where(
          and(
            eq(promoStickerLedger.campaignId, campaign.id),
            ne(promoStickerLedger.status, 'void')
          )
        )
        .orderBy(desc(promoStickerLedger.createdAt)),
      db
        .select({
          phoneE164: promoCouponBindings.phoneE164,
          cnt: sql<number>`count(*)::int`,
        })
        .from(promoCouponBindings)
        .where(eq(promoCouponBindings.campaignId, campaign.id))
        .groupBy(promoCouponBindings.phoneE164),
    ]);

  // Акция считается запущенной только если она сейчас активна (и время старта наступило)
  // ИЛИ если в журнале уже есть реальные начисления стикеров за заказы клиентов (не сотрудников).
  const hasRealCustomerOrderStickers = ledgerRows.some(
    (r) =>
      (r.reason === 'order' || r.reason === 'first_order_bonus') &&
      !excludedSet.has(r.phoneE164)
  );
  const hasPromoStarted =
    Boolean(campaign.isActive && nowMs >= campaign.startsAt.getTime()) ||
    hasRealCustomerOrderStickers;

  // Если акция уже запущена — загружаем заказы на сайте строго с момента включения (campaign.startsAt),
  // чтобы видеть кто из зарегистрированных покупал во время акции (в т.ч. заказы < 30 €).
  const promoWindowRawOrders = hasPromoStarted
    ? await db
        .select({
          id: orders.id,
          userId: orders.user,
          phoneNumber: orders.phoneNumber,
          status: orders.status,
          total: orders.total,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(
          and(
            ne(orders.status, PENDING_PAYMENT_STATUS),
            ne(orders.status, 'cancelled'),
            ownRevenueSqlFor(orders.source),
            sql`${orders.createdAt} >= ${campaign.startsAt.toISOString()} AND ${orders.createdAt} <= ${campaign.collectEndsAt.toISOString()}`
          )
        )
    : [];

  const loyaltyByUserId = new Map<string, number>();
  for (const l of loyaltyRows) {
    loyaltyByUserId.set(l.user, Math.round((Number(l.balance) || 0) * 100) / 100);
  }

  const couponsByPhone = new Map<string, number>();
  for (const cb of couponBindingRows) {
    couponsByPhone.set(cb.phoneE164, Number(cb.cnt) || 0);
  }

  // Индекс зарегистрированных юзеров по id и по нормализованному телефону для точной привязки заказов периода акции
  const regUserById = new Map<
    string,
    { id: string; normPhone: string; createdAtMs: number }
  >();
  const regUserByPhone = new Map<
    string,
    { id: string; normPhone: string; createdAtMs: number }
  >();
  for (const u of registeredUsers) {
    const normPhone = normalizePromoPhoneE164(u.phoneNumber) || `user:${u.id}`;
    const createdAtMs = u.createdAt ? new Date(u.createdAt).getTime() : 0;
    const rec = { id: u.id, normPhone, createdAtMs };
    regUserById.set(u.id, rec);
    if (normPhone.startsWith('+') && !regUserByPhone.has(normPhone)) {
      regUserByPhone.set(normPhone, rec);
    }
  }

  const promoWindowByUserId = new Map<string, { count: number; spentCents: number }>();
  for (const ord of promoWindowRawOrders) {
    const ordMs = ord.createdAt ? new Date(ord.createdAt).getTime() : nowMs;
    let matchedUser = ord.userId ? regUserById.get(ord.userId) : undefined;
    if (!matchedUser) {
      const ordPhone = normalizePromoPhoneE164(ord.phoneNumber);
      const candidate = ordPhone ? regUserByPhone.get(ordPhone) : undefined;
      if (candidate && candidate.createdAtMs <= ordMs + 60_000) {
        matchedUser = candidate;
      }
    }
    if (matchedUser) {
      const cur = promoWindowByUserId.get(matchedUser.id) || { count: 0, spentCents: 0 };
      cur.count += 1;
      cur.spentCents += Math.round((Number(ord.total) || 0) * 100);
      promoWindowByUserId.set(matchedUser.id, cur);
    }
  }

  // Агрегация всех заказов сайта за всё время по userId и по нормализованному телефону E.164 (справочно)
  const ordersByUserId = new Map<string, { count: number; spentCents: number }>();
  const ordersByPhoneE164 = new Map<string, { count: number; spentCents: number }>();
  for (const row of siteOrdersAgg) {
    const cnt = Number(row.cnt) || 0;
    const spentCents = Math.round((Number(row.spent) || 0) * 100);
    if (row.userId) {
      const cur = ordersByUserId.get(row.userId) || { count: 0, spentCents: 0 };
      cur.count += cnt;
      cur.spentCents += spentCents;
      ordersByUserId.set(row.userId, cur);
    }
    const norm = normalizePromoPhoneE164(row.phoneNumber);
    if (norm) {
      const cur = ordersByPhoneE164.get(norm) || { count: 0, spentCents: 0 };
      cur.count += cnt;
      cur.spentCents += spentCents;
      ordersByPhoneE164.set(norm, cur);
    }
  }

  // Агрегация журнала стикеров PS5 по E.164 (подтверждённые и в доставке отдельно)
  const ledgerByPhone = new Map<
    string,
    {
      customerName: string;
      confirmed: number;
      pending: number;
      confirmedOrderIds: Set<string>;
      confirmedRevenueCents: number;
      pendingOrderIds: Set<string>;
      pendingRevenueCents: number;
      lastAt: Date;
    }
  >();

  for (const r of ledgerRows) {
    let entry = ledgerByPhone.get(r.phoneE164);
    if (!entry) {
      entry = {
        customerName: r.customerName || '',
        confirmed: 0,
        pending: 0,
        confirmedOrderIds: new Set<string>(),
        confirmedRevenueCents: 0,
        pendingOrderIds: new Set<string>(),
        pendingRevenueCents: 0,
        lastAt: new Date(r.createdAt),
      };
      ledgerByPhone.set(r.phoneE164, entry);
    }
    if (!entry.customerName && r.customerName) {
      entry.customerName = r.customerName;
    }
    if (new Date(r.createdAt) > entry.lastAt) {
      entry.lastAt = new Date(r.createdAt);
    }
    if (r.status === 'confirmed') {
      entry.confirmed += r.delta;
      if (r.reason === 'order' && r.orderId) {
        entry.confirmedOrderIds.add(r.orderId);
        entry.confirmedRevenueCents += Math.round((Number(r.eligibleAmountEur) || 0) * 100);
      }
      if (r.reason === 'cancel' && r.orderId) {
        entry.confirmedOrderIds.delete(r.orderId);
      }
    } else if (r.status === 'pending') {
      entry.pending += r.delta;
      if (r.reason === 'order' && r.orderId) {
        entry.pendingOrderIds.add(r.orderId);
        entry.pendingRevenueCents += Math.round((Number(r.eligibleAmountEur) || 0) * 100);
      }
    }
  }

  const participants: AdminParticipantSummary[] = [];
  const seenPhones = new Set<string>();
  let totalRegisteredCustomerUsers = 0;

  for (const u of registeredUsers) {
    const isStaffRole = u.role === 'admin' || u.role === 'staff';
    if (!isStaffRole) totalRegisteredCustomerUsers += 1;

    const normPhone = normalizePromoPhoneE164(u.phoneNumber) || `user:${u.id}`;
    seenPhones.add(normPhone);

    const ledger = ledgerByPhone.get(normPhone);
    const byUid = ordersByUserId.get(u.id);
    const byPh = ordersByPhoneE164.get(normPhone);
    const totalSiteOrdersCount = Math.max(byUid?.count ?? 0, byPh?.count ?? 0);
    const totalSiteSpentEur =
      Math.round(Math.max(byUid?.spentCents ?? 0, byPh?.spentCents ?? 0)) / 100;

    const confirmedStickers = Math.max(0, ledger?.confirmed ?? 0);
    const pendingStickers = Math.max(0, ledger?.pending ?? 0);
    const isExcludedStaff = isStaffRole || excludedSet.has(normPhone);
    const tickets = isExcludedStaff
      ? 0
      : computeTicketsCount(confirmedStickers, campaign.stickersPerTicket);

    const ordersCount = ledger?.confirmedOrderIds.size ?? 0;
    const eligibleRevenueEur = Math.round(ledger?.confirmedRevenueCents ?? 0) / 100;
    const pendingOrdersCount = ledger?.pendingOrderIds.size ?? 0;
    const pendingEligibleRevenueEur = Math.round(ledger?.pendingRevenueCents ?? 0) / 100;
    const qualifyingPromoOrdersTotal = ordersCount + pendingOrdersCount;
    const qualifyingPromoRevenueTotalEur =
      Math.round((eligibleRevenueEur + pendingEligibleRevenueEur) * 100) / 100;

    const promoWin = promoWindowByUserId.get(u.id);
    const promoWindowSiteOrdersCount = Math.max(
      qualifyingPromoOrdersTotal,
      promoWin?.count ?? 0
    );
    const promoWindowSiteSpentEur = Math.max(
      qualifyingPromoRevenueTotalEur,
      Math.round(promoWin?.spentCents ?? 0) / 100
    );
    const promoNonQualifyingOrdersCount = Math.max(
      0,
      promoWindowSiteOrdersCount - qualifyingPromoOrdersTotal
    );

    participants.push({
      userId: u.id,
      isRegistered: true,
      email: u.email || null,
      registeredAt: u.createdAt ? new Date(u.createdAt).toISOString() : null,
      phoneE164: normPhone,
      phoneMasked: normPhone.startsWith('+') ? maskPhoneE164(normPhone) : u.phoneNumber || '—',
      rawPhone: u.phoneNumber || '—',
      customerName: u.name || ledger?.customerName || '—',
      totalSiteOrdersCount,
      totalSiteSpentEur,
      loyaltyPoints: loyaltyByUserId.get(u.id) ?? 0,
      confirmedStickers,
      pendingStickers,
      tickets,
      ordersCount,
      eligibleRevenueEur,
      pendingOrdersCount,
      pendingEligibleRevenueEur,
      qualifyingPromoOrdersTotal,
      qualifyingPromoRevenueTotalEur,
      promoWindowSiteOrdersCount,
      promoWindowSiteSpentEur,
      promoNonQualifyingOrdersCount,
      issuedCouponsCount: couponsByPhone.get(normPhone) ?? 0,
      isExcludedStaff,
      lastActivityAt: (ledger?.lastAt || u.createdAt || new Date()).toISOString(),
    });
  }

  // Если в журнале остались ручные записи по номерам без строки в users — показываем с пометкой "Не зарегистрирован" (без права на билет)
  Array.from(ledgerByPhone.entries()).forEach(([phoneE164, v]) => {
    if (seenPhones.has(phoneE164)) return;
    const byPh = ordersByPhoneE164.get(phoneE164);
    const ordersCount = v.confirmedOrderIds.size;
    const eligibleRevenueEur = Math.round(v.confirmedRevenueCents) / 100;
    const pendingOrdersCount = v.pendingOrderIds.size;
    const pendingEligibleRevenueEur = Math.round(v.pendingRevenueCents) / 100;
    participants.push({
      userId: null,
      isRegistered: false,
      email: null,
      registeredAt: null,
      phoneE164,
      phoneMasked: maskPhoneE164(phoneE164),
      rawPhone: phoneE164,
      customerName: v.customerName || 'Гость (без аккаунта)',
      totalSiteOrdersCount: byPh?.count ?? 0,
      totalSiteSpentEur: Math.round(byPh?.spentCents ?? 0) / 100,
      loyaltyPoints: 0,
      confirmedStickers: Math.max(0, v.confirmed),
      pendingStickers: Math.max(0, v.pending),
      tickets: 0,
      ordersCount,
      eligibleRevenueEur,
      pendingOrdersCount,
      pendingEligibleRevenueEur,
      qualifyingPromoOrdersTotal: ordersCount + pendingOrdersCount,
      qualifyingPromoRevenueTotalEur:
        Math.round((eligibleRevenueEur + pendingEligibleRevenueEur) * 100) / 100,
      promoWindowSiteOrdersCount: ordersCount + pendingOrdersCount,
      promoWindowSiteSpentEur:
        Math.round((eligibleRevenueEur + pendingEligibleRevenueEur) * 100) / 100,
      promoNonQualifyingOrdersCount: 0,
      issuedCouponsCount: couponsByPhone.get(phoneE164) ?? 0,
      isExcludedStaff: excludedSet.has(phoneE164),
      lastActivityAt: v.lastAt.toISOString(),
    });
  });

  participants.sort(
    (a, b) =>
      b.tickets - a.tickets ||
      b.confirmedStickers - a.confirmedStickers ||
      b.pendingStickers - a.pendingStickers ||
      b.qualifyingPromoOrdersTotal - a.qualifyingPromoOrdersTotal ||
      b.promoWindowSiteOrdersCount - a.promoWindowSiteOrdersCount ||
      b.totalSiteOrdersCount - a.totalSiteOrdersCount ||
      new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime()
  );

  // В розыгрыш попадают СТРОГО только зарегистрированные пользователи без флага сотрудника
  const ticketPool = buildTicketPool(
    participants
      .filter((p) => p.isRegistered && !p.isExcludedStaff && p.phoneE164.startsWith('+'))
      .map((p) => ({
        phoneE164: p.phoneE164,
        confirmedStickers: p.confirmedStickers,
        customerName: p.customerName,
        isExcluded: p.isExcludedStaff,
      })),
    campaign.stickersPerTicket
  );

  const eligibleRegistered = participants.filter((p) => p.isRegistered && !p.isExcludedStaff);
  const activeWithStickers = eligibleRegistered.filter(
    (p) =>
      p.qualifyingPromoOrdersTotal > 0 || p.confirmedStickers > 0 || p.pendingStickers > 0
  );
  const confirmedQualifyingUsers = eligibleRegistered.filter(
    (p) => p.ordersCount > 0 || p.confirmedStickers > 0
  ).length;
  const registeredOrderedDuringPromo = eligibleRegistered.filter(
    (p) => p.promoWindowSiteOrdersCount > 0 || p.confirmedStickers > 0 || p.pendingStickers > 0
  ).length;
  const registeredBelowThresholdOnly = eligibleRegistered.filter(
    (p) =>
      p.promoWindowSiteOrdersCount > 0 &&
      p.qualifyingPromoOrdersTotal === 0 &&
      p.confirmedStickers === 0 &&
      p.pendingStickers === 0
  ).length;

  const totalConfirmedStickers = eligibleRegistered.reduce(
    (s, p) => s + p.confirmedStickers,
    0
  );
  const totalPendingStickers = eligibleRegistered.reduce((s, p) => s + p.pendingStickers, 0);
  const totalConfirmedTickets = ticketPool.length;
  const promoOrdersCount = eligibleRegistered.reduce((s, p) => s + p.ordersCount, 0);
  const promoPendingOrdersCount = eligibleRegistered.reduce(
    (s, p) => s + p.pendingOrdersCount,
    0
  );
  const promoEligibleRevenueEur =
    Math.round(eligibleRegistered.reduce((s, p) => s + p.eligibleRevenueEur * 100, 0)) / 100;
  const promoPendingEligibleRevenueEur =
    Math.round(
      eligibleRegistered.reduce((s, p) => s + p.pendingEligibleRevenueEur * 100, 0)
    ) / 100;

  // База сравнения: 21 день до старта акции
  const baselineStart = new Date(campaign.startsAt.getTime() - 21 * 24 * 3600 * 1000);
  const [baselineAgg, promoOrdersAgg, draws] = await Promise.all([
    db
      .select({
        cnt: sql<number>`count(*)::int`,
        avgTotal: sql<number>`coalesce(avg(${orders.total}), 0)`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.status, 'completed'),
          ownRevenueSqlFor(orders.source),
          sql`${orders.createdAt} >= ${baselineStart.toISOString()} AND ${orders.createdAt} < ${campaign.startsAt.toISOString()}`
        )
      ),
    hasPromoStarted
      ? db
          .select({
            cnt: sql<number>`count(*)::int`,
            avgTotal: sql<number>`coalesce(avg(${orders.total}), 0)`,
          })
          .from(orders)
          .where(
            and(
              eq(orders.status, 'completed'),
              ownRevenueSqlFor(orders.source),
              sql`${orders.createdAt} >= ${campaign.startsAt.toISOString()} AND ${orders.createdAt} <= ${campaign.collectEndsAt.toISOString()}`
            )
          )
      : Promise.resolve([{ cnt: 0, avgTotal: 0 }]),
    db
      .select()
      .from(promoDraws)
      .where(eq(promoDraws.campaignId, campaign.id))
      .orderBy(desc(promoDraws.executedAt)),
  ]);

  const totalDurationDays = Math.max(
    1,
    (campaign.collectEndsAt.getTime() - campaign.startsAt.getTime()) / (24 * 3600 * 1000)
  );
  const elapsedDays = Math.max(
    0.5,
    Math.min(
      totalDurationDays,
      (nowMs - campaign.startsAt.getTime()) / (24 * 3600 * 1000)
    )
  );
  const projectedTicketsAtEnd =
    !hasPromoStarted || nowMs < campaign.startsAt.getTime()
      ? 0
      : Math.round((totalConfirmedTickets / elapsedDays) * totalDurationDays);

  const baseCount = Number(baselineAgg[0]?.cnt) || 0;
  const promoAllCompletedCount = hasPromoStarted ? Number(promoOrdersAgg[0]?.cnt) || 0 : 0;

  return {
    campaign,
    participants,
    ticketPool,
    draws,
    stats: {
      hasPromoStarted,
      totalRegisteredUsers: totalRegisteredCustomerUsers,
      totalParticipants: activeWithStickers.length,
      confirmedQualifyingUsers,
      registeredOrderedDuringPromo,
      registeredBelowThresholdOnly,
      participantsWithTicket: eligibleRegistered.filter((p) => p.tickets >= 1).length,
      participantsConsolationEligible: eligibleRegistered.filter(
        (p) => p.confirmedStickers >= campaign.consolationMinStickers
      ).length,
      totalConfirmedStickers,
      totalPendingStickers,
      totalConfirmedTickets,
      ps5UnlockTickets: campaign.ps5UnlockTickets,
      ps5Unlocked: totalConfirmedTickets >= campaign.ps5UnlockTickets,
      projectedTicketsAtEnd,
      promoOrdersCount,
      promoPendingOrdersCount,
      promoEligibleRevenueEur,
      promoPendingEligibleRevenueEur,
      promoAvgCheckEur: hasPromoStarted
        ? Math.round((Number(promoOrdersAgg[0]?.avgTotal) || 0) * 100) / 100
        : 0,
      baselineAvgCheckEur: Math.round((Number(baselineAgg[0]?.avgTotal) || 0) * 100) / 100,
      baselineOrdersPerDay: Math.round((baseCount / 21) * 10) / 10,
      promoOrdersPerDay:
        !hasPromoStarted || nowMs < campaign.startsAt.getTime()
          ? 0
          : Math.round((promoAllCompletedCount / elapsedDays) * 10) / 10,
    },
  };
}

/** Ручная корректировка наклеек (+ / −) с обязательной причиной и автором. */
export async function adjustParticipantStickers(params: {
  rawPhone: string;
  delta: number;
  note: string;
  adminAuthor: string;
  customerName?: string;
}): Promise<void> {
  const phoneE164 = normalizePromoPhoneE164(params.rawPhone);
  if (!phoneE164) throw new Error('Некорректный номер телефона');
  const delta = Math.trunc(Number(params.delta));
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('Укажите ненулевое количество наклеек (+N или -N)');
  }
  const note = String(params.note || '').trim();
  if (note.length < 3) {
    throw new Error('Комментарий обязателен (минимум 3 символа)');
  }

  const campaign = await getOrCreatePs5Campaign();
  await db.insert(promoStickerLedger).values({
    id: genObjectId(),
    campaignId: campaign.id,
    phoneE164,
    delta,
    reason: 'manual',
    status: 'confirmed',
    customerName: params.customerName?.trim() || null,
    createdBy: params.adminAuthor,
    note,
  });
  invalidatePublicProgressCache();
}

/** Объединение двух номеров одного участника (перенос наклеек с sourcePhone на targetPhone). */
export async function mergeParticipantPhones(params: {
  sourcePhone: string;
  targetPhone: string;
  adminAuthor: string;
}): Promise<{ movedRows: number }> {
  const sourceE164 = normalizePromoPhoneE164(params.sourcePhone);
  const targetE164 = normalizePromoPhoneE164(params.targetPhone);
  if (!sourceE164 || !targetE164) throw new Error('Оба номера должны быть валидными');
  if (sourceE164 === targetE164) throw new Error('Номера совпадают после нормализации');

  const campaign = await getOrCreatePs5Campaign();

  return db.transaction(async (tx) => {
    // Проверяем, есть ли у target уже first_order_bonus, чтобы не нарушить unique index при переносе
    const targetBonus = await tx
      .select({ id: promoStickerLedger.id })
      .from(promoStickerLedger)
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.phoneE164, targetE164),
          eq(promoStickerLedger.reason, 'first_order_bonus'),
          ne(promoStickerLedger.status, 'void')
        )
      )
      .limit(1);

    if (targetBonus.length > 0) {
      // Два бонуса за первый заказ одному человеку не положено — void на втором номере
      await tx
        .update(promoStickerLedger)
        .set({
          status: 'void',
          note: `Склейка с ${targetE164}: повторный бонус новичка отменён (${params.adminAuthor})`,
        })
        .where(
          and(
            eq(promoStickerLedger.campaignId, campaign.id),
            eq(promoStickerLedger.phoneE164, sourceE164),
            eq(promoStickerLedger.reason, 'first_order_bonus'),
            ne(promoStickerLedger.status, 'void')
          )
        );
    }

    const updated = await tx
      .update(promoStickerLedger)
      .set({
        phoneE164: targetE164,
        note: sql`coalesce(${promoStickerLedger.note}, '') || ${` [Объединено с ${sourceE164} · ${params.adminAuthor}]`}`,
      })
      .where(
        and(
          eq(promoStickerLedger.campaignId, campaign.id),
          eq(promoStickerLedger.phoneE164, sourceE164)
        )
      )
      .returning({ id: promoStickerLedger.id });

    await tx
      .update(promoCouponBindings)
      .set({ phoneE164: targetE164 })
      .where(
        and(
          eq(promoCouponBindings.campaignId, campaign.id),
          eq(promoCouponBindings.phoneE164, sourceE164)
        )
      );

    return { movedRows: updated.length };
  });
}

/** Переключить флаг «Сотрудник (исключить из акции)» для телефонного номера. */
export async function setPhoneStaffExclusion(
  rawPhone: string,
  excluded: boolean
): Promise<string[]> {
  const phoneE164 = normalizePromoPhoneE164(rawPhone);
  if (!phoneE164) throw new Error('Некорректный номер телефона');
  const campaign = await getOrCreatePs5Campaign();
  const next = new Set(campaign.excludedPhonesE164);
  if (excluded) next.add(phoneE164);
  else next.delete(phoneE164);

  const list = Array.from(next).sort();
  await db
    .update(promoCampaigns)
    .set({ excludedPhonesE164: list })
    .where(eq(promoCampaigns.id, campaign.id));
  invalidatePublicProgressCache();
  return list;
}

function generatePromoCouponCode(prefix: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `${prefix}-${suffix}`;
}

/**
 * Проведение розыгрыша одного главного победителя:
 *  - поддерживает random.org (ввод выпавшего номера билета 1..N без передачи ПДн наружу)
 *  - и встроенный криптогенератор crypto.randomInt(1, N + 1);
 *  - при < 15 билетах автоматически выпускает 4 персональных купона по 25 €.
 */
export async function executePromoDraw(params: {
  adminAuthor: string;
  randomSource: 'random_org' | 'crypto_rng';
  winnerTicketNo?: number;
  randomProofNote?: string;
  redrawReason?: string;
  publishNameConsent?: boolean;
  allowEarlyLocalTest?: boolean;
}): Promise<PromoDrawRow> {
  const { campaign, ticketPool, draws } = await getAdminParticipantsAndStats();

  const now = new Date();
  const isLocalNonProd = process.env.NODE_ENV !== 'production';
  if (now < campaign.collectEndsAt && !(isLocalNonProd && params.allowEarlyLocalTest)) {
    throw new Error(
      `Розыгрыш заблокирован до окончания сбора наклеек (${campaign.collectEndsAt.toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })})`
    );
  }

  const totalTickets = ticketPool.length;
  if (totalTickets === 0) {
    throw new Error('Нет ни одного подтверждённого билета для розыгрыша');
  }

  const activeDraw = draws.find((d) => d.status === 'done');
  const redrawReason = String(params.redrawReason || '').trim();
  if (activeDraw && !redrawReason) {
    throw new Error(
      'Победитель уже выбран. Для повторного выбора укажите обязательную причину перевыбора.'
    );
  }

  let chosenTicketNo: number;
  if (params.randomSource === 'random_org') {
    const num = Number(params.winnerTicketNo);
    if (!Number.isInteger(num) || num < 1 || num > totalTickets) {
      throw new Error(
        `Для режима random.org введите целое число билета от 1 до ${totalTickets}`
      );
    }
    chosenTicketNo = num;
  } else {
    chosenTicketNo = crypto.randomInt(1, totalTickets + 1);
  }

  const winningEntry = ticketPool.find((t) => t.ticketNo === chosenTicketNo);
  if (!winningEntry) {
    throw new Error(`Билет #${chosenTicketNo} не найден в реестре`);
  }

  const prizeType = resolveDrawPrizeType(totalTickets, campaign.ps5UnlockTickets);
  const winnerDisplayName = abbreviateWinnerName(winningEntry.customerName);

  return db.transaction(async (tx) => {
    if (activeDraw) {
      await tx
        .update(promoDraws)
        .set({ status: 'redrawn', redrawReason })
        .where(eq(promoDraws.id, activeDraw.id));

      // Деактивируем неиспользованные 25-евровые купоны предыдущего невышедшего на связь победителя
      if (Array.isArray(activeDraw.voucherCodes) && activeDraw.voucherCodes.length > 0) {
        await tx
          .update(coupons)
          .set({ active: false })
          .where(inArray(coupons.code, activeDraw.voucherCodes));
      }
    }

    const voucherCodes: string[] = [];
    if (prizeType === 'vouchers_4x25') {
      const count = Math.max(1, campaign.fallbackVoucherCount);
      const amount = campaign.fallbackVoucherAmountEur;
      for (let i = 0; i < count; i++) {
        const code = generatePromoCouponCode(`PS5WIN${amount}`);
        await tx.insert(coupons).values({
          id: genObjectId(),
          code,
          description: `PS5-Gewinnspiel Hauptgewinn (${i + 1}/${count} × ${amount} €) für ${maskPhoneE164(winningEntry.phoneE164)}`,
          discountType: 'fixed',
          discountValue: amount,
          minOrderAmount: amount,
          validFrom: campaign.fallbackValidFrom,
          validTo: campaign.fallbackValidTo,
          usageLimit: 1,
          usageCount: 0,
          active: true,
        });
        await tx.insert(promoCouponBindings).values({
          id: genObjectId(),
          campaignId: campaign.id,
          couponCode: code,
          phoneE164: winningEntry.phoneE164,
          kind: 'fallback_25',
        });
        voucherCodes.push(code);
      }
    }

    const inserted = await tx
      .insert(promoDraws)
      .values({
        id: genObjectId(),
        campaignId: campaign.id,
        executedAt: now,
        executedBy: params.adminAuthor,
        randomSource: params.randomSource,
        randomProofNote: params.randomProofNote?.trim() || null,
        totalTickets,
        ps5ThresholdAtDraw: campaign.ps5UnlockTickets,
        winnerTicketNo: chosenTicketNo,
        winnerPhoneE164: winningEntry.phoneE164,
        winnerDisplayName,
        publishNameConsent: Boolean(params.publishNameConsent),
        prizeType,
        voucherCodes,
        ticketsSnapshot: ticketPool.map((t) => ({
          ticketNo: t.ticketNo,
          phoneMasked: t.phoneMasked,
          phoneE164: t.phoneE164,
        })),
        status: 'done',
      })
      .returning();

    invalidatePublicProgressCache();
    return inserted[0]!;
  });
}

/** Обновить флаг согласия победителя на публикацию сокращённого имени («Olena N.»). */
export async function setDrawPublishConsent(
  drawId: string,
  publishNameConsent: boolean
): Promise<void> {
  await ensurePs5PromoTables();
  await db
    .update(promoDraws)
    .set({ publishNameConsent })
    .where(eq(promoDraws.id, drawId));
  invalidatePublicProgressCache();
}

/**
 * Массовый выпуск утешительных купонов −10 % всем участникам с >= 3 подтверждёнными
 * наклейками, которые НЕ выиграли главный приз.
 * Идемпотентно: повторный клик создаёт купоны только тем, кому ещё не выдали.
 */
export async function issueConsolationCoupons(params: {
  sendSmsToOptedIn?: boolean;
}): Promise<{ createdCount: number; smsSentCount: number; totalEligible: number }> {
  const { campaign, participants, draws } = await getAdminParticipantsAndStats();
  const activeDraw = draws.find((d) => d.status === 'done');
  if (!activeDraw) {
    throw new Error('Сначала проведите основной розыгрыш главного приза');
  }

  const eligible = participants.filter(
    (p) =>
      p.isRegistered &&
      !p.isExcludedStaff &&
      p.phoneE164.startsWith('+') &&
      p.confirmedStickers >= campaign.consolationMinStickers &&
      p.phoneE164 !== activeDraw.winnerPhoneE164
  );

  const existingBindings = await db
    .select({ phoneE164: promoCouponBindings.phoneE164, code: promoCouponBindings.couponCode })
    .from(promoCouponBindings)
    .where(
      and(
        eq(promoCouponBindings.campaignId, campaign.id),
        eq(promoCouponBindings.kind, 'consolation_10')
      )
    );
  const existingByPhone = new Set(existingBindings.map((b) => b.phoneE164));

  const newlyCreated: Array<{ phoneE164: string; code: string }> = [];

  for (const p of eligible) {
    if (existingByPhone.has(p.phoneE164)) continue;
    const code = generatePromoCouponCode('PS5TROST10');
    await db.transaction(async (tx) => {
      await tx.insert(coupons).values({
        id: genObjectId(),
        code,
        description: `PS5-Gewinnspiel Trostpreis (${campaign.consolationDiscountPct} %) für ${p.phoneMasked}`,
        discountType: 'percentage',
        discountValue: campaign.consolationDiscountPct,
        validFrom: campaign.consolationValidFrom,
        validTo: campaign.consolationValidTo,
        usageLimit: 1,
        usageCount: 0,
        active: true,
      });
      await tx.insert(promoCouponBindings).values({
        id: genObjectId(),
        campaignId: campaign.id,
        couponCode: code,
        phoneE164: p.phoneE164,
        kind: 'consolation_10',
      });
    });
    newlyCreated.push({ phoneE164: p.phoneE164, code });
  }

  await db
    .update(promoCampaigns)
    .set({ consolationIssuedAt: new Date() })
    .where(eq(promoCampaigns.id, campaign.id));

  let smsSentCount = 0;
  if (params.sendSmsToOptedIn && newlyCreated.length > 0) {
    const twilio = getTwilioSmsConfig();
    if (twilio) {
      const unsubscribed = await getSmsUnsubscribeSet();
      const consentedOrders = await db
        .select({ phoneNumber: orders.phoneNumber })
        .from(orders)
        .where(eq(orders.smsMarketingConsent, true));
      const consentedPhones = new Set<string>();
      for (const o of consentedOrders) {
        const norm = normalizePromoPhoneE164(o.phoneNumber);
        if (norm && !unsubscribed.has(norm)) consentedPhones.add(norm);
      }

      for (const item of newlyCreated) {
        if (!consentedPhones.has(item.phoneE164)) continue;
        const body = composeSmsText(
          `Dumbos Pizza: Danke fürs Mitmachen! Dein 10%-Trostpreis-Code: ${item.code} (gültig 02.02.-28.02.2027 auf dumbospizza.de)`
        );
        const res = await sendSms(twilio, item.phoneE164, body);
        if (res.ok) {
          smsSentCount += 1;
          await db
            .update(promoCouponBindings)
            .set({ smsSentAt: new Date() })
            .where(eq(promoCouponBindings.couponCode, item.code));
        }
      }
    }
  }

  return {
    createdCount: newlyCreated.length,
    smsSentCount,
    totalEligible: eligible.length,
  };
}
