<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts';
import {
  Activity,
  Award,
  BarChart3,
  Clock,
  Crosshair,
  Dna,
  Info,
  MapPin,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-vue-next';
import { formatNum } from '@/utils/api.js';
import DnaRadarChart from './DnaRadarChart.vue';

const props = defineProps({
  dna: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  theme: { type: String, default: 'dark' },
  rankedOnly: { type: Boolean, default: true },
});

const emit = defineEmits(['toggle-ranked', 'retry']);

const radarMode = ref('normalized'); // 'normalized' | 'absolute'
const matchupMetric = ref('score'); // 'score' | 'gold'

const quadrantEl = ref(null);
const matchupEl = ref(null);
let quadrantChart = null;
let matchupChart = null;
let quadrantRO = null;
let matchupRO = null;

const activeOvr = computed(() => {
  if (!props.dna?.composite) return 0;
  return radarMode.value === 'absolute' ? props.dna.composite.absoluteOvr : props.dna.composite.ovr;
});

const activeGrade = computed(() => {
  if (!props.dna?.composite) return '—';
  return radarMode.value === 'absolute' ? props.dna.composite.absoluteGrade : props.dna.composite.grade;
});

const gradeTone = computed(() => {
  const v = activeOvr.value;
  if (v >= 83) return { color: 'var(--gold)', bg: 'var(--gold-soft)', border: 'rgba(234,185,92,0.42)', glow: 'rgba(234,185,92,0.28)' };
  if (v >= 69) return { color: 'var(--win-bright)', bg: 'var(--win-tint)', border: 'rgba(59,142,255,0.38)', glow: 'rgba(59,142,255,0.26)' };
  if (v >= 54) return { color: 'var(--good)', bg: 'rgba(45,212,159,0.12)', border: 'rgba(45,212,159,0.32)', glow: 'rgba(45,212,159,0.22)' };
  return { color: 'var(--text-2)', bg: 'var(--surface-2)', border: 'var(--border-strong)', glow: 'rgba(148,163,184,0.15)' };
});

function axisScore(axis) {
  return radarMode.value === 'absolute' ? axis.absoluteScore : axis.score;
}

function axisBarColor(score) {
  if (score >= 80) return 'var(--gold)';
  if (score >= 64) return 'var(--win)';
  if (score >= 48) return '#64a2ff';
  return 'var(--loss)';
}

function tierVisual(tier) {
  if (tier === 'gold') {
    return {
      label: 'GOLD',
      color: 'var(--gold)',
      border: 'rgba(234,185,92,0.42)',
      bg: 'linear-gradient(135deg, rgba(234,185,92,0.14), rgba(234,185,92,0.03))',
      pillBg: 'rgba(234,185,92,0.18)',
    };
  }
  if (tier === 'silver') {
    return {
      label: 'SILVER',
      color: 'var(--text)',
      border: 'rgba(148,163,184,0.35)',
      bg: 'linear-gradient(135deg, rgba(148,163,184,0.12), rgba(148,163,184,0.02))',
      pillBg: 'rgba(148,163,184,0.18)',
    };
  }
  return {
    label: 'BRONZE',
    color: '#d4946a',
    border: 'rgba(194,129,92,0.36)',
    bg: 'linear-gradient(135deg, rgba(194,129,92,0.12), rgba(194,129,92,0.02))',
    pillBg: 'rgba(194,129,92,0.18)',
  };
}

const telemetryCards = computed(() => {
  const m = props.dna?.metrics;
  if (!m) return [];
  const fmtSigned = (v, suffix = '') => (v === null || v === undefined ? '—' : `${v >= 0 ? '+' : ''}${v}${suffix}`);
  return [
    {
      code: 'DPM',
      label: '分均伤害',
      value: m.dpm !== null ? formatNum(m.dpm) : '—',
      sub: `伤害占比 ${m.avgDmgSharePct ?? '—'}%`,
      accent: 'var(--text)',
    },
    {
      code: 'GPM',
      label: '分均经济',
      value: m.gpm !== null ? formatNum(m.gpm) : '—',
      sub: `经济占比 ${m.avgGoldSharePct ?? '—'}%`,
      accent: 'var(--text)',
    },
    {
      code: 'EFF · TS%',
      label: '资源转化率',
      value: m.efficiencyRatio !== null ? `${m.efficiencyRatio.toFixed(2)}x` : '—',
      sub: '伤害占比 ÷ 经济占比',
      accent: (m.efficiencyRatio ?? 0) >= 1.12 ? 'var(--good)' : (m.efficiencyRatio ?? 1) < 0.88 ? 'var(--loss-bright)' : 'var(--text)',
    },
    {
      code: 'DMG / 1kG',
      label: '每千金伤害',
      value: m.dmgPer1kGold !== null ? formatNum(m.dmgPer1kGold) : '—',
      sub: '绝对经济产出效率',
      accent: 'var(--text)',
    },
    {
      code: 'KP%',
      label: '场均参团率',
      value: m.avgKpPct !== null ? `${m.avgKpPct}%` : '—',
      sub: `KDA ${m.kda ?? '—'} · 死 ${m.avgDeaths ?? '—'}`,
      accent: (m.avgKpPct ?? 0) >= 62 ? 'var(--win-bright)' : 'var(--text)',
    },
    {
      code: 'MATCHUP +/-',
      label: '对位评分差',
      value: fmtSigned(m.matchupScoreDiff),
      sub: `对位胜率 ${m.matchupWinRatePct ?? '—'}%`,
      accent: (m.matchupScoreDiff ?? 0) > 0.2 ? 'var(--good)' : (m.matchupScoreDiff ?? 0) < -0.2 ? 'var(--loss-bright)' : 'var(--text)',
    },
    {
      code: 'GOLD +/-',
      label: '对位经济差',
      value: m.matchupGoldDiff !== null ? `${m.matchupGoldDiff >= 0 ? '+' : ''}${formatNum(m.matchupGoldDiff)}` : '—',
      sub: m.matchupDmgDiff !== null ? `伤害差 ${m.matchupDmgDiff >= 0 ? '+' : ''}${formatNum(m.matchupDmgDiff)}` : '同位置敌我差值',
      accent: (m.matchupGoldDiff ?? 0) > 300 ? 'var(--win-bright)' : (m.matchupGoldDiff ?? 0) < -300 ? 'var(--loss-bright)' : 'var(--text)',
    },
    {
      code: 'SIGMA (σ)',
      label: '评分波动标准差',
      value: m.scoreStdDev !== null ? `±${m.scoreStdDev}` : '—',
      sub: m.minScore !== null && m.maxScore !== null ? `区间 ${m.minScore} – ${m.maxScore}` : '越低越稳定',
      accent: (m.scoreStdDev ?? 2) <= 1.25 ? 'var(--good)' : (m.scoreStdDev ?? 0) >= 1.85 ? 'var(--gold)' : 'var(--text)',
    },
  ];
});

function renderQuadrantChart() {
  if (!quadrantEl.value || !props.dna?.sufficient) return;
  if (!quadrantChart) {
    quadrantChart = echarts.init(quadrantEl.value, null, { renderer: 'svg' });
  }

  const isLight = props.theme === 'light';
  const gridColor = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.075)';
  const axisText = isLight ? '#64748b' : '#7b8aa6';
  const winColor = isLight ? '#256fe8' : '#3b8eff';
  const lossColor = isLight ? '#dc3f50' : '#ee5262';
  const goldColor = isLight ? '#b8821c' : '#eab95c';
  const peerColor = isLight ? 'rgba(100, 116, 139, 0.22)' : 'rgba(148, 163, 184, 0.17)';

  const q = props.dna.quadrant;
  const pts = q?.playerPoints || [];
  const peers = q?.peerPoints || [];
  const mean = q?.playerMean;

  const allX = [...pts.map(p => p.goldSharePct), ...peers.map(p => p.goldSharePct)];
  const allY = [...pts.map(p => p.damageSharePct), ...peers.map(p => p.damageSharePct)];
  const maxX = Math.min(42, Math.max(30, Math.ceil((Math.max(...allX, 28) + 2) / 5) * 5));
  const maxY = Math.min(50, Math.max(35, Math.ceil((Math.max(...allY, 32) + 3) / 5) * 5));
  const minAxis = 5;
  const diagEnd = Math.min(maxX, maxY);

  quadrantChart.setOption(
    {
      animationDuration: 480,
      grid: { left: 42, right: 18, top: 24, bottom: 36 },
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(13,18,30,0.97)',
        borderColor: isLight ? '#cbd5e1' : 'rgba(255,255,255,0.14)',
        borderWidth: 1,
        padding: [8, 12],
        textStyle: { color: isLight ? '#0f172a' : '#f1f5f9', fontSize: 12 },
        formatter(params) {
          const d = params.data?.meta;
          if (!d) {
            if (params.seriesName === '均值中心' && mean) {
              return `<div style="font-family:JetBrains Mono,monospace;font-size:11.5px;">
                <div style="font-weight:700;color:${goldColor};margin-bottom:3px;">选手均值重心</div>
                经济占比 ${mean.goldSharePct}% · 伤害占比 ${mean.damageSharePct}%<br/>
                综合转化率 <strong>${mean.efficiency ?? '—'}x</strong>
              </div>`;
            }
            return '';
          }
          const badgeBg = d.win ? 'rgba(59,142,255,0.18)' : 'rgba(238,82,98,0.18)';
          const badgeCol = d.win ? winColor : lossColor;
          const img = d.championIcon
            ? `<img src="${d.championIcon}" referrerpolicy="no-referrer" style="width:28px;height:28px;border-radius:6px;object-fit:cover;flex-shrink:0;" />`
            : '';
          return `
            <div style="display:flex;align-items:center;gap:9px;">
              ${img}
              <div>
                <div style="display:flex;align-items:center;gap:6px;font-weight:700;">
                  <span style="padding:1px 5px;border-radius:4px;font-size:10.5px;background:${badgeBg};color:${badgeCol};">${d.win ? '胜' : '负'}</span>
                  <span>${d.champion}</span>
                  <span style="font-family:JetBrains Mono,monospace;opacity:.8;">${d.kda}</span>
                </div>
                <div style="margin-top:3px;font-size:11px;font-family:JetBrains Mono,monospace;opacity:.85;">
                  经济 ${d.goldSharePct}% · 伤害 ${d.damageSharePct}% · 转化 <strong>${d.efficiency ?? '—'}x</strong>
                </div>
                <div style="margin-top:1px;font-size:10.5px;opacity:.62;">
                  第 ${d.seq} 场 · ${d.position} · 评分 ${d.score ?? '—'}
                </div>
              </div>
            </div>
          `;
        },
      },
      xAxis: {
        type: 'value',
        name: '经济占比 (%)',
        nameLocation: 'middle',
        nameGap: 22,
        nameTextStyle: { color: axisText, fontSize: 11 },
        min: minAxis,
        max: maxX,
        splitLine: { lineStyle: { color: gridColor } },
        axisLine: { lineStyle: { color: gridColor } },
        axisLabel: { color: axisText, fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace', formatter: '{value}%' },
      },
      yAxis: {
        type: 'value',
        name: '伤害占比 (%)',
        nameTextStyle: { color: axisText, fontSize: 11, padding: [0, 0, 0, 22] },
        min: minAxis,
        max: maxY,
        splitLine: { lineStyle: { color: gridColor } },
        axisLine: { lineStyle: { color: gridColor } },
        axisLabel: { color: axisText, fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace', formatter: '{value}%' },
      },
      series: [
        {
          name: '同局参照',
          type: 'scatter',
          silent: true,
          symbolSize: 4.5,
          itemStyle: { color: peerColor },
          data: peers.map(p => [p.goldSharePct, p.damageSharePct]),
          z: 1,
        },
        {
          name: '选手对局',
          type: 'scatter',
          z: 3,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: goldColor, type: 'dashed', width: 1.2, opacity: 0.65 },
            label: {
              formatter: '1.0x 效率平衡线',
              color: goldColor,
              fontSize: 10,
              fontFamily: 'JetBrains Mono, monospace',
              position: 'insideEndTop',
            },
            data: [[{ coord: [minAxis, minAxis] }, { coord: [diagEnd, diagEnd] }]],
          },
          data: pts.map(p => ({
            value: [p.goldSharePct, p.damageSharePct],
            symbolSize: Math.max(8, Math.min(15, (p.score || 7.5) * 1.25)),
            itemStyle: {
              color: p.win ? winColor : lossColor,
              opacity: 0.9,
              borderColor: isLight ? '#ffffff' : '#0b0e15',
              borderWidth: 1.5,
            },
            meta: p,
          })),
        },
        ...(mean
          ? [
              {
                name: '均值中心',
                type: 'scatter',
                symbol: 'diamond',
                symbolSize: 14,
                z: 5,
                itemStyle: {
                  color: goldColor,
                  borderColor: isLight ? '#ffffff' : '#0b0e15',
                  borderWidth: 2,
                  shadowColor: 'rgba(234,185,92,0.55)',
                  shadowBlur: 10,
                },
                data: [[mean.goldSharePct, mean.damageSharePct]],
              },
            ]
          : []),
      ],
    },
    true
  );
}

