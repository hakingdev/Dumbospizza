/**
 * Чистые детерминированные правила акции «Sticker sammeln & PS5 freischalten».
 *
 * Все денежные расчёты ведутся в целых евро-центах (Math.round(eur * 100)),
 * чтобы исключить ошибки IEEE-754 на границах 29,99 € / 30,00 € / 59,99 € / 60,00 €.
 */

import { isMinOrderSurchargeItem } from '../orders/min-order-surcharge';
import { isLieferandoOrder } from '../orders/order-source';
import { maskPhoneE164 } from './phone';

export const DEFAULT_PS5_CAMPAIGN_SLUG = 'ps5-winter-2026';

export interface Ps5CampaignConfig {
  id: string;
  slug: string;
  title: string;
  isActive: boolean;
  showInModal: boolean;
  /** 14.12.2026 00:00 Europe/Berlin = 2026-12-13T23:00:00.000Z */
  startsAt: Date;
  /** 28.02.2027 23:59:59.999 Europe/Berlin = 2027-02-28T22:59:59.999Z */
  collectEndsAt: Date;
  /** 01.03.2027 17:30 Europe/Berlin = 2027-03-01T16:30:00.000Z */
  completionCutoffAt: Date;
  /** 01.03.2027 18:00 Europe/Berlin = 2027-03-01T17:00:00.000Z */
  drawAt: Date;
  ps5UnlockTickets: number;
  prizeTitle: string;
  fallbackVoucherCount: number;
  fallbackVoucherAmountEur: number;
  fallbackValidFrom: Date;
  fallbackValidTo: Date;
  eurPerSticker: number;
  minOrderEur: number;
  stickersPerTicket: number;
  firstOrderBonus: number;
  consolationMinStickers: number;
  consolationDiscountPct: number;
  consolationValidFrom: Date;
  consolationValidTo: Date;
  instagramHandle: string;
  popupImageUrl: string;
  popupImageIsSymbolbild: boolean;
  excludedPhonesE164: string[];
  consolationIssuedAt: Date | null;
}

export function getDefaultPs5CampaignConfig(): Ps5CampaignConfig {
  return {
    id: 'default-ps5-winter-2026',
    slug: DEFAULT_PS5_CAMPAIGN_SLUG,
    title: 'Sticker sammeln & PS5 freischalten',
    // Выключена по умолчанию: владелец включает акцию вручную из админки в нужный момент.
    isActive: false,
    showInModal: true,
    // Ордера принимаются с пн 14.12.2026 00:00 (CET, UTC+1) по вс 28.02.2027 23:59:59 (CET, UTC+1)
    startsAt: new Date('2026-12-13T23:00:00.000Z'),
    collectEndsAt: new Date('2027-02-28T22:59:59.999Z'),
    // Доставка / самовывоз должны завершиться до пн 01.03.2027 17:30 (CET, UTC+1)
    completionCutoffAt: new Date('2027-03-01T16:30:00.000Z'),
    // Прямой эфир / розыгрыш: пн 01.03.2027 18:00 (CET, UTC+1)
    drawAt: new Date('2027-03-01T17:00:00.000Z'),
    ps5UnlockTickets: 15,
    prizeTitle: 'Sony PlayStation 5 Digital Edition (Slim)',
    fallbackVoucherCount: 4,
    fallbackVoucherAmountEur: 25,
    // 02.03.2027 00:00 CET .. 31.08.2027 23:59:59 CEST (UTC+2)
    fallbackValidFrom: new Date('2027-03-01T23:00:00.000Z'),
    fallbackValidTo: new Date('2027-08-31T21:59:59.999Z'),
    eurPerSticker: 30,
    minOrderEur: 30,
    stickersPerTicket: 15,
    firstOrderBonus: 1,
    consolationMinStickers: 3,
    consolationDiscountPct: 10,
    // 02.03.2027 00:00 CET .. 31.03.2027 23:59:59 CEST (UTC+2)
    consolationValidFrom: new Date('2027-03-01T23:00:00.000Z'),
    consolationValidTo: new Date('2027-03-31T21:59:59.999Z'),
    instagramHandle: '',
    popupImageUrl: '/images/ps5-aktion-hero.jpg',
    popupImageIsSymbolbild: true,
    excludedPhonesE164: [],
    consolationIssuedAt: null,
  };
}

function toCents(eur: number): number {
  if (!Number.isFinite(eur)) return 0;
  return Math.round(eur * 100);
}

function isPfandLabel(label: unknown): boolean {
  const s = String(label || '').trim();
  if (!s) return false;
  return /\b(pfand|einwegpfand|mehrwegpfand)\b/i.test(s);
}

