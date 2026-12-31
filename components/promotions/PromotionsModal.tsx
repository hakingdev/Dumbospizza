"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Sparkles, Ticket, X } from 'lucide-react';
import { getActivePromotions, trackPromotionEvent } from '../../lib/api-client';
import { useCart } from '../../lib/contexts/CartContext';
import { useKitchenBlocks } from '../../lib/contexts/KitchenBlocksContext';
import { SafeImage } from '../SafeImage';
import { formatPromoDate } from '../../lib/format-date';
import { Ps5ProgressBar } from '../ps5-promo/Ps5ProgressBar';
import { fetchPs5StatusCached } from '../../lib/ps5-promo/use-ps5-status';
import type { PublicCampaignProgress } from '../../lib/ps5-promo/service';

function promoImageUrl(p: { bannerImage?: string; image?: string }): string | null {
  const src = p.bannerImage || p.image;
  if (!src) return null;
  return src;
}

function scheduleHint(p: {
  weekdayLabel?: string;
  scheduleLabel?: string;
  validTo?: string;
  weekdayScheduleEnabled?: boolean;
}): string {
  if (p.weekdayScheduleEnabled && p.weekdayLabel) {
    return p.weekdayLabel;
  }
  if (p.scheduleLabel) {
    return p.scheduleLabel;
  }
  if (p.validTo) {
    return `bis ${formatPromoDate(p.validTo)}`;
  }
  return '';
}

// Флаг ставим ТОЛЬКО после реального открытия модалки (иначе StrictMode в dev или
// первый визит при выключенной акции навсегда блокирует открытие).
let promoModalShownThisLoad = false;

