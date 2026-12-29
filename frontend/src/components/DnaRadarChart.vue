<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts';

const props = defineProps({
  axes: { type: Array, required: true },
  mode: { type: String, default: 'normalized' }, // 'normalized' | 'absolute'
  theme: { type: String, default: 'dark' },
  compact: { type: Boolean, default: false },
  height: { type: Number, default: 290 },
});

const chartEl = ref(null);
let chartInstance = null;
let resizeObserver = null;

function getScore(axis) {
  return props.mode === 'absolute' ? axis.absoluteScore : axis.score;
}

function renderChart() {
  if (!chartEl.value || !props.axes?.length) return;
  if (!chartInstance) {
    chartInstance = echarts.init(chartEl.value, null, { renderer: 'svg' });
  }

  const isLight = props.theme === 'light';
  const primary = isLight ? '#256fe8' : '#3b8eff';
  const primaryGlow = isLight ? '#0ea5e9' : '#38bdf8';
  const baselineColor = isLight ? '#94a3b8' : '#64748b';
  const webLine = isLight ? 'rgba(15, 23, 42, 0.09)' : 'rgba(255, 255, 255, 0.09)';
  const webAreaOdd = isLight ? 'rgba(15, 23, 42, 0.015)' : 'rgba(255, 255, 255, 0.018)';
  const webAreaEven = isLight ? 'rgba(37, 111, 232, 0.025)' : 'rgba(59, 142, 255, 0.028)';
  const nameColor = isLight ? '#334155' : '#cbd5e1';
  const valColor = isLight ? '#0f172a' : '#f8fafc';
  const subColor = isLight ? '#64748b' : '#7c8ba6';

  const values = props.axes.map(a => getScore(a));
  const baselines = props.axes.map(a => a.baseline ?? 60);

  chartInstance.setOption(
    {
      animationDuration: 520,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(13,18,30,0.97)',
        borderColor: isLight ? '#cbd5e1' : 'rgba(59,142,255,0.32)',
        borderWidth: 1,
        padding: [10, 13],
        textStyle: { color: isLight ? '#0f172a' : '#f1f5f9', fontSize: 12 },
        formatter(params) {
          if (params.seriesIndex === 0 && params.dataIndex === 0) {
            return `
              <div style="font-family:var(--font-sans);min-width:190px;">
                <div style="font-weight:700;font-size:12px;margin-bottom:6px;letter-spacing:0.04em;color:${primaryGlow};">
                  PLAYER DNA · ${props.mode === 'absolute' ? '绝对数值' : '分路基准校正'}
                </div>
                ${props.axes
                  .map(a => {
                    const s = getScore(a);
                    const delta = s - (a.baseline ?? 60);
                    const deltaColor = delta >= 8 ? '#2dd49f' : delta <= -8 ? '#ee5262' : subColor;
                    return `
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:2px 0;font-size:11.5px;">
                        <span style="color:${subColor};"><strong style="color:${valColor};font-family:JetBrains Mono,monospace;">${a.code}</strong> ${a.label}</span>
                        <span style="font-family:JetBrains Mono,monospace;font-weight:700;color:${valColor};">
                          ${s} <span style="font-weight:600;color:${deltaColor};font-size:10.5px;">(${delta >= 0 ? '+' : ''}${delta})</span>
                        </span>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `;
          }
          return `<div style="font-size:11.5px;">同分路均值基准线：<strong>60</strong>（高于此线表示领先常规排位均线）</div>`;
        },
      },
      radar: {
        shape: 'polygon',
        center: ['50%', '52%'],
        radius: props.compact ? '65%' : '67%',
        splitNumber: 4,
        startAngle: 90,
        axisNameGap: props.compact ? 8 : 13,
        indicator: props.axes.map(a => ({
          name: a.key,
          max: 100,
        })),
        axisName: {
          formatter(key) {
            const a = props.axes.find(x => x.key === key);
            if (!a) return key;
            const s = getScore(a);
            if (props.compact) {
              return `{lbl|${a.label.slice(0, 2)}} {val|${s}}`;
            }
            return `{code|${a.code}} {val|${s}}\n{lbl|${a.label}}`;
          },
          rich: {
            code: {
              color: subColor,
              fontSize: 10.5,
              fontWeight: 700,
              fontFamily: 'JetBrains Mono, monospace',
              lineHeight: 16,
            },
            val: {
              color: valColor,
              fontSize: props.compact ? 11.5 : 13,
              fontWeight: 800,
              fontFamily: 'JetBrains Mono, monospace',
              lineHeight: 16,
            },
            lbl: {
              color: nameColor,
              fontSize: props.compact ? 10.5 : 11.5,
              fontWeight: 600,
              fontFamily: 'PingFangCustom, -apple-system, sans-serif',
              lineHeight: 16,
            },
          },
        },
        splitLine: { lineStyle: { color: webLine, width: 1 } },
        splitArea: { areaStyle: { color: [webAreaOdd, webAreaEven] } },
        axisLine: { lineStyle: { color: webLine, width: 1 } },
      },
      series: [
        {
          type: 'radar',
          z: 3,
          data: [
            {
              value: values,
              name: '当前选手',
              symbol: 'circle',
              symbolSize: props.compact ? 4.5 : 6,
              itemStyle: {
                color: primaryGlow,
                borderColor: isLight ? '#ffffff' : '#0b0e15',
                borderWidth: 1.5,
              },
              lineStyle: {
                color: primary,
                width: props.compact ? 2 : 2.4,
                shadowColor: isLight ? 'rgba(37,111,232,0.22)' : 'rgba(56,189,248,0.45)',
                shadowBlur: props.compact ? 6 : 12,
              },
              areaStyle: {
                color: new echarts.graphic.RadialGradient(0.5, 0.5, 0.72, [
                  { offset: 0, color: isLight ? 'rgba(37,111,232,0.08)' : 'rgba(56,189,248,0.12)' },
                  { offset: 1, color: isLight ? 'rgba(37,111,232,0.28)' : 'rgba(59,142,255,0.38)' },
                ]),
              },
            },
          ],
        },
        {
          type: 'radar',
          z: 2,
          silent: props.compact,
          data: [
            {
              value: baselines,
              name: '分路均线',
              symbol: 'none',
              lineStyle: {
                color: baselineColor,
                width: 1.25,
                type: 'dashed',
                opacity: 0.75,
              },
              areaStyle: {
                color: 'transparent',
              },
            },
          ],
        },
      ],
    },
    true
  );
}

onMounted(() => {
  renderChart();
  if (chartEl.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => chartInstance?.resize());
    resizeObserver.observe(chartEl.value);
  }
});

watch(
  () => [props.axes, props.mode, props.theme, props.compact],
  () => renderChart(),
  { deep: true }
);

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  chartInstance?.dispose();
  chartInstance = null;
});
</script>

<template>
  <div ref="chartEl" class="w-full" :style="{ height: `${height}px` }" />
</template>
