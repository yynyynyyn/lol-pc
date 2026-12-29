<script setup>
import { computed } from 'vue';
import { ArrowUpRight, Award, Dna, ShieldCheck } from 'lucide-vue-next';
import DnaRadarChart from './DnaRadarChart.vue';

const props = defineProps({
  dna: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  theme: { type: String, default: 'dark' },
});

const emit = defineEmits(['open-dna', 'switch-all-modes', 'retry']);

const gradeAccent = computed(() => {
  const tier = props.dna?.composite?.tier;
  if (tier === 'elite') return { color: 'var(--gold)', bg: 'var(--gold-soft)', border: 'rgba(234,185,92,0.4)' };
  if (tier === 'strong') return { color: 'var(--win-bright)', bg: 'var(--win-tint)', border: 'rgba(59,142,255,0.36)' };
  if (tier === 'solid') return { color: 'var(--good)', bg: 'rgba(45,212,159,0.12)', border: 'rgba(45,212,159,0.32)' };
  return { color: 'var(--text-2)', bg: 'var(--surface-2)', border: 'var(--border-strong)' };
});

const topBadges = computed(() => (props.dna?.badges || []).slice(0, 3));

function badgeStyle(tier) {
  if (tier === 'gold') {
    return {
      background: 'rgba(234,185,92,0.12)',
      borderColor: 'rgba(234,185,92,0.36)',
      color: 'var(--gold)',
    };
  }
  if (tier === 'silver') {
    return {
      background: 'rgba(148,163,184,0.12)',
      borderColor: 'rgba(148,163,184,0.34)',
      color: 'var(--text)',
    };
  }
  return {
    background: 'rgba(194,129,92,0.12)',
    borderColor: 'rgba(194,129,92,0.32)',
    color: '#d4946a',
  };
}
</script>

