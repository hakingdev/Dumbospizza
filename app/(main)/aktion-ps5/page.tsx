'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Gift, HelpCircle, Search, ShieldCheck, Sparkles, Ticket } from 'lucide-react';
import { SafeImage } from '../../../components/SafeImage';
import { Ps5ProgressBar } from '../../../components/ps5-promo/Ps5ProgressBar';
import { Ps5StickerCard } from '../../../components/ps5-promo/Ps5StickerCard';
import type {
  ParticipantCardView,
  PublicCampaignProgress,
} from '../../../lib/ps5-promo/service';

export default function AktionPs5Page() {
  const [progress, setProgress] = useState<PublicCampaignProgress | null>(null);
  const [myCard, setMyCard] = useState<ParticipantCardView | null>(null);
  const [guestCard, setGuestCard] = useState<ParticipantCardView | null>(null);
  const [loading, setLoading] = useState(true);

  const [phone, setPhone] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/ps5-promo/status')
      .then((r) => r.json())
      .then((data) => {
        if (data?.success) {
          setProgress(data);
          if (data.myCard) setMyCard(data.myCard);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleGuestLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await fetch('/api/ps5-promo/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, orderNumber }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setLookupError(data?.error || 'Kombination nicht gefunden.');
        setGuestCard(null);
      } else {
        setGuestCard(data.card);
      }
    } catch {
      setLookupError('Verbindungsfehler. Bitte versuche es erneut.');
    } finally {
      setLookupLoading(false);
    }
  };

  const campaign = progress?.campaign;
  const displayedCard = guestCard || myCard;

  if (!loading && progress && !progress.isVisibleOnStorefront && !displayedCard) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
          <span className="inline-block rounded-full bg-gray-100 px-3 py-1 text-xs font-bold uppercase text-gray-600">
            Gewinnspiel-Information
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-gray-900">
            Dieses Gewinnspiel ist derzeit nicht aktiv
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Sobald unsere nächste Sammelaktion startet, findest du hier alle Infos, den
            Community-Fortschritt und deine digitale Sammelkarte.
          </p>
          <Link
            href="/menu"
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-primary-600 px-6 py-3 text-sm font-bold text-white hover:bg-primary-700"
          >
            Zur Speisekarte
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 pb-16">
      {/* Hero */}
      <section className="bg-gradient-to-br from-slate-900 via-indigo-950 to-orange-950 py-10 text-white sm:py-14">
        <div className="container mx-auto max-w-5xl px-4">
          <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
            <div className="md:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-orange-500 px-3 py-1 text-xs font-extrabold uppercase tracking-wider">
                  14.12.2026 – 31.01.2027
                </span>
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-slate-200">
                  Nur auf dumbospizza.de (kein Lieferando) · Ab 18 J.
                </span>
              </div>

              <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">
                Sticker sammeln &amp; gemeinsam die PlayStation 5* freischalten!
              </h1>

              <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
                Bestelle direkt über unsere Website <strong>dumbospizza.de</strong> (Lieferung &amp;
                Selbstabholung): Für jede vollen{' '}
                <strong>{campaign?.eurPerSticker ?? 30} € Netto-Warenwert</strong> bekommst du{' '}
                <strong>1 Sticker</strong>.{' '}
                <strong>{campaign?.stickersPerTicket ?? 15} Sticker = 1 Gewinnlos</strong>!{' '}
                <span className="text-rose-300 font-semibold">
                  Hinweis: Käufe über Lieferando oder andere Lieferportale werden nicht
                  berücksichtigt.
                </span>
              </p>

              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-100 sm:text-sm">
                <strong>*Transparente Community-Regel:</strong> Erreichen alle Teilnehmer zusammen
                bis zur Ziehung mindestens{' '}
                <strong>{campaign?.ps5UnlockTickets ?? 15} bestätigte Lose</strong>, verlosen wir{' '}
                <strong>1 × {campaign?.prizeTitle ?? 'Sony PlayStation 5 Digital Edition (Slim)'}</strong>.
                Werden weniger als {campaign?.ps5UnlockTickets ?? 15} Lose erreicht, verlosen wir
                stattdessen ein{' '}
                <strong>
                  100-€-Gutscheinpaket ({campaign?.fallbackVoucherCount ?? 4} ×{' '}
                  {campaign?.fallbackVoucherAmountEur ?? 25} € Gutscheine)
                </strong>
                !
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/menu"
                  className="inline-flex items-center justify-center rounded-xl bg-orange-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-600"
                >
                  Jetzt bestellen &amp; Sticker sammeln
                </Link>
                <Link
                  href="/teilnahmebedingungen-ps5"
                  className="text-xs font-semibold text-slate-300 underline hover:text-white"
                >
                  Vollständige Teilnahmebedingungen lesen
                </Link>
              </div>
            </div>

            <div className="md:col-span-5">
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl">
                <SafeImage
                  src={
                    campaign?.popupImageUrl &&
                    campaign.popupImageUrl !== '/images/ps5-aktion-symbolbild.svg'
                      ? campaign.popupImageUrl
                      : '/images/ps5-aktion-hero.jpg'
                  }
                  alt={campaign?.prizeTitle || 'Sony PlayStation 5 Digital Edition'}
                  className="h-full w-full object-cover object-center"
                />
                {(campaign?.popupImageIsSymbolbild ?? true) && (
                  <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/75 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-200 ring-1 ring-white/15 backdrop-blur-sm">
                    Symbolbild
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto max-w-5xl space-y-10 px-4 pt-8">
        {/* Результат розыгрыша, если уже проведён */}
        {progress?.activeDraw && (
          <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-6 shadow-sm">
            <span className="inline-block rounded-full bg-emerald-600 px-3 py-1 text-xs font-extrabold uppercase text-white">
              Ziehungsergebnis vom{' '}
              {new Date(progress.activeDraw.executedAt).toLocaleDateString('de-DE')}
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-emerald-950">
              Gewinner-Los: {progress.activeDraw.winnerPublicLabel}
            </h2>
            <p className="mt-1 text-sm text-emerald-900">
              Verlost unter insgesamt {progress.activeDraw.totalTickets} gültigen Losen · Hauptpreis:{' '}
              <strong>
                {progress.activeDraw.prizeType === 'ps5'
                  ? campaign?.prizeTitle || 'Sony PlayStation 5 Digital Edition'
                  : '4 × 25 € Dumbos-Pizza-Gutscheinpaket (100 €)'}
              </strong>
              . Prüfe unten deine Sammelkarte auf persönliche Gewinn- oder 10-%-Trostpreis-Codes!
            </p>
          </div>
        )}

        {/* Общая шкала PS5 freischalten */}
        <section>
          <Ps5ProgressBar
            totalConfirmedTickets={progress?.totalConfirmedTickets ?? 0}
            ps5UnlockTickets={campaign?.ps5UnlockTickets ?? 15}
            collectEndsAt={campaign?.collectEndsAt}
          />
        </section>

        {/* Карточка участника + форма проверки */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            {displayedCard ? (
              <Ps5StickerCard card={displayedCard} />
            ) : (
              <div className="flex h-full flex-col justify-center rounded-2xl border-2 border-dashed border-amber-300 bg-white p-6 text-center sm:p-8">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 text-orange-600">
                  <Ticket className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-xl font-extrabold text-gray-900">
                  Deine digitale {campaign?.stickersPerTicket ?? 15}er-Sammelkarte
                </h2>
                <p className="mt-2 text-sm text-gray-600">
                  {loading
                    ? 'Lade deinen aktuellen Sticker-Stand…'
                    : 'Gib rechts deine Telefonnummer und eine beliebige eigene Bestellnummer ein (oder melde dich in „Mein Konto“ an), um deine Sticker, Lose und Gutscheincodes zu sehen.'}
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 text-gray-900">
                <Search className="h-5 w-5 text-orange-600" />
                <h2 className="text-lg font-extrabold">Sticker-Stand abfragen</h2>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-gray-500">
                Zum Schutz deiner Privatsphäre fragen wir neben der Telefonnummer eine beliebige
                eigene Bestellnummer ab. Es werden keine Namen oder Adressen angezeigt.
              </p>

              <form onSubmit={handleGuestLookup} className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="ps5-phone"
                    className="block text-xs font-bold uppercase tracking-wide text-gray-700"
                  >
                    Telefonnummer aus deiner Bestellung
                  </label>
                  <input
                    id="ps5-phone"
                    type="tel"
                    required
                    placeholder="z. B. 0151 23456789"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ps5-order"
                    className="block text-xs font-bold uppercase tracking-wide text-gray-700"
                  >
                    Beliebige eigene Bestellnummer
                  </label>
                  <input
                    id="ps5-order"
                    type="text"
                    required
                    placeholder="z. B. DP-20261214-001"
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200"
                  />
                </div>

                {lookupError && (
                  <p className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700">
                    {lookupError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="w-full rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-gray-800 disabled:opacity-50"
                >
                  {lookupLoading ? 'Wird geprüft…' : 'Meine Sammelkarte anzeigen'}
                </button>
              </form>
            </div>
          </div>
        </section>

        {/* So funktioniert's (4 шага) */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-2xl font-extrabold text-gray-900">So funktioniert’s</h2>
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-orange-50/70 p-4">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-orange-600 text-sm font-extrabold text-white">
                1
              </span>
              <h3 className="mt-3 font-bold text-gray-900">
                Auf dumbospizza.de bestellen (ab 30 €)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                Nur für Website-Bestellungen auf <strong>dumbospizza.de</strong> (Lieferung &amp;
                Abholung; <strong>keine Lieferando-Bestellungen</strong>): Pro vollen 30,00 €
                Netto-Warenwert gibt’s 1 Sticker. Neukunden erhalten +1 Bonus-Sticker ab 30 €!
              </p>
            </div>

            <div className="rounded-xl bg-orange-50/70 p-4">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-orange-600 text-sm font-extrabold text-white">
                2
              </span>
              <h3 className="mt-3 font-bold text-gray-900">
                {campaign?.stickersPerTicket ?? 15} Sticker = 1 Los
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                Sobald deine Bestellung abgeschlossen ist, werden die Sticker deiner Telefonnummer
                bestätigt. Je {campaign?.stickersPerTicket ?? 15} Sticker ergeben automatisch 1
                Gewinnlos — ohne Limit!
              </p>
            </div>

            <div className="rounded-xl bg-orange-50/70 p-4">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-orange-600 text-sm font-extrabold text-white">
                3
              </span>
              <h3 className="mt-3 font-bold text-gray-900">Gemeinsam PS5 freischalten</h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                Sammeln alle zusammen mindestens 15 Lose, verlosen wir die Sony PlayStation 5
                Digital Edition. Darunter verlosen wir 4 × 25 € Dumbos-Pizza-Gutscheine (100 €)!
              </p>
            </div>

            <div className="rounded-xl bg-orange-50/70 p-4">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-orange-600 text-sm font-extrabold text-white">
                4
              </span>
              <h3 className="mt-3 font-bold text-gray-900">Live-Ziehung am 01.02.2027</h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                Am 01.02.2027 um 18:00 Uhr ziehen wir 1 Gewinner per Zufallsgenerator (random.org
                anhand anonymisierter Losnummern 1–N). Ab 3 Stickern gibt’s zudem 10 % Trostpreis!
              </p>
            </div>
          </div>

          {/* Мини-калькулятор */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 font-bold text-gray-800">
              <Sparkles className="h-4 w-4 text-orange-500" />
              Sticker-Rechner (Netto-Warenwert nach Rabatten):
            </div>
            <div className="flex flex-wrap gap-2 font-semibold text-gray-700">
              <span className="rounded-lg bg-white px-3 py-1 ring-1 ring-gray-200">
                30,00 € = <strong>1 Sticker</strong>
              </span>
              <span className="rounded-lg bg-white px-3 py-1 ring-1 ring-gray-200">
                60,00 € = <strong>2 Sticker</strong>
              </span>
              <span className="rounded-lg bg-white px-3 py-1 ring-1 ring-gray-200">
                90,00 € = <strong>3 Sticker</strong>
              </span>
              <span className="rounded-lg bg-emerald-50 px-3 py-1 text-emerald-800 ring-1 ring-emerald-200">
                1. Bestellung überhaupt (ab 30 €) = <strong>+1 Bonus-Sticker</strong>
              </span>
            </div>
          </div>
        </section>

        {/* Краткий FAQ + Юр. уведомление */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 text-xs leading-relaxed text-gray-600 shadow-sm sm:text-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-bold text-gray-900">
                Rechtliche Hinweise &amp; Teilnahmebedingungen
              </p>
              <p>
                Veranstalter: <strong>Weisses Haus GmbH (Dumbos Pizza)</strong>, Kurhausstr. 11-A,
                97688 Bad Kissingen. Teilnahme ab 18 Jahren mit Wohnsitz in Deutschland.
                Sammelzeitraum: 14.12.2026 (00:00 Uhr) bis 31.01.2027 (23:59 Uhr), Abschluss der
                Bestellung bis 01.02.2027 (17:30 Uhr), Ziehung am 01.02.2027 (18:00 Uhr).{' '}
                <strong>
                  Teilnahmeberechtigt sind ausschließlich Bestellungen über die Website
                  dumbospizza.de — Käufe über Lieferando und Drittplattformen werden nicht
                  berücksichtigt.
                </strong>
              </p>
              <p className="text-xs text-gray-500">
                Dieses Gewinnspiel steht in keiner Verbindung zu Sony Interactive Entertainment
                Inc., Instagram / Meta Platforms Ireland Ltd., Apple Inc. oder Google LLC und wird
                von diesen weder gesponsert noch unterstützt. „PlayStation“ und „PS5“ sind
                eingetragene Marken der Sony Interactive Entertainment Inc.
              </p>
            </div>
            <Link
              href="/teilnahmebedingungen-ps5"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-gray-300 bg-gray-50 px-4 py-2.5 text-xs font-bold text-gray-800 hover:bg-gray-100"
            >
              <ShieldCheck className="h-4 w-4 text-orange-600" />
              Alle Teilnahmebedingungen (§§ 1–12)
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
