"use client";

import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { mountSnowGL } from './snow-gl';

/**
 * Полноэкранный WebGL-снегопад зимней витрины.
 * Монтируется только на витринных страницах при включённом Weihnachts-режиме;
 * при prefers-reduced-motion отключается, оставляя статичные сугробы и зимнее оформление.
 */
export default function WeihnachtsLayer() {
  const reduce = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (reduce || !canvasRef.current) return;
    const ctrl = mountSnowGL(canvasRef.current);
    return () => ctrl?.destroy();
  }, [reduce]);

  if (reduce) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[45] h-full w-full"
    />
  );
}
