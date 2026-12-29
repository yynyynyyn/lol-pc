<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts';
import { formatRelativeTime } from '@/utils/api.js';

const props = defineProps({
  summary: { type: Object, required: true },
  matches: { type: Array, default: () => [] },
  theme: { type: String, default: 'dark' },
});

const chartEl = ref(null);
let chartInstance = null;
let resizeObserver = null;

const stats = computed(() => props.summary?.excludingPossibleRemakes || props.summary?.all || {});
const insights = computed(() => props.summary?.insights?.excludingPossibleRemakes || props.summary?.insights?.all || null);
const validMatches = computed(() => props.matches.filter(m => !m.possibleRemake));

const awards = computed(() => ({
  mvp: validMatches.value.filter(m => m.mvp).length,
  svp: validMatches.value.filter(m => m.svp).length,
}));

const avgKdaText = computed(() => {
  const s = stats.value;
  if (!s.count) return '0/0/0';
  return `${(s.kills / s.count).toFixed(1)}/${(s.deaths / s.count).toFixed(1)}/${(s.assists / s.count).toFixed(1)}`;
});

const streak = computed(() => {
  if (!validMatches.value.length) return { text: '—', win: null };
  const firstWin = validMatches.value[0].win;
  let len = 0;
  for (const m of validMatches.value) {
    if (m.win === firstWin) len++;
    else break;
  }
  return { text: `${len} 连${firstWin ? '胜' : '败'}`, win: firstWin };
});

const compoDefs = computed(() => {
  const b = insights.value?.breakdown;
  if (!b) return [];
  return [
    { key: 'carry', label: '硬C', color: 'var(--win)', item: b.carry },
    { key: 'carried', label: '躺赢', color: '#8cc0ff', item: b.carried },
    { key: 'heroLoss', label: '尽力输', color: 'var(--gold)', item: b.heroLoss },
    { key: 'intLoss', label: '下饭', color: 'var(--loss)', item: b.intLoss },
  ];
});

const verdictStyle = computed(() => {
  const tone = insights.value?.identity?.tone;
  if (tone === 'win' || tone === 'info') return { background: 'var(--win-tint)', color: 'var(--win-bright)' };
  if (tone === 'danger') return { background: 'var(--loss-tint)', color: 'var(--loss-bright)' };
  if (tone === 'gold') return { background: 'var(--gold-soft)', color: 'var(--gold)' };
  return { background: 'var(--surface-2)', color: 'var(--text-2)' };
});

