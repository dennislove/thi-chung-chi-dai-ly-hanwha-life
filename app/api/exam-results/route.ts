import { NextRequest, NextResponse } from 'next/server';

function formatVietnamTimestamp(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const hour = getPart('hour') === '24' ? '00' : getPart('hour');
  return `${getPart('day')}/${getPart('month')}/${getPart('year')} ${hour}:${getPart('minute')}:${getPart('second')}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const hoTen = typeof body.hoTen === 'string' ? body.hoTen.trim() : '';
    const vanPhong = typeof body.vanPhong === 'string' ? body.vanPhong.trim() : '';
    const deThi = typeof body.deThi === 'string' ? body.deThi.trim() : '';
    const cheDo = body.cheDo === 'luyen-thi' ? 'luyen-thi' : 'thi-thu';
    const soCauDung = Number(body.soCauDung);
    const tongCau = Number(body.tongCau);

    if (!hoTen || !deThi) {
      return NextResponse.json(
        { saved: false, error: 'Thiếu thông tin họ tên hoặc đề thi.' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(soCauDung) || !Number.isFinite(tongCau) || tongCau <= 0 || soCauDung < 0) {
      return NextResponse.json(
        { saved: false, error: 'Số câu đúng hoặc tổng câu không hợp lệ.' },
        { status: 400 }
      );
    }

    const rawWebhook = process.env.GOOGLE_SHEETS_WEBHOOK_URL?.trim();
    if (!rawWebhook) {
      return NextResponse.json(
        { saved: false, error: 'Chưa cấu hình GOOGLE_SHEETS_WEBHOOK_URL trên server.' },
        { status: 503 }
      );
    }

    const webhookUrl = rawWebhook.startsWith('http')
      ? rawWebhook
      : `https://script.google.com/macros/s/${rawWebhook}/exec`;

    const thoiGian = formatVietnamTimestamp(new Date());
    const percentage = Math.round((soCauDung / tongCau) * 1000) / 10;
    const tyLe = `${percentage}%`;
    const ketQua = soCauDung >= 35 ? 'ĐẠT' : 'KHÔNG ĐẠT';

    const upstreamRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cheDo,
        thoiGian,
        hoTen,
        vanPhong,
        deThi,
        soCauDung,
        tongCau,
        tyLe,
        ketQua,
      }),
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await upstreamRes.text();
    let parsed: { success?: boolean; sheetName?: string; lanThi?: number; error?: string } | null = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    if (!upstreamRes.ok || (parsed && parsed.success === false)) {
      const errorMsg = parsed?.error || `Google Sheets webhook trả về lỗi HTTP ${upstreamRes.status}`;
      console.error('Google Sheets webhook error:', errorMsg, rawText.slice(0, 300));
      return NextResponse.json({ saved: false, error: errorMsg }, { status: 502 });
    }

    return NextResponse.json({
      saved: true,
      sheetName: parsed?.sheetName ?? (cheDo === 'luyen-thi' ? 'Luyện thi' : 'Thi thử'),
      lanThi: parsed?.lanThi ?? null,
      thoiGian,
      tyLe,
      ketQua,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    console.error('API Error in POST /api/exam-results:', error);
    return NextResponse.json({ saved: false, error: message }, { status: 500 });
  }
}
