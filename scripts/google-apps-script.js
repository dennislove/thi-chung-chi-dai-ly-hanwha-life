/* eslint-disable @typescript-eslint/no-unused-vars */
/**
 * Google Apps Script cho Sheet: KẾT QUẢ ÔN TẬP THI CCBH HANWHALIFE
 * Tách 2 sheet: "Thi thử" và "Luyện thi"
 * Cột: Thời gian | Họ tên | Văn phòng | Đề thi | Lần thi | Số câu đúng | Tổng câu | Tỷ lệ | Kết quả
 *
 * Hướng dẫn cập nhật script:
 * 1. Mở Google Sheet -> Tiện ích mở rộng (Extensions) -> Apps Script
 * 2. Dán toàn bộ nội dung file này thay thế code cũ và nhấn Lưu (Ctrl+S / Cmd+S)
 * 3. Nhấn Triển khai (Deploy) -> Quản lý các lượt triển khai (Manage deployments)
 * 4. Nhấn biểu tượng cây bút (Chỉnh sửa) -> Chọn Phiên bản: "Phiên bản mới" (New version) -> Triển khai (Deploy)
 *    (Giữ nguyên URL Web App cũ, không cần đổi Deployment ID trên .env / Vercel)
 */

const SHEET_THI_THU = 'Thi thử';
const SHEET_LUYEN_THI = 'Luyện thi';
const HEADERS = [
  'Thời gian',
  'Họ tên',
  'Văn phòng',
  'Đề thi',
  'Lần thi',
  'Số câu đúng',
  'Tổng câu',
  'Tỷ lệ',
  'Kết quả',
];

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function resolveTargetSheetName(cheDo) {
  const normalized = normalizeText(cheDo);
  if (normalized === 'luyen-thi' || normalized === 'luyện thi') {
    return SHEET_LUYEN_THI;
  }
  return SHEET_THI_THU;
}

function ensureStyledSheet(ss, sheetName) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  if (sheet.getLastRow() === 0) {
    const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange.setValues([HEADERS]);
    headerRange
      .setBackground('#F15A24')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setFontSize(11)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 48);
    sheet.setFrozenRows(1);

    const colWidths = [170, 220, 200, 120, 100, 120, 120, 120, 120];
    for (let i = 0; i < colWidths.length; i++) {
      sheet.setColumnWidth(i + 1, colWidths[i]);
    }
    sheet.getRange(1, 1, 1000, HEADERS.length).createFilter();
  }

  return sheet;
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({
      ok: true,
      message: 'Hanwha Life Exam Results Webhook is running (Thi thử & Luyện thi).',
    })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const targetSheetName = resolveTargetSheetName(payload.cheDo);
    const sheet = ensureStyledSheet(ss, targetSheetName);

    const hoTen = String(payload.hoTen || '').trim();
    const vanPhong = String(payload.vanPhong || '').trim();
    const deThi = String(payload.deThi || '').trim();
    const soCauDung = Number(payload.soCauDung || 0);
    const tongCau = Number(payload.tongCau || 0);
    const tyLe = String(payload.tyLe || '');
    const ketQua = String(payload.ketQua || '');
    const thoiGian =
      String(payload.thoiGian || '').trim() ||
      Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'dd/MM/yyyy HH:mm:ss');

    if (!hoTen || !deThi) {
      return ContentService.createTextOutput(
        JSON.stringify({ success: false, error: 'Thiếu họ tên hoặc đề thi.' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Tự động đếm Lần thi trong sheet tương ứng dựa trên (Họ tên + Đề thi)
    const lastRow = sheet.getLastRow();
    let previousAttempts = 0;
    const normalizedName = normalizeText(hoTen);
    const normalizedExam = normalizeText(deThi);

    if (lastRow >= 2) {
      // Cột B (2) = Họ tên, Cột D (4) = Đề thi
      const existingRows = sheet.getRange(2, 2, lastRow - 1, 3).getValues();
      for (let i = 0; i < existingRows.length; i++) {
        const rowName = normalizeText(existingRows[i][0]);
        const rowExam = normalizeText(existingRows[i][2]);
        if (rowName === normalizedName && rowExam === normalizedExam) {
          previousAttempts++;
        }
      }
    }

    const lanThi = previousAttempts + 1;

    const newRowIndex = lastRow + 1;
    sheet.getRange(newRowIndex, 1, 1, 1).setNumberFormat('@');
    sheet.getRange(newRowIndex, 1, 1, 9).setValues([[
      thoiGian,
      hoTen,
      vanPhong,
      deThi,
      lanThi,
      soCauDung,
      tongCau,
      tyLe,
      ketQua,
    ]]);

    // Căn lề cho dòng mới: Căn giữa các cột số/ngày/kết quả, căn trái Họ tên & Văn phòng
    sheet.getRange(newRowIndex, 1, 1, 1).setHorizontalAlignment('center');
    sheet.getRange(newRowIndex, 2, 1, 2).setHorizontalAlignment('left');
    sheet.getRange(newRowIndex, 4, 1, 6).setHorizontalAlignment('center');

    // Tô màu chữ kết quả ĐẠT / KHÔNG ĐẠT
    const resultCell = sheet.getRange(newRowIndex, 9, 1, 1);
    resultCell.setFontWeight('bold');
    resultCell.setFontColor(ketQua === 'ĐẠT' ? '#15803d' : '#dc2626');

    return ContentService.createTextOutput(
      JSON.stringify({
        success: true,
        sheetName: targetSheetName,
        lanThi: lanThi,
        row: newRowIndex,
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: err && err.message ? err.message : String(err),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
