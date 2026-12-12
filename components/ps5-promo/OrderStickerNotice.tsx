'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { computeEligibleOrderAmountEur } from '../../lib/ps5-promo/rules';

export function OrderStickerNotice({ order }: { order: any }) {
  const [serverData, setServerData] = useState<{
    isAcceptingOrdersNow: boolean;
    stickersPerTicket: number;
    eurPerSticker: number;
    minOrderEur: number;
    orderStickers: { stickers: number; status: 'pending' | 'confirmed' | null } | null;
  } | null>(null);

  useEffect(() => {
    if (!order?.orderNumber && !order?.id && !order?._id) return;
    const qs = order?.orderNumber
      ? `orderNumber=${encodeURIComponent(order.orderNumber)}`
      : `orderId=${encodeURIComponent(order._id || order.id)}`;
    fetch(`/api/ps5-promo/status?${qs}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.success) {
          setServerData({
            isAcceptingOrdersNow: Boolean(d.isAcceptingOrdersNow),
            stickersPerTicket: d.campaign?.stickersPerTicket ?? 15,
            eurPerSticker: d.campaign?.eurPerSticker ?? 30,
            minOrderEur: d.campaign?.minOrderEur ?? 30,
            orderStickers: d.orderStickers || null,
          });
        }
      })
      .catch(() => {});
  }, [order?.orderNumber, order?.id, order?._id, order?.status]);

  if (!order || order.status === 'cancelled' || !serverData) return null;

  const hasRecordedStickers = (serverData.orderStickers?.stickers ?? 0) > 0;
  if (!hasRecordedStickers && !serverData.isAcceptingOrdersNow) return null;

  const eligibleEur = computeEligibleOrderAmountEur(order);
  const clientFallbackStickers =
    eligibleEur >= serverData.minOrderEur
      ? Math.floor(eligibleEur / serverData.eurPerSticker)
      : 0;
  const count = serverData.orderStickers?.stickers ?? clientFallbackStickers;
  if (count <= 0) return null;

  const isConfirmed =
    serverData.orderStickers?.status === 'confirmed' || order.status === 'completed';

  return (
    <div className="my-4 rounded-xl border border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 p-4 text-left text-sm text-gray-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-orange-900">
          🎮 PS5-Gewinnspiel: +{count} Sticker für diese Bestellung
        </p>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
            isConfirmed
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-amber-200/70 text-amber-900'
          }`}
        >
          {isConfirmed ? '✓ Bestätigt' : '⏳ Gutschrift nach Lieferung/Abholung'}
        </span>
      </div>
      <p className="mt-1 text-xs text-gray-700">
        {serverData.stickersPerTicket} Sticker = 1 Gewinnlos.{' '}
        <Link href="/aktion-ps5" className="font-bold text-orange-700 underline">
          Sammelkarte &amp; Community-Stand ansehen →
        </Link>
      </p>
    </div>
  );
}
