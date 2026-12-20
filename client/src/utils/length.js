// Database và API giữ mm (quy tắc FitCheck có khoảng hở tới 5 mm); giao diện hiển thị và nhập bằng mét, 2 số lẻ.
export const mmToM = mm => (Math.round(Number(mm) / 10) / 100).toFixed(2);
export const mToMm = m => Math.round(Number(m) * 100) * 10;
export const formatM = mm => `${mmToM(mm).replace('.', ',')} m`;

// Câu giải thích do seed/admin viết sẵn có thể chứa "50 mm".
export const textInM = text => String(text ?? '').replace(/(\d+(?:[.,]\d+)*)\s*mm\b/g, (_, number) => formatM(number.replace(/\.(?=\d{3}(?!\d))/g, '').replace(',', '.')));

// Ô nhập không đổi thì giữ nguyên số mm đã lưu, để việc làm tròn khi hiển thị không ghi đè dữ liệu.
export const keepMm = (input, storedMm) => (storedMm !== null && storedMm !== undefined && input === mmToM(storedMm) ? Number(storedMm) : mToMm(input));
