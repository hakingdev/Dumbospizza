import { describe, expect, it } from 'vitest';
import {
  abbreviateWinnerName,
  maskPhoneE164,
  normalizePromoPhoneE164,
} from '../phone';
import {
  buildTicketPool,
  computeCartStickerPreview,
  computeEligibleOrderAmountEur,
  computeOrderStickers,
  computeTicketsCount,
  getDefaultPs5CampaignConfig,
  isCompletionBeforeCutoff,
  isOrderInCollectionWindow,
  resolveDrawPrizeType,
} from '../rules';
import { buildMinOrderSurchargeItem } from '../../orders/min-order-surcharge';

describe('PS5 Promo — Phone E.164 normalization', () => {
  it('merges all German mobile formats into a single E.164 participant', () => {
    const expected = '+491512345678';
    expect(normalizePromoPhoneE164('0151 2345678')).toBe(expected);
    expect(normalizePromoPhoneE164('+49 151 2345678')).toBe(expected);
    expect(normalizePromoPhoneE164('+49 (0) 151-2345678')).toBe(expected);
    expect(normalizePromoPhoneE164('0049 151 2345678')).toBe(expected);
    expect(normalizePromoPhoneE164('491512345678')).toBe(expected);
    expect(normalizePromoPhoneE164('151 2345678')).toBe(expected);
  });

  it('normalizes Bad Kissingen landlines and preserves international numbers', () => {
    expect(normalizePromoPhoneE164('0971 72730')).toBe('+4997172730');
    expect(normalizePromoPhoneE164('+380501234567')).toBe('+380501234567');
    expect(normalizePromoPhoneE164('00380 50 123 45 67')).toBe('+380501234567');
    expect(normalizePromoPhoneE164('380501234567')).toBe('+380501234567');
    expect(normalizePromoPhoneE164('+40721234567')).toBe('+40721234567');
  });

  it('rejects empty or garbage strings and formats masked phone / winner display name', () => {
    expect(normalizePromoPhoneE164('')).toBeNull();
    expect(normalizePromoPhoneE164('123')).toBeNull();
    expect(maskPhoneE164('+491512345678')).toBe('+49151 •••• 678');
    expect(abbreviateWinnerName('Olena Novak')).toBe('Olena N.');
    expect(abbreviateWinnerName('Mykhailo')).toBe('Mykhailo');
  });
});

