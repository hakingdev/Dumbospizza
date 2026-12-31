'use client';

/** Большая кнопка «Выключить / включить приём заказов» (обе админки). */

import { useState } from 'react';
import { useJson } from './hooks';
import { timeHHmm } from './format';
import { LoadError } from './ui';
import { ORDERS_DISABLED_MESSAGE, type OrdersIntake } from '../../lib/orders/intake';

export function useOrdersIntake() {
  const state = useJson<{ intake: OrdersIntake }>('/api/settings/orders-intake', 60_000);
  return { ...state, intake: state.data?.intake ?? null };
}

function formatSince(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })} ${timeHHmm(date)}`;
}

export function OrdersIntakeCard({ state }: { state: ReturnType<typeof useOrdersIntake> }) {
  const { intake, error, reload } = state;
  const [busy, setBusy] = useState(false);

  if (!intake) {
    // Без ответа сервера статус неизвестен — «включён» показывать нельзя.
    return error ? (
      <LoadError title="Статус приёма заказов не загрузился" detail={error} onRetry={reload} />
    ) : null;
  }

  const { disabled, changedAt } = intake;

  const handleToggle = async () => {
    const question = disabled
      ? 'Включить приём заказов на сайте?'
      : 'Выключить приём заказов? Никто не сможет заказать на сайте, пока вы не включите приём обратно.';
    if (!confirm(question)) return;
    setBusy(true);
    try {
      const res = await fetch('/api/settings/orders-intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disabled: !disabled }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error();
    } catch {
      alert('Не удалось переключить приём заказов (нужны права администратора)');
    } finally {
      setBusy(false);
      reload();
    }
  };

  return (
    <div
      className={`flex flex-col gap-4 rounded-2xl border px-4 py-4 sm:flex-row sm:items-center lg:gap-6 lg:px-6 lg:py-5 ${
        disabled ? 'border-[#D42A47] bg-[#FDE6E7]' : 'border-gray-200 bg-white'
      }`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-lg font-bold leading-6 text-gray-900">
          {disabled ? 'Приём заказов выключен' : 'Выключатель приёма заказов'}
        </span>
        <span className="text-sm leading-5 text-gray-600">
          {disabled
            ? `${changedAt ? `С ${formatSince(changedAt)}. ` : ''}Заказы не принимаются, пока вы не включите приём обратно. Гости видят: «${ORDERS_DISABLED_MESSAGE}»`
            : 'Полностью останавливает заказы на сайте до ручного включения.'}
        </span>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={handleToggle}
        className={`min-h-[48px] w-full flex-none cursor-pointer rounded-xl border-none px-6 text-base font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto ${
          disabled ? 'bg-[#15803D] hover:bg-[#116632]' : 'bg-[#D42A47] hover:bg-[#B3203A]'
        }`}
      >
        {busy ? 'Сохраняем…' : disabled ? 'Включить приём заказов' : 'Выключить приём заказов'}
      </button>
    </div>
  );
}
