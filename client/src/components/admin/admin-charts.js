const FONT = "'iCiel Gotham', 'Segoe UI', system-ui, sans-serif";
const GRID_LINE = '#edf2f7';
const MUTED = '#64748b';
const TEXT = '#1e293b';

export const STATUS_META = {
  completed: { label: 'Hoàn tất', color: '#0e9f6e' },
  delivered: { label: 'Đã giao', color: '#10b981' },
  shipping: { label: 'Đang giao', color: '#2563eb' },
  preparing: { label: 'Đang chuẩn bị', color: '#0f5f73' },
  confirmed: { label: 'Đã xác nhận', color: '#0284c7' },
  pending: { label: 'Chờ xác nhận', color: '#d97706' },
  cancelled: { label: 'Đã hủy', color: '#dc2626' },
};

const formatVnd = value => `${new Intl.NumberFormat('vi-VN').format(Math.round(value || 0))} ₫`;
const formatShortVnd = value => {
  const abs = Math.abs(value || 0);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}tỷ`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}tr`;
  if (abs >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value || 0);
};
const shortDay = ymd => (typeof ymd === 'string' && ymd.length >= 10 ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}` : String(ymd || ''));

const baseTooltip = {
  backgroundColor: 'rgba(15, 23, 42, 0.94)',
  borderColor: 'rgba(148, 163, 184, 0.2)',
  borderWidth: 1,
  padding: [10, 14],
  textStyle: { color: '#f8fafc', fontFamily: FONT, fontSize: 12 },
};

// Biểu đồ miền cong: Doanh thu thuần theo ngày.
export function buildDailyRevenueOption(daily = []) {
  const labels = daily.map(([day]) => shortDay(day));
  const values = daily.map(([, amount]) => Number(amount) || 0);
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'axis',
      formatter: params => {
        const point = params[0];
        if (!point) return '';
        return `<div style="font-weight:700;margin-bottom:4px">Ngày ${point.axisValue}</div><div>Doanh thu thuần: <b>${formatVnd(point.value)}</b></div>`;
      },
    },
    grid: { top: 20, right: 18, bottom: 28, left: 16, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: labels,
      axisLine: { lineStyle: { color: '#dce4ee' } },
      axisTick: { show: false },
      axisLabel: { color: MUTED, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: MUTED, fontSize: 11, formatter: formatShortVnd },
    },
    series: [{
      name: 'Doanh thu thuần',
      type: 'line',
      smooth: 0.35,
      symbol: 'circle',
      symbolSize: 7,
      showSymbol: values.length <= 14,
      lineStyle: { width: 3, color: '#022448' },
      itemStyle: { color: '#022448', borderColor: '#fff', borderWidth: 2 },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(15, 95, 115, 0.28)' },
            { offset: 1, color: 'rgba(15, 95, 115, 0.02)' },
          ],
        },
      },
      data: values,
    }],
  };
}

// Biểu đồ cột: Cơ cấu Doanh thu bán ra — Hoàn tiền mô phỏng — Doanh thu thuần.
export function buildRevenueBreakdownOption(sales) {
  const gross = Number(sales?.grossSalesVnd) || 0;
  const refunds = Number(sales?.refundsVnd) || 0;
  const net = Number(sales?.netRevenueVnd) || 0;
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: params => {
        const p = params[0];
        if (!p) return '';
        return `<div style="font-weight:700;margin-bottom:4px">${p.name}</div><div><b>${formatVnd(p.value)}</b></div>`;
      },
    },
    grid: { top: 26, right: 16, bottom: 28, left: 16, containLabel: true },
    xAxis: {
      type: 'category',
      data: ['Doanh thu bán', 'Hoàn tiền mô phỏng', 'Doanh thu thuần'],
      axisLine: { lineStyle: { color: '#dce4ee' } },
      axisTick: { show: false },
      axisLabel: { color: TEXT, fontSize: 12, fontWeight: 600 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: MUTED, fontSize: 11, formatter: formatShortVnd },
    },
    series: [{
      type: 'bar',
      barMaxWidth: 52,
      label: {
        show: true,
        position: 'top',
        color: TEXT,
        fontSize: 11,
        fontWeight: 700,
        formatter: ({ value }) => formatShortVnd(value),
      },
      data: [
        { value: gross, itemStyle: { color: '#0f5f73', borderRadius: [8, 8, 0, 0] } },
        { value: refunds, itemStyle: { color: '#dc2626', borderRadius: [8, 8, 0, 0] } },
        { value: net, itemStyle: { color: '#022448', borderRadius: [8, 8, 0, 0] } },
      ],
    }],
  };
}

// Biểu đồ Donut: Phân bổ đơn hàng theo trạng thái kèm tổng số đơn ở tâm.
export function buildOrderStatusOption(statuses = []) {
  const total = statuses.reduce((sum, row) => sum + (Number(row.orders) || 0), 0);
  const seriesData = statuses.map(row => {
    const meta = STATUS_META[row.status] || { label: row.status, color: '#64748b' };
    return {
      name: meta.label,
      value: Number(row.orders) || 0,
      itemStyle: { color: meta.color },
    };
  });
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'item',
      formatter: ({ name, value, percent }) => `<div style="font-weight:700;margin-bottom:4px">${name}</div><div><b>${value}</b> đơn (${percent}%)</div>`,
    },
    legend: {
      bottom: 0,
      icon: 'circle',
      itemWidth: 9,
      itemHeight: 9,
      itemGap: 12,
      textStyle: { color: MUTED, fontSize: 11 },
    },
    series: [{
      name: 'Trạng thái đơn',
      type: 'pie',
      radius: ['52%', '74%'],
      center: ['50%', '43%'],
      avoidLabelOverlap: true,
      itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 5 },
      label: {
        show: true,
        position: 'center',
        formatter: () => `{total|${total}}\n{sub|tổng đơn}`,
        rich: {
          total: { fontSize: 24, fontWeight: 800, color: '#022448', lineHeight: 28 },
          sub: { fontSize: 11, fontWeight: 600, color: MUTED, lineHeight: 16 },
        },
      },
      emphasis: {
        scale: true,
        scaleSize: 5,
      },
      data: seriesData,
    }],
  };
}

// Biểu đồ cột ngang: Top 5 sản phẩm bán chạy nhất (theo số lượng hoặc doanh thu).
export function buildTopProductsOption(topProducts = [], sortBy = 'units') {
  const byRevenue = sortBy === 'revenue';
  const ordered = [...topProducts].slice(0, 5).reverse();
  const shorten = name => (name.length > 26 ? `${name.slice(0, 25)}…` : name);
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: params => {
        const p = params[0];
        if (!p) return '';
        const item = ordered[p.dataIndex];
        return `<div style="font-weight:700;margin-bottom:4px">${item.productName}</div><div>Đã bán: <b>${item.soldUnits}</b> sản phẩm</div><div>Doanh thu: <b>${formatVnd(item.revenueVnd)}</b></div>`;
      },
    },
    grid: { top: 10, right: byRevenue ? 56 : 34, bottom: 16, left: 10, containLabel: true },
    xAxis: {
      type: 'value',
      minInterval: byRevenue ? 0 : 1,
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: MUTED, fontSize: 11, formatter: byRevenue ? formatShortVnd : undefined },
    },
    yAxis: {
      type: 'category',
      data: ordered.map(item => shorten(item.productName)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: TEXT, fontSize: 12, fontWeight: 500 },
    },
    series: [{
      name: byRevenue ? 'Doanh thu' : 'Đã bán',
      type: 'bar',
      barMaxWidth: 24,
      itemStyle: {
        borderRadius: [0, 6, 6, 0],
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 1,
          y2: 0,
          colorStops: [
            { offset: 0, color: '#022448' },
            { offset: 1, color: '#0f5f73' },
          ],
        },
      },
      label: {
        show: true,
        position: 'right',
        color: '#022448',
        fontWeight: 700,
        fontSize: 12,
        formatter: byRevenue ? ({ value }) => formatShortVnd(value) : undefined,
      },
      data: ordered.map(item => Number(byRevenue ? item.revenueVnd : item.soldUnits) || 0),
    }],
  };
}

// Biểu đồ cột đứng: Hiệu quả công cụ hỗ trợ chọn mua P1.
export function buildDecisionToolsOption(tools) {
  const rows = [
    ['FitCheck', Number(tools?.fitChecks) || 0, '#022448'],
    ['Tính TCO', Number(tools?.tcoCalculations) || 0, '#0f5f73'],
    ['Bảo trì xong', Number(tools?.careCompleted) || 0, '#0e9f6e'],
    ['Đang hoãn', Number(tools?.carePostponed) || 0, '#d97706'],
    ['Checklist lắp', Number(tools?.installationChecklistsCompleted) || 0, '#2e86ab'],
  ];
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: params => {
        const p = params[0];
        if (!p) return '';
        return `<div style="font-weight:700;margin-bottom:4px">${p.name}</div><div>Số lượt trong kỳ: <b>${p.value}</b></div>`;
      },
    },
    grid: { top: 24, right: 12, bottom: 28, left: 12, containLabel: true },
    xAxis: {
      type: 'category',
      data: rows.map(([label]) => label),
      axisLine: { lineStyle: { color: '#dce4ee' } },
      axisTick: { show: false },
      axisLabel: { color: TEXT, fontSize: 11, interval: 0 },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: MUTED, fontSize: 11 },
    },
    series: [{
      type: 'bar',
      barMaxWidth: 36,
      label: { show: true, position: 'top', color: TEXT, fontSize: 11, fontWeight: 700 },
      data: rows.map(([, value, color]) => ({ value, itemStyle: { color, borderRadius: [7, 7, 0, 0] } })),
    }],
  };
}

const SALES_GROUP_COLORS = {
  done: '#0e9f6e',
  pending: '#d97706',
  requested: '#dc2626',
  refunded: '#2563eb',
};

// Biểu đồ cột ngang: Phân nhóm đơn hàng xử lý cho nhân viên Bán hàng.
export function buildSalesOrderGroupsOption(groups = []) {
  const ordered = [...groups].reverse();
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: params => {
        const p = params[0];
        if (!p) return '';
        return `<div style="font-weight:700;margin-bottom:4px">${p.name}</div><div>Số lượng: <b>${p.value}</b></div>`;
      },
    },
    grid: { top: 10, right: 38, bottom: 16, left: 10, containLabel: true },
    xAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: MUTED, fontSize: 11 },
    },
    yAxis: {
      type: 'category',
      data: ordered.map(([label]) => label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: TEXT, fontSize: 12, fontWeight: 600 },
    },
    series: [{
      type: 'bar',
      barMaxWidth: 26,
      label: { show: true, position: 'right', color: TEXT, fontWeight: 700, fontSize: 12 },
      data: ordered.map(([, value, tone]) => ({
        value: Number(value) || 0,
        itemStyle: { color: SALES_GROUP_COLORS[tone] || '#0f5f73', borderRadius: [0, 7, 7, 0] },
      })),
    }],
  };
}

// Biểu đồ Donut: Tổng hợp trạng thái yêu cầu Bảo hành & sửa chữa.
export function buildWarrantyStatusOption(warranty) {
  if (!warranty?.byStatus) return null;
  const rows = [
    { name: 'Chờ tiếp nhận', value: Number(warranty.byStatus.SUBMITTED) || 0, itemStyle: { color: '#d97706' } },
    { name: 'Đang xử lý', value: Number(warranty.openCount) || 0, itemStyle: { color: '#0284c7' } },
    { name: 'Chờ duyệt báo giá', value: Number(warranty.byStatus.QUOTED) || 0, itemStyle: { color: '#7c3aed' } },
    { name: 'Đã trả thiết bị', value: Number(warranty.byStatus.RETURNED) || 0, itemStyle: { color: '#0e9f6e' } },
  ];
  const total = rows.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) return null;
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'item',
      formatter: ({ name, value, percent }) => `<div style="font-weight:700;margin-bottom:4px">${name}</div><div><b>${value}</b> yêu cầu (${percent}%)</div>`,
    },
    legend: {
      bottom: 0,
      icon: 'circle',
      itemWidth: 9,
      itemHeight: 9,
      itemGap: 12,
      textStyle: { color: MUTED, fontSize: 11 },
    },
    series: [{
      name: 'Bảo hành & sửa chữa',
      type: 'pie',
      radius: ['52%', '74%'],
      center: ['50%', '43%'],
      avoidLabelOverlap: true,
      itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 5 },
      label: {
        show: true,
        position: 'center',
        formatter: () => `{total|${total}}\n{sub|yêu cầu}`,
        rich: {
          total: { fontSize: 22, fontWeight: 800, color: '#022448', lineHeight: 26 },
          sub: { fontSize: 11, fontWeight: 600, color: MUTED, lineHeight: 16 },
        },
      },
      data: rows,
    }],
  };
}

// Biểu đồ Donut: Cơ cấu cảnh báo tồn kho (Hết hàng vs Sắp hết) cho Kho hàng.
export function buildWarehouseStockOption(summary) {
  if (!summary) return null;
  const out = Number(summary.outOfStock) || 0;
  const low = Math.max(0, (Number(summary.total) || 0) - out);
  const total = out + low;
  if (total === 0) return null;
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'item',
      formatter: ({ name, value, percent }) => `<div style="font-weight:700;margin-bottom:4px">${name}</div><div><b>${value}</b> SKU (${percent}%)</div>`,
    },
    legend: {
      bottom: 0,
      icon: 'circle',
      itemWidth: 9,
      itemHeight: 9,
      itemGap: 16,
      textStyle: { color: MUTED, fontSize: 12 },
    },
    series: [{
      name: 'Cảnh báo tồn kho',
      type: 'pie',
      radius: ['52%', '74%'],
      center: ['50%', '43%'],
      itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 6 },
      label: {
        show: true,
        position: 'center',
        formatter: () => `{total|${total}}\n{sub|SKU cảnh báo}`,
        rich: {
          total: { fontSize: 24, fontWeight: 800, color: '#022448', lineHeight: 28 },
          sub: { fontSize: 11, fontWeight: 600, color: MUTED, lineHeight: 16 },
        },
      },
      data: [
        { name: 'Hết hàng (tồn = 0)', value: out, itemStyle: { color: '#dc2626' } },
        { name: 'Sắp hết (≤ ngưỡng)', value: low, itemStyle: { color: '#d97706' } },
      ],
    }],
  };
}

const MOVEMENT_LABELS = {
  import: 'Nhập kho',
  export: 'Xuất kho',
  RESERVE: 'Giữ tồn đơn',
  RELEASE: 'Hoàn tồn đơn',
  RETURN_RESTOCK: 'Nhập hàng trả',
  RENTAL_POOL_IN: 'Chuyển kho thuê',
  RENTAL_POOL_OUT: 'Thu hồi về bán',
  RENTAL_OUT: 'Xuất giao thuê',
  RENTAL_RETURN: 'Thu hồi máy thuê',
  RENTAL_WRITE_OFF: 'Hỏng nặng',
};

// Biểu đồ cột đứng: Tổng lượng nhập (+) và xuất (-) theo loại phiếu gần đây cho Kho hàng.
export function buildWarehouseMovementsOption(items = []) {
  if (!items.length) return null;
  const buckets = new Map();
  for (const item of items) {
    const type = item.movement_type || 'other';
    const label = MOVEMENT_LABELS[type] || type;
    const change = Number(item.quantity_change) || 0;
    const current = buckets.get(label) || { inQty: 0, outQty: 0 };
    if (change >= 0) current.inQty += change;
    else current.outQty += Math.abs(change);
    buckets.set(label, current);
  }
  const entries = [...buckets.entries()].slice(0, 6);
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...baseTooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
    },
    legend: {
      bottom: 0,
      icon: 'roundRect',
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: MUTED, fontSize: 11 },
    },
    grid: { top: 20, right: 16, bottom: 40, left: 14, containLabel: true },
    xAxis: {
      type: 'category',
      data: entries.map(([label]) => label),
      axisLine: { lineStyle: { color: '#dce4ee' } },
      axisTick: { show: false },
      axisLabel: { color: TEXT, fontSize: 11, interval: 0 },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: MUTED, fontSize: 11 },
    },
    series: [
      {
        name: 'Nhập / Hoàn (+)',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: '#0e9f6e', borderRadius: [6, 6, 0, 0] },
        data: entries.map(([, v]) => v.inQty),
      },
      {
        name: 'Xuất / Giữ (-)',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: '#022448', borderRadius: [6, 6, 0, 0] },
        data: entries.map(([, v]) => v.outQty),
      },
    ],
  };
}
