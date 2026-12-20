import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([BarChart, LineChart, PieChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

// Tree-shaken Apache ECharts wrapper with ResizeObserver and SSR safety.
export default function EChartBox({ option, height = 260, label = 'Biểu đồ dữ liệu' }) {
  const containerRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element || typeof window === 'undefined') return undefined;
    const chart = echarts.init(element, undefined, { renderer: 'canvas' });
    instanceRef.current = chart;
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => chart.resize()) : null;
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!instanceRef.current || !option) return;
    const chart = instanceRef.current;
    chart.setOption(option, { notMerge: true });
    // Canvas text must be measured again once the shared local font has loaded.
    let active = true;
    document.fonts?.ready.then(() => {
      if (active && !chart.isDisposed()) {
        chart.setOption(option, { notMerge: true });
        chart.resize();
      }
    });
    return () => { active = false; };
  }, [option]);

  return <div ref={containerRef} className="ad-echart" style={{ height }} role="img" aria-label={label} />;
}
