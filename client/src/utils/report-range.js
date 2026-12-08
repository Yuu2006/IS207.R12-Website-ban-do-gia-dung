// Inclusive local dates for the chosen chip; null while a custom range is incomplete or invalid.
export function resolveRange(period, range) {
  if (period === 'custom') {
    const { from, to } = range;
    if (!from || !to || to < from || (new Date(to + 'T00:00:00Z') - new Date(from + 'T00:00:00Z')) / 86400000 > 365) return null;
    return { from, to };
  }
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
  const today = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const start = new Date(today);
  if (period === 'quarter') start.setUTCMonth(Math.floor(start.getUTCMonth() / 3) * 3, 1);
  else start.setUTCDate(start.getUTCDate() - Number(period) + 1);
  const ymd = value => value.toISOString().slice(0, 10);
  return { from: ymd(start), to: ymd(today) };
}