function renderChart() {
  if (!chartEl.value) return;
  const pts = (insights.value?.evolution?.series || []).filter(p => Number.isFinite(p.score));
  if (!chartInstance) {
    chartInstance = echarts.init(chartEl.value, null, { renderer: 'svg' });
  }
  if (pts.length < 2) {
    chartInstance.clear();
    return;
  }

  const isLight = props.theme === 'light';
  const iconBySeq = new Map();
  [...validMatches.value].reverse().forEach((m, idx) => iconBySeq.set(idx + 1, m.championIcon));

  const lineColor = isLight ? '#2c3547' : '#e2e9f7';
  const gridColor = isLight ? 'rgba(15, 23, 42, 0.07)' : 'rgba(255, 255, 255, 0.065)';
  const axisLabelColor = isLight ? '#838fa6' : '#6e7b94';
  const winColor = isLight ? '#256fe8' : '#3b8eff';
  const lossColor = isLight ? '#dc3f50' : '#ee5262';
  const goldColor = isLight ? '#b8821c' : '#eab95c';
  const surfaceBg = isLight ? '#ffffff' : '#121723';

  const maxS = Math.ceil(Math.max(13, ...pts.map(p => p.score)));
  const minS = Math.floor(Math.max(0, Math.min(3, Math.min(...pts.map(p => p.score)) - 0.5)));

  chartInstance.setOption({
    animationDuration: 450,
    grid: { left: 26, right: 12, top: 14, bottom: 10, containLabel: false },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: isLight ? 'rgba(255,255,255,0.96)' : 'rgba(15,20,32,0.96)',
      borderColor: isLight ? '#d3d9e5' : 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: isLight ? '#151923' : '#f3f6fc', fontSize: 12 },
      axisPointer: {
        type: 'line',
        lineStyle: { color: isLight ? 'rgba(15,23,42,0.15)' : 'rgba(255,255,255,0.16)', width: 1, type: 'dashed' },
      },
      formatter(params) {
        const idx = params?.[0]?.dataIndex ?? 0;
        const p = pts[idx];
        if (!p) return '';
        const icon = iconBySeq.get(p.seq) || '';
        const badgeBg = p.win ? 'rgba(59,142,255,0.18)' : 'rgba(238,82,98,0.18)';
        const badgeColor = p.win ? winColor : lossColor;
        const imgHtml = icon
          ? `<img src="${icon}" referrerpolicy="no-referrer" style="width:28px;height:28px;border-radius:6px;object-fit:cover;flex-shrink:0;" />`
          : '';
        return `
          <div style="display:flex;align-items:center;gap:9px;font-family:var(--font-sans);">
            ${imgHtml}
            <div>
              <div style="display:flex;align-items:center;gap:6px;font-weight:700;">
                <span style="padding:1px 5px;border-radius:4px;font-size:10.5px;background:${badgeBg};color:${badgeColor};">${p.win ? '胜' : '负'}</span>
                <span style="font-family:JetBrains Mono,monospace;">${p.score.toFixed(1)} 分</span>
                <span style="font-family:JetBrains Mono,monospace;opacity:.85;">· ${p.kda}</span>
              </div>
              <div style="margin-top:2px;font-size:11px;opacity:.65;font-family:JetBrains Mono,monospace;">第 ${p.seq} 场 · ${formatRelativeTime(p.start)}</div>
            </div>
          </div>
        `;
      },
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: pts.map(p => `#${p.seq}`),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { show: false },
    },
    yAxis: {
      type: 'value',
      min: minS,
      max: maxS,
      interval: 4,
      splitLine: { lineStyle: { color: gridColor } },
      axisLabel: {
        color: axisLabelColor,
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
      },
    },
    series: [
      {
        type: 'line',
        smooth: 0.36,
        symbol: 'circle',
        symbolSize: 7,
        lineStyle: { color: lineColor, width: 2 },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: isLight ? 'rgba(37,111,232,0.14)' : 'rgba(59,142,255,0.22)' },
            { offset: 1, color: 'rgba(59,142,255,0)' },
          ]),
        },
        markLine: {
          silent: true,
          symbol: 'none',
          label: { show: false },
          lineStyle: { color: goldColor, type: 'dashed', width: 1.2, opacity: 0.7 },
          data: [{ yAxis: 8 }],
        },
        data: pts.map(p => ({
          value: p.score,
          itemStyle: {
            color: p.win ? winColor : lossColor,
            borderColor: surfaceBg,
            borderWidth: 1.8,
          },
        })),
      },
    ],
  }, true);
}

onMounted(() => {
  renderChart();
  if (chartEl.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => chartInstance?.resize());
    resizeObserver.observe(chartEl.value);
  }
});

watch(() => [props.summary, props.matches, props.theme], () => {
  renderChart();
}, { deep: true });

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  chartInstance?.dispose();
  chartInstance = null;
});
</script>

