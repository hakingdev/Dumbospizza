// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const db: Record<string, any> = {};
let role: string | null = null;

vi.mock('../../models', () => ({ connectToDatabase: vi.fn(async () => {}) }));
vi.mock('../../settings', () => ({
  getSetting: vi.fn(async (key: string, fallback?: unknown) => db[key] ?? fallback),
  setSetting: vi.fn(async (key: string, value: unknown) => {
    db[key] = value;
  }),
  getMewsPosEnabled: vi.fn(async () => false),
}));
vi.mock('next-auth', () => ({
  default: vi.fn(),
  getServerSession: vi.fn(async () => (role ? { user: { role } } : null)),
}));

import { POST as createOrder } from '../../../app/api/orders/route';
import { GET, POST } from '../../../app/api/settings/orders-intake/route';
import { ORDERS_DISABLED_CODE, ORDERS_DISABLED_MESSAGE, ORDERS_INTAKE_KEY, readOrdersIntake } from '../intake';

const post = (url: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, { method: 'POST', body: JSON.stringify(body) });
const toggle = (disabled: unknown) => POST(post('/api/settings/orders-intake', { disabled }));
// Выключенный способ оплаты: следующая проверка после стопа, до БД не доходит.
const order = () => createOrder(post('/api/orders', { items: [], paymentMethod: 'card' }));

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  role = null;
});

describe('выключатель приёма заказов', () => {
  it('без записи в БД приём включён', () => {
    expect(readOrdersIntake(undefined)).toEqual({ disabled: false, changedAt: null });
    expect(readOrdersIntake({ disabled: 'true' }).disabled).toBe(false);
  });

  it('переключает только админ', async () => {
    expect((await toggle(true)).status).toBe(401);
    role = 'staff';
    expect((await toggle(true)).status).toBe(401);
    expect((await GET()).status).toBe(200);
    role = 'admin';
    expect((await toggle('yes')).status).toBe(400);
    expect(db[ORDERS_INTAKE_KEY]).toBeUndefined();
    expect((await toggle(true)).status).toBe(200);
    expect(db[ORDERS_INTAKE_KEY].disabled).toBe(true);
  });

  it('выключен — заказ отклонён, даже если паузу сняли; включили — проходит дальше', async () => {
    role = 'admin';
    await toggle(true);
    db.storeSettings = { ordersBlockedUntil: '' };
    const rejected = await order();
    expect(rejected.status).toBe(403);
    expect(await rejected.json()).toMatchObject({
      success: false,
      code: ORDERS_DISABLED_CODE,
      error: ORDERS_DISABLED_MESSAGE,
    });

    await toggle(false);
    expect((await (await order()).json()).code).toBe('PAYMENT_METHOD_DISABLED');
  });
});
