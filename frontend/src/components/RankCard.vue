<script setup>
import { computed } from 'vue';
import { getRankEmblemUrl, rankTierInfo } from '@/utils/api.js';

const props = defineProps({
  rank: { type: String, default: '' },
  lp: { type: Number, default: null },
  rankedWins: { type: Number, default: null },
  flexRank: { type: String, default: '' },
  flexLp: { type: Number, default: null },
  flexWins: { type: Number, default: null },
});

const soloEmblem = computed(() => getRankEmblemUrl(props.rank));
const soloTier = computed(() => rankTierInfo(props.rank));

const hasFlex = computed(() => Boolean(props.flexRank));
const flexEmblem = computed(() => getRankEmblemUrl(props.flexRank));
const flexTier = computed(() => rankTierInfo(props.flexRank));
</script>

<template>
  <div class="panel-card p-4.5">
    <div class="mb-3.5 flex items-center justify-between">
      <h3 class="m-0 text-[14.5px] font-semibold" style="color: var(--text);">排位段位</h3>
    </div>

    <!-- Solo / Duo Queue -->
    <div class="flex items-center gap-3.5">
      <div
        class="relative grid h-14 w-14 shrink-0 place-items-center rounded-xl border"
        style="background: var(--surface-2); border-color: var(--border);"
      >
        <img
          :src="soloEmblem"
          :alt="soloTier.label"
          class="h-12 w-12 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
        />
      </div>

      <div class="min-w-0 flex-1">
        <div class="text-[11.5px]" style="color: var(--text-3);">单双排位</div>
        <div class="mt-0.5 truncate text-[16px] font-bold" style="color: var(--text);">
          {{ soloTier.label }}
        </div>
      </div>

      <div class="tnum text-right">
        <div class="font-mono text-[14.5px] font-bold" style="color: var(--text);">
          {{ lp !== null && lp !== undefined ? `${lp} LP` : '—' }}
        </div>
        <div class="mt-0.5 text-[11.5px]" style="color: var(--text-3);">
          {{ rankedWins !== null && rankedWins !== undefined ? `${rankedWins} 胜` : '—' }}
        </div>
      </div>
    </div>

    <!-- Flex Queue (shown neatly below like SouLianMeng) -->
    <div
      class="mt-3.5 flex items-center gap-3.5 border-t pt-3.5"
      style="border-color: var(--border);"
    >
      <div
        class="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border"
        style="background: var(--surface-2); border-color: var(--border);"
      >
        <img
          :src="flexEmblem"
          :alt="hasFlex ? flexTier.label : '未定级'"
          class="h-9 w-9 object-contain"
          :class="{ 'opacity-65': !hasFlex }"
        />
      </div>

      <div class="min-w-0 flex-1">
        <div class="text-[11.5px]" style="color: var(--text-3);">灵活排位</div>
        <div
          class="mt-0.5 truncate text-[14px] font-semibold"
          :style="{ color: hasFlex ? 'var(--text)' : 'var(--text-3)' }"
        >
          {{ hasFlex ? flexTier.label : '未定级' }}
        </div>
      </div>

      <div v-if="hasFlex" class="tnum text-right">
        <div class="font-mono text-[13px] font-semibold" style="color: var(--text);">
          {{ flexLp !== null && flexLp !== undefined ? `${flexLp} LP` : '0 LP' }}
        </div>
        <div class="mt-0.5 text-[11px]" style="color: var(--text-3);">
          {{ flexWins !== null && flexWins !== undefined ? `${flexWins} 胜` : '0 胜' }}
        </div>
      </div>
    </div>
  </div>
</template>
