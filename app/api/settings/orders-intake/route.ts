import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, isAdmin, isStaff } from '../../../../lib/auth';
import { connectToDatabase } from '../../../../lib/models';
import { getSetting, setSetting } from '../../../../lib/settings';
import { ORDERS_INTAKE_KEY, readOrdersIntake, type OrdersIntake } from '../../../../lib/orders/intake';

export const dynamic = 'force-dynamic';

/** Выключатель приёма заказов для админки (витрина читает /api/kitchen/blocks). */
export async function GET() {
  try {
    if (!isStaff(await getServerSession(authOptions))) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    await connectToDatabase();
    const intake = readOrdersIntake(await getSetting(ORDERS_INTAKE_KEY));
    return NextResponse.json({ success: true, intake }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: any) {
    console.error('Error reading orders intake:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!isAdmin(await getServerSession(authOptions))) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const body = await request.json().catch(() => null);
    if (typeof body?.disabled !== 'boolean') {
      return NextResponse.json({ success: false, error: 'disabled must be a boolean' }, { status: 400 });
    }
    await connectToDatabase();
    const intake: OrdersIntake = { disabled: body.disabled, changedAt: new Date().toISOString() };
    await setSetting(ORDERS_INTAKE_KEY, intake);
    return NextResponse.json({ success: true, intake });
  } catch (error: any) {
    console.error('Error saving orders intake:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