<template>
  <section class="panel-card mb-3.5 px-5 py-4.5">
    <div class="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <h3 class="m-0 text-[15.5px] font-bold" style="color: var(--text);">最近对局</h3>
        <span class="text-[12.5px]" style="color: var(--text-3);">(有效对局 {{ stats.count ?? 0 }})</span>
        <span
          v-if="insights?.identity?.title"
          class="rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
          :style="verdictStyle"
        >
          {{ insights.identity.title }}
        </span>
      </div>
      <span v-if="insights?.evolution?.headline" class="text-[12.5px]" style="color: var(--text-2);">
        {{ insights.evolution.headline }}
      </span>
    </div>

    <div class="grid grid-cols-1 items-center gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <!-- Left Clean Key-Value Telemetry -->
      <div
        class="flex flex-col gap-1.5 border-b pb-3 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-5"
        style="border-color: var(--border);"
      >
        <div class="flex items-baseline justify-between text-[12.5px]" style="color: var(--text-3);">
          <span>胜率</span>
          <strong
            class="tnum font-mono text-[14.5px] font-bold"
            :style="{ color: (stats.winRatePct ?? 0) >= 52 ? 'var(--win-bright)' : (stats.winRatePct ?? 0) < 48 ? 'var(--loss-bright)' : 'var(--text)' }"
          >
            {{ stats.winRatePct ?? 0 }}%
          </strong>
        </div>

        <div class="flex items-baseline justify-between text-[12.5px]" style="color: var(--text-3);">
          <span>KDA</span>
          <strong
            class="tnum font-mono text-[14.5px] font-bold"
            :style="{ color: (stats.kda ?? 0) >= 3.5 ? 'var(--win-bright)' : 'var(--text)' }"
          >
            {{ (stats.kda ?? 0).toFixed(2) }}
          </strong>
        </div>

        <div class="flex items-baseline justify-between text-[12.5px]" style="color: var(--text-3);">
          <span>场均评分</span>
          <strong
            class="tnum font-mono text-[14.5px] font-bold"
            :style="{ color: (stats.avgListScore ?? 0) >= 8.5 ? 'var(--gold)' : (stats.avgListScore ?? 0) >= 7.8 ? 'var(--win-bright)' : 'var(--text)' }"
          >
            {{ stats.avgListScore !== null && stats.avgListScore !== undefined ? stats.avgListScore.toFixed(2) : '—' }}
          </strong>
        </div>

        <div class="flex items-baseline justify-between text-[12.5px]" style="color: var(--text-3);">
          <span>MVP / SVP</span>
          <strong class="tnum font-mono text-[14px] font-bold" style="color: var(--text);">
            {{ awards.mvp }} / {{ awards.svp }}
          </strong>
        </div>

        <div class="flex items-baseline justify-between text-[12.5px]" style="color: var(--text-3);">
          <span>场均数据</span>
          <strong class="tnum font-mono text-[12.5px] font-semibold" style="color: var(--text-2);">
            {{ avgKdaText }}
          </strong>
        </div>

        <div class="flex items-baseline justify-between text-[12.5px]" style="color: var(--text-3);">
          <span>近期走势</span>
          <strong
            class="tnum font-mono text-[13.5px] font-bold"
            :style="{ color: streak.win === true ? 'var(--win-bright)' : streak.win === false ? 'var(--loss-bright)' : 'var(--text)' }"
          >
            {{ streak.text }}
          </strong>
        </div>
      </div>

      <!-- Right ECharts Smooth Performance Curve -->
      <div class="min-w-0">
        <div class="mb-1 flex items-center justify-between gap-2">
          <span class="text-[12.5px] font-semibold" style="color: var(--text-2);">表现趋势</span>
          <div class="flex items-center gap-3 text-[11.5px]" style="color: var(--text-3);">
            <span class="inline-flex items-center gap-1">
              <i class="inline-block h-[7px] w-[7px] rounded-full" style="background: var(--win);" />胜
            </span>
            <span class="inline-flex items-center gap-1">
              <i class="inline-block h-[7px] w-[7px] rounded-full" style="background: var(--loss);" />负
            </span>
            <span class="inline-flex items-center gap-1">
              <i class="inline-block w-3 border-t-[1.5px] border-dashed" style="border-color: var(--gold);" />8.0 真C线
            </span>
          </div>
        </div>
        <div ref="chartEl" class="h-[132px] w-full" />
      </div>
    </div>

    <!-- Bottom Slim Carry Composition Strip -->
    <div
      v-if="compoDefs.length"
      class="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t pt-3"
      style="border-color: var(--border);"
    >
      <div class="flex h-1.5 w-[220px] shrink-0 gap-0.5 overflow-hidden rounded-full" style="background: var(--surface-2);">
        <div
          v-for="cd in compoDefs"
          v-show="cd.item.pct > 0"
          :key="cd.key"
          :title="`${cd.label}：${cd.item.count} 场 (${cd.item.pct}%)`"
          :style="{ width: `${cd.item.pct}%`, background: cd.color }"
        />
      </div>

      <div class="flex flex-wrap items-center gap-3.5 text-[12px]" style="color: var(--text-2);">
        <span v-for="cd in compoDefs" :key="cd.key" class="inline-flex items-center gap-1.5">
          <span class="h-[7px] w-[7px] rounded-[2px]" :style="{ background: cd.color }" />
          <span>{{ cd.label }} {{ cd.item.count }}场 ({{ cd.item.pct }}%)</span>
        </span>
      </div>
    </div>
  </section>
</template>
