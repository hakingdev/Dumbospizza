'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Gamepad2, RefreshCw, Search, Star, Ticket, Users } from 'lucide-react';
import { Card, Loading, btnOutline, btnSoft } from '../../../components/admin-v2/ui';

type FilterKind = 'all' | 'ps5_stickers' | 'ps5_tickets' | 'loyalty' | 'orders';

export default function AdminV2CustomersPage() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');

  const load = useCallback(async (search = '') => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/customers${search ? `?q=${encodeURIComponent(search)}` : ''}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data.success) setCustomers(data.customers || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => load(q), 250);
    return () => clearTimeout(timer);
  }, [q, load]);

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (filter === 'ps5_stickers')
        return (c.ps5ConfirmedStickers || 0) > 0 || (c.ps5PendingStickers || 0) > 0;
      if (filter === 'ps5_tickets') return (c.ps5Tickets || 0) >= 1;
      if (filter === 'loyalty') return Number(c.points || 0) > 0;
      if (filter === 'orders') return Number(c.ordersCount || 0) > 0;
      return true;
    });
  }, [customers, filter]);

  const totals = useMemo(() => {
    return customers.reduce(
      (acc, c) => ({
        users: acc.users + 1,
        withOrders: acc.withOrders + ((c.ordersCount || 0) > 0 ? 1 : 0),
        points: acc.points + (Number(c.points) || 0),
        stickers: acc.stickers + (Number(c.ps5ConfirmedStickers) || 0),
        tickets: acc.tickets + (Number(c.ps5Tickets) || 0),
      }),
      { users: 0, withOrders: 0, points: 0, stickers: 0, tickets: 0 }
    );
  }, [customers]);

  return (
    <div className="flex flex-col gap-4 p-4 pt-6 lg:gap-6 lg:p-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] font-extrabold leading-[34px] tracking-[-.02em] text-gray-900 lg:text-[32px]">
            Зарегистрированные пользователи
          </h1>
          <p className="m-0 mt-1 text-sm text-gray-600">
            Все аккаунты сайта dumbospizza.de: заказы, выручка, бонусные баллы Treuepunkte и
            стикеры/билеты акции PS5
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin-v2/ps5-aktion"
            className={`${btnOutline} inline-flex h-10 items-center gap-1.5 px-4 text-sm font-bold no-underline`}
          >
            <Gamepad2 className="h-4 w-4" /> Управление акцией PS5
          </Link>
          <button
            type="button"
            onClick={() => load(q)}
            className={`${btnSoft} inline-flex h-10 items-center gap-1.5 px-3.5 text-sm`}
          >
            <RefreshCw className="h-4 w-4" /> Обновить
          </button>
        </div>
      </div>

      {/* Сводные карточки */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Card className="p-4">
          <div className="text-xs font-bold uppercase text-gray-500">Зарегистрировано</div>
          <div className="mt-1 text-2xl font-extrabold text-gray-900 tabular-nums">
            {totals.users}
          </div>
          <div className="mt-0.5 text-xs text-gray-500">С заказами: {totals.withOrders}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-bold uppercase text-gray-500">Баллы на руках</div>
          <div className="mt-1 text-2xl font-extrabold text-[#7C6145] tabular-nums">
            {totals.points.toFixed(2)} €
          </div>
          <div className="mt-0.5 text-xs text-gray-500">Treuepunkte у клиентов</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-bold uppercase text-gray-500">Стикеры PS5 (подтв.)</div>
          <div className="mt-1 text-2xl font-extrabold text-orange-600 tabular-nums">
            {totals.stickers}
          </div>
          <div className="mt-0.5 text-xs text-gray-500">По 15 стикеров на 1 билет</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-bold uppercase text-gray-500">Билеты PS5</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {totals.tickets}
          </div>
          <div className="mt-0.5 text-xs text-gray-500">Участвуют в розыгрыше</div>
        </Card>
      </div>

      <Card className="p-4 lg:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Поиск по имени, email или телефону…"
              className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { key: 'all', label: `Все (${customers.length})` },
              { key: 'ps5_stickers', label: 'Со стикерами PS5' },
              { key: 'ps5_tickets', label: 'С билетами ≥1' },
              { key: 'loyalty', label: 'С баллами' },
              { key: 'orders', label: 'С заказами' },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key as FilterKind)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  filter === f.key
                    ? 'bg-[#8A6C4C] text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-gray-500">
            <Users className="mx-auto mb-2 h-10 w-10 opacity-25" />
            Зарегистрированные пользователи по выбранному фильтру не найдены
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-3 py-2.5">Пользователь</th>
                  <th className="px-3 py-2.5">Контакты</th>
                  <th className="px-3 py-2.5 text-right">Заказов</th>
                  <th className="px-3 py-2.5 text-right">Сумма (€)</th>
                  <th className="px-3 py-2.5 text-right">Баллы (Treue)</th>
                  <th className="px-3 py-2.5 text-right">PS5 Стикеры</th>
                  <th className="px-3 py-2.5 text-right">PS5 Билеты</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAF7F2]">
                    <td className="px-3 py-3">
                      <div className="font-bold text-gray-900">{c.name}</div>
                      {c.createdAt && (
                        <div className="text-xs text-gray-500">
                          Рег.: {new Date(c.createdAt).toLocaleDateString('de-DE')}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-700">
                      <div>{c.email || '—'}</div>
                      <div className="font-mono text-gray-500">{c.phoneNumber}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums">{c.ordersCount}</td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">
                      {Number(c.totalSpentEur || 0).toFixed(2)} €
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="inline-flex items-center gap-1 font-bold text-[#7C6145] tabular-nums">
                        <Star className="h-3.5 w-3.5" />
                        {Number(c.points || 0).toFixed(2)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="font-extrabold text-orange-700 tabular-nums">
                        {c.ps5ConfirmedStickers ?? 0} / 15
                      </span>
                      {(c.ps5PendingStickers ?? 0) > 0 && (
                        <div className="text-[11px] text-gray-500">
                          +{c.ps5PendingStickers} ожид.
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                          (c.ps5Tickets ?? 0) > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        <Ticket className="h-3 w-3" /> {c.ps5Tickets ?? 0}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
