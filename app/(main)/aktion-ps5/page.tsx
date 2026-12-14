'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Sparkles, Ticket, UserCheck, UserPlus } from 'lucide-react';
import { SafeImage } from '../../../components/SafeImage';
import { Ps5ProgressBar } from '../../../components/ps5-promo/Ps5ProgressBar';
import { Ps5StickerCard } from '../../../components/ps5-promo/Ps5StickerCard';
import type {
  ParticipantCardView,
  PublicCampaignProgress,
} from '../../../lib/ps5-promo/service';

export default function AktionPs5Page() {
  const [progress, setProgress] = useState<PublicCampaignProgress | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [myCard, setMyCard] = useState<ParticipantCardView | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/ps5-promo/status')
      .then((r) => r.json())
      .then((data) => {
        if (data?.success) {
          setProgress(data);
          setIsAuthenticated(Boolean(data.isAuthenticated));
          if (data.myCard) setMyCard(data.myCard);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const campaign = progress?.campaign;

  if (!loading && progress && !progress.isVisibleOnStorefront && !myCard) {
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
                  14.12.2026 – 28.02.2027
                </span>
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-slate-200">
                  Nur für registrierte Kunden auf dumbospizza.de · Ab 18 J.
                </span>
              </div>

              <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">
                Sticker sammeln &amp; gemeinsam die PlayStation 5* freischalten!
              </h1>

              <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
                Exklusiv für <strong>registrierte Nutzer („Mein Konto“)</strong> bei
                Direktbestellung über unsere Website <strong>dumbospizza.de</strong> (Lieferung
                &amp; Selbstabholung): Pro Bestellung ab{' '}
                <strong>{campaign?.minOrderEur ?? 30} € Netto-Warenwert</strong> bekommst du{' '}
                <strong>1 Sticker</strong> (1 Bestellung ab {campaign?.minOrderEur ?? 30} € = 1
                Sticker).{' '}
                <strong>{campaign?.stickersPerTicket ?? 15} Sticker = 1 Gewinnlos</strong>!{' '}
                <span className="font-semibold text-rose-300">
                  Hinweis: Gastbestellungen ohne Konto sowie Käufe über Lieferando werden nicht
                  berücksichtigt.
                </span>
              </p>

              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-100 sm:text-sm">
                <strong>*Transparente Community-Regel:</strong> Erreichen alle Teilnehmer zusammen
                bis zur Ziehung mindestens{' '}
                <strong>{campaign?.ps5UnlockTickets ?? 15} bestätigte Lose</strong>, verlosen wir{' '}
                <strong>
                  1 × {campaign?.prizeTitle ?? 'Sony PlayStation 5 Digital Edition (Slim)'}
                </strong>
                . Werden weniger als {campaign?.ps5UnlockTickets ?? 15} Lose erreicht, verlosen wir
                stattdessen ein{' '}
                <strong>
                  100-€-Gutscheinpaket ({campaign?.fallbackVoucherCount ?? 4} ×{' '}
                  {campaign?.fallbackVoucherAmountEur ?? 25} € Gutscheine)
                </strong>
                !
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {isAuthenticated ? (
                  <Link
                    href="/menu"
                    className="inline-flex items-center justify-center rounded-xl bg-orange-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-600"
                  >
                    Jetzt bestellen &amp; Sticker sammeln
                  </Link>
                ) : (
                  <Link
                    href="/account"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg transition hover:bg-orange-600"
                  >
                    <UserPlus className="h-4 w-4" />
                    Kundenkonto erstellen / Anmelden
                  </Link>
                )}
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
              Verlost unter insgesamt {progress.activeDraw.totalTickets} gültigen Losen ·
              Hauptpreis:{' '}
              <strong>
                {progress.activeDraw.prizeType === 'ps5'
                  ? campaign?.prizeTitle || 'Sony PlayStation 5 Digital Edition'
                  : '4 × 25 € Dumbos-Pizza-Gutscheinpaket (100 €)'}
              </strong>
              . Melde dich in deinem Konto an, um deine persönlichen Gewinn- oder
              10-%-Trostpreis-Codes zu sehen!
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

        {/* Карточка зарегистрированного участника ИЛИ призыв зарегистрироваться / войти */}
        <section>
          {isAuthenticated && myCard ? (
            <Ps5StickerCard card={myCard} />
          ) : (
            <div className="rounded-2xl border-2 border-indigo-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
                <div className="md:col-span-8 space-y-3">
                  <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-indigo-800">
                    <UserCheck className="h-4 w-4" />
                    Teilnahme nur mit Kundenkonto („Mein Konto“)
                  </div>
                  <h2 className="text-2xl font-extrabold text-gray-900">
                    {loading
                      ? 'Lade deinen Konto-Status…'
                      : 'Melde dich an oder registriere dich kostenlos, um mitzusammeln!'}
                  </h2>
                  <p className="text-sm leading-relaxed text-gray-600">
                    Damit deine Sticker, Gewinnlose und persönlichen Gutscheincodes eindeutig und
                    sicher gespeichert werden, können <strong>nur registrierte Nutzer</strong> auf{' '}
                    <code>dumbospizza.de</code> am PS5-Gewinnspiel teilnehmen. Gastbestellungen ohne
                    Konto sowie Lieferando-Käufe erhalten keine Sticker.
                  </p>
                  <ul className="grid grid-cols-1 gap-2 pt-1 text-xs font-semibold text-gray-700 sm:grid-cols-3">
                    <li className="rounded-lg bg-gray-50 px-3 py-2 ring-1 ring-gray-200">
                      ✓ Digitale {campaign?.stickersPerTicket ?? 15}er-Sammelkarte im Konto
                    </li>
                    <li className="rounded-lg bg-gray-50 px-3 py-2 ring-1 ring-gray-200">
                      ✓ Gleichzeitig Treuepunkte sammeln
                    </li>
                    <li className="rounded-lg bg-gray-50 px-3 py-2 ring-1 ring-gray-200">
                      ✓ 100 % kostenlos (auch via Google / Apple)
                    </li>
                  </ul>
                </div>

                <div className="md:col-span-4 flex flex-col gap-3">
                  <Link
                    href="/account"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 text-center text-sm font-extrabold text-white shadow-md transition hover:bg-indigo-700"
                  >
                    <UserPlus className="h-4 w-4" />
                    Jetzt anmelden / Konto erstellen
                  </Link>
                  <Link
                    href="/menu"
                    className="inline-flex items-center justify-center rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-center text-xs font-bold text-gray-700 hover:bg-gray-50"
                  >
                    Speisekarte ansehen
                  </Link>
                </div>
              </div>
            </div>
          )}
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
                Mit Kundenkonto auf dumbospizza.de bestellen
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                Melde dich in <strong>„Mein Konto“</strong> an und bestelle auf{' '}
                <strong>dumbospizza.de</strong> (keine Gast- oder Lieferando-Bestellungen): Jede
                Bestellung ab {campaign?.minOrderEur ?? 30},00 € Netto-Warenwert bringt dir genau{' '}
                <strong>1 Sticker</strong>!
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
                Sobald deine Bestellung abgeschlossen ist, werden die Sticker deinem Konto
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
              <h3 className="mt-3 font-bold text-gray-900">Live-Ziehung am 01.03.2027</h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                Am 01.03.2027 um 18:00 Uhr ziehen wir 1 Gewinner per Zufallsgenerator (random.org
                anhand anonymisierter Losnummern 1–N). Ab 3 Stickern gibt’s zudem 10 % Trostpreis!
              </p>
            </div>
          </div>

          {/* Мини-памятка начисления */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 font-bold text-gray-800">
              <Sparkles className="h-4 w-4 text-orange-500" />
              Sticker-Regel (Netto-Warenwert nach Rabatten):
            </div>
            <div className="flex flex-wrap gap-2 font-semibold text-gray-700">
              <span className="rounded-lg bg-white px-3 py-1 ring-1 ring-gray-200">
                Unter 30,00 € = <strong>0 Sticker</strong>
              </span>
              <span className="rounded-lg bg-white px-3 py-1 ring-1 ring-gray-200">
                1 Bestellung ab 30,00 € (auch 60 € / 90 €) = <strong>1 Sticker</strong>
              </span>
              <span className="rounded-lg bg-white px-3 py-1 ring-1 ring-gray-200">
                15 Bestellungen ab 30,00 € = <strong>15 Sticker = 1 Los</strong>
              </span>
              <span className="rounded-lg bg-emerald-50 px-3 py-1 text-emerald-800 ring-1 ring-emerald-200">
                Ab {campaign?.consolationMinStickers ?? 3} Stickern ={' '}
                <strong>−{campaign?.consolationDiscountPct ?? 10} % Trostpreis</strong>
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
                97688 Bad Kissingen. Teilnahme ab 18 Jahren mit Wohnsitz in Deutschland.{' '}
                <strong>
                  Teilnahmeberechtigt sind ausschließlich auf dumbospizza.de registrierte Nutzer mit
                  eigenem Kundenkonto („Mein Konto“) — Gastbestellungen ohne Konto sowie Käufe über
                  Lieferando und Drittplattformen werden nicht berücksichtigt.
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