export default function PromotionsModal() {
  const pathname = usePathname();
  const prevPathnameRef = useRef(pathname);
  const { state } = useCart();
  const { ordersDisabled } = useKitchenBlocks();
  const [open, setOpen] = useState(false);
  const [promotions, setPromotions] = useState<any[]>([]);
  const [ps5Promo, setPs5Promo] = useState<PublicCampaignProgress | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  const hasActiveOffer =
    (state.promotionCalculation?.bogoSecondOffers?.length ?? 0) > 0 ||
    (state.promotionCalculation?.freeGiftOffers || []).some(
      (o) => !state.selectedFreeGifts[o.promotionId]
    );

  useEffect(() => {
    if (pathname !== '/') return;
    if (hasActiveOffer) return;

    const forcePreview =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('ps5Popup') === '1';

    if (promoModalShownThisLoad && !forcePreview) return;

    let cancelled = false;

    Promise.all([
      getActivePromotions({ modal: true }).catch(() => ({ success: false, promotions: [] })),
      fetchPs5StatusCached(forcePreview),
    ]).then(([promoRes, ps5Res]) => {
      if (cancelled) return;

      const list = promoRes?.success && promoRes.promotions?.length ? promoRes.promotions : [];
      const showPs5Live = Boolean(
        ps5Res?.success && ps5Res.isVisibleOnStorefront && ps5Res.campaign?.showInModal
      );
      const showPs5 = showPs5Live || Boolean(forcePreview && ps5Res?.success);

      if (list.length > 0) {
        setPromotions(list);
        list.forEach((p: { id: string }) => {
          trackPromotionEvent(p.id, 'modal_open').catch(() => {});
        });
      }
      if (showPs5 && ps5Res) {
        setPs5Promo(ps5Res);
        setIsPreviewMode(Boolean(forcePreview && !showPs5Live));
      }
      if (list.length > 0 || showPs5) {
        promoModalShownThisLoad = true;
        setOpen(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [pathname, hasActiveOffer]);

  useEffect(() => {
    if (hasActiveOffer && open) setOpen(false);
  }, [hasActiveOffer, open]);

  // Закрываем модалку ТОЛЬКО при реальной смене маршрута (не на первом маунте в StrictMode!).
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      setOpen(false);
    }
  }, [pathname]);

  const close = () => {
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Заказать нельзя — акции не рекламируем поверх сообщения о закрытии.
  if (ordersDisabled) return null;
  if (!open || (promotions.length === 0 && !ps5Promo)) return null;

  const ps5HeroImg =
    ps5Promo?.campaign.popupImageUrl &&
    ps5Promo.campaign.popupImageUrl !== '/images/ps5-aktion-symbolbild.svg'
      ? ps5Promo.campaign.popupImageUrl
      : '/images/ps5-aktion-hero.jpg';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label="Aktuelle Aktionen & Gewinnspiel"
    >
      <div
        className={`relative max-h-[92vh] w-full overflow-y-auto shadow-[0_25px_80px_-15px_rgba(0,0,0,0.85)] ${
          ps5Promo
            ? 'max-w-xl rounded-3xl bg-[#0B1020] ring-1 ring-white/15'
            : 'max-w-lg rounded-2xl bg-white'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={close}
          className={`absolute right-3.5 top-3.5 z-30 flex h-10 w-10 items-center justify-center rounded-full transition ${
            ps5Promo
              ? 'bg-black/55 text-white ring-1 ring-white/25 backdrop-blur-md hover:bg-black/80'
              : 'bg-white/90 text-gray-800 shadow hover:bg-gray-100'
          }`}
          aria-label="Schließen"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Полноэкранный премиальный 3D-блок акции PS5 (UWG Blickfangteilhabe + MarkenG + UrhG) */}
        {ps5Promo && (
          <div className="text-white">
            {/* Full-bleed 16:9 3D Hero Render */}
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#070A14] sm:aspect-[16/9]">
              <SafeImage
                src={ps5HeroImg}
                alt={ps5Promo.campaign.prizeTitle}
                loading="eager"
                className="h-full w-full object-cover object-center"
              />
              {/* Top & bottom cinema vignette gradients */}
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1020] via-[#0B1020]/30 to-black/30"
                aria-hidden="true"
              />

              {/* Top-left badge */}
              <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2 pr-12">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white shadow-lg">
                  <Sparkles className="h-3.5 w-3.5" />
                  Winter-Gewinnspiel
                </span>
                <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-slate-100 ring-1 ring-white/20 backdrop-blur-md">
                  Nur für registrierte Nutzer auf dumbospizza.de · Ab 18 J.
                </span>
                {isPreviewMode && (
                  <span className="rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-slate-950">
                    Предпросмотр (акция выключена)
                  </span>
                )}
              </div>

              {ps5Promo.campaign.popupImageIsSymbolbild && (
                <span className="absolute bottom-3 right-4 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300 ring-1 ring-white/15 backdrop-blur-sm">
                  Symbolbild
                </span>
              )}
            </div>

            {/* Content body */}
            <div className="relative -mt-4 space-y-4 px-5 pb-6 sm:px-7 sm:pb-7">
              <div>
                <h2 className="text-2xl font-black leading-tight tracking-tight text-white sm:text-[28px]">
                  Sticker sammeln &amp;{' '}
                  <span className="bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 bg-clip-text text-transparent">
                    PlayStation 5*
                  </span>{' '}
                  freischalten!
                </h2>

                {/* 3 компактных чипа механики */}
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-white/[0.06] px-2 py-2 ring-1 ring-white/10">
                    <div className="text-[11px] text-slate-400">Pro Bestellung</div>
                    <div className="mt-0.5 text-xs font-extrabold text-white sm:text-sm">
                      ab {ps5Promo.campaign.minOrderEur} € = 1 🍕
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.06] px-2 py-2 ring-1 ring-white/10">
                    <div className="text-[11px] text-slate-400">Sammelkarte</div>
                    <div className="mt-0.5 text-xs font-extrabold text-amber-300 sm:text-sm">
                      {ps5Promo.campaign.stickersPerTicket} Sticker = 1 Los
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.06] px-2 py-2 ring-1 ring-white/10">
                    <div className="text-[11px] text-slate-400">Ab 3 Stickern</div>
                    <div className="mt-0.5 text-xs font-extrabold text-emerald-300 sm:text-sm">
                      −{ps5Promo.campaign.consolationDiscountPct} % Trostpreis
                    </div>
                  </div>
                </div>
              </div>

              {/* Обязательное прозрачное условие прямо в первом экране (§ 5 UWG Blickfangteilhabe) */}
              <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-slate-200">
                <strong className="text-sky-300">*Community-Ziel:</strong> Sammeln alle Teilnehmer
                zusammen mindestens{' '}
                <strong className="text-white">
                  {ps5Promo.campaign.ps5UnlockTickets} bestätigte Lose
                </strong>
                , verlosen wir{' '}
                <strong className="text-white">1 × {ps5Promo.campaign.prizeTitle}</strong> —
                darunter ein{' '}
                <strong className="text-amber-300">
                  100-€-Paket ({ps5Promo.campaign.fallbackVoucherCount} ×{' '}
                  {ps5Promo.campaign.fallbackVoucherAmountEur} € Gutscheine)
                </strong>
                !{' '}
                <span className="text-rose-300 font-semibold">
                  Gilt nur für registrierte Kunden (Mein Konto) auf dumbospizza.de — Gast- und
                  Lieferando-Käufe zählen nicht.
                </span>
              </div>

              <Ps5ProgressBar
                totalConfirmedTickets={ps5Promo.totalConfirmedTickets}
                ps5UnlockTickets={ps5Promo.campaign.ps5UnlockTickets}
                collectEndsAt={ps5Promo.campaign.collectEndsAt}
                compact
                dark
              />

              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                <Link
                  href="/menu"
                  onClick={close}
                  className="flex-1 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-3 text-center text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-amber-600"
                >
                  Jetzt bestellen &amp; sammeln
                </Link>
                <Link
                  href="/aktion-ps5"
                  onClick={close}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/[0.07] px-4 py-3 text-center text-sm font-bold text-white transition hover:bg-white/15"
                >
                  <Ticket className="h-4 w-4 text-amber-300" />
                  Meine Sticker &amp; Infos
                </Link>
              </div>

              <p className="text-center text-[10px] leading-relaxed text-slate-400">
                Nur für registrierte Nutzer auf dumbospizza.de (Lieferando &amp; Gastbestellungen
                ausgeschlossen · 1 Sticker pro Bestellung ab {ps5Promo.campaign.minOrderEur} €
                Netto-Warenwert ohne Liefergebühr/Pfand) · Sammelzeitraum bis
                28.02.2027 · Ziehung am 01.03.2027 ·
                Veranstalter: Weisses Haus GmbH (steht in keiner Verbindung zu Sony Interactive
                Entertainment Inc.) ·{' '}
                <Link
                  href="/teilnahmebedingungen-ps5"
                  onClick={close}
                  className="font-semibold text-slate-200 underline hover:text-white"
                >
                  Teilnahmebedingungen &amp; Datenschutz
                </Link>
              </p>
            </div>
          </div>
        )}

        {/* Дополнительные стандартные акции (если включены в модалке) */}
        {promotions.length > 0 && (
          <div className={ps5Promo ? 'rounded-b-3xl bg-white p-5 text-gray-900 sm:p-6' : 'p-6 pt-10'}>
            <h2 className="mb-4 text-center text-xl font-bold text-primary-700">
              {ps5Promo ? 'Weitere aktuelle Angebote' : 'Aktuelle Angebote'}
            </h2>
            <div className="space-y-5">
              {promotions.map((p) => {
                const img = promoImageUrl(p);
                const hint = scheduleHint(p);
                return (
                  <div key={p.id} className="overflow-hidden rounded-lg border">
                    {img && (
                      <div className="relative h-40 w-full bg-gray-100">
                        <SafeImage src={img} alt={p.name} className="h-full w-full object-cover" />
                      </div>
                    )}
                    <div className="p-4">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="rounded bg-primary-600 px-2 py-1 text-xs font-bold text-white">
                          {p.badgeText || 'TOP DEAL'}
                        </span>
                        {hint && <span className="text-xs text-gray-500">{hint}</span>}
                      </div>
                      <h3 className="text-lg font-bold">{p.name}</h3>
                      {p.description && (
                        <p className="mt-1 text-sm text-gray-600">{p.description}</p>
                      )}
                      <Link
                        href={`/angebote/${p.slug}`}
                        prefetch
                        onClick={() => {
                          trackPromotionEvent(p.id, 'click').catch(() => {});
                          close();
                        }}
                        className="mt-4 inline-block w-full rounded-md bg-primary-600 py-2 text-center text-white hover:bg-primary-700"
                      >
                        Zum Angebot
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {!ps5Promo && (
              <Link
                href="/menu"
                onClick={close}
                className="mt-6 block w-full rounded-md border border-primary-600 py-2 text-center text-primary-600 hover:bg-primary-50"
              >
                Jetzt bestellen
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
