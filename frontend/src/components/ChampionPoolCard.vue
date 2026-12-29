<script setup>
defineProps({
  champions: { type: Array, default: () => [] },
});
</script>

<template>
  <div class="panel-card p-4.5">
    <div class="mb-3.5 flex items-center justify-between">
      <h3 class="m-0 text-[14.5px] font-semibold" style="color: var(--text);">近期英雄</h3>
      <span class="text-[11.5px]" style="color: var(--text-3);">胜负 · 胜率</span>
    </div>

    <div v-if="!champions.length" class="text-[12px]" style="color: var(--text-3);">
      暂无英雄统计
    </div>

    <div v-else class="flex flex-col gap-2.5">
      <div
        v-for="c in champions.slice(0, 6)"
        :key="c.championId"
        :title="`${c.champion} · ${c.games}场 (${c.wins}胜${c.losses}负) · KDA ${c.kda.toFixed(2)}`"
        class="grid grid-cols-[34px_minmax(0,1fr)_44px] items-center gap-2.5"
      >
        <img
          :src="c.championIcon"
          :alt="c.champion"
          loading="lazy"
          referrerpolicy="no-referrer"
          class="h-[34px] w-[34px] rounded-full border object-cover"
          style="background: var(--surface-2); border-color: var(--border-strong);"
        />

        <div class="min-w-0 flex flex-col gap-1">
          <!-- Dual Blue/Red W/L Bar (Zero Champion Name Clutter) -->
          <div
            class="tnum flex h-5 overflow-hidden rounded-[5px] font-mono text-[10.5px] font-semibold text-white"
            style="background: var(--surface-2);"
          >
            <div
              v-if="c.wins > 0"
              class="flex min-w-0 items-center overflow-hidden whitespace-nowrap px-1.5"
              :style="{ width: `${(100 * c.wins) / Math.max(1, c.games)}%`, background: 'var(--win-bar)' }"
            >
              {{ c.wins }}胜
            </div>
            <div
              v-if="c.losses > 0"
              class="flex min-w-0 items-center justify-end overflow-hidden whitespace-nowrap px-1.5"
              :style="{ width: `${(100 * c.losses) / Math.max(1, c.games)}%`, background: 'var(--loss-bar)' }"
            >
              {{ c.losses }}负
            </div>
          </div>

          <div class="tnum flex justify-between font-mono text-[11px]" style="color: var(--text-3);">
            <span>{{ c.games }} 场</span>
            <span>KDA {{ c.kda.toFixed(1) }}</span>
          </div>
        </div>

        <div
          class="tnum text-right font-mono text-[13px] font-bold"
          :style="{
            color: c.winRatePct >= 55 ? 'var(--win-bright)' : c.winRatePct >= 45 ? 'var(--text-2)' : 'var(--loss-bright)',
          }"
        >
          {{ Math.round(c.winRatePct) }}%
        </div>
      </div>
    </div>
  </div>
</template>
