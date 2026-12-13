'use client';

import Link from 'next/link';
import { UserCheck } from 'lucide-react';
import { formatEuro } from '../../lib/format-euro';
import { computeCartStickerPreview } from '../../lib/ps5-promo/rules';
import { usePs5PromoStatus } from '../../lib/ps5-promo/use-ps5-status';

export interface CartStickerBannerProps {
  /** Сумма товаров корзины (без доставки и без Mindermengenzuschlag). */
  merchandiseSubtotal: number;
  couponDiscount?: number;
  promotionDiscount?: number;
  loyaltyPointsDiscount?: number;
  currentConfirmedStickers?: number;
}

export function CartStickerBanner({
  merchandiseSubtotal,
  couponDiscount = 0,
  promotionDiscount = 0,
  loyaltyPointsDiscount = 0,
  currentConfirmedStickers,
}: CartStickerBannerProps) {
  const { status } = usePs5PromoStatus();

  if (!status || !status.isAcceptingOrdersNow) return null;
  if (merchandiseSubtotal <= 0) return null;

  const netGoodsEur = Math.max(
    0,
    (Number(merchandiseSubtotal) || 0) -
      (Number(couponDiscount) || 0) -
      (Number(promotionDiscount) || 0) -
      (Number(loyaltyPointsDiscount) || 0)
  );

  const preview = computeCartStickerPreview({
    eligibleAmountEur: netGoodsEur,
    currentConfirmedStickers:
      currentConfirmedStickers ?? status.myCard?.confirmedStickers ?? 0,
    config: {
      minOrderEur: status.campaign.minOrderEur,
      eurPerSticker: status.campaign.eurPerSticker,
      stickersPerTicket: status.campaign.stickersPerTicket,
    },
  });

  // Гость (не авторизован в Mein Konto) -> мотивируем зарегистрироваться / войти перед оплатой!
  if (!status.isAuthenticated) {
    return (
      <div
        data-testid="ps5-cart-sticker-banner"
        className="rounded-xl border border-indigo-200 bg-indigo-50/90 p-3 text-xs leading-snug text-indigo-950 sm:text-sm"
      >
        <div className="flex items-start gap-2">
          <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
          <div>
            <p className="font-bold">
              🎮 PS5-Gewinnspiel: Nur für registrierte Kunden!
            </p>
            <p className="mt-0.5 text-xs text-indigo-900">
              {preview.stickersEarned > 0 ? (
                <>
                  Dein Warenkorb qualifiziert sich für{' '}
                  <strong>{preview.stickersEarned} PS5-Sticker</strong> —{' '}
                </>
              ) : (
                <>
                  Ab {formatEuro(status.campaign.minOrderEur)} Warenwert sammelst du PS5-Sticker —{' '}
                </>
              )}
              <Link href="/account" className="font-extrabold text-indigo-700 underline">
                jetzt kurz anmelden oder kostenlos registrieren
              </Link>
              , damit die Sticker deinem Konto gutgeschrieben werden!
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="ps5-cart-sticker-banner"
      className={`rounded-xl border p-3 text-xs leading-snug sm:text-sm ${
        preview.stickersEarned > 0
          ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
          : 'border-orange-200 bg-orange-50 text-orange-950'
      }`}
    >
      {preview.stickersEarned === 0 ? (
        <p>
          🎮 Noch <strong>{formatEuro(preview.missingToFirstStickerEur)}</strong> Warenwert bis{' '}
          {formatEuro(status.campaign.minOrderEur)} — dann bekommst du{' '}
          <strong>1 Sticker</strong> für die{' '}
          <Link href="/aktion-ps5" className="font-bold underline">
            PS5-Verlosung*
          </Link>
          !
        </p>
      ) : preview.completesTicketWithCurrentBalance ? (
        <p>
          🎉 Mit dieser Bestellung bekommst du <strong>{preview.stickersEarned} Sticker</strong> und
          deine {status.campaign.stickersPerTicket}er-Karte wird voll — <strong>+1 Los</strong> für
          die{' '}
          <Link href="/aktion-ps5" className="font-bold underline">
            PS5-Verlosung*
          </Link>
          !
        </p>
      ) : (
        <p>
          🎮 Diese Bestellung bringt dir <strong>{preview.stickersEarned} Sticker</strong> für die{' '}
          <Link href="/aktion-ps5" className="font-bold underline">
            PS5-Verlosung*
          </Link>
          . Noch <strong>{formatEuro(preview.missingToNextStickerEur)}</strong> bis zum nächsten
          Sticker!
        </p>
      )}
    </div>
  );
}
