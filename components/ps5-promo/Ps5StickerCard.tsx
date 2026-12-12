'use client';

import { useState } from 'react';
import { Check, Copy, Ticket } from 'lucide-react';
import type { ParticipantCardView } from '../../lib/ps5-promo/service';

export function Ps5StickerCard({ card }: { card: ParticipantCardView }) {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const perTicket = Math.max(1, card.stickersPerTicket || 15);
  const filledInCurrent = card.stickersInCurrentCard;
  const pendingToShow = Math.min(perTicket - filledInCurrent, Math.max(0, card.pendingStickers));

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-white via-amber-50/40 to-orange-50 p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-700">
            Deine Sammelkarte · {card.phoneMasked}
          </span>
          <h3 className="mt-0.5 text-xl font-extrabold text-gray-900">
            {card.confirmedStickers} Sticker · {card.tickets}{' '}
            {card.tickets === 1 ? 'Los' : 'Lose'}
          </h3>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-3.5 py-1.5 text-sm font-extrabold text-white shadow-sm">
          <Ticket className="h-4 w-4" />
          {card.tickets} {card.tickets === 1 ? 'Gewinnlos' : 'Gewinnlose'}
        </div>
      </div>

      {/* 15 клеток карточки (сетка 3×5 как в супермаркете) */}
      <div className="mt-5 grid grid-cols-5 gap-2 sm:gap-3">
        {Array.from({ length: perTicket }).map((_, idx) => {
          const isConfirmed = idx < filledInCurrent;
          const isPending = !isConfirmed && idx < filledInCurrent + pendingToShow;

          if (isConfirmed) {
            return (
              <div
                key={idx}
                className="flex aspect-square flex-col items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-md ring-2 ring-orange-300 sm:rounded-2xl"
                title={`Sticker ${idx + 1}: Bestätigt`}
              >
                <span className="text-lg sm:text-2xl" aria-hidden="true">
                  🍕
                </span>
                <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wide sm:text-[10px]">
                  #{idx + 1} ✓
                </span>
              </div>
            );
          }

          if (isPending) {
            return (
              <div
                key={idx}
                className="flex aspect-square flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-400 bg-gray-100 text-gray-600 sm:rounded-2xl"
                title={`Sticker ${idx + 1}: Ausstehend (wird nach Lieferung/Abholung gutgeschrieben)`}
              >
                <span className="text-base opacity-60 sm:text-xl" aria-hidden="true">
                  ⏳
                </span>
                <span className="mt-0.5 text-[9px] font-bold sm:text-[10px]">Offen</span>
              </div>
            );
          }

          return (
            <div
              key={idx}
              className="flex aspect-square flex-col items-center justify-center rounded-xl border-2 border-dashed border-amber-300 bg-white/80 text-amber-400 sm:rounded-2xl"
            >
              <span className="text-sm font-extrabold sm:text-lg">{idx + 1}</span>
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-sm font-medium text-gray-700">
        Du hast <strong>{card.confirmedStickers} bestätigte Sticker</strong> und{' '}
        <strong>
          {card.tickets} {card.tickets === 1 ? 'Los' : 'Lose'}
        </strong>
        . Noch{' '}
        <strong>
          {card.stickersNeededForNextTicket} Sticker
        </strong>{' '}
        bis zu deinem {card.tickets === 0 ? 'ersten' : 'nächsten'} Los!
      </p>

      {card.pendingStickers > 0 && (
        <p className="mt-1.5 text-xs text-gray-600">
          ⏳ Zusätzlich <strong>{card.pendingStickers} Sticker ausstehend</strong> — werden
          automatisch bestätigt, sobald deine laufende Bestellung abgeschlossen ist.
        </p>
      )}

      {card.consolationEligible && card.personalCoupons.length === 0 && (
        <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
          🎁 Du hast bereits mindestens 3 Sticker: Falls du den Hauptpreis nicht gewinnst, ist dir
          der <strong>10-%-Trostpreis-Gutschein</strong> (einlösbar 02.02.–28.02.2027) sicher!
        </div>
      )}

      {card.personalCoupons.length > 0 && (
        <div className="mt-4 space-y-2 border-t border-amber-200 pt-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
            Deine persönlichen Aktionsgutscheine
          </h4>
          {card.personalCoupons.map((c) => (
            <div
              key={c.code}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                c.used
                  ? 'border-gray-200 bg-gray-100 text-gray-500'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-950'
              }`}
            >
              <div>
                <div className="font-mono text-sm font-extrabold">{c.code}</div>
                <div className="text-xs">
                  {c.discountType === 'fixed'
                    ? `${c.discountValue.toFixed(2).replace('.', ',')} € Gutschein`
                    : `${c.discountValue} % Trostpreis-Rabatt`}{' '}
                  · gültig bis {new Date(c.validTo).toLocaleDateString('de-DE')}
                  {c.used ? ' (bereits eingelöst)' : ''}
                </div>
              </div>
              {!c.used && (
                <button
                  type="button"
                  onClick={() => copyCode(c.code)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-800 shadow-sm ring-1 ring-emerald-300 hover:bg-emerald-100"
                >
                  {copiedCode === c.code ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Kopiert
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Code kopieren
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {card.history && card.history.length > 0 && (
        <div className="mt-5 border-t border-amber-200 pt-4">
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-600">
            Sticker-Verlauf
          </h4>
          <ul className="max-h-48 space-y-1.5 overflow-y-auto text-xs text-gray-700">
            {card.history.map((h) => (
              <li
                key={h.id}
                className="flex items-center justify-between rounded-lg bg-white/80 px-2.5 py-1.5"
              >
                <span>
                  {new Date(h.createdAt).toLocaleDateString('de-DE')}{' '}
                  {h.orderNumber ? `· Bestellung #${h.orderNumber}` : ''}
                  {h.reason === 'first_order_bonus' ? ' · Neukunden-Bonus' : ''}
                  {h.reason === 'cancel' ? ' · Storniert' : ''}
                  {h.status === 'pending' ? ' (ausstehend)' : ''}
                </span>
                <span
                  className={`font-bold ${
                    h.delta > 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {h.delta > 0 ? `+${h.delta}` : h.delta} Sticker
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
