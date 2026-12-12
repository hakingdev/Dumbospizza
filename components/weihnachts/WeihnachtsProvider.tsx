"use client";

import { createContext, ReactNode, useContext, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { isWeihnachtsSnowPath } from '../../lib/weihnachts/config';

type WeihnachtsState = {
  /** Флаг из админки: зимние шапка и подвал с сугробами, 🎄 в логотипе. */
  enabled: boolean;
  /** Витринная страница: зимнее небо и WebGL-снегопад. */
  snow: boolean;
};

const WeihnachtsContext = createContext<WeihnachtsState>({ enabled: false, snow: false });

// WebGL-снегопад грузится отдельным чанком и только при включённом режиме.
const WeihnachtsLayer = dynamic(() => import('./WeihnachtsLayer'), { ssr: false });

export function WeihnachtsProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const snow = enabled && isWeihnachtsSnowPath(pathname);

  useEffect(() => {
    const root = document.documentElement;
    if (snow) root.setAttribute('data-xm-zone', 'snow');
    else root.removeAttribute('data-xm-zone');
  }, [snow]);

  const value = useMemo(() => ({ enabled, snow }), [enabled, snow]);

  return (
    <WeihnachtsContext.Provider value={value}>
      {children}
      {snow && <WeihnachtsLayer />}
    </WeihnachtsContext.Provider>
  );
}

export function useWeihnachts() {
  return useContext(WeihnachtsContext);
}
