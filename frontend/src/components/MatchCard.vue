<script setup>
import { computed } from 'vue';
import { ChevronDown, Loader2, RotateCcw, Trophy } from 'lucide-vue-next';
import { ROLE_SHORT, formatRelativeTime, scoreTone, singleMatchPerfTag } from '@/utils/api.js';
import MatchScoreboard from './MatchScoreboard.vue';

const props = defineProps({
  match: { type: Object, required: true },
  expanded: { type: Boolean, default: false },
  detailState: { type: Object, default: null }, // { loading, error, data }
  selfName: { type: String, required: true },
  region: { type: String, required: true },
});

const emit = defineEmits(['toggle', 'retry', 'select-player']);

const tone = computed(() => (props.match.possibleRemake ? 'remake' : props.match.win ? 'win' : 'loss'));
const perfTag = computed(() => singleMatchPerfTag(props.match));
const shortRole = computed(() => ROLE_SHORT[props.match.position] || '');
const relativeTime = computed(() => formatRelativeTime(props.match.start));
const scTone = computed(() => scoreTone(props.match.listScore, props.match.mvp ? 'MVP' : ''));

const cardBackground = computed(() => {
  if (tone.value === 'win') return 'linear-gradient(90deg, var(--win-tint) 0%, var(--surface) 44%)';
  if (tone.value === 'loss') return 'linear-gradient(90deg, var(--loss-tint) 0%, var(--surface) 44%)';
  return 'var(--surface)';
});

const accentBarColor = computed(() => {
  if (tone.value === 'win') return 'var(--win)';
  if (tone.value === 'loss') return 'var(--loss)';
  return 'var(--remake)';
});

const stripStyle = computed(() => {
  if (tone.value === 'win') return { background: 'var(--win-strip)', color: 'var(--win-bright)' };
  if (tone.value === 'loss') return { background: 'var(--loss-strip)', color: 'var(--loss-bright)' };
  return { background: 'var(--surface-2)', color: 'var(--text-3)' };
});
</script>