function renderMatchupChart() {
  if (!matchupEl.value || !props.dna?.sufficient) return;
  if (!matchupChart) {
    matchupChart = echarts.init(matchupEl.value, null, { renderer: 'svg' });
  }

  const isLight = props.theme === 'light';
  const gridColor = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.075)';
  const zeroLine = isLight ? 'rgba(15, 23, 42, 0.28)' : 'rgba(255, 255, 255, 0.28)';
  const axisText = isLight ? '#64748b' : '#7b8aa6';
  const posColor = isLight ? '#16a374' : '#2dd49f';
  const negColor = isLight ? '#dc3f50' : '#ee5262';

  const series = (props.dna.matchupSeries || []).filter(m =>
    matchupMetric.value === 'gold' ? Number.isFinite(m.goldDiff) : Number.isFinite(m.scoreDiff)
  );
  if (!series.length) {
    matchupChart.clear();
    return;
  }

  const values = series.map(m => (matchupMetric.value === 'gold' ? m.goldDiff : m.scoreDiff));
  const maxAbs = Math.max(...values.map(v => Math.abs(v)), matchupMetric.value === 'gold' ? 1500 : 2);
  const bound = matchupMetric.value === 'gold' ? Math.ceil(maxAbs / 500) * 500 : Math.ceil(maxAbs * 2) / 2;

  matchupChart.setOption(
    {
      animationDuration: 460,
      grid: { left: 46, right: 14, top: 18, bottom: 26 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        confine: true,
        backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(13,18,30,0.97)',
        borderColor: isLight ? '#cbd5e1' : 'rgba(255,255,255,0.14)',
        borderWidth: 1,
        padding: [8, 12],
        textStyle: { color: isLight ? '#0f172a' : '#f1f5f9', fontSize: 12 },
        formatter(params) {
          const idx = params?.[0]?.dataIndex ?? 0;
          const m = series[idx];
          if (!m) return '';
          const sd = m.scoreDiff !== null ? `${m.scoreDiff >= 0 ? '+' : ''}${m.scoreDiff.toFixed(2)}` : '—';
          const gd = m.goldDiff !== null ? `${m.goldDiff >= 0 ? '+' : ''}${formatNum(m.goldDiff)}` : '—';
          const img = m.championIcon
            ? `<img src="${m.championIcon}" referrerpolicy="no-referrer" style="width:26px;height:26px;border-radius:6px;object-fit:cover;flex-shrink:0;" />`
            : '';
          return `
            <div style="display:flex;align-items:center;gap:9px;">
              ${img}
              <div>
                <div style="font-weight:700;">
                  ${m.champion} <span style="opacity:.5;font-weight:500;">vs</span> ${m.enemyChampion || '同位对手'}
                </div>
                <div style="margin-top:2px;font-size:11px;font-family:JetBrains Mono,monospace;">
                  评分差 <strong style="color:${(m.scoreDiff ?? 0) >= 0 ? posColor : negColor};">${sd}</strong>
                  · 经济差 <strong style="color:${(m.goldDiff ?? 0) >= 0 ? posColor : negColor};">${gd}</strong>
                </div>
                <div style="margin-top:1px;font-size:10.5px;opacity:.65;">
                  第 ${m.seq} 场 · ${m.position} · ${m.win ? '胜' : '负'} · KDA ${m.kda}
                </div>
              </div>
            </div>
          `;
        },
      },
      xAxis: {
        type: 'category',
        data: series.map(m => `#${m.seq}`),
        axisLine: { lineStyle: { color: zeroLine } },
        axisTick: { show: false },
        axisLabel: { color: axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
      },
      yAxis: {
        type: 'value',
        min: -bound,
        max: bound,
        splitNumber: 4,
        splitLine: { lineStyle: { color: gridColor } },
        axisLabel: {
          color: axisText,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter(val) {
            if (matchupMetric.value === 'gold') {
              if (val === 0) return '0';
              return `${val > 0 ? '+' : ''}${(val / 1000).toFixed(1)}k`;
            }
            return `${val > 0 ? '+' : ''}${val}`;
          },
        },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 18,
          data: values.map(v => ({
            value: v,
            itemStyle: {
              color: v >= 0 ? posColor : negColor,
              borderRadius: v >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4],
              opacity: 0.9,
            },
          })),
        },
      ],
    },
    true
  );
}

