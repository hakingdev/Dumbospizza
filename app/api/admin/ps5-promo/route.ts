import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, isAdmin, isStaff } from '../../../../lib/auth';
import {
  adjustParticipantStickers,
  executePromoDraw,
  getAdminParticipantsAndStats,
  issueConsolationCoupons,
  mergeParticipantPhones,
  setDrawPublishConsent,
  setPhoneStaffExclusion,
  updatePs5CampaignSettings,
} from '../../../../lib/ps5-promo/service';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !isStaff(session)) {
    return NextResponse.json({ success: false, error: 'Доступ запрещён' }, { status: 401 });
  }

  try {
    const data = await getAdminParticipantsAndStats();
    return NextResponse.json({
      success: true,
      ...data,
      isLocalDev: process.env.NODE_ENV !== 'production',
    });
  } catch (error: any) {
    console.error('[api/admin/ps5-promo] GET error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !isAdmin(session)) {
    return NextResponse.json(
      { success: false, error: 'Требуются права администратора' },
      { status: 403 }
    );
  }

  try {
    const patch = await request.json();
    const campaign = await updatePs5CampaignSettings(patch);
    return NextResponse.json({ success: true, campaign });
  } catch (error: any) {
    console.error('[api/admin/ps5-promo] PUT error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !isAdmin(session)) {
    return NextResponse.json(
      { success: false, error: 'Требуются права администратора' },
      { status: 403 }
    );
  }

  const adminAuthor =
    (session.user as any)?.email || (session.user as any)?.name || 'admin';

  try {
    const body = await request.json();
    const action = String(body?.action || '');

    switch (action) {
      case 'adjust': {
        await adjustParticipantStickers({
          rawPhone: body.phone,
          delta: Number(body.delta),
          note: body.note,
          customerName: body.customerName,
          adminAuthor,
        });
        return NextResponse.json({ success: true });
      }

      case 'merge': {
        const res = await mergeParticipantPhones({
          sourcePhone: body.sourcePhone,
          targetPhone: body.targetPhone,
          adminAuthor,
        });
        return NextResponse.json({ success: true, ...res });
      }

      case 'toggle_staff': {
        const excludedPhonesE164 = await setPhoneStaffExclusion(
          body.phone,
          Boolean(body.excluded)
        );
        return NextResponse.json({ success: true, excludedPhonesE164 });
      }

      case 'draw': {
        const draw = await executePromoDraw({
          adminAuthor,
          randomSource: body.randomSource === 'random_org' ? 'random_org' : 'crypto_rng',
          winnerTicketNo:
            body.winnerTicketNo !== undefined && body.winnerTicketNo !== ''
              ? Number(body.winnerTicketNo)
              : undefined,
          randomProofNote: body.randomProofNote,
          redrawReason: body.redrawReason,
          publishNameConsent: Boolean(body.publishNameConsent),
          allowEarlyLocalTest: Boolean(body.allowEarlyLocalTest),
        });
        return NextResponse.json({ success: true, draw });
      }

      case 'publish_consent': {
        await setDrawPublishConsent(String(body.drawId), Boolean(body.publishNameConsent));
        return NextResponse.json({ success: true });
      }

      case 'issue_consolation': {
        const res = await issueConsolationCoupons({
          sendSmsToOptedIn: Boolean(body.sendSmsToOptedIn),
        });
        return NextResponse.json({ success: true, ...res });
      }

      default:
        return NextResponse.json(
          { success: false, error: `Неизвестное действие: ${action}` },
          { status: 400 }
        );
    }
  } catch (error: any) {
    console.error('[api/admin/ps5-promo] POST error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