<template>
  <article
    class="relative overflow-hidden rounded-xl border transition-colors"
    :style="{
      background: cardBackground,
      borderColor: expanded ? 'var(--border-strong)' : 'var(--border)',
      boxShadow: 'var(--shadow-card)',
    }"
  >
    <!-- Left accent indicator -->
    <span class="pointer-events-none absolute bottom-0 left-0 top-0 w-1" :style="{ background: accentBarColor }" />

    <button
      type="button"
      :aria-expanded="expanded"
      class="grid w-full cursor-pointer grid-cols-[100px_62px_1fr_32px] sm:grid-cols-[112px_68px_148px_minmax(0,1fr)_116px_34px] items-stretch bg-transparent p-0 text-left"
      @click="emit('toggle')"
    >
      <!-- Zone 1: Mode + Time / Outcome + Duration -->
      <div class="flex flex-col justify-center gap-0.5 py-3 pl-4.5 pr-2">
        <span
          class="text-[12.5px] font-bold"
          :style="{ color: tone === 'win' ? 'var(--win-bright)' : tone === 'loss' ? 'var(--loss-bright)' : 'var(--text)' }"
        >
          {{ match.mode }}
        </span>
        <span class="tnum text-[11.5px]" :title="match.start" style="color: var(--text-3);">{{ relativeTime }}</span>
        <span class="my-1 h-px w-7" style="background: var(--border-strong);" />
        <div class="flex items-baseline gap-1.5 text-[12px]">
          <span
            class="font-bold"
            :style="{ color: tone === 'win' ? 'var(--win-bright)' : tone === 'loss' ? 'var(--loss-bright)' : 'var(--remake)' }"
          >
            {{ match.possibleRemake ? '重开' : match.win ? '胜利' : '失败' }}
          </span>
          <span class="tnum font-mono text-[11px]" style="color: var(--text-3);">{{ match.durationText || '—' }}</span>
        </div>
      </div>

      <!-- Zone 2: Champion Portrait ONLY (Zero Champion Name Text!) -->
      <div class="flex items-center justify-center py-3 px-1.5">
        <div class="relative h-[52px] w-[52px]" :title="match.champion">
          <img
            :src="match.championIcon"
            :alt="match.champion"
            loading="lazy"
            referrerpolicy="no-referrer"
            class="block h-full w-full rounded-lg border object-cover"
            style="background: var(--surface-2); border-color: var(--border-strong);"
          />
          <span
            v-if="shortRole"
            class="absolute -bottom-1 -right-1 rounded border px-1 py-px text-[10px] font-semibold leading-tight text-[#e9effa]"
            style="background: #111622; border-color: rgba(255,255,255,0.22);"
          >
            {{ shortRole }}
          </span>
        </div>
      </div>

      <!-- Zone 3: Big Crisp KDA + Ratio -->
      <div class="tnum flex flex-col items-center justify-center px-2.5 py-3">
        <div class="font-mono text-[16.5px] font-bold tracking-tight" style="color: var(--text);">
          <span>{{ match.kills }}</span>
          <span class="mx-0.5 font-normal" style="color: var(--text-3);">/</span>
          <span style="color: var(--loss-bright);">{{ match.deaths }}</span>
          <span class="mx-0.5 font-normal" style="color: var(--text-3);">/</span>
          <span>{{ match.assists }}</span>
        </div>
        <div
          class="mt-0.5 font-mono text-[11.5px]"
          :style="{
            color: match.kda >= 4 ? 'var(--good)' : match.kda >= 2.8 ? 'var(--win-bright)' : 'var(--text-3)',
            fontWeight: match.kda >= 4 ? 600 : 400,
          }"
        >
          {{ match.kda.toFixed(2) }}:1 KDA
        </div>
      </div>

      <!-- Zone 4: Tags & Performance Context -->
      <div
        class="hidden sm:flex flex-col justify-center gap-1.5 border-l px-3.5 py-3"
        style="border-color: var(--border);"
      >
        <div class="flex flex-wrap items-center gap-1.5">
          <span
            v-if="match.mvp"
            class="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[#161107]"
            style="background: linear-gradient(135deg, #f3c86c, #d4962b);"
          >
            <Trophy class="h-2.5 w-2.5" /> MVP
          </span>
          <span
            v-if="match.svp"
            class="rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-bold"
            style="background: var(--surface-3); border-color: var(--border-strong); color: var(--text);"
          >
            SVP
          </span>

          <span
            v-if="perfTag"
            class="rounded-full px-2 py-0.5 text-[11.5px] font-semibold"
            :style="perfTag.cls === 'carry'
              ? { background: 'var(--win-tint)', color: 'var(--win-bright)' }
              : perfTag.cls === 'hero'
                ? { background: 'var(--gold-soft)', color: 'var(--gold)' }
                : perfTag.cls === 'low'
                  ? { background: 'var(--loss-tint)', color: 'var(--loss-bright)' }
                  : { background: 'var(--surface-2)', color: 'var(--text-2)' }"
          >
            {{ perfTag.label }}
          </span>

          <span
            v-if="match.partyLabel"
            class="rounded-full px-2 py-0.5 text-[11.5px] font-medium"
            style="background: var(--surface-2); color: var(--text-2);"
          >
            {{ match.partyLabel }}
          </span>

          <span
            v-if="match.endMethod && match.endMethod !== '拆家'"
            class="rounded-full px-2 py-0.5 text-[11.5px] font-medium"
            style="background: var(--surface-2); color: var(--text-2);"
          >
            {{ match.endMethod }}
          </span>
        </div>

        <div class="text-[11.5px]" style="color: var(--text-3);">
          {{ [match.position !== '未知' ? match.position : null, match.endMethod || null, '点击展开十人战报'].filter(Boolean).join(' · ') }}
        </div>
      </div>

      <!-- Zone 5: Score Big KPI -->
      <div class="tnum hidden sm:flex flex-col items-end justify-center py-3 pl-2 pr-4">
        <div
          class="text-[26px] font-bold leading-none"
          style="font-family: var(--font-num);"
          :style="{
            color: scTone === 'elite' ? 'var(--gold)' : scTone === 'good' ? 'var(--win-bright)' : scTone === 'low' ? 'var(--loss-bright)' : 'var(--text)',
          }"
        >
          {{ match.listScore !== null ? match.listScore.toFixed(1) : '—' }}
        </div>
        <div class="mt-1 text-[11px]" style="color: var(--text-3);">对局评分</div>
      </div>

      <!-- Zone 6: Full-height Right Chevron Strip -->
      <div
        class="grid place-items-center border-l transition hover:brightness-110"
        :style="[stripStyle, { borderColor: 'var(--border)' }]"
      >
        <ChevronDown
          class="h-4 w-4 transition-transform duration-200"
          :class="{ 'rotate-180': expanded }"
        />
      </div>
    </button>

    <!-- Lazy Expanded 10-Player Scoreboard -->
    <div v-if="expanded">
      <div
        v-if="detailState?.loading"
        class="flex items-center justify-center gap-2.5 border-t py-7 text-[13.5px]"
        style="border-color: var(--border); background: var(--detail-bg); color: var(--text-2);"
      >
        <Loader2 class="h-4 w-4 animate-spin" style="color: var(--accent);" />
        <span>加载本局十人详细战报…</span>
      </div>

      <div
        v-else-if="detailState?.error"
        class="flex items-center justify-between gap-3 border-t px-4 py-3 text-[13px]"
        style="border-color: var(--border); background: var(--loss-tint); color: var(--text);"
      >
        <span>详情加载失败：{{ detailState.error }}</span>
        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[12px] font-medium"
          style="background: var(--surface); border-color: var(--border-strong);"
          @click="emit('retry')"
        >
          <RotateCcw class="h-3.5 w-3.5" /> 重试
        </button>
      </div>

      <MatchScoreboard
        v-else-if="detailState?.data"
        :payload="detailState.data"
        :self-name="selfName"
        :region="region"
        @select-player="emit('select-player', $event)"
      />
    </div>
  </article>
</template>
