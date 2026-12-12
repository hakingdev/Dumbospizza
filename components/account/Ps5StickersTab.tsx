'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { Ps5StickerCard } from '../ps5-promo/Ps5StickerCard';
import { Ps5ProgressBar } from '../ps5-promo/Ps5ProgressBar';
import type {
  ParticipantCardView,
  PublicCampaignProgress,
} from '../../lib/ps5-promo/service';

export default function Ps5StickersTab() {
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<PublicCampaignProgress | null>(null);
  const [card, setCard] = useState<ParticipantCardView | null>(null);

  useEffect(() => {
    fetch('/api/ps5-promo/status')
      .then((r) => r.json())
      .then((d) => {
        if (d?.success) {
          setProgress(d);
          setCard(d.myCard || null);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-primary-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {progress && (
        <Ps5ProgressBar
          totalConfirmedTickets={progress.totalConfirmedTickets}
          ps5UnlockTickets={progress.campaign.ps5UnlockTickets}
          collectEndsAt={progress.campaign.collectEndsAt}
        />
      )}

      {card ? (
        <Ps5StickerCard card={card} />
      ) : (
        <div className="rounded-xl border bg-white p-6 text-center text-sm text-gray-600">
          Hinterlege deine Telefonnummer im Profil oder gib eine Bestellung ab 30,00 € auf, um
          Sticker für das PS5-Gewinnspiel zu sammeln.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 text-xs text-gray-600">
        <span>Alle Regeln &amp; Details zur Aktion (14.12.2026 – 31.01.2027):</span>
        <div className="flex gap-3 font-bold">
          <Link href="/aktion-ps5" className="text-primary-600 underline">
            Zur Aktionsseite
          </Link>
          <Link href="/teilnahmebedingungen-ps5" className="text-gray-700 underline">
            Teilnahmebedingungen
          </Link>
        </div>
      </div>
    </div>
  );
}