function attachResizeObservers() {
  if (typeof ResizeObserver === 'undefined') return;
  if (quadrantEl.value && !quadrantRO) {
    quadrantRO = new ResizeObserver(() => quadrantChart?.resize());
    quadrantRO.observe(quadrantEl.value);
  }
  if (matchupEl.value && !matchupRO) {
    matchupRO = new ResizeObserver(() => matchupChart?.resize());
    matchupRO.observe(matchupEl.value);
  }
}

async function syncCharts() {
  await nextTick();
  renderQuadrantChart();
  renderMatchupChart();
  attachResizeObservers();
}

onMounted(() => {
  syncCharts();
});

watch(
  () => [props.dna, props.theme, matchupMetric.value],
  () => {
    syncCharts();
  },
  { deep: true }
);

onBeforeUnmount(() => {
  quadrantRO?.disconnect();
  matchupRO?.disconnect();
  quadrantChart?.dispose();
  matchupChart?.dispose();
  quadrantChart = null;
  matchupChart = null;
});
</script>

<template>
  <!-- Loading state -->
  <section v-if="loading && !dna" class="flex flex-col gap-4">
    <div class="panel-card flex flex-wrap items-center justify-between gap-4 px-6 py-5">
      <div class="flex items-center gap-3">
        <div
          class="grid h-10 w-10 place-items-center rounded-xl border"
          style="background: var(--accent-soft); border-color: rgba(59,142,255,0.3); color: var(--win-bright);"
        >
          <Dna class="h-5 w-5 animate-pulse" />
        </div>
        <div>
          <div class="font-mono text-[11px] font-bold tracking-[0.14em]" style="color: var(--win-bright);">
            PLAYER DNA LAB · TELEMETRY SCAN
          </div>
          <div class="mt-0.5 text-[14px] font-semibold" style="color: var(--text);">
            正在解析近 20 场排位十人详情（自动复用本地缓存）…
          </div>
        </div>
      </div>
      <span class="font-mono text-[12px]" style="color: var(--text-3);">计算六维基准 · 转化率 · 对位正负值</span>
    </div>
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div class="skel h-[360px] lg:col-span-5" />
      <div class="skel h-[360px] lg:col-span-7" />
    </div>
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div class="skel h-[290px]" />
      <div class="skel h-[290px]" />
    </div>
  </section>

  <!-- Error state -->
  <section
    v-else-if="error && !dna"
    class="panel-card flex flex-col items-center justify-center gap-3 px-6 py-12 text-center"
  >
    <p class="m-0 text-[14px] font-semibold" style="color: var(--loss-bright);">Player DNA 分析加载失败</p>
    <p class="m-0 text-[12.5px]" style="color: var(--text-2);">{{ error }}</p>
    <button
      type="button"
      class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-4 py-1.5 text-[13px] font-semibold transition hover:bg-[var(--surface-2)]"
      style="border-color: var(--border-strong); color: var(--text);"
      @click="emit('retry')"
    >
      <RefreshCw class="h-3.5 w-3.5" />
      <span>重试扫描</span>
    </button>
  </section>

  <!-- Insufficient ranked games state -->
  <section
    v-else-if="dna && !dna.sufficient"
    class="panel-card flex flex-col items-center justify-center gap-3.5 px-6 py-14 text-center"
  >
    <div
      class="grid h-12 w-12 place-items-center rounded-2xl border"
      style="background: var(--surface-2); border-color: var(--border-strong); color: var(--text-2);"
    >
      <Dna class="h-6 w-6" />
    </div>
    <div>
      <h3 class="m-0 text-[17px] font-bold" style="color: var(--text);">排位样本不足，暂未生成排位基因</h3>
      <p class="mt-1.5 mb-0 max-w-md text-[13px]" style="color: var(--text-2);">{{ dna.reason }}</p>
    </div>
    <div class="flex flex-wrap items-center justify-center gap-2.5">
      <button
        v-if="dna.scope?.rankedOnly"
        type="button"
        class="cursor-pointer rounded-lg px-4 py-2 text-[13px] font-semibold text-white transition hover:opacity-90"
        style="background: var(--accent);"
        @click="emit('toggle-ranked', false)"
      >
        切换为「全部模式」生成能力报告
      </button>
      <button
        v-else
        type="button"
        class="cursor-pointer rounded-lg border px-4 py-2 text-[13px] font-semibold transition hover:bg-[var(--surface-2)]"
        style="border-color: var(--border-strong); color: var(--text);"
        @click="emit('retry')"
      >
        重新检测
      </button>
    </div>
  </section>

  <!-- Full Hardcore Player DNA Lab -->
  <section v-else-if="dna && dna.sufficient" class="flex flex-col gap-4">
    <!-- 1. Hero Archetype & OVR Header -->
    <div class="panel-card relative overflow-hidden px-6 py-5">
      <div
        class="pointer-events-none absolute -left-10 -top-14 h-56 w-56 rounded-full opacity-25 blur-3xl"
        :style="{ background: `radial-gradient(circle, ${gradeTone.glow}, transparent 70%)` }"
        aria-hidden="true"
      />
      <div
        class="pointer-events-none absolute -right-12 -bottom-16 h-60 w-60 rounded-full opacity-20 blur-3xl"
        style="background: radial-gradient(circle, rgba(56,189,248,0.45), transparent 70%);"
        aria-hidden="true"
      />

      <div class="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
        <!-- Left: Giant OVR Plate + Archetype -->
        <div class="flex flex-wrap items-center gap-5">
          <div
            class="relative flex h-[92px] w-[92px] shrink-0 flex-col items-center justify-center rounded-2xl border"
            :style="{
              background: gradeTone.bg,
              borderColor: gradeTone.border,
              boxShadow: `0 0 28px -8px ${gradeTone.glow}, inset 0 1px 0 rgba(255,255,255,0.12)`,
            }"
          >
            <span class="font-mono text-[10px] font-bold tracking-[0.16em] opacity-80" :style="{ color: gradeTone.color }">
              OVR RATING
            </span>
            <span
              class="tnum font-mono text-[40px] leading-none font-extrabold tracking-tight"
              :style="{ color: gradeTone.color }"
            >
              {{ activeOvr }}
            </span>
            <span
              class="absolute -right-2.5 -top-2.5 rounded-lg border px-2 py-0.5 font-mono text-[12.5px] font-extrabold leading-none"
              style="background: var(--surface); border-color: var(--border-strong);"
              :style="{ color: gradeTone.color }"
            >
              {{ activeGrade }}
            </span>
          </div>

          <div class="min-w-0 max-w-2xl">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-bold tracking-[0.14em]"
                style="background: var(--accent-soft); border-color: rgba(59,142,255,0.3); color: var(--win-bright);"
              >
                <Dna class="h-3 w-3" />
                PLAYER DNA
              </span>
              <span class="font-mono text-[11.5px] font-semibold tracking-[0.1em]" style="color: var(--text-3);">
                {{ dna.archetype.eng }}
              </span>
            </div>

            <h2 class="mt-1.5 mb-0 text-[23px] font-bold tracking-tight" style="color: var(--text);">
              {{ dna.archetype.title }}
            </h2>
            <p class="mt-1 mb-0 text-[13px] leading-relaxed" style="color: var(--text-2);">
              {{ dna.archetype.summary }}
            </p>
          </div>
        </div>

        <!-- Right: Calibration & Mode Controls -->
        <div class="flex flex-col items-start gap-2.5 lg:items-end">
          <div class="flex flex-wrap items-center gap-2">
            <!-- Benchmark Mode Toggle -->
            <div
              class="inline-flex items-center gap-0.5 rounded-lg border p-0.5"
              style="background: var(--surface-subtle); border-color: var(--border-strong);"
            >
              <button
                type="button"
                class="cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-semibold transition"
                :style="radarMode === 'normalized'
                  ? { background: 'var(--accent)', color: '#fff' }
                  : { color: 'var(--text-2)' }"
                @click="radarMode = 'normalized'"
              >
                分路校正
              </button>
              <button
                type="button"
                class="cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-semibold transition"
                :style="radarMode === 'absolute'
                  ? { background: 'var(--accent)', color: '#fff' }
                  : { color: 'var(--text-2)' }"
                @click="radarMode = 'absolute'"
              >
                绝对数值
              </button>
            </div>

            <!-- Ranked vs All Modes Toggle -->
            <div
              class="inline-flex items-center gap-0.5 rounded-lg border p-0.5"
              style="background: var(--surface-subtle); border-color: var(--border-strong);"
            >
              <button
                type="button"
                :disabled="loading"
                class="cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-semibold transition disabled:opacity-60"
                :style="rankedOnly
                  ? { background: theme === 'light' ? '#1c2230' : 'var(--surface-3)', color: theme === 'light' ? '#fff' : 'var(--text)' }
                  : { color: 'var(--text-2)' }"
                @click="emit('toggle-ranked', true)"
              >
                仅排位
              </button>
              <button
                type="button"
                :disabled="loading"
                class="cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-semibold transition disabled:opacity-60"
                :style="!rankedOnly
                  ? { background: theme === 'light' ? '#1c2230' : 'var(--surface-3)', color: theme === 'light' ? '#fff' : 'var(--text)' }
                  : { color: 'var(--text-2)' }"
                @click="emit('toggle-ranked', false)"
              >
                全部模式
              </button>
            </div>
          </div>

          <!-- Sample Transparency Metadata -->
          <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px]" style="color: var(--text-3);">
            <span>样本 {{ dna.scope.detailGames }}/{{ dna.scope.requestedScan }} 场详情</span>
            <span>·</span>
            <span>胜率 {{ dna.metrics.winRatePct }}% ({{ dna.metrics.wins }}胜{{ dna.metrics.losses }}负)</span>
            <span>·</span>
            <span>主分路 {{ dna.scope.primaryRole }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. Core Radar + Six-Axis Telemetry & Advanced Matrix -->
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <!-- Left: Flagship 6-Axis Radar -->
      <div class="panel-card flex flex-col justify-between px-5 py-4.5 lg:col-span-5">
        <div class="flex items-center justify-between gap-2">
          <div>
            <div class="flex items-center gap-1.5">
              <Crosshair class="h-4 w-4" style="color: var(--win-bright);" />
              <h3 class="m-0 text-[15px] font-bold" style="color: var(--text);">六维能力雷达</h3>
            </div>
            <p class="mt-0.5 mb-0 text-[11.5px]" style="color: var(--text-3);">
              {{ radarMode === 'normalized' ? '按每局实际分路基准归一化，消除位置天然差异' : '按全峡谷统一均线评估绝对产出' }}
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-3 whitespace-nowrap font-mono text-[10.5px]" style="color: var(--text-3);">
            <span class="inline-flex items-center gap-1">
              <i class="inline-block h-2 w-2 rounded-full" style="background: var(--accent);" /> 选手
            </span>
            <span class="inline-flex items-center gap-1">
              <i class="inline-block h-0.5 w-3 border-t border-dashed" style="border-color: var(--text-3);" /> 基准 60
            </span>
          </div>
        </div>

        <div class="my-1">
          <DnaRadarChart
            :axes="dna.axes"
            :mode="radarMode"
            :theme="theme"
            :compact="false"
            :height="305"
          />
        </div>

        <!-- Role Distribution Strip -->
        <div
          v-if="dna.roleBreakdown?.length"
          class="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11.5px]"
          style="border-color: var(--border);"
        >
          <span class="font-mono text-[11px]" style="color: var(--text-3);">样本分路分布</span>
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-for="r in dna.roleBreakdown"
              :key="r.role"
              class="rounded-md border px-2 py-0.5 font-mono text-[11px]"
              style="background: var(--surface-subtle); border-color: var(--border); color: var(--text-2);"
            >
              <strong style="color: var(--text);">{{ r.role }}</strong> {{ r.count }}场 · {{ r.winRatePct }}%胜
            </span>
          </div>
        </div>
      </div>

      <!-- Right: Six-Axis Precision Bars + 8-Cell NBA Telemetry Grid -->
      <div class="flex flex-col gap-4 lg:col-span-7">
        <!-- Six-Axis Breakdown Bars -->
        <div class="panel-card px-5 py-4.5">
          <div class="mb-3 flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <SlidersHorizontal class="h-4 w-4" style="color: var(--win-bright);" />
              <h3 class="m-0 text-[15px] font-bold" style="color: var(--text);">分项维度拆解</h3>
            </div>
            <span class="font-mono text-[11px]" style="color: var(--text-3);">虚线刻度 = 60 基准均线</span>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div
              v-for="axis in dna.axes"
              :key="axis.key"
              class="rounded-xl border px-3.5 py-2.5"
              style="background: var(--surface-subtle); border-color: var(--border);"
            >
              <div class="flex items-baseline justify-between gap-2">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono text-[11px] font-bold" style="color: var(--win-bright);">{{ axis.code }}</span>
                  <span class="text-[13px] font-semibold" style="color: var(--text);">{{ axis.label }}</span>
                </div>
                <div class="flex items-baseline gap-1.5 font-mono">
                  <strong class="tnum text-[16px] font-extrabold" style="color: var(--text);">
                    {{ axisScore(axis) }}
                  </strong>
                  <span
                    class="text-[10.5px] font-semibold"
                    :style="{ color: axisScore(axis) - axis.baseline >= 6 ? 'var(--good)' : axisScore(axis) - axis.baseline <= -6 ? 'var(--loss-bright)' : 'var(--text-3)' }"
                  >
                    {{ axisScore(axis) - axis.baseline >= 0 ? '+' : '' }}{{ axisScore(axis) - axis.baseline }}
                  </span>
                </div>
              </div>

              <!-- Progress bar with 60 baseline tick -->
              <div class="relative mt-2 h-1.5 w-full overflow-hidden rounded-full" style="background: var(--surface-3);">
                <div
                  class="h-full rounded-full transition-all duration-500"
                  :style="{ width: `${axisScore(axis)}%`, background: axisBarColor(axisScore(axis)) }"
                />
                <span
                  class="pointer-events-none absolute top-0 bottom-0 w-[1.5px]"
                  style="left: 60%; background: var(--text-2); opacity: 0.55;"
                />
              </div>

              <div class="mt-1.5 flex items-center justify-between gap-2 text-[11px]" style="color: var(--text-3);">
                <span class="truncate font-mono">{{ axis.rawSummary }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 8-Cell NBA Advanced Telemetry Matrix -->
        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div
            v-for="card in telemetryCards"
            :key="card.code"
            class="panel-card px-3.5 py-3"
          >
            <div class="font-mono text-[10px] font-bold tracking-[0.08em]" style="color: var(--text-3);">
              {{ card.code }}
            </div>
            <div class="tnum mt-1 font-mono text-[19px] leading-tight font-extrabold" :style="{ color: card.accent }">
              {{ card.value }}
            </div>
            <div class="mt-1 text-[11.5px] font-medium" style="color: var(--text-2);">{{ card.label }}</div>
            <div class="mt-0.5 truncate font-mono text-[10.5px]" style="color: var(--text-3);">{{ card.sub }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. Tiered Trait Badges (NBA 2K Style Quantitative Badges) -->
    <div class="panel-card px-5 py-4.5">
      <div class="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <Award class="h-4 w-4" style="color: var(--gold);" />
          <h3 class="m-0 text-[15px] font-bold" style="color: var(--text);">专项特性徽章</h3>
          <span class="font-mono text-[11px]" style="color: var(--text-3);">
            STRICT THRESHOLD BADGES · {{ dna.badges.length }} 项激活
          </span>
        </div>
        <span class="text-[11.5px]" style="color: var(--text-3);">仅在真实指标达到量化阈值时解锁（金 / 银 / 铜）</span>
      </div>

      <div v-if="dna.badges.length" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="b in dna.badges"
          :key="b.id"
          class="rounded-xl border px-4 py-3.5 transition"
          :style="{ background: tierVisual(b.tier).bg, borderColor: tierVisual(b.tier).border }"
        >
          <div class="flex items-center justify-between gap-2">
            <span
              class="rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold tracking-[0.1em]"
              :style="{ background: tierVisual(b.tier).pillBg, color: tierVisual(b.tier).color }"
            >
              {{ tierVisual(b.tier).label }}
            </span>
            <span class="font-mono text-[10.5px] font-semibold tracking-[0.06em]" style="color: var(--text-3);">
              {{ b.eng }}
            </span>
          </div>

          <div class="mt-2 flex items-baseline justify-between gap-2">
            <strong class="text-[14.5px] font-bold" style="color: var(--text);">{{ b.name }}</strong>
            <span class="tnum font-mono text-[13px] font-extrabold" :style="{ color: tierVisual(b.tier).color }">
              {{ b.actualText }}
            </span>
          </div>

          <p class="mt-1.5 mb-0 text-[12px] leading-relaxed" style="color: var(--text-2);">
            {{ b.description }}
          </p>

          <div
            class="mt-2.5 flex items-center justify-between border-t pt-2 font-mono text-[10.5px]"
            style="border-color: var(--border); color: var(--text-3);"
          >
            <span>{{ b.metricLabel }}</span>
            <span>触发门槛 {{ b.thresholdText }}</span>
          </div>
        </div>
      </div>

      <div
        v-else
        class="flex items-center gap-2.5 rounded-xl border px-4 py-3.5 text-[12.5px]"
        style="background: var(--surface-subtle); border-color: var(--border); color: var(--text-2);"
      >
        <Shield class="h-4 w-4 shrink-0" style="color: var(--text-3);" />
        <span>当前样本各项数据较为均衡，尚未触发单项极端优势徽章（如 转化率 ≥1.12x、参团率 ≥60% 或 对位评分差 ≥+0.50）。</span>
      </div>
    </div>

    <!-- 4. NBA-Style Deep Visuals: Efficiency Quadrant + Matchup +/- Bars -->
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <!-- Efficiency Quadrant (USG% vs TS% analog) -->
      <div class="panel-card px-5 py-4.5">
        <div class="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-1.5">
              <TrendingUp class="h-4 w-4" style="color: var(--win-bright);" />
              <h3 class="m-0 text-[15px] font-bold" style="color: var(--text);">资源-产出效率象限</h3>
            </div>
            <p class="mt-0.5 mb-0 text-[11.5px]" style="color: var(--text-3);">
              对标 NBA USG% vs TS% · 对角线以上代表「输出占比高于经济占比」
            </p>
          </div>
          <div class="flex items-center gap-2.5 font-mono text-[10.5px]" style="color: var(--text-3);">
            <span class="inline-flex items-center gap-1"><i class="inline-block h-2 w-2 rounded-full" style="background: var(--win);" /> 胜</span>
            <span class="inline-flex items-center gap-1"><i class="inline-block h-2 w-2 rounded-full" style="background: var(--loss);" /> 负</span>
            <span class="inline-flex items-center gap-1"><i class="inline-block h-2 w-2 rotate-45" style="background: var(--gold);" /> 均值</span>
          </div>
        </div>
        <div ref="quadrantEl" class="h-[275px] w-full" />
      </div>

      <!-- Matchup +/- Diverging Bars -->
      <div class="panel-card px-5 py-4.5">
        <div class="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-1.5">
              <BarChart3 class="h-4 w-4" style="color: var(--good);" />
              <h3 class="m-0 text-[15px] font-bold" style="color: var(--text);">单场对位正负值 (+/-)</h3>
            </div>
            <p class="mt-0.5 mb-0 text-[11.5px]" style="color: var(--text-3);">
              按时间顺序对比「你 vs 敌方同位置」净胜差值 · 对位胜率 {{ dna.metrics.matchupWinRatePct ?? '—' }}%
            </p>
          </div>
          <div
            class="inline-flex rounded-lg border p-0.5"
            style="background: var(--surface-subtle); border-color: var(--border-strong);"
          >
            <button
              type="button"
              class="cursor-pointer rounded-md px-2 py-0.5 text-[11.5px] font-semibold transition"
              :style="matchupMetric === 'score'
                ? { background: 'var(--accent)', color: '#fff' }
                : { color: 'var(--text-2)' }"
              @click="matchupMetric = 'score'"
            >
              评分差
            </button>
            <button
              type="button"
              class="cursor-pointer rounded-md px-2 py-0.5 text-[11.5px] font-semibold transition"
              :style="matchupMetric === 'gold'
                ? { background: 'var(--accent)', color: '#fff' }
                : { color: 'var(--text-2)' }"
              @click="matchupMetric = 'gold'"
            >
              经济差
            </button>
          </div>
        </div>
        <div ref="matchupEl" class="h-[275px] w-full" />
      </div>
    </div>

    <!-- 5. Game Pace Splits + Solo/Premade + Spatial Roadmap Transparency -->
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <!-- Game Duration Splits (Clutch Time analog) -->
      <div class="panel-card px-5 py-4.5 lg:col-span-7">
        <div class="mb-3 flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <Clock class="h-4 w-4" style="color: var(--win-bright);" />
            <h3 class="m-0 text-[15px] font-bold" style="color: var(--text);">对局时长节奏剖面</h3>
          </div>
          <span class="font-mono text-[11px]" style="color: var(--text-3);">GAME PACE SPLITS</span>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div
            v-for="sp in dna.paceSplits"
            :key="sp.key"
            class="rounded-xl border px-3.5 py-3"
            style="background: var(--surface-subtle); border-color: var(--border);"
          >
            <div class="flex items-baseline justify-between">
              <strong class="text-[13.5px]" style="color: var(--text);">{{ sp.label }}</strong>
              <span class="font-mono text-[10.5px]" style="color: var(--text-3);">{{ sp.rangeText }}</span>
            </div>

            <template v-if="sp.count > 0">
              <div class="mt-2.5 flex items-baseline justify-between font-mono">
                <span
                  class="tnum text-[22px] font-extrabold"
                  :style="{ color: sp.winRatePct >= 55 ? 'var(--win-bright)' : sp.winRatePct < 45 ? 'var(--loss-bright)' : 'var(--text)' }"
                >
                  {{ sp.winRatePct }}%
                </span>
                <span class="text-[11px]" style="color: var(--text-3);">{{ sp.wins }}胜 {{ sp.losses }}负</span>
              </div>

              <div class="mt-1.5 h-1.5 w-full overflow-hidden rounded-full" style="background: var(--surface-3);">
                <div
                  class="h-full rounded-full"
                  :style="{ width: `${sp.winRatePct}%`, background: sp.winRatePct >= 50 ? 'var(--win)' : 'var(--loss)' }"
                />
              </div>

              <div class="mt-2.5 flex items-center justify-between font-mono text-[11px]" style="color: var(--text-2);">
                <span>均分 <strong style="color: var(--text);">{{ sp.avgScore !== null ? sp.avgScore.toFixed(2) : '—' }}</strong></span>
                <span>
                  对位
                  <strong
                    :style="{ color: (sp.avgScoreDiff ?? 0) >= 0 ? 'var(--good)' : 'var(--loss-bright)' }"
                  >
                    {{ sp.avgScoreDiff !== null ? `${sp.avgScoreDiff >= 0 ? '+' : ''}${sp.avgScoreDiff.toFixed(2)}` : '—' }}
                  </strong>
                </span>
              </div>
            </template>
            <div v-else class="py-5 text-center font-mono text-[11.5px]" style="color: var(--text-3);">
              暂无该时长样本
            </div>
          </div>
        </div>
      </div>

      <!-- Solo vs Premade + Spatial Heatmap Technical Note -->
      <div class="flex flex-col gap-3.5 lg:col-span-5">
        <div class="panel-card px-5 py-4">
          <div class="mb-2.5 flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <Activity class="h-4 w-4" style="color: var(--win-bright);" />
              <h3 class="m-0 text-[14.5px] font-bold" style="color: var(--text);">单排 vs 组排表现</h3>
            </div>
            <span class="font-mono text-[10.5px]" style="color: var(--text-3);">PARTY SPLIT</span>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div
              class="rounded-xl border px-3.5 py-2.5"
              style="background: var(--surface-subtle); border-color: var(--border);"
            >
              <div class="text-[11.5px] font-semibold" style="color: var(--text-3);">单排 (SOLO)</div>
              <template v-if="dna.metrics.soloVsPremade?.solo">
                <div class="tnum mt-1 font-mono text-[18px] font-extrabold" style="color: var(--text);">
                  {{ dna.metrics.soloVsPremade.solo.winRatePct }}%
                </div>
                <div class="font-mono text-[11px]" style="color: var(--text-2);">
                  {{ dna.metrics.soloVsPremade.solo.count }}场 · 均分 {{ dna.metrics.soloVsPremade.solo.avgScore !== null ? dna.metrics.soloVsPremade.solo.avgScore.toFixed(2) : '—' }}
                </div>
              </template>
              <div v-else class="mt-1.5 font-mono text-[11.5px]" style="color: var(--text-3);">无单排样本</div>
            </div>

            <div
              class="rounded-xl border px-3.5 py-2.5"
              style="background: var(--surface-subtle); border-color: var(--border);"
            >
              <div class="text-[11.5px] font-semibold" style="color: var(--text-3);">组排 (PREMADE)</div>
              <template v-if="dna.metrics.soloVsPremade?.premade">
                <div class="tnum mt-1 font-mono text-[18px] font-extrabold" style="color: var(--text);">
                  {{ dna.metrics.soloVsPremade.premade.winRatePct }}%
                </div>
                <div class="font-mono text-[11px]" style="color: var(--text-2);">
                  {{ dna.metrics.soloVsPremade.premade.count }}场 · 均分 {{ dna.metrics.soloVsPremade.premade.avgScore !== null ? dna.metrics.soloVsPremade.premade.avgScore.toFixed(2) : '—' }}
                </div>
              </template>
              <div v-else class="mt-1.5 font-mono text-[11.5px]" style="color: var(--text-3);">无组排样本</div>
            </div>
          </div>
        </div>

        <!-- Honest Spatial Heatmap Capability Slot -->
        <div
          class="panel-card flex items-start gap-3 px-4.5 py-3.5"
          style="background: var(--surface-subtle);"
        >
          <div
            class="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border"
            style="background: var(--surface-2); border-color: var(--border-strong); color: var(--text-3);"
          >
            <MapPin class="h-3.5 w-3.5" />
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-[12.5px] font-semibold" style="color: var(--text);">峡谷空间热力图（击杀 / 眼位 / Gank 热区）</span>
              <span
                class="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold"
                style="background: var(--surface-3); color: var(--text-3);"
              >
                待坐标源
              </span>
            </div>
            <p class="mt-1 mb-0 flex items-start gap-1 text-[11.5px] leading-relaxed" style="color: var(--text-3);">
              <Info class="mt-0.5 h-3 w-3 shrink-0" />
              <span>{{ dna.capabilities?.spatialNote }}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
