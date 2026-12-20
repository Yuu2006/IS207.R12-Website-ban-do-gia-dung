// Chuẩn hóa chuỗi tiếng Việt để tìm kiếm không phân biệt dấu và chữ hoa/thường.
export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

const toList = value => (Array.isArray(value) ? value : [value]).map(normalizeSearchText).filter(Boolean);

// Chấm điểm mức độ khớp theo thứ tự ưu tiên: Mã (khớp chính xác → bắt đầu bằng → chứa) → Tên (bắt đầu bằng → chứa).
export function rankByCodeThenName(item, query, getCodes, getNames) {
  const needle = normalizeSearchText(query);
  if (!needle) return 0;

  const codes = toList(getCodes(item));
  for (const code of codes) {
    if (code === needle) return 0;
  }
  for (const code of codes) {
    if (code.startsWith(needle)) return 1;
  }
  for (const code of codes) {
    if (code.includes(needle)) return 2;
  }

  const names = toList(getNames(item));
  for (const name of names) {
    if (name.startsWith(needle)) return 3;
  }
  for (const name of names) {
    if (name.includes(needle)) return 4;
  }

  return Number.POSITIVE_INFINITY;
}

// Lọc và sắp xếp ổn định danh sách client-side theo ưu tiên Mã → Tên.
export function filterAndRankByCodeThenName(items, query, getCodes, getNames) {
  const list = Array.isArray(items) ? items : [];
  const needle = normalizeSearchText(query);
  if (!needle) return list;
  return list
    .map((item, index) => ({ item, index, rank: rankByCodeThenName(item, needle, getCodes, getNames) }))
    .filter(entry => Number.isFinite(entry.rank))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(entry => entry.item);
}

// Sắp xếp ổn định kết quả đã lọc từ server để bản ghi khớp Mã luôn đứng trước bản ghi khớp Tên.
export function sortByCodeThenName(items, query, getCodes, getNames) {
  const list = Array.isArray(items) ? items : [];
  const needle = normalizeSearchText(query);
  if (!needle) return list;
  return list
    .map((item, index) => ({ item, index, rank: rankByCodeThenName(item, needle, getCodes, getNames) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(entry => entry.item);
}