describe('PS5 Promo — Eligible amount & sticker thresholds (Section 8)', () => {
  const cfg = getDefaultPs5CampaignConfig();

  it('awards strictly 1 base sticker per qualifying order >= 30 € regardless of order size (60 €, 90 €, 150 €)', () => {
    const cases: Array<[number, number]> = [
      [29.99, 0],
      [30.0, 1],
      [59.99, 1],
      [60.0, 1],
      [89.99, 1],
      [90.0, 1],
      [150.0, 1],
    ];
    for (const [amount, expected] of cases) {
      const res = computeOrderStickers({
        eligibleAmountEur: amount,
        isFirstOrderEver: false,
        config: cfg,
      });
      expect(res.totalStickers).toBe(expected);
    }
  });

  it('subtracts coupons, 2+1/BOGO promo discounts, and redeemed loyalty points', () => {
    // 70 € - 10% (7 €) = 63 € (>= 30 €) -> strictly 1 sticker per order
    const e1 = computeEligibleOrderAmountEur({
      subtotal: 70,
      discount: { amount: 7 },
      deliveryFee: 3,
    });
    expect(e1).toBe(63);
    expect(
      computeOrderStickers({ eligibleAmountEur: e1, isFirstOrderEver: false, config: cfg })
        .totalStickers
    ).toBe(1);

    // 35 € - 20% (7 €) = 28 € -> 0 stickers
    const e2 = computeEligibleOrderAmountEur({
      subtotal: 35,
      discount: { amount: 7 },
    });
    expect(e2).toBe(28);
    expect(
      computeOrderStickers({ eligibleAmountEur: e2, isFirstOrderEver: false, config: cfg })
        .totalStickers
    ).toBe(0);

    // 34 € - 5 € BOGO promotionDiscount = 29 € -> 0 stickers
    const e3 = computeEligibleOrderAmountEur({
      subtotal: 34,
      promotionDiscount: 5,
    });
    expect(e3).toBe(29);

    // 32 € - 3 loyalty points (3 €) = 29 € -> 0 stickers
    const e4 = computeEligibleOrderAmountEur({
      subtotal: 32,
      loyaltyPointsUsed: 3,
      pointValueEuro: 1,
    });
    expect(e4).toBe(29);
  });

  it('excludes delivery fee, Pfand, Mindermengenzuschlag, and Lieferando orders', () => {
    // 28 € goods + 3 € delivery -> 28 € eligible -> 0 stickers
    expect(
      computeEligibleOrderAmountEur({
        subtotal: 28,
        deliveryFee: 3,
      })
    ).toBe(28);

    // 27 € goods + 3 € Mindermengenzuschlag (included in order.subtotal = 30) -> 27 € eligible
    const surchargeItem = buildMinOrderSurchargeItem(3);
    expect(
      computeEligibleOrderAmountEur({
        subtotal: 30,
        items: [
          { product: 'p1', name: 'Pizza Margherita', quantity: 3, price: 9, totalPrice: 27 },
          surchargeItem,
        ],
      })
    ).toBe(27);

    // 29.50 € goods + 0.75 € Einwegpfand = 30.25 € subtotal -> 29.50 € eligible -> 0 stickers
    expect(
      computeEligibleOrderAmountEur({
        subtotal: 30.25,
        items: [
          { product: 'p1', name: 'Sushi Set', quantity: 1, price: 29.5, totalPrice: 29.5 },
          { product: 'p2', name: 'Einwegpfand 0,25€', quantity: 3, price: 0.25, totalPrice: 0.75 },
        ],
      })
    ).toBe(29.5);

    // Lieferando and non-website channels excluded even at 120 €
    expect(
      computeEligibleOrderAmountEur({
        source: 'lieferando',
        subtotal: 120,
      })
    ).toBe(0);
    expect(
      computeEligibleOrderAmountEur({
        source: 'app',
        subtotal: 60,
      })
    ).toBe(0);

    // Website dumbospizza.de allowed for registered accounts, excluded for unregistered guests
    expect(
      computeEligibleOrderAmountEur({
        source: 'website',
        isRegisteredUser: false,
        subtotal: 95,
      })
    ).toBe(0);
    expect(
      computeEligibleOrderAmountEur({
        source: 'website',
        isRegisteredUser: true,
        subtotal: 35,
      })
    ).toBe(35);
    expect(
      computeEligibleOrderAmountEur({
        source: 'website',
        subtotal: 35,
      })
    ).toBe(35);
  });

  it('awards strictly 1 sticker on every qualifying order >= 30 € (even first-ever order, no extra bonus)', () => {
    // New phone, 30 € -> strictly 1 sticker (0 bonus)
    expect(
      computeOrderStickers({
        eligibleAmountEur: 30,
        isFirstOrderEver: true,
        config: cfg,
      })
    ).toEqual({
      eligibleAmountEur: 30,
      baseStickers: 1,
      bonusStickers: 0,
      totalStickers: 1,
    });

    // New phone, 25 € -> 0
    expect(
      computeOrderStickers({
        eligibleAmountEur: 25,
        isFirstOrderEver: true,
        config: cfg,
      }).totalStickers
    ).toBe(0);

    // Existing customer, 90 € -> strictly 1 sticker
    expect(
      computeOrderStickers({
        eligibleAmountEur: 90,
        isFirstOrderEver: false,
        config: cfg,
      }).totalStickers
    ).toBe(1);
  });
});

