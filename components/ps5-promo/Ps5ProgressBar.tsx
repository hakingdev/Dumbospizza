'use client';

import { useEffect, useState } from 'react';

export interface Ps5ProgressBarProps {
  totalConfirmedTickets: number;
  ps5UnlockTickets: number;
  collectEndsAt?: string;
  compact?: boolean;
  dark?: boolean;
}

function formatCountdown(targetIso: string, nowMs: number): string | null {
  const diff = new Date(targetIso).getTime() - nowMs;
  if (!Number.isFinite(diff) || diff <= 0) return 'Sammelphase beendet';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `Noch ${days} Tg. ${hours} Std.`;
  return `Noch ${hours} Std. ${mins} Min.`;
}

export function Ps5ProgressBar({
  totalConfirmedTickets,
  ps5UnlockTickets,
  collectEndsAt,
  compact = false,
  dark = false,
}: Ps5ProgressBarProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const target = Math.max(1, ps5UnlockTickets);
  const current = Math.max(0, totalConfirmedTickets);
  const unlocked = current >= target;
  const remaining = Math.max(0, target - current);
  const pct = Math.min(100, Math.round((current / target) * 100));
  const countdown = collectEndsAt && nowMs ? formatCountdown(collectEndsAt, nowMs) : null;

  return (
    <div
      className={`rounded-xl border ${
        dark
          ? 'border-white/20 bg-slate-900/80 text-white'
          : 'border-orange-200 bg-orange-50/80 text-gray-900'
      } ${compact ? 'p-3' : 'p-4 sm:p-5'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide">
        <span className={dark ? 'text-amber-300' : 'text-orange-700'}>
          {unlocked ? '🎮 Community-Ziel erreicht!' : '🎯 Community-Ziel: PS5 freischalten'}
        </span>
        {countdown && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              dark ? 'bg-white/15 text-slate-100' : 'bg-white text-gray-700 ring-1 ring-orange-200'
            }`}
          >
            ⏳ {countdown}
          </span>
        )}
      </div>

      <div
        className={`mt-2.5 h-3.5 w-full overflow-hidden rounded-full ${
          dark ? 'bg-slate-700' : 'bg-orange-200/70'
        }`}
        role="progressbar"
        aria-valuenow={current}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-label="Gesammelte Lose für die PS5"
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            unlocked
              ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
              : 'bg-gradient-to-r from-orange-500 via-amber-500 to-yellow-400'
          }`}
          style={{ width: `${Math.max(pct, current > 0 ? 6 : 0)}%` }}
        />
      </div>

      <p className={`mt-2 ${compact ? 'text-xs' : 'text-sm'} font-medium leading-snug`}>
        {unlocked ? (
          <>
            <strong>🎮 PS5 Digital Edition freigeschaltet!</strong> Bereits{' '}
            <strong>{current} Lose</strong> im Topf — jedes weitere Los erhöht deine Gewinnchance!
          </>
        ) : (
          <>
            <strong>
              {current} von {target} Losen
            </strong>{' '}
            gesammelt — noch <strong>{remaining} {remaining === 1 ? 'Los' : 'Lose'}</strong>, dann
            verlosen wir die <strong>Sony PlayStation 5 Digital Edition</strong> (darunter 4 × 25 €
            Gutscheine)!
          </>
        )}
      </p>
    </div>
  );
}