<template>
  <!-- Loading telemetry skeleton -->
  <section
    v-if="loading && !dna"
    class="panel-card relative mb-3.5 overflow-hidden px-5 py-4"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <div
          class="grid h-8 w-8 place-items-center rounded-lg border"
          style="background: var(--accent-soft); border-color: rgba(59,142,255,0.3); color: var(--win-bright);"
        >
          <Dna class="h-4 w-4 animate-pulse" />
        </div>
        <div>
          <div class="flex items-center gap-2">
            <span class="font-mono text-[11px] font-bold tracking-[0.14em]" style="color: var(--win-bright);">PLAYER DNA</span>
            <span class="text-[12.5px] font-semibold" style="color: var(--text);">正在扫描近 20 场排位十人详情…</span>
          </div>
          <p class="m-0 mt-0.5 text-[11.5px]" style="color: var(--text-3);">
            计算六维分路基准雷达、对位正负值与高阶转化指标
          </p>
        </div>
      </div>
      <div class="h-1.5 w-36 overflow-hidden rounded-full" style="background: var(--surface-3);">
        <div class="dna-scan-bar h-full w-1/2 rounded-full" style="background: linear-gradient(90deg, var(--accent), #38bdf8);" />
      </div>
    </div>
  </section>

  <!-- Error state -->
  <section
    v-else-if="error && !dna"
    class="panel-card mb-3.5 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
  >
    <div class="flex items-center gap-2.5 text-[12.5px]" style="color: var(--text-2);">
      <Dna class="h-4 w-4 shrink-0" style="color: var(--loss-bright);" />
      <span><strong style="color: var(--text);">Player DNA 暂不可用：</strong>{{ error }}</span>
    </div>
    <button
      type="button"
      class="cursor-pointer rounded-lg border px-3 py-1 text-[12px] font-semibold transition hover:bg-[var(--surface-2)]"
      style="border-color: var(--border-strong); color: var(--text);"
      @click="emit('retry')"
    >
      重试
    </button>
  </section>

  <!-- Insufficient ranked sample notice -->
  <section
    v-else-if="dna && !dna.sufficient"
    class="panel-card mb-3.5 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
  >
    <div class="flex items-center gap-2.5">
      <Dna class="h-4 w-4 shrink-0" style="color: var(--text-3);" />
      <div class="text-[12.5px]" style="color: var(--text-2);">
        <strong style="color: var(--text);">Player DNA 排位样本不足：</strong>{{ dna.reason }}
      </div>
    </div>
    <div class="flex items-center gap-2">
      <button
        v-if="dna.scope?.rankedOnly"
        type="button"
        class="cursor-pointer rounded-lg border px-3 py-1 text-[12px] font-semibold transition hover:bg-[var(--surface-2)]"
        style="border-color: var(--border-strong); color: var(--win-bright);"
        @click="emit('switch-all-modes')"
      >
        改按全部模式生成
      </button>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition hover:bg-[var(--surface-2)]"
        style="border-color: var(--border); color: var(--text-2);"
        @click="emit('open-dna')"
      >
        <span>进入能力页</span>
        <ArrowUpRight class="h-3.5 w-3.5" />
      </button>
    </div>
  </section>

  <!-- Flagship Compact Overview Player DNA Card -->
  <section
    v-else-if="dna && dna.sufficient"
    class="dna-hero-card panel-card relative mb-3.5 overflow-hidden px-5 py-4.5"
  >
    <!-- Ambient telemetry glow -->
    <div
      class="pointer-events-none absolute -right-14 -top-14 h-56 w-56 rounded-full opacity-25 blur-3xl"
      style="background: radial-gradient(circle, rgba(56,189,248,0.55), transparent 70%);"
      aria-hidden="true"
    />
    <div
      class="pointer-events-none absolute -bottom-16 left-6 h-44 w-44 rounded-full opacity-18 blur-3xl"
      :style="{ background: `radial-gradient(circle, ${dna.composite.tier === 'elite' ? 'rgba(234,185,92,0.55)' : 'rgba(59,142,255,0.45)'}, transparent 70%)` }"
      aria-hidden="true"
    />

    <div class="relative grid grid-cols-1 items-center gap-5 md:grid-cols-[minmax(0,1fr)_240px]">
      <!-- Left: OVR Rating + Archetype + Key Badges -->
      <div class="min-w-0">
        <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span
              class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-bold tracking-[0.12em]"
              style="background: var(--accent-soft); border-color: rgba(59,142,255,0.28); color: var(--win-bright);"
            >
              <Dna class="h-3 w-3" />
              PLAYER DNA
            </span>
            <span class="font-mono text-[11px]" style="color: var(--text-3);">
              {{ dna.scope.rankedOnly ? '排位样本' : '全模式样本' }} {{ dna.scope.detailGames }} 场 · {{ dna.scope.primaryRole }}基准
            </span>
          </div>

          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition hover:bg-[var(--surface-2)]"
            style="background: var(--surface-subtle); border-color: var(--border-strong); color: var(--text);"
            @click="emit('open-dna')"
          >
            <span>完整能力分析</span>
            <ArrowUpRight class="h-3.5 w-3.5" style="color: var(--win-bright);" />
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-4">
          <!-- Composite OVR Plate -->
          <div
            class="relative flex h-[76px] w-[76px] shrink-0 flex-col items-center justify-center rounded-2xl border"
            :style="{
              background: gradeAccent.bg,
              borderColor: gradeAccent.border,
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
            }"
          >
            <span class="font-mono text-[9.5px] font-bold tracking-[0.14em] opacity-80" :style="{ color: gradeAccent.color }">
              OVR
            </span>
            <span
              class="tnum font-mono text-[31px] leading-none font-extrabold tracking-tight"
              :style="{ color: gradeAccent.color }"
            >
              {{ dna.composite.ovr }}
            </span>
            <span
              class="absolute -right-2 -top-2 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-extrabold leading-none"
              style="background: var(--surface); border-color: var(--border-strong);"
              :style="{ color: gradeAccent.color }"
            >
              {{ dna.composite.grade }}
            </span>
          </div>

          <!-- Archetype + Quick Advanced Telemetry -->
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-baseline gap-2">
              <h3 class="m-0 text-[18px] font-bold tracking-tight" style="color: var(--text);">
                {{ dna.archetype.title }}
              </h3>
              <span class="font-mono text-[11px] font-semibold tracking-[0.08em]" style="color: var(--text-3);">
                {{ dna.archetype.eng }}
              </span>
            </div>
            <p class="mt-1 mb-0 text-[12.5px] leading-relaxed" style="color: var(--text-2);">
              {{ dna.archetype.summary }}
            </p>

            <!-- Compact Telemetry Strip -->
            <div class="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11.5px]">
              <span style="color: var(--text-3);">
                转化率
                <strong
                  class="ml-1"
                  :style="{ color: (dna.metrics.efficiencyRatio ?? 0) >= 1.12 ? 'var(--good)' : 'var(--text)' }"
                >
                  {{ dna.metrics.efficiencyRatio !== null ? `${dna.metrics.efficiencyRatio.toFixed(2)}x` : '—' }}
                </strong>
              </span>
              <span style="color: var(--text-3);">
                对位
                <strong
                  class="ml-1"
                  :style="{ color: (dna.metrics.matchupScoreDiff ?? 0) > 0 ? 'var(--win-bright)' : (dna.metrics.matchupScoreDiff ?? 0) < 0 ? 'var(--loss-bright)' : 'var(--text)' }"
                >
                  {{ dna.metrics.matchupScoreDiff !== null ? `${dna.metrics.matchupScoreDiff >= 0 ? '+' : ''}${dna.metrics.matchupScoreDiff}` : '—' }}
                </strong>
              </span>
              <span style="color: var(--text-3);">
                KP%
                <strong class="ml-1" style="color: var(--text);">{{ dna.metrics.avgKpPct ?? '—' }}%</strong>
              </span>
              <span style="color: var(--text-3);">
                波动 σ
                <strong class="ml-1" style="color: var(--text);">±{{ dna.metrics.scoreStdDev ?? '—' }}</strong>
              </span>
            </div>
          </div>
        </div>

        <!-- Unlocked Tiered Badges -->
        <div v-if="topBadges.length" class="mt-3.5 flex flex-wrap items-center gap-1.5">
          <span
            v-for="b in topBadges"
            :key="b.id"
            :title="`${b.name} (${b.actualText} · 门槛 ${b.thresholdText}) — ${b.description}`"
            class="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11.5px] font-semibold"
            :style="badgeStyle(b.tier)"
          >
            <Award class="h-3 w-3 shrink-0" />
            <span>{{ b.name }}</span>
            <span class="font-mono text-[10.5px] opacity-80">{{ b.actualText }}</span>
          </span>
        </div>
        <div v-else class="mt-3 flex items-center gap-1.5 text-[11.5px]" style="color: var(--text-3);">
          <ShieldCheck class="h-3.5 w-3.5" />
          <span>当前样本未触发专项徽章阈值，点击右侧查看六维与对位明细</span>
        </div>
      </div>

      <!-- Right: Glowing Interactive 6-Axis Radar -->
      <div
        class="flex flex-col items-center justify-center rounded-xl border px-2 py-1"
        style="background: var(--surface-subtle); border-color: var(--border);"
      >
        <DnaRadarChart
          :axes="dna.axes"
          mode="normalized"
          :theme="theme"
          :compact="true"
          :height="194"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
@keyframes dnaScan {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(260%); }
}
.dna-scan-bar {
  animation: dnaScan 1.35s ease-in-out infinite;
}
</style>