describe('PS5 Promo — Dates (14.12.2026 – 28.02.2027 Berlin), threshold, ticket pool & cart preview', () => {
  const defaultInactiveCfg = getDefaultPs5CampaignConfig();
  const cfg = { ...defaultInactiveCfg, isActive: true };

  it('starts disabled by default until manually turned ON in admin panel', () => {
    expect(defaultInactiveCfg.isActive).toBe(false);
    expect(isOrderInCollectionWindow('2026-12-20T12:00:00.000Z', defaultInactiveCfg)).toBe(false);
    expect(isOrderInCollectionWindow('2026-12-20T12:00:00.000Z', cfg)).toBe(true);
  });

  it('enforces Europe/Berlin collection window and completion cutoff', () => {
    // 13.12.2026 23:59 Berlin (22:59 UTC) -> false
    expect(isOrderInCollectionWindow('2026-12-13T22:59:59.000Z', cfg)).toBe(false);
    // 14.12.2026 00:00 Berlin (23:00 UTC prev day) -> true
    expect(isOrderInCollectionWindow('2026-12-13T23:00:00.000Z', cfg)).toBe(true);
    // 28.02.2027 23:50 Berlin (22:50 UTC) -> true
    expect(isOrderInCollectionWindow('2027-02-28T22:50:00.000Z', cfg)).toBe(true);
    // 01.03.2027 00:01 Berlin (23:01 UTC Feb 28) -> false
    expect(isOrderInCollectionWindow('2027-02-28T23:01:00.000Z', cfg)).toBe(false);

    // Completion cutoff: 01.03.2027 17:30 Berlin (16:30 UTC)
    expect(isCompletionBeforeCutoff('2027-03-01T12:00:00.000Z', cfg)).toBe(true);
    expect(isCompletionBeforeCutoff('2027-03-01T16:30:00.000Z', cfg)).toBe(true);
    expect(isCompletionBeforeCutoff('2027-03-01T16:30:01.000Z', cfg)).toBe(false);
  });

  it('resolves PS5 vs 4x25€ vouchers at 15-ticket threshold and builds 1..N pool without staff', () => {
    expect(resolveDrawPrizeType(14, 15)).toBe('vouchers_4x25');
    expect(resolveDrawPrizeType(15, 15)).toBe('ps5');
    expect(computeTicketsCount(14, 15)).toBe(0);
    expect(computeTicketsCount(15, 15)).toBe(1);
    expect(computeTicketsCount(44, 15)).toBe(2);

    const pool = buildTicketPool([
      { phoneE164: '+491510000002', confirmedStickers: 30, customerName: 'Max M.' },
      {
        phoneE164: '+491510000001',
        confirmedStickers: 16,
        customerName: 'Olena Novak',
      },
      {
        phoneE164: '+491519999999',
        confirmedStickers: 45,
        customerName: 'Staff Member',
        isExcluded: true,
      },
    ]);

    expect(pool).toHaveLength(3);
    expect(pool.map((p) => p.ticketNo)).toEqual([1, 2, 3]);
    expect(pool[0]!.phoneE164).toBe('+491510000001');
    expect(pool[1]!.phoneE164).toBe('+491510000002');
    expect(pool[2]!.phoneE164).toBe('+491510000002');
  });

  it('computes live cart sticker upsell preview accurately', () => {
    const p1 = computeCartStickerPreview({ eligibleAmountEur: 22 });
    expect(p1.stickersEarned).toBe(0);
    expect(p1.missingToFirstStickerEur).toBe(8);

    const p2 = computeCartStickerPreview({
      eligibleAmountEur: 92,
      currentConfirmedStickers: 14,
    });
    expect(p2.stickersEarned).toBe(1);
    expect(p2.missingToNextStickerEur).toBe(0);
    expect(p2.completesTicketWithCurrentBalance).toBe(true);
  });
});
