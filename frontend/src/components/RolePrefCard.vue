<script setup>
import { computed } from 'vue';
import { ROLE_SHORT } from '@/utils/api.js';

const props = defineProps({
  matches: { type: Array, default: () => [] },
});

const roles = computed(() => {
  const map = new Map();
  for (const m of props.matches) {
    if (m.possibleRemake || !ROLE_SHORT[m.position]) continue;
    const cur = map.get(m.position) || { role: m.position, games: 0, wins: 0 };
    cur.games++;
    if (m.win) cur.wins++;
    map.set(m.position, cur);
  }
  const list = [...map.values()].sort((a, b) => b.games - a.games);
  const maxG = Math.max(1, list[0]?.games || 1);
  return list.map(r => ({
    ...r,
    pct: Math.max(10, Math.round((r.games / maxG) * 100)),
    winRate: Math.round((100 * r.wins) / r.games),
  }));
});
</script>

<template>
  <div class="panel-card p-4.5">
    <div class="mb-3.5 flex items-center justify-between">
      <h3 class="m-0 text-[14.5px] font-semibold" style="color: var(--text);">分路偏好</h3>
      <span class="text-[11.5px]" style="color: var(--text-3);">场次 · 胜率</span>
    </div>

    <div v-if="!roles.length" class="text-[12px]" style="color: var(--text-3);">
      暂无分路记录
    </div>

    <div v-else class="flex flex-col gap-2.5">
      <div
        v-for="item in roles"
        :key="item.role"
        class="grid grid-cols-[38px_minmax(0,1fr)_62px] items-center gap-2.5"
      >
        <span
          class="grid h-6 place-items-center rounded-[5px] border text-[11.5px] font-semibold"
          style="background: var(--surface-2); border-color: var(--border); color: var(--text-2);"
        >
          {{ item.role }}
        </span>

        <div class="h-2 overflow-hidden rounded-full" style="background: var(--surface-2);">
          <div
            class="h-full rounded-full transition-all duration-300"
            :style="{ width: `${item.pct}%`, background: 'var(--accent)' }"
          />
        </div>

        <span class="tnum text-right font-mono text-[11.5px] whitespace-nowrap" style="color: var(--text-2);">
          {{ item.games }}场 {{ item.winRate }}%
        </span>
      </div>
    </div>
  </div>
</template>
