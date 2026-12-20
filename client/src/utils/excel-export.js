// Xuất Excel bằng SpreadsheetML (Excel 2003 XML, đuôi .xls): Excel mở trực tiếp, không cần thư viện.
// shortcut: không ghi .xlsx thật (zip + sharedStrings); đổi sang thư viện xlsx nếu cần định dạng hiện đại hoặc công thức.

const escapeXml = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]);

// Tên sheet tối đa 31 ký tự, không chứa []:*?/\
const sheetName = name => String(name).replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Sheet';

function cell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
  return `<Cell><Data ss:Type="String">${escapeXml(value ?? '')}</Data></Cell>`;
}

// sheets: [{ name, rows: [[...], ...] }]; số là kiểu Number (có thể tính toán), còn lại là chuỗi.
export function buildWorkbook(sheets) {
  const worksheets = sheets.map(sheet => `<Worksheet ss:Name="${escapeXml(sheetName(sheet.name))}"><Table>${sheet.rows.map(row => `<Row>${row.map(cell).join('')}</Row>`).join('')}</Table></Worksheet>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${worksheets}</Workbook>`;
  return new Blob([xml], { type: 'application/vnd.ms-excel' });
}

// Tách CSV có dấu ngoặc kép (RFC 4180, như fputcsv phía máy chủ). Ô số được đổi sang number.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(item => item.some(value => value !== '')).map(item => item.map(value => (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(value) ? Number(value) : value)));
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
