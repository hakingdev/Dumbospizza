'use client';

import Link from 'next/link';
import { SafeImage } from '../SafeImage';
import { Ps5ProgressBar } from './Ps5ProgressBar';
import { usePs5PromoStatus } from '../../lib/ps5-promo/use-ps5-status';

export function Ps5HomeBanner() {
  const { status } = usePs5PromoStatus();

  if (!status || !status.isVisibleOnStorefront) return null;

  const { campaign, totalConfirmedTickets } = status;

  return (
    <section className="container mx-auto px-4 pt-6 pb-2">
      <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-orange-950 text-white shadow-xl">
        <div className="grid grid-cols-1 items-center gap-6 p-6 md:grid-cols-12 sm:p-8">
          <div className="md:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-orange-500 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
                Gewinnspiel · bis 31.01.2027
              </span>
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-slate-200">
                Nur für registrierte Kunden auf dumbospizza.de · Kein Lieferando · Ab 18 J.
              </span>
            </div>

            <h2 className="text-2xl font-extrabold leading-tight sm:text-3xl">
              Sticker sammeln &amp; gemeinsam die PlayStation 5* freischalten!
            </h2>

            <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
              Exklusiv für <strong>registrierte Nutzer („Mein Konto“)</strong> bei Direktbestellung
              auf <strong>dumbospizza.de</strong> (Gastbestellungen &amp; Lieferando-Käufe werden
              nicht berücksichtigt): Für jede vollen{' '}
              <strong>{campaign.eurPerSticker} € Netto-Warenwert</strong> (ab{' '}
              {campaign.minOrderEur} € Bestellwert) bekommst du <strong>1 Sticker</strong>.{' '}
              <strong>{campaign.stickersPerTicket} Sticker = 1 Los</strong>.{' '}
              <span className="text-amber-300">
                *Ab {campaign.ps5UnlockTickets} gemeinsam gesammelten Losen verlosen wir 1 ×{' '}
                {campaign.prizeTitle} – darunter {campaign.fallbackVoucherCount} ×{' '}
                {campaign.fallbackVoucherAmountEur} € Dumbos-Pizza-Gutscheine!
              </span>
            </p>

            <Ps5ProgressBar
              totalConfirmedTickets={totalConfirmedTickets}
              ps5UnlockTickets={campaign.ps5UnlockTickets}
              collectEndsAt={campaign.collectEndsAt}
              dark
            />

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/aktion-ps5"
                className="inline-flex items-center justify-center rounded-xl bg-orange-500 px-5 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-orange-600"
              >
                So funktioniert’s &amp; meine Sticker
              </Link>
              <Link
                href="/teilnahmebedingungen-ps5"
                className="text-xs font-medium text-slate-300 underline hover:text-white"
              >
                Teilnahmebedingungen &amp; Datenschutz
              </Link>
            </div>
          </div>

          <div className="md:col-span-5">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl">
              <SafeImage
                src={
                  campaign.popupImageUrl &&
                  campaign.popupImageUrl !== '/images/ps5-aktion-symbolbild.svg'
                    ? campaign.popupImageUrl
                    : '/images/ps5-aktion-hero.jpg'
                }
                alt={campaign.prizeTitle}
                className="h-full w-full object-cover object-center"
              />
              {campaign.popupImageIsSymbolbild && (
                <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-200 ring-1 ring-white/15 backdrop-blur-sm">
                  Symbolbild
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] leading-snug text-slate-400">
              Veranstalter: Weisses Haus GmbH (Dumbos Pizza). Steht in keiner Verbindung zu Sony
              Interactive Entertainment Inc.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
