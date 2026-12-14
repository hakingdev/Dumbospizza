'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Gamepad2,
  GitMerge,
  Gift,
  PauseCircle,
  PlayCircle,
  PlusCircle,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { invalidatePs5StatusCache } from '../../lib/ps5-promo/use-ps5-status';

type AdminTab = 'stats' | 'participants' | 'draw' | 'settings';

function toLocalDatetimeInput(iso: string | Date | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function downloadCsv(filename: string, rows: string[][]) {
  const escape = (cell: string) => `"${String(cell ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + rows.map((r) => r.map(escape).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function Ps5AdminManager() {
  const [tab, setTab] = useState<AdminTab>('stats');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [data, setData] = useState<any>(null);

  const [search, setSearch] = useState('');
  const [statsTableMode, setStatsTableMode] = useState<
    'qualifying' | 'below_threshold' | 'all_registered'
  >('qualifying');
  const [participantFilter, setParticipantFilter] = useState<
    'qualifying' | 'below_threshold' | 'with_tickets' | 'all_registered' | 'staff'
  >('qualifying');
  const [revealPhones, setRevealPhones] = useState(false);

  const [adjPhone, setAdjPhone] = useState('');
  const [adjName, setAdjName] = useState('');
  const [adjDelta, setAdjDelta] = useState('1');
  const [adjNote, setAdjNote] = useState('');

  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');

  const [randomSource, setRandomSource] = useState<'random_org' | 'crypto_rng'>('random_org');
  const [winnerTicketNo, setWinnerTicketNo] = useState('');
  const [randomProofNote, setRandomProofNote] = useState('');
  const [redrawReason, setRedrawReason] = useState('');
  const [allowEarlyLocalTest, setAllowEarlyLocalTest] = useState(false);
  const [streamPresentationMode, setStreamPresentationMode] = useState(false);
  const [sendConsolationSms, setSendConsolationSms] = useState(true);

  const [form, setForm] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch('/api/admin/ps5-promo', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const text = await res.text();
      let json: any = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        throw new Error(
          `Сервер вернул некорректный ответ (HTTP ${res.status}). Попробуйте нажать «Повторить».`
        );
      }
      if (res.ok && json?.success) {
        setData(json);
        const c = json.campaign;
        setForm({
          title: c.title,
          isActive: c.isActive,
          showInModal: c.showInModal,
          startsAt: toLocalDatetimeInput(c.startsAt),
          collectEndsAt: toLocalDatetimeInput(c.collectEndsAt),
          completionCutoffAt: toLocalDatetimeInput(c.completionCutoffAt),
          drawAt: toLocalDatetimeInput(c.drawAt),
          ps5UnlockTickets: c.ps5UnlockTickets,
          prizeTitle: c.prizeTitle,
          fallbackVoucherCount: c.fallbackVoucherCount,
          fallbackVoucherAmountEur: c.fallbackVoucherAmountEur,
          fallbackValidFrom: toLocalDatetimeInput(c.fallbackValidFrom),
          fallbackValidTo: toLocalDatetimeInput(c.fallbackValidTo),
          eurPerSticker: c.eurPerSticker,
          minOrderEur: c.minOrderEur,
          stickersPerTicket: c.stickersPerTicket,
          firstOrderBonus: c.firstOrderBonus,
          consolationMinStickers: c.consolationMinStickers,
          consolationDiscountPct: c.consolationDiscountPct,
          consolationValidFrom: toLocalDatetimeInput(c.consolationValidFrom),
          consolationValidTo: toLocalDatetimeInput(c.consolationValidTo),
          instagramHandle: c.instagramHandle || '',
          popupImageUrl:
            !c.popupImageUrl || c.popupImageUrl === '/images/ps5-aktion-symbolbild.svg'
              ? '/images/ps5-aktion-hero.jpg'
              : c.popupImageUrl,
          popupImageIsSymbolbild: c.popupImageIsSymbolbild,
        });
      } else {
        const msg = json?.error || `Не удалось загрузить данные акции (HTTP ${res.status})`;
        setLoadError(msg);
        setToast({ kind: 'err', text: msg });
      }
    } catch (e: any) {
      const msg =
        e?.name === 'AbortError'
          ? 'Превышено время ожидания ответа сервера (15 с). Нажмите «Повторить загрузку».'
          : e?.message || 'Ошибка сети при загрузке акции';
      setLoadError(msg);
      setToast({ kind: 'err', text: msg });
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const quickPatchCampaign = async (patch: Record<string, unknown>, okText: string) => {
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch('/api/admin/ps5-promo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setToast({ kind: 'err', text: json?.error || 'Не удалось обновить статус акции' });
      } else {
        invalidatePs5StatusCache();
        setToast({ kind: 'ok', text: okText });
        await load();
      }
    } catch (e: any) {
      setToast({ kind: 'err', text: e?.message || 'Ошибка сети' });
    } finally {
      setBusy(false);
    }
  };

  const postAction = async (payload: Record<string, unknown>, okMessage: string) => {
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch('/api/admin/ps5-promo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setToast({ kind: 'err', text: json?.error || 'Ошибка выполнения операции' });
        return null;
      }
      invalidatePs5StatusCache();
      setToast({ kind: 'ok', text: okMessage });
      await load();
      return json;
    } catch (e: any) {
      setToast({ kind: 'err', text: e?.message || 'Ошибка сети' });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch('/api/admin/ps5-promo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          startsAt: new Date(form.startsAt).toISOString(),
          collectEndsAt: new Date(form.collectEndsAt).toISOString(),
          completionCutoffAt: new Date(form.completionCutoffAt).toISOString(),
          drawAt: new Date(form.drawAt).toISOString(),
          fallbackValidFrom: new Date(form.fallbackValidFrom).toISOString(),
          fallbackValidTo: new Date(form.fallbackValidTo).toISOString(),
          consolationValidFrom: new Date(form.consolationValidFrom).toISOString(),
          consolationValidTo: new Date(form.consolationValidTo).toISOString(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setToast({ kind: 'err', text: json?.error || 'Ошибка сохранения настроек' });
      } else {
        invalidatePs5StatusCache();
        setToast({ kind: 'ok', text: 'Настройки акции успешно сохранены' });
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const isQualifyingParticipant = useCallback((p: any) => {
    return (
      Boolean(p.isRegistered) &&
      !p.isExcludedStaff &&
      ((p.qualifyingPromoOrdersTotal || 0) > 0 ||
        (p.confirmedStickers || 0) > 0 ||
        (p.pendingStickers || 0) > 0)
    );
  }, []);

  const isBelowThresholdInPromo = useCallback(
    (p: any) => {
      return (
        Boolean(p.isRegistered) &&
        !p.isExcludedStaff &&
        !isQualifyingParticipant(p) &&
        (p.promoWindowSiteOrdersCount || 0) > 0
      );
    },
    [isQualifyingParticipant]
  );

  const participantCounts = useMemo(() => {
    const list: any[] = data?.participants || [];
    return {
      qualifying: list.filter(isQualifyingParticipant).length,
      belowThreshold: list.filter(isBelowThresholdInPromo).length,
      withTickets: list.filter((p) => p.isRegistered && !p.isExcludedStaff && (p.tickets || 0) >= 1)
        .length,
      registeredCustomers: list.filter((p) => p.isRegistered && !p.isExcludedStaff).length,
      staff: list.filter((p) => p.isExcludedStaff).length,
    };
  }, [data?.participants, isQualifyingParticipant, isBelowThresholdInPromo]);

  const filteredParticipants = useMemo(() => {
    const list: any[] = data?.participants || [];
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (participantFilter === 'qualifying' && !isQualifyingParticipant(p)) return false;
      if (participantFilter === 'below_threshold' && !isBelowThresholdInPromo(p)) return false;
      if (
        participantFilter === 'with_tickets' &&
        (!p.isRegistered || p.isExcludedStaff || (p.tickets || 0) < 1)
      ) {
        return false;
      }
      if (participantFilter === 'all_registered' && (!p.isRegistered || p.isExcludedStaff)) {
        return false;
      }
      if (participantFilter === 'staff' && !p.isExcludedStaff) return false;

      if (!q) return true;
      return (
        String(p.phoneE164 || '')
          .toLowerCase()
          .includes(q) ||
        String(p.rawPhone || '')
          .toLowerCase()
          .includes(q) ||
        String(p.phoneMasked || '')
          .toLowerCase()
          .includes(q) ||
        String(p.customerName || '')
          .toLowerCase()
          .includes(q) ||
        String(p.email || '')
          .toLowerCase()
          .includes(q)
      );
    });
  }, [data?.participants, search, participantFilter, isQualifyingParticipant, isBelowThresholdInPromo]);

  const activeDraw = useMemo(
    () => (data?.draws || []).find((d: any) => d.status === 'done') || null,
    [data?.draws]
  );

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-20 text-gray-600">
        <RefreshCw className="h-5 w-5 animate-spin text-orange-600" />
        <span>Загрузка данных акции PS5…</span>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
        <ShieldAlert className="mx-auto h-10 w-10 text-red-500" />
        <h2 className="mt-3 text-lg font-extrabold text-gray-900">
          Не удалось загрузить панель акции PS5
        </h2>
        <p className="mt-1.5 text-sm text-gray-600">
          {loadError || 'Сервер временно не ответил. Попробуйте обновить данные.'}
        </p>
        <button
          type="button"
          onClick={load}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-orange-700"
        >
          <RefreshCw className="h-4 w-4" /> Повторить загрузку
        </button>
      </div>
    );
  }

  const stats = data?.stats;
  const campaign = data?.campaign;
  const ticketPool: any[] = data?.ticketPool || [];

  const nowMs = Date.now();
  const startsAtMs = campaign?.startsAt ? new Date(campaign.startsAt).getTime() : 0;
  const endsAtMs = campaign?.collectEndsAt ? new Date(campaign.collectEndsAt).getTime() : 0;
  const isBeforeStart = nowMs < startsAtMs;
  const isAfterEnd = nowMs > endsAtMs;
  const isLiveNow = Boolean(campaign?.isActive && !isBeforeStart && !isAfterEnd);
  const isScheduled = Boolean(campaign?.isActive && isBeforeStart);

  return (
    <div className="space-y-6">
      {/* Шапка + Главный пульт запуска/остановки акции в 1 клик */}
      <div className="rounded-2xl border-2 border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Gamepad2 className="h-7 w-7 text-orange-600" />
              <h1 className="text-xl font-extrabold text-gray-900 sm:text-2xl">
                Акция «Sticker sammeln — PS5 gewinnen»
              </h1>
              {!campaign?.isActive ? (
                <span className="rounded-full bg-gray-200 px-3 py-1 text-xs font-extrabold text-gray-700">
                  ⚪ Выключена (скрыта на сайте)
                </span>
              ) : isScheduled ? (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                  🟡 Включена · авто-старт{' '}
                  {new Date(campaign.startsAt).toLocaleString('de-DE', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              ) : isLiveNow ? (
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">
                  🟢 Активна на сайте · идёт сбор стикеров
                </span>
              ) : (
                <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-extrabold text-blue-800">
                  🏁 Сбор завершён · страница итогов открыта
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-gray-600">
              Правило: <strong>1 стикер за каждые {campaign?.eurPerSticker} €</strong> (от{' '}
              {campaign?.minOrderEur} €) ·{' '}
              <strong>{campaign?.stickersPerTicket} стикеров = 1 билет</strong> · Порог PS5:{' '}
              <strong>{campaign?.ps5UnlockTickets} билетов</strong> (ниже —{' '}
              {campaign?.fallbackVoucherCount} × {campaign?.fallbackVoucherAmountEur} €) ·{' '}
              <span className="font-bold text-indigo-700">
                Только зарегистрированные юзеры сайта (без гостей и Lieferando)
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/?ps5Popup=1"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-800 hover:bg-orange-100"
            >
              <Eye className="h-3.5 w-3.5" /> Предпросмотр попапа
            </Link>
            <Link
              href="/aktion-ps5"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              Страница акции <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/teilnahmebedingungen-ps5"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              Правила (DE) <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Обновить
            </button>
          </div>
        </div>

        {/* Кнопки мгновенного запуска / расписания / остановки */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 p-4 ring-1 ring-gray-200/80">
          <div className="text-xs leading-relaxed text-gray-600 sm:text-sm">
            {!campaign?.isActive ? (
              <span>
                Сейчас акция <strong>полностью скрыта</strong> (нет ни попапа, ни баннера, ни плашки
                в корзине, стикеры не начисляются). Включите её в нужный момент:
              </span>
            ) : isScheduled ? (
              <span>
                Акция включена и <strong>автоматически появится на витрине</strong> в момент старта (
                {new Date(campaign.startsAt).toLocaleString('de-DE')}). Хотите открыть её прямо
                сейчас?
              </span>
            ) : (
              <span>
                Акция видна клиентам на витрине. Попап с PS5 при входе на главную:{' '}
                <strong>{campaign?.showInModal ? 'ВКЛЮЧЁН' : 'ВЫКЛЮЧЕН'}</strong>.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!campaign?.isActive ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    quickPatchCampaign(
                      { isActive: true, launchNow: true },
                      'Акция запущена! Попап, баннер, корзина и начисление стикеров активны.'
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <PlayCircle className="h-4 w-4" />
                  Запустить акцию прямо сейчас
                </button>
                {isBeforeStart && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      quickPatchCampaign(
                        { isActive: true, launchNow: false },
                        `Акция запланирована: автоматически включится ${new Date(campaign.startsAt).toLocaleString('de-DE')}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    <Clock className="h-4 w-4" />
                    Включить с авто-стартом 14.12
                  </button>
                )}
              </>
            ) : (
              <>
                {isScheduled && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      quickPatchCampaign(
                        { isActive: true, launchNow: true },
                        'Дата старта сдвинута на сейчас — акция уже видна на сайте!'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <PlayCircle className="h-4 w-4" />
                    Открыть на сайте прямо сейчас
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    quickPatchCampaign(
                      { showInModal: !campaign.showInModal },
                      campaign.showInModal
                        ? 'Попап с PS5 на главной выключен (баннер и стикеры продолжают работать)'
                        : 'Попап с PS5 на главной включён'
                    )
                  }
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    campaign.showInModal
                      ? 'border-orange-300 bg-orange-50 text-orange-900 hover:bg-orange-100'
                      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  Попап PS5: {campaign.showInModal ? 'ВКЛ' : 'ВЫКЛ'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    quickPatchCampaign(
                      { isActive: false },
                      'Акция остановлена и скрыта со всех страниц сайта'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs font-extrabold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  <PauseCircle className="h-4 w-4" />
                  Выключить акцию
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-xl border p-3.5 text-sm font-medium ${
            toast.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-800'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Навигация по вкладкам */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {[
          { key: 'stats', label: 'Статистика и прогресс', icon: Sparkles },
          {
            key: 'participants',
            label: `Участники в акции (${stats?.totalParticipants ?? 0} из ${stats?.totalRegisteredUsers ?? 0} зарег.)`,
            icon: Users,
          },
          {
            key: 'draw',
            label: `Розыгрыш и купоны (${ticketPool.length} бил.)`,
            icon: Award,
          },
          { key: 'settings', label: 'Настройки и попап', icon: Settings },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key as AdminTab)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
              tab === item.key
                ? 'bg-orange-600 text-white shadow-sm'
                : 'bg-white text-gray-700 hover:bg-gray-100'
            }`}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </button>
        ))}
      </div>

      {/* ===================== ВКЛАДКА 1: СТАТИСТИКА ===================== */}
      {tab === 'stats' && stats && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Главный индикатор порога (подтверждённые билеты)
                </span>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="text-4xl font-extrabold text-gray-900">
                    {stats.totalConfirmedTickets} / {stats.ps5UnlockTickets}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                      stats.ps5Unlocked
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {stats.ps5Unlocked
                      ? `PS5 разблокирована! (${campaign?.prizeTitle})`
                      : `Пока ниже порога (приз: ${campaign?.fallbackVoucherCount} × ${campaign?.fallbackVoucherAmountEur} €)`}
                  </span>
                </div>
              </div>
              <div className="text-right text-sm text-gray-600">
                <div>
                  Прогноз к концу сбора по текущему темпу:{' '}
                  <strong className="text-gray-900">~{stats.projectedTicketsAtEnd} билетов</strong>
                </div>
                <div className="text-xs text-gray-500">
                  Шкала на сайте показывает ровно это же число ({stats.totalConfirmedTickets})
                </div>
              </div>
            </div>

            <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-gray-100">
              <div
                className={`h-full rounded-full transition-all ${
                  stats.ps5Unlocked ? 'bg-emerald-500' : 'bg-orange-500'
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (stats.totalConfirmedTickets / Math.max(1, stats.ps5UnlockTickets)) * 100
                    )
                  )}%`,
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border bg-white p-5 shadow-sm">
              <div className="text-xs font-bold uppercase text-gray-500">
                Купили по условиям акции
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-gray-900">
                  {stats.totalParticipants}
                </span>
                <span className="text-sm font-bold text-gray-500">
                  из {stats.totalRegisteredUsers ?? 0} зарег.
                </span>
              </div>
              <div className="mt-1 text-xs text-gray-500">
                Подтв.: <strong>{stats.confirmedQualifyingUsers ?? 0}</strong> · С ≥ 1 бил.:{' '}
                <strong>{stats.participantsWithTicket}</strong>
              </div>
            </div>

            <div className="rounded-xl border bg-white p-5 shadow-sm">
              <div className="text-xs font-bold uppercase text-gray-500">
                Заказы по условиям (≥ {campaign?.minOrderEur ?? 30} €)
              </div>
              <div className="mt-2 text-2xl font-extrabold text-gray-900 sm:text-3xl">
                {stats.promoOrdersCount} зак. · {Number(stats.promoEligibleRevenueEur || 0).toFixed(2)} €
              </div>
              <div className="mt-1 text-xs text-gray-500">
                В доставке: <strong>{stats.promoPendingOrdersCount ?? 0}</strong> зак. · Заказывали
                &lt;{campaign?.minOrderEur ?? 30}€:{' '}
                <strong>{stats.registeredBelowThresholdOnly ?? 0}</strong> юз.
              </div>
            </div>

            <div className="rounded-xl border bg-white p-5 shadow-sm">
              <div className="text-xs font-bold uppercase text-gray-500">
                Стикеры с момента включения
              </div>
              <div className="mt-2 text-3xl font-extrabold text-gray-900">
                {stats.totalConfirmedStickers}
              </div>
              <div className="mt-1 text-xs text-gray-500">
                В доставке (pending): <strong>{stats.totalPendingStickers}</strong> · На −10% (≥3):{' '}
                <strong>{stats.participantsConsolationEligible}</strong>
              </div>
            </div>

            <div className="rounded-xl border bg-white p-5 shadow-sm">
              <div className="text-xs font-bold uppercase text-gray-500">
                Средний чек во время акции
              </div>
              <div className="mt-2 text-3xl font-extrabold text-gray-900">
                {stats.hasPromoStarted && stats.promoAvgCheckEur > 0
                  ? `${stats.promoAvgCheckEur.toFixed(2)} €`
                  : '—'}
              </div>
              <div className="mt-1 text-xs text-gray-500">
                До акции (3 нед.): <strong>{stats.baselineAvgCheckEur.toFixed(2)} €</strong> ·{' '}
                {stats.hasPromoStarted
                  ? `${stats.promoOrdersPerDay} зак./дн.`
                  : 'отсчёт после запуска'}
              </div>
            </div>
          </div>

          {/* Таблица покупок зарегистрированных пользователей СТРОГО за время активной акции */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-gray-900 sm:text-lg">
                  Покупки зарегистрированных пользователей за время акции (с момента включения)
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  {!stats.hasPromoStarted ? (
                    <span>
                      Акция ещё не запущена: прошлые заказы и старые баллы <code>Treuepunkte</code>{' '}
                      <strong>не учитываются</strong>. Стикеры и покупки начнут считаться строго с
                      момента нажатия <strong>«Запустить акцию»</strong>.
                    </span>
                  ) : (
                    <span>
                      Отсчёт с момента включения:{' '}
                      <strong>
                        {new Date(campaign.startsAt).toLocaleString('de-DE', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </strong>
                      . Засчитываются только заказы зарегистрированных пользователей на{' '}
                      <strong>dumbospizza.de</strong> от{' '}
                      <strong>{campaign?.minOrderEur ?? 30} €</strong> чистыми товарами (без гостей
                      и Lieferando).
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRevealPhones((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
                >
                  {revealPhones ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> Скрыть телефоны
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Показать телефоны
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('participants')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-orange-700"
                >
                  <Users className="h-3.5 w-3.5" /> Управление участниками →
                </button>
              </div>
            </div>

            <div className="mb-4 flex flex-wrap gap-1.5">
              {[
                {
                  key: 'qualifying',
                  label: `Купили по условиям ≥ ${campaign?.minOrderEur ?? 30} € (${participantCounts.qualifying})`,
                },
                {
                  key: 'below_threshold',
                  label: `Покупали в акцию, но < ${campaign?.minOrderEur ?? 30} € (${participantCounts.belowThreshold})`,
                },
                {
                  key: 'all_registered',
                  label: `Вся база зарег. аккаунтов — справочно (${participantCounts.registeredCustomers})`,
                },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setStatsTableMode(m.key as any)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    statsTableMode === m.key
                      ? 'bg-orange-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {(() => {
              const allList: any[] = data?.participants || [];
              const rows =
                statsTableMode === 'qualifying'
                  ? allList.filter(isQualifyingParticipant)
                  : statsTableMode === 'below_threshold'
                    ? allList.filter(isBelowThresholdInPromo)
                    : allList.filter((p) => p.isRegistered && !p.isExcludedStaff);

              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-3 py-2.5">Зарег. пользователь</th>
                        <th className="px-3 py-2.5">Телефон</th>
                        <th className="px-3 py-2.5">
                          Покупки по условиям (≥ {campaign?.minOrderEur ?? 30} €)
                        </th>
                        <th className="px-3 py-2.5">
                          Заказы в акцию &lt; {campaign?.minOrderEur ?? 30} €
                        </th>
                        <th className="px-3 py-2.5">Стикеры PS5</th>
                        <th className="px-3 py-2.5">Билеты / Купоны</th>
                        {statsTableMode === 'all_registered' && (
                          <th className="px-3 py-2.5 text-gray-400">
                            До/вне акции (не идёт в PS5)
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={statsTableMode === 'all_registered' ? 7 : 6}
                            className="px-4 py-10 text-center text-sm text-gray-500"
                          >
                            {statsTableMode === 'qualifying' ? (
                              <div className="mx-auto max-w-xl space-y-1">
                                <div className="font-bold text-gray-800">
                                  Пока 0 из {stats.totalRegisteredUsers ?? 0} зарегистрированных
                                  пользователей совершили покупки по условиям с момента включения
                                  акции
                                </div>
                                <div className="text-xs text-gray-500">
                                  Как только акция включена и зарегистрированный клиент оформляет на{' '}
                                  <strong>dumbospizza.de</strong> заказ от{' '}
                                  <strong>{campaign?.minOrderEur ?? 30} €</strong> чистыми товарами
                                  — он сразу появляется в этом списке.
                                </div>
                              </div>
                            ) : statsTableMode === 'below_threshold' ? (
                              <span>
                                За время активной акции нет заказов от зарегистрированных
                                пользователей ниже порога {campaign?.minOrderEur ?? 30} €.
                              </span>
                            ) : (
                              <span>На сайте пока нет зарегистрированных клиентов.</span>
                            )}
                          </td>
                        </tr>
                      ) : (
                        rows.slice(0, 15).map((p: any) => {
                          const perTicket = campaign?.stickersPerTicket || 15;
                          const inCard = (p.confirmedStickers || 0) % perTicket;
                          const pct =
                            p.tickets > 0 && inCard === 0
                              ? 100
                              : Math.min(100, Math.round((inCard / Math.max(1, perTicket)) * 100));
                          return (
                            <tr key={p.userId || p.phoneE164}>
                              <td className="px-3 py-2.5">
                                <div className="font-bold text-gray-900">{p.customerName}</div>
                                <div className="text-xs text-gray-500">{p.email || '—'}</div>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-xs font-semibold text-gray-700">
                                {revealPhones ? p.rawPhone || p.phoneE164 : p.phoneMasked}
                              </td>
                              <td className="px-3 py-2.5 text-xs">
                                {(p.ordersCount || 0) > 0 || (p.pendingOrdersCount || 0) > 0 ? (
                                  <div>
                                    <span className="font-extrabold text-emerald-800">
                                      {p.ordersCount} зак. ·{' '}
                                      {Number(p.eligibleRevenueEur || 0).toFixed(2)} €
                                    </span>
                                    {(p.pendingOrdersCount || 0) > 0 && (
                                      <div className="text-[11px] font-semibold text-amber-700">
                                        +{p.pendingOrdersCount} в доставке (
                                        {Number(p.pendingEligibleRevenueEur || 0).toFixed(2)} €)
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-gray-400">0 зак.</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-xs">
                                {(p.promoNonQualifyingOrdersCount || 0) > 0 ? (
                                  <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 ring-1 ring-amber-200/80">
                                    {p.promoNonQualifyingOrdersCount} зак. (без стикера)
                                  </span>
                                ) : (
                                  <span className="text-gray-400">0</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-extrabold text-gray-900">
                                    {p.confirmedStickers} / {perTicket}
                                  </span>
                                  {p.pendingStickers > 0 && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                                      +{p.pendingStickers} ожид.
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-gray-100">
                                  <div
                                    className="h-full rounded-full bg-orange-500"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                                      p.tickets > 0
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-gray-100 text-gray-600'
                                    }`}
                                  >
                                    <Ticket className="h-3 w-3" /> {p.tickets} бил.
                                  </span>
                                  {p.issuedCouponsCount > 0 && (
                                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                                      {p.issuedCouponsCount} куп.
                                    </span>
                                  )}
                                </div>
                              </td>
                              {statsTableMode === 'all_registered' && (
                                <td className="px-3 py-2.5 text-xs text-gray-400">
                                  {p.totalSiteOrdersCount ?? 0} зак. ·{' '}
                                  {Number(p.totalSiteSpentEur || 0).toFixed(2)} € · Treue:{' '}
                                  {Number(p.loyaltyPoints || 0).toFixed(2)} €
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ===================== ВКЛАДКА 2: УЧАСТНИКИ ===================== */}
      {tab === 'participants' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 font-bold text-gray-900">
                <PlusCircle className="h-5 w-5 text-orange-600" />
                Ручная корректировка стикеров (+ / −)
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Для телефонных жалоб или исправления ошибок. Записывается в журнал с вашим логином.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction(
                    {
                      action: 'adjust',
                      phone: adjPhone,
                      customerName: adjName,
                      delta: Number(adjDelta),
                      note: adjNote,
                    },
                    'Корректировка записана в журнал'
                  );
                  if (ok) setAdjNote('');
                }}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                <input
                  type="text"
                  required
                  placeholder="Телефон (напр. 0151 2345678)"
                  value={adjPhone}
                  onChange={(e) => setAdjPhone(e.target.value)}
                  className="rounded-lg border px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Имя клиента (необязательно)"
                  value={adjName}
                  onChange={(e) => setAdjName(e.target.value)}
                  className="rounded-lg border px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  required
                  placeholder="+1 или -1"
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(e.target.value)}
                  className="rounded-lg border px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Причина (обязательно)"
                  value={adjNote}
                  onChange={(e) => setAdjNote(e.target.value)}
                  className="rounded-lg border px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="sm:col-span-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  Применить корректировку
                </button>
              </form>
            </div>

            <div className="rounded-2xl border bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 font-bold text-gray-900">
                <GitMerge className="h-5 w-5 text-indigo-600" />
                Объединить два номера одного клиента
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Переносит все стикеры и привязанные купоны со второго номера на основной E.164.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction(
                    {
                      action: 'merge',
                      sourcePhone: mergeSource,
                      targetPhone: mergeTarget,
                    },
                    'Номера участника объединены'
                  );
                  if (ok) {
                    setMergeSource('');
                    setMergeTarget('');
                  }
                }}
                className="mt-4 space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    placeholder="Откуда (старый номер)"
                    value={mergeSource}
                    onChange={(e) => setMergeSource(e.target.value)}
                    className="rounded-lg border px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Куда (основной номер)"
                    value={mergeTarget}
                    onChange={(e) => setMergeTarget(e.target.value)}
                    className="rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Объединить номера
                </button>
              </form>
            </div>
          </div>

          <div className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {[
                {
                  key: 'qualifying',
                  label: `Купили по условиям ≥ ${campaign?.minOrderEur ?? 30} € (${participantCounts.qualifying})`,
                },
                {
                  key: 'below_threshold',
                  label: `Покупали в акцию, но < ${campaign?.minOrderEur ?? 30} € (${participantCounts.belowThreshold})`,
                },
                {
                  key: 'with_tickets',
                  label: `С билетами ≥1 (${participantCounts.withTickets})`,
                },
                {
                  key: 'all_registered',
                  label: `Вся база зарег. аккаунтов (${participantCounts.registeredCustomers})`,
                },
                {
                  key: 'staff',
                  label: `Сотрудники (${participantCounts.staff})`,
                },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setParticipantFilter(f.key as any)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    participantFilter === f.key
                      ? 'bg-orange-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                placeholder="Поиск по имени, email или телефону…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full max-w-sm rounded-lg border px-3 py-2 text-sm"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRevealPhones((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
                >
                  {revealPhones ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> Скрыть телефоны
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Показать полные E.164
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv('dumbos-ps5-promo-participants.csv', [
                      [
                        'Имя',
                        'Email',
                        'Телефон',
                        'Заказов по условиям акции (подтв.)',
                        'Чистая сумма по условиям (€)',
                        'Заказов по условиям (в доставке)',
                        'Заказов в акцию < 30€ (без стикера)',
                        'Стикеры PS5 (подтв.)',
                        'Стикеры PS5 (ожид.)',
                        'Билеты PS5',
                        'Купонов выдано',
                        'Всего заказов до/вне акции (справочно)',
                        'Сотрудник',
                      ],
                      ...filteredParticipants.map((p) => [
                        p.customerName || '',
                        p.email || '',
                        revealPhones ? p.rawPhone || p.phoneE164 : p.phoneMasked,
                        String(p.ordersCount ?? 0),
                        Number(p.eligibleRevenueEur || 0).toFixed(2),
                        String(p.pendingOrdersCount ?? 0),
                        String(p.promoNonQualifyingOrdersCount ?? 0),
                        String(p.confirmedStickers ?? 0),
                        String(p.pendingStickers ?? 0),
                        String(p.tickets ?? 0),
                        String(p.issuedCouponsCount ?? 0),
                        String(p.totalSiteOrdersCount ?? 0),
                        p.isExcludedStaff ? 'Да' : 'Нет',
                      ]),
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-2 text-xs font-bold text-white hover:bg-gray-800"
                >
                  <Download className="h-3.5 w-3.5" /> Экспорт CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-3 py-2.5">Пользователь / Email</th>
                    <th className="px-3 py-2.5">Телефон</th>
                    <th className="px-3 py-2.5">
                      Покупки по условиям (≥ {campaign?.minOrderEur ?? 30} €)
                    </th>
                    <th className="px-3 py-2.5">
                      Заказы в акцию &lt; {campaign?.minOrderEur ?? 30} €
                    </th>
                    <th className="px-3 py-2.5">Стикеры PS5</th>
                    <th className="px-3 py-2.5">Билеты / Купоны</th>
                    <th className="px-3 py-2.5">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredParticipants.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-10 text-center text-gray-500">
                        {participantFilter === 'qualifying'
                          ? `С момента включения акции пока 0 из ${stats?.totalRegisteredUsers ?? 0} зарегистрированных пользователей сделали покупки по условиям (от ${campaign?.minOrderEur ?? 30} € на сайте)`
                          : 'По выбранному фильтру пользователей не найдено'}
                      </td>
                    </tr>
                  ) : (
                    filteredParticipants.map((p) => {
                      const hasValidE164 = String(p.phoneE164 || '').startsWith('+');
                      const perTicket = campaign?.stickersPerTicket || 15;
                      const inCard = (p.confirmedStickers || 0) % perTicket;
                      const pct =
                        p.tickets > 0 && inCard === 0
                          ? 100
                          : Math.min(100, Math.round((inCard / Math.max(1, perTicket)) * 100));

                      return (
                        <tr
                          key={p.userId || p.phoneE164}
                          className={p.isExcludedStaff ? 'bg-red-50/40 text-gray-400' : ''}
                        >
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-gray-900">{p.customerName}</span>
                              {p.isRegistered ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 ring-1 ring-emerald-200">
                                  Аккаунт
                                </span>
                              ) : (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
                                  Без аккаунта
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-gray-500">
                              {p.email || '—'}
                              {participantFilter === 'all_registered' &&
                                (p.totalSiteOrdersCount || 0) > 0 && (
                                  <span className="text-gray-400">
                                    {' '}
                                    · до/вне акции: {p.totalSiteOrdersCount} зак.
                                  </span>
                                )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs font-semibold">
                            {hasValidE164
                              ? revealPhones
                                ? p.rawPhone || p.phoneE164
                                : p.phoneMasked
                              : 'Нет валидного телефона'}
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            {(p.ordersCount || 0) > 0 || (p.pendingOrdersCount || 0) > 0 ? (
                              <div>
                                <div className="font-extrabold text-emerald-800">
                                  {p.ordersCount ?? 0} зак. ·{' '}
                                  {Number(p.eligibleRevenueEur || 0).toFixed(2)} €
                                </div>
                                {(p.pendingOrdersCount || 0) > 0 && (
                                  <div className="text-[11px] font-semibold text-amber-700">
                                    +{p.pendingOrdersCount} в доставке (
                                    {Number(p.pendingEligibleRevenueEur || 0).toFixed(2)} €)
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-gray-400">0 зак.</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            {(p.promoNonQualifyingOrdersCount || 0) > 0 ? (
                              <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 ring-1 ring-amber-200/80">
                                {p.promoNonQualifyingOrdersCount} зак. (&lt;{' '}
                                {campaign?.minOrderEur ?? 30} €)
                              </span>
                            ) : (
                              <span className="text-gray-400">0</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-gray-900">
                              {p.confirmedStickers} / {perTicket}
                              {p.pendingStickers > 0 && (
                                <span className="ml-1.5 text-xs font-semibold text-amber-700">
                                  (+{p.pendingStickers} ожид.)
                                </span>
                              )}
                            </div>
                            <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-gray-100">
                              <div
                                className="h-full rounded-full bg-orange-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                                  p.tickets > 0
                                    ? 'bg-orange-100 text-orange-800'
                                    : 'bg-gray-100 text-gray-600'
                                }`}
                              >
                                <Ticket className="h-3 w-3" /> {p.tickets}
                              </span>
                              {p.issuedCouponsCount > 0 && (
                                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                                  {p.issuedCouponsCount} куп.
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            {hasValidE164 ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdjPhone(p.phoneE164);
                                    setAdjName(p.customerName || '');
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-800 hover:bg-orange-100"
                                >
                                  ± Стикер
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    postAction(
                                      {
                                        action: 'toggle_staff',
                                        phone: p.phoneE164,
                                        excluded: !p.isExcludedStaff,
                                      },
                                      p.isExcludedStaff
                                        ? 'Пользователь возвращён в акцию'
                                        : 'Номер помечен как сотрудник и исключён из розыгрыша'
                                    )
                                  }
                                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                                    p.isExcludedStaff
                                      ? 'bg-red-100 text-red-800 hover:bg-red-200'
                                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                  }`}
                                >
                                  {p.isExcludedStaff ? 'Сотрудник' : 'В сотр.'}
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400">Нужен телефон в профиле</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================== ВКЛАДКА 3: РОЗЫГРЫШ И КУПОНЫ ===================== */}
      {tab === 'draw' && (
        <div className="space-y-6">
          {activeDraw && (
            <div
              className={`rounded-2xl border-2 border-emerald-400 p-6 shadow-lg ${
                streamPresentationMode
                  ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-emerald-950 py-12 text-white'
                  : 'bg-emerald-50 text-gray-900'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-extrabold uppercase text-white">
                  Действующий результат розыгрыша ·{' '}
                  {new Date(activeDraw.executedAt).toLocaleString('de-DE')}
                </span>
                <button
                  type="button"
                  onClick={() => setStreamPresentationMode((v) => !v)}
                  className="rounded-lg bg-white/20 px-3 py-1.5 text-xs font-bold ring-1 ring-emerald-500/40"
                >
                  {streamPresentationMode
                    ? 'Обычный режим админа (показать телефон и коды)'
                    : 'Режим экрана для видео/стрима (скрыть телефон)'}
                </button>
              </div>

              <div className="mt-6 text-center">
                <div className="text-sm font-bold uppercase tracking-widest opacity-80">
                  Выигрышный билет (из {activeDraw.totalTickets} билетов)
                </div>
                <div className="mt-2 text-6xl font-black tracking-tight sm:text-7xl">
                  Los #{activeDraw.winnerTicketNo}
                </div>
                {activeDraw.publishNameConsent && activeDraw.winnerDisplayName && (
                  <div className="mt-2 text-2xl font-extrabold text-amber-400">
                    {activeDraw.winnerDisplayName}
                  </div>
                )}
                <div className="mt-3 text-lg font-bold">
                  Приз:{' '}
                  {activeDraw.prizeType === 'ps5'
                    ? campaign?.prizeTitle || 'Sony PlayStation 5 Digital Edition'
                    : `Набор купонов 100 € (${campaign?.fallbackVoucherCount} × ${campaign?.fallbackVoucherAmountEur} €)`}
                </div>
                <div className="mt-1 text-xs opacity-75">
                  Источник: {activeDraw.randomSource === 'random_org' ? 'random.org' : 'Крипто-ГСЧ'}
                  {activeDraw.randomProofNote ? ` · ${activeDraw.randomProofNote}` : ''}
                </div>
              </div>

              {!streamPresentationMode && (
                <div className="mt-6 rounded-xl border border-emerald-300 bg-white p-4 text-sm text-gray-800">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <strong>Телефон победителя (для звонка/SMS):</strong>{' '}
                      <span className="font-mono font-bold">{activeDraw.winnerPhoneE164}</span>
                    </div>
                    <div>
                      <strong>Сокращённое имя:</strong> {activeDraw.winnerDisplayName || '—'}
                    </div>
                  </div>

                  {Array.isArray(activeDraw.voucherCodes) &&
                    activeDraw.voucherCodes.length > 0 && (
                      <div className="mt-3 border-t pt-3">
                        <strong>Созданные персональные купоны победителя (4 × 25 €):</strong>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {activeDraw.voucherCodes.map((c: string) => (
                            <span
                              key={c}
                              className="rounded-lg bg-emerald-100 px-3 py-1 font-mono text-xs font-extrabold text-emerald-900"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                  <label className="mt-3 flex items-center gap-2 text-xs font-medium text-gray-700">
                    <input
                      type="checkbox"
                      checked={Boolean(activeDraw.publishNameConsent)}
                      onChange={(e) =>
                        postAction(
                          {
                            action: 'publish_consent',
                            drawId: activeDraw.id,
                            publishNameConsent: e.target.checked,
                          },
                          'Настройка публикации имени победителя обновлена'
                        )
                      }
                    />
                    Победитель дал согласие (DSGVO) на публикацию сокращённого имени «
                    {activeDraw.winnerDisplayName}» на сайте и в эфире
                  </label>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-4 rounded-2xl border bg-white p-6 shadow-sm">
              <h2 className="text-lg font-extrabold text-gray-900">
                {activeDraw
                  ? 'Перевыбрать победителя (с причиной)'
                  : 'Провести розыгрыш главного приза'}
              </h2>

              <div className="rounded-xl bg-blue-50 p-4 text-xs leading-relaxed text-blue-950">
                <strong>Как легально разыграть через random.org по DSGVO:</strong>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>
                    Скачайте обезличенный реестр билетов <strong>1 … {ticketPool.length}</strong>{' '}
                    кнопкой ниже (в нём нет полных телефонов и адресов).
                  </li>
                  <li>
                    В прямом эфире откройте <strong>random.org</strong> (Integer Generator), укажите{' '}
                    <strong>Min: 1</strong>, <strong>Max: {Math.max(1, ticketPool.length)}</strong>{' '}
                    и нажмите Generate. Никакие персональные данные в random.org не передаются!
                  </li>
                  <li>
                    Введите выпавшее число билета ниже — система автоматически определит приз (
                    <strong>
                      {ticketPool.length >= (campaign?.ps5UnlockTickets ?? 15)
                        ? 'PS5 Digital Edition'
                        : '4 купона по 25 €'}
                    </strong>
                    ) и зафиксирует протокол.
                  </li>
                </ol>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={ticketPool.length === 0}
                  onClick={() =>
                    downloadCsv('ps5-lose-public-1-bis-N.csv', [
                      ['Los-Nr.', 'Telefon (maskiert)'],
                      ...ticketPool.map((t) => [String(t.ticketNo), t.phoneMasked]),
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" /> Реестр билетов 1…{ticketPool.length} (без ПДн
                  для эфира)
                </button>
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="radio"
                      checked={randomSource === 'random_org'}
                      onChange={() => setRandomSource('random_org')}
                    />
                    random.org (ввести выпавший билет 1…{ticketPool.length})
                  </label>
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="radio"
                      checked={randomSource === 'crypto_rng'}
                      onChange={() => setRandomSource('crypto_rng')}
                    />
                    Встроенный крипто-ГСЧ сервера
                  </label>
                </div>

                {randomSource === 'random_org' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold text-gray-700">
                        Выпавший номер билета на random.org (1 … {ticketPool.length})
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, ticketPool.length)}
                        value={winnerTicketNo}
                        onChange={(e) => setWinnerTicketNo(e.target.value)}
                        placeholder={`Число от 1 до ${ticketPool.length}`}
                        className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700">
                        Заметка / ссылка на запись эфира
                      </label>
                      <input
                        type="text"
                        value={randomProofNote}
                        onChange={(e) => setRandomProofNote(e.target.value)}
                        placeholder="Instagram Live 01.03.2027 18:00"
                        className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}

                {activeDraw && (
                  <div>
                    <label className="block text-xs font-bold text-red-700">
                      Обязательная причина перевыбора (предыдущий результат останется в истории)
                    </label>
                    <input
                      type="text"
                      value={redrawReason}
                      onChange={(e) => setRedrawReason(e.target.value)}
                      placeholder="Победитель не ответил в течение 14 дней"
                      className="mt-1 w-full rounded-lg border border-red-300 px-3 py-2 text-sm"
                    />
                  </div>
                )}

                {data?.isLocalDev && (
                  <label className="flex items-center gap-2 rounded-lg bg-amber-50 p-2.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                    <input
                      type="checkbox"
                      checked={allowEarlyLocalTest}
                      onChange={(e) => setAllowEarlyLocalTest(e.target.checked)}
                    />
                    Тестовый режим (только локальная сборка): разрешить розыгрыш до 28.02.2027
                  </label>
                )}

                <button
                  type="button"
                  disabled={busy || ticketPool.length === 0}
                  onClick={() =>
                    postAction(
                      {
                        action: 'draw',
                        randomSource,
                        winnerTicketNo,
                        randomProofNote,
                        redrawReason,
                        allowEarlyLocalTest,
                      },
                      'Победитель зафиксирован в протоколе!'
                    )
                  }
                  className="w-full rounded-xl bg-emerald-600 px-5 py-3 text-sm font-extrabold text-white shadow hover:bg-emerald-700 disabled:opacity-40"
                >
                  {activeDraw
                    ? 'Подтвердить перевыбор победителя'
                    : 'Зафиксировать победителя розыгрыша'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4 rounded-2xl border bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <Gift className="h-5 w-5 text-orange-600" />
                <h2 className="text-lg font-extrabold text-gray-900">
                  Утешительные купоны (−{campaign?.consolationDiscountPct ?? 10} %)
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-gray-600">
                Выпускает персональные одноразовые купоны −{campaign?.consolationDiscountPct ?? 10}{' '}
                % (действуют 02.03.2027 – 31.03.2027) для всех участников с{' '}
                <strong>≥ {campaign?.consolationMinStickers ?? 3} подтверждёнными стикерами</strong>
                , не выигравших главный приз.
              </p>
              <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
                Все участники сразу увидят свой код на <code>/aktion-ps5</code> и в{' '}
                <code>Mein Konto</code>. По SMS код уходит <strong>только</strong> тем, кто дал
                явное согласие на SMS-рекламу (§ 7 Abs. 2 UWG).
              </p>

              <label className="flex items-center gap-2 text-xs font-semibold text-gray-800">
                <input
                  type="checkbox"
                  checked={sendConsolationSms}
                  onChange={(e) => setSendConsolationSms(e.target.checked)}
                />
                Также отправить SMS клиентам с маркетинговым согласием
              </label>

              <button
                type="button"
                disabled={busy || !activeDraw}
                onClick={async () => {
                  const res = await postAction(
                    {
                      action: 'issue_consolation',
                      sendSmsToOptedIn: sendConsolationSms,
                    },
                    'Утешительные купоны выпущены'
                  );
                  if (res) {
                    setToast({
                      kind: 'ok',
                      text: `Создано новых купонов: ${res.createdCount} (всего претендентов: ${res.totalEligible}), отправлено SMS: ${res.smsSentCount}`,
                    });
                  }
                }}
                className="w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-extrabold text-white hover:bg-orange-700 disabled:opacity-40"
              >
                {activeDraw
                  ? 'Выдать купоны −10 % участникам (≥ 3 стик.)'
                  : 'Доступно после проведения основного розыгрыша'}
              </button>

              {(data?.draws || []).length > 0 && (
                <div className="border-t pt-4">
                  <h3 className="text-xs font-bold uppercase text-gray-500">История протоколов</h3>
                  <ul className="mt-2 space-y-2 text-xs">
                    {data.draws.map((d: any) => (
                      <li key={d.id} className="rounded-lg border p-2.5">
                        <div className="flex justify-between font-bold">
                          <span>
                            Los #{d.winnerTicketNo} из {d.totalTickets} ({d.prizeType})
                          </span>
                          <span
                            className={
                              d.status === 'done'
                                ? 'text-emerald-700'
                                : 'text-gray-400 line-through'
                            }
                          >
                            {d.status === 'done' ? 'Активен' : 'Перевыбран'}
                          </span>
                        </div>
                        <div className="text-gray-500">
                          {new Date(d.executedAt).toLocaleString('de-DE')} · {d.randomSource} ·{' '}
                          {d.executedBy}
                        </div>
                        {d.redrawReason && (
                          <div className="mt-1 text-red-600">Причина замены: {d.redrawReason}</div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== ВКЛАДКА 4: НАСТРОЙКИ И ПОПАП ===================== */}
      {tab === 'settings' && form && (
        <form
          onSubmit={saveSettings}
          className="space-y-6 rounded-2xl border bg-white p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-gray-900">Настройки акции и попапа</h2>
              <p className="text-xs text-gray-500">
                Изменения применяются мгновенно без деплоя сайта.
              </p>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm font-bold text-gray-800">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Акция включена
              </label>
              <label className="flex items-center gap-2 text-sm font-bold text-gray-800">
                <input
                  type="checkbox"
                  checked={form.showInModal}
                  onChange={(e) => setForm({ ...form, showInModal: e.target.checked })}
                />
                Показывать попап с PS5 на главной
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
            <div className="flex items-center gap-1.5 font-bold">
              <ShieldAlert className="h-4 w-4 text-amber-700" />
              Юридическая памятка для Германии (UrhG / MarkenG / UWG):
            </div>
            <p className="mt-1">
              Не ставьте в попап чужие фото с сайта Sony, Amazon или Google Images (риск Abmahnung).
              Используйте либо встроенную иллюстрацию с включённой пометкой{' '}
              <strong>Symbolbild</strong>, либо загрузите{' '}
              <strong>собственное фото купленной призовой PS5 Digital Edition</strong> в интерьере
              пиццерии (тогда галочку Symbolbild можно снять).
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-bold text-gray-700">Название акции</label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Точное название главного приза (DE)
              </label>
              <input
                type="text"
                value={form.prizeTitle}
                onChange={(e) => setForm({ ...form, prizeTitle: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">Instagram (@аккаунт)</label>
              <input
                type="text"
                placeholder="@dumbospizza"
                value={form.instagramHandle}
                onChange={(e) => setForm({ ...form, instagramHandle: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">Начало сбора стикеров</label>
              <input
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">Конец приёма заказов</label>
              <input
                type="datetime-local"
                value={form.collectEndsAt}
                onChange={(e) => setForm({ ...form, collectEndsAt: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Дедлайн завершения заказов перед тиражом
              </label>
              <input
                type="datetime-local"
                value={form.completionCutoffAt}
                onChange={(e) => setForm({ ...form, completionCutoffAt: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">Дата и время розыгрыша</label>
              <input
                type="datetime-local"
                value={form.drawAt}
                onChange={(e) => setForm({ ...form, drawAt: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Порог билетов для PS5 (`ps5_unlock_tickets`)
              </label>
              <input
                type="number"
                min={1}
                value={form.ps5UnlockTickets}
                onChange={(e) => setForm({ ...form, ps5UnlockTickets: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Стикеров в 1 билете (`stickers_per_ticket`)
              </label>
              <input
                type="number"
                min={1}
                value={form.stickersPerTicket}
                onChange={(e) => setForm({ ...form, stickersPerTicket: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Мин. чистая сумма заказа (€)
              </label>
              <input
                type="number"
                min={1}
                step="0.01"
                value={form.minOrderEur}
                onChange={(e) => setForm({ ...form, minOrderEur: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">Шаг за 1 стикер (€)</label>
              <input
                type="number"
                min={1}
                step="0.01"
                value={form.eurPerSticker}
                onChange={(e) => setForm({ ...form, eurPerSticker: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Бонус за первый в истории заказ (+стикеров)
              </label>
              <input
                type="number"
                min={0}
                value={form.firstOrderBonus}
                onChange={(e) => setForm({ ...form, firstOrderBonus: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Приз ниже порога: кол-во купонов
              </label>
              <input
                type="number"
                min={1}
                value={form.fallbackVoucherCount}
                onChange={(e) =>
                  setForm({ ...form, fallbackVoucherCount: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Номинал каждого купона ниже порога (€)
              </label>
              <input
                type="number"
                min={1}
                value={form.fallbackVoucherAmountEur}
                onChange={(e) =>
                  setForm({ ...form, fallbackVoucherAmountEur: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">
                Утешительный купон (% скидки / от скольки стик.)
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={form.consolationDiscountPct}
                  onChange={(e) =>
                    setForm({ ...form, consolationDiscountPct: Number(e.target.value) })
                  }
                  className="w-1/2 rounded-lg border px-3 py-2 text-sm"
                  title="% скидки"
                />
                <input
                  type="number"
                  min={1}
                  value={form.consolationMinStickers}
                  onChange={(e) =>
                    setForm({ ...form, consolationMinStickers: Number(e.target.value) })
                  }
                  className="w-1/2 rounded-lg border px-3 py-2 text-sm"
                  title="Минимум стикеров"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-gray-700">
                URL картинки для попапа и баннера
              </label>
              <input
                type="text"
                value={form.popupImageUrl}
                onChange={(e) => setForm({ ...form, popupImageUrl: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div className="flex items-end">
              <label className="flex items-center gap-2 pb-2 text-xs font-bold text-gray-800">
                <input
                  type="checkbox"
                  checked={form.popupImageIsSymbolbild}
                  onChange={(e) =>
                    setForm({ ...form, popupImageIsSymbolbild: e.target.checked })
                  }
                />
                Помечать картинку плашкой «Symbolbild»
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-gray-900 px-6 py-3 text-sm font-extrabold text-white hover:bg-gray-800 disabled:opacity-50"
          >
            Сохранить настройки акции
          </button>
        </form>
      )}
    </div>
  );
}
