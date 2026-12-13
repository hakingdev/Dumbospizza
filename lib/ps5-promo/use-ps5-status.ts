'use client';

import { useEffect, useState } from 'react';
import type {
  ParticipantCardView,
  PublicCampaignProgress,
} from './service';

export interface Ps5StatusPayload extends PublicCampaignProgress {
  success: boolean;
  isAuthenticated?: boolean;
  myCard?: ParticipantCardView | null;
}

let cachedPromise: Promise<Ps5StatusPayload | null> | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 15_000;

export function fetchPs5StatusCached(force = false): Promise<Ps5StatusPayload | null> {
  const now = Date.now();
  if (!force && cachedPromise && now - cachedAt < CACHE_TTL_MS) {
    return cachedPromise;
  }
  cachedAt = now;
  cachedPromise = fetch('/api/ps5-promo/status')
    .then((r) => r.json())
    .then((json) => (json?.success ? (json as Ps5StatusPayload) : null))
    .catch(() => null);
  return cachedPromise;
}

export function invalidatePs5StatusCache() {
  cachedPromise = null;
  cachedAt = 0;
}

export function usePs5PromoStatus() {
  const [status, setStatus] = useState<Ps5StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchPs5StatusCached()
      .then((res) => {
        if (!cancelled) setStatus(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { status, loading };
}
