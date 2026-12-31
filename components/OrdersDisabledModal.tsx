"use client";

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useKitchenBlocks } from '../lib/contexts/KitchenBlocksContext';
import { ORDERS_DISABLED_MESSAGE, ORDERS_DISABLED_TITLE } from '../lib/orders/intake';

/**
 * Приём заказов выключен в админке: попап при входе на сайт и ещё раз — на
 * корзине и чекауте. Попытку положить товар в корзину тоже ведут сюда
 * (showOrdersDisabledNotice). Меню при этом остаётся доступным для просмотра.
 */
export default function OrdersDisabledModal() {
  const pathname = usePathname();
  const { ordersDisabled, ordersDisabledNoticeOpen, showOrdersDisabledNotice, closeOrdersDisabledNotice } =
    useKitchenBlocks();

  const orderingPath = pathname === '/cart' || pathname === '/checkout' ? pathname : '';

  useEffect(() => {
    if (ordersDisabled) showOrdersDisabledNotice();
  }, [ordersDisabled, orderingPath, showOrdersDisabledNotice]);

  const open = ordersDisabled && ordersDisabledNoticeOpen;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeOrdersDisabledNotice();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeOrdersDisabledNotice]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="orders-disabled-title"
      onClick={closeOrdersDisabledNotice}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="orders-disabled-title" className="mb-3 text-xl font-bold text-gray-900">
          {ORDERS_DISABLED_TITLE}
        </h2>
        <p className="mb-6 text-base leading-6 text-gray-700">{ORDERS_DISABLED_MESSAGE}</p>
        <button
          type="button"
          autoFocus
          onClick={closeOrdersDisabledNotice}
          className="min-h-[44px] w-full rounded-lg bg-primary-600 px-4 py-3 font-medium text-white transition-colors hover:bg-primary-700"
        >
          Verstanden
        </button>
      </div>
    </div>
  );
}