export interface OrderLikeForStickers {
  source?: string | null;
  /** Для участия требуется зарегистрированный аккаунт на dumbospizza.de. Если явно false — 0 стикеров. */
  isRegisteredUser?: boolean | null;
  user?: string | { id?: string } | null;
  subtotal?: number | null;
  deliveryFee?: number | null;
  tip?: number | null;
  pfand?: number | null;
  discount?: { amount?: number | null } | null;
  promotionDiscount?: number | null;
  loyaltyPointsUsed?: number | null;
  pointValueEuro?: number | null;
  items?: Array<{
    kind?: string;
    product?: string;
    name?: string;
    quantity?: number;
    price?: number;
    totalPrice?: number;
    options?: Array<{ name?: string; price?: number }>;
  }> | null;
  createdAt?: Date | string | null;
}

/**
 * Чистая стоимость товаров заказа для расчёта наклеек:
 *  - ТОЛЬКО заказы с официального сайта dumbospizza.de (source = 'website' или не задан);
 *  - покупки через Lieferando и сторонние платформы/каналы НЕ учитываются;
 *  - БЕЗ Liefergebühr, Pfand, Trinkgeld и Mindermengenzuschlag;
 *  - ПОСЛЕ вычета всех купонов, акций (2+1 / BOGO) и списанных баллов лояльности.
 */
export function computeEligibleOrderAmountEur(order: OrderLikeForStickers): number {
  if (isLieferandoOrder(order)) return 0;
  if (order.source && order.source !== 'website') return 0;
  if (order.isRegisteredUser === false) return 0;

  let surchargeCents = 0;
  let pfandCents = toCents(Number(order.pfand) || 0);

  if (Array.isArray(order.items) && order.items.length > 0) {
    for (const item of order.items) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const lineTotal =
        item.totalPrice != null
          ? toCents(Number(item.totalPrice) || 0)
          : toCents((Number(item.price) || 0) * qty);

      if (isMinOrderSurchargeItem(item)) {
        surchargeCents += lineTotal;
        continue;
      }
      if (isPfandLabel(item.name)) {
        pfandCents += lineTotal;
        continue;
      }
      if (Array.isArray(item.options)) {
        for (const opt of item.options) {
          if (isPfandLabel(opt.name)) {
            pfandCents += toCents((Number(opt.price) || 0) * qty);
          }
        }
      }
    }
  }

  // order.subtotal в POST /api/orders равен merchandiseSubtotal + minOrderSurcharge (без deliveryFee).
  let grossGoodsCents: number;
  if (order.subtotal != null && Number.isFinite(Number(order.subtotal))) {
    grossGoodsCents = Math.max(0, toCents(Number(order.subtotal)) - surchargeCents - pfandCents);
  } else if (Array.isArray(order.items)) {
    let sum = 0;
    for (const item of order.items) {
      if (isMinOrderSurchargeItem(item) || isPfandLabel(item.name)) continue;
      const qty = Math.max(1, Number(item.quantity) || 1);
      const lineTotal =
        item.totalPrice != null
          ? toCents(Number(item.totalPrice) || 0)
          : toCents((Number(item.price) || 0) * qty);
      sum += lineTotal;
    }
    grossGoodsCents = Math.max(0, sum - pfandCents);
  } else {
    grossGoodsCents = 0;
  }

  const couponCents = Math.max(0, toCents(Number(order.discount?.amount) || 0));
  const promoCents = Math.max(0, toCents(Number(order.promotionDiscount) || 0));
  const pointRate =
    order.pointValueEuro != null && Number.isFinite(Number(order.pointValueEuro))
      ? Number(order.pointValueEuro)
      : 1;
  const loyaltyCents = Math.max(
    0,
    toCents((Number(order.loyaltyPointsUsed) || 0) * pointRate)
  );

  const netCents = Math.max(0, grossGoodsCents - couponCents - promoCents - loyaltyCents);
  return netCents / 100;
}

export interface OrderStickerBreakdown {
  eligibleAmountEur: number;
  baseStickers: number;
  bonusStickers: number;
  totalStickers: number;
}

/**
 * Расчёт наклеек по заказу:
 *  - < minOrderEur (30,00 €) -> 0 наклеек и 0 бонусных;
 *  - >= minOrderEur -> floor(eligibleAmountEur / eurPerSticker) + (isFirstOrderEver ? firstOrderBonus : 0).
 */
export function computeOrderStickers(params: {
  eligibleAmountEur: number;
  isFirstOrderEver: boolean;
  config: Pick<
    Ps5CampaignConfig,
    'minOrderEur' | 'eurPerSticker' | 'firstOrderBonus'
  >;
}): OrderStickerBreakdown {
  const eligibleCents = toCents(params.eligibleAmountEur);
  const minCents = Math.max(1, toCents(params.config.minOrderEur));
  const stepCents = Math.max(1, toCents(params.config.eurPerSticker));

  if (eligibleCents < minCents) {
    return {
      eligibleAmountEur: eligibleCents / 100,
      baseStickers: 0,
      bonusStickers: 0,
      totalStickers: 0,
    };
  }

  const baseStickers = Math.floor(eligibleCents / stepCents);
  const bonusStickers =
    baseStickers > 0 && params.isFirstOrderEver
      ? Math.max(0, Math.floor(params.config.firstOrderBonus))
      : 0;

  return {
    eligibleAmountEur: eligibleCents / 100,
    baseStickers,
    bonusStickers,
    totalStickers: baseStickers + bonusStickers,
  };
}

