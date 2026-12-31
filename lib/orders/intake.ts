/**
 * Ручной выключатель приёма заказов: выключили в админке или в стоп-боте —
 * заказы не принимаются, пока там же не включат обратно. Срока у него нет.
 *
 * Живёт в ОТДЕЛЬНОМ ключе настроек, а не в `storeSettings`: форма старой
 * админки сохраняет весь объект целиком (устаревшая вкладка молча включила бы
 * приём), а «Разблокировать» в стоп-боте и на POS снимает `ordersBlockedUntil`.
 * Этот стоп сильнее графика, паузы и цехов.
 *
 * Файл без БД — его импортируют и сервер, и клиент.
 */
export const ORDERS_INTAKE_KEY = 'ordersIntake';

export interface OrdersIntake {
  disabled: boolean;
  /** ISO-время последнего переключения. */
  changedAt: string | null;
}

export const ORDERS_DISABLED_CODE = 'ORDERS_DISABLED';
export const ORDERS_DISABLED_TITLE = 'Heute keine Bestellungen möglich';
export const ORDERS_DISABLED_MESSAGE =
  'Leider nehmen wir heute keine Bestellungen an. Vielen Dank für Ihr Verständnis – wir freuen uns, bald wieder für Sie da zu sein!';

/** Значение из БД → состояние. Нет записи — приём включён. */
export function readOrdersIntake(value: unknown): OrdersIntake {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    disabled: raw.disabled === true,
    changedAt: typeof raw.changedAt === 'string' ? raw.changedAt : null,
  };
}
