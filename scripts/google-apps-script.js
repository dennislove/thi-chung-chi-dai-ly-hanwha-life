/* eslint-disable @typescript-eslint/no-unused-vars */
/**
 * Google Apps Script cho Sheet: KẾT QUẢ ÔN TẬP THI CCBH HANWHALIFE
 * Cột: Thời gian | Họ tên | Văn phòng | Đề thi | Lần thi | Số câu đúng | Tổng câu | Tỷ lệ | Kết quả
 *
 * Hướng dẫn cài đặt:
 * 1. Mở Google Sheet -> Tiện ích mở rộng (Extensions) -> Apps Script
 * 2. Xóa code mặc định và dán toàn bộ file này vào
 * 3. Nhấn Triển khai (Deploy) -> Lượt triển khai mới (New deployment)
 * 4. Chọn loại: Ứng dụng web (Web app)
 *    - Thực thi với tư cách (Execute as): Tôi (Me)
 *    - Ai có quyền truy cập (Who has access): Bất kỳ ai (Anyone)
 * 5. Copy URL Web App dán vào biến GOOGLE_SHEETS_WEBHOOK_URL trong file .env (và trên Vercel nếu deploy)
 */

const SHEET_NAME = 'Sheet1';

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, message: 'Hanwha Life Exam Results Webhook is running.' })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];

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

    // Tự động đếm Lần thi dựa trên các dòng đã có của cùng (Họ tên + Đề thi)
    const lastRow = sheet.getLastRow();
    let previousAttempts = 0;
    const normalizedName = normalizeText(hoTen);
    const normalizedExam = normalizeText(deThi);

    if (lastRow >= 2) {
      // Cột B (index 1) = Họ tên, Cột D (index 3) = Đề thi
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