/** Живой расчёт для плашки в корзине и на чекауте. */
export interface CartStickerPreview {
  eligibleAmountEur: number;
  stickersEarned: number;
  missingToFirstStickerEur: number;
  missingToNextStickerEur: number;
  completesTicketWithCurrentBalance: boolean;
}

export function computeCartStickerPreview(params: {
  eligibleAmountEur: number;
  currentConfirmedStickers?: number;
  config?: Pick<Ps5CampaignConfig, 'minOrderEur' | 'eurPerSticker' | 'stickersPerTicket'>;
}): CartStickerPreview {
  const cfg = params.config || {
    minOrderEur: 30,
    eurPerSticker: 30,
    stickersPerTicket: 15,
  };
  const eligibleCents = Math.max(0, toCents(params.eligibleAmountEur));
  const minCents = Math.max(1, toCents(cfg.minOrderEur));
  const stepCents = Math.max(1, toCents(cfg.eurPerSticker));
  const perTicket = Math.max(1, Math.floor(cfg.stickersPerTicket));

  if (eligibleCents < minCents) {
    return {
      eligibleAmountEur: eligibleCents / 100,
      stickersEarned: 0,
      missingToFirstStickerEur: (minCents - eligibleCents) / 100,
      missingToNextStickerEur: (minCents - eligibleCents) / 100,
      completesTicketWithCurrentBalance: false,
    };
  }

  const stickersEarned = Math.floor(eligibleCents / stepCents);
  const nextThresholdCents = (stickersEarned + 1) * stepCents;
  const missingToNextStickerEur = Math.max(0, nextThresholdCents - eligibleCents) / 100;

  const before = Math.max(0, Math.floor(params.currentConfirmedStickers || 0));
  const ticketsBefore = Math.floor(before / perTicket);
  const ticketsAfter = Math.floor((before + stickersEarned) / perTicket);

  return {
    eligibleAmountEur: eligibleCents / 100,
    stickersEarned,
    missingToFirstStickerEur: 0,
    missingToNextStickerEur,
    completesTicketWithCurrentBalance: ticketsAfter > ticketsBefore,
  };
}

/** Проверка попадания времени создания заказа в период сбора наклеек. */
export function isOrderInCollectionWindow(
  orderCreatedAt: Date | string | null | undefined,
  config: Pick<Ps5CampaignConfig, 'isActive' | 'startsAt' | 'collectEndsAt'>
): boolean {
  if (!config.isActive) return false;
  if (!orderCreatedAt) return false;
  const ts = new Date(orderCreatedAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return ts >= config.startsAt.getTime() && ts <= config.collectEndsAt.getTime();
}

/** Проверка, что заказ был фактически завершён (доставлен/выдан) до дедлайна перед розыгрышем. */
export function isCompletionBeforeCutoff(
  completedAt: Date | string,
  config: Pick<Ps5CampaignConfig, 'completionCutoffAt'>
): boolean {
  const ts = new Date(completedAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return ts <= config.completionCutoffAt.getTime();
}

export function computeTicketsCount(confirmedStickers: number, stickersPerTicket = 15): number {
  const per = Math.max(1, Math.floor(stickersPerTicket));
  return Math.max(0, Math.floor(Math.max(0, confirmedStickers) / per));
}

export type PromoPrizeType = 'ps5' | 'vouchers_4x25';

export function resolveDrawPrizeType(
  totalConfirmedTickets: number,
  ps5UnlockTickets = 15
): PromoPrizeType {
  return totalConfirmedTickets >= ps5UnlockTickets ? 'ps5' : 'vouchers_4x25';
}

export interface TicketPoolEntry {
  ticketNo: number;
  phoneE164: string;
  phoneMasked: string;
  customerName: string | null;
}

/**
 * Строит детерминированный реестр билетов 1..N (отсортированный по phoneE164),
 * чтобы номер каждого билета перед эфиром на random.org был строго зафиксирован.
 */
export function buildTicketPool(
  participants: Array<{
    phoneE164: string;
    confirmedStickers: number;
    customerName?: string | null;
    isExcluded?: boolean;
  }>,
  stickersPerTicket = 15
): TicketPoolEntry[] {
  const sorted = [...participants]
    .filter((p) => !p.isExcluded)
    .sort((a, b) => a.phoneE164.localeCompare(b.phoneE164));

  const pool: TicketPoolEntry[] = [];
  let ticketNo = 1;
  for (const p of sorted) {
    const count = computeTicketsCount(p.confirmedStickers, stickersPerTicket);
    for (let i = 0; i < count; i++) {
      pool.push({
        ticketNo: ticketNo++,
        phoneE164: p.phoneE164,
        phoneMasked: maskPhoneE164(p.phoneE164),
        customerName: p.customerName ?? null,
      });
    }
  }
  return pool;
}
