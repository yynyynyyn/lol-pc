<script setup>
import { computed, ref, watch } from 'vue';
import { ArrowUpDown, Flame, Loader2, Radar, Skull, Trophy } from 'lucide-vue-next';

const props = defineProps({
  companions: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  region: { type: String, default: '联盟一区' },
});

const emit = defineEmits(['deep-scan', 'select-player']);

const subTab = ref('worst');
const sortField = ref('default'); // 'default' | 'winRate' | 'kda' | 'damage' | 'score'

watch(
  () => props.companions,
  val => {
    if (!val) return;
    subTab.value = val.partners?.length ? 'partners' : 'worst';
    sortField.value = 'default';
  },
  { immediate: true }
);

const worstSpot = computed(() => props.companions?.weakestPartner || props.companions?.worstTeammates?.[0] || null);
const bestSpot = computed(() => props.companions?.bestPartner || props.companions?.bestTeammates?.[0] || null);

const canDeepScan = computed(() => {
  const sc = props.companions?.scanned;
  return Boolean(sc && sc.requested < 20 && sc.eligibleRanked > sc.completed);
});

const statusText = computed(() => {
  if (props.loading) return '正在分析近期排位十人数据（已自动排除大乱斗与匹配）…';
  if (props.error) return '排位队友分析失败';
  const sc = props.companions?.scanned;
  if (!sc) return '仅统计单双排与灵活排位，已自动排除大乱斗与匹配';
  const skip = sc.skippedNonRanked > 0 ? ` · 已自动排除 ${sc.skippedNonRanked} 场非排位` : '';
  return `仅统计单双排与灵活排位 · 共覆盖 ${sc.totalTeammates} 位同队玩家${skip}`;
});

const tableRows = computed(() => {
  if (!props.companions) return [];
  let list = [];
  if (subTab.value === 'partners') {
    list = [...(props.companions.partners || [])].sort((a, b) => (a.avgScore ?? 99) - (b.avgScore ?? 99));
  } else if (subTab.value === 'worst') {
    list = [...(props.companions.worstTeammates || [])];
  } else {
    list = [...(props.companions.bestTeammates || [])];
  }

  if (sortField.value === 'default') return list;
  return list.sort((a, b) => {
    if (sortField.value === 'winRate') return (b.winRatePct || 0) - (a.winRatePct || 0);
    if (sortField.value === 'kda') return (b.kda || 0) - (a.kda || 0);
    if (sortField.value === 'damage') return (b.avgDamageSharePct || 0) - (a.avgDamageSharePct || 0);
    if (sortField.value === 'score') return (b.avgScore ?? -1) - (a.avgScore ?? -1);
    return 0;
  });
});

function toggleSort(field) {
  sortField.value = sortField.value === field ? 'default' : field;
}
</script>

<template>
  <section class="panel-card p-5 sm:p-6">
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 class="m-0 text-[16px] font-bold" style="color: var(--text);">排位队友红黑榜</h3>
        <p class="mt-1 mb-0 text-[13px]" style="color: var(--text-3);">{{ statusText }}</p>
      </div>

      <button
        v-if="canDeepScan && !loading"
        type="button"
        class="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition hover:bg-[var(--surface-2)]"
        style="background: var(--surface); border-color: var(--border-strong); color: var(--text);"
        @click="emit('deep-scan')"
      >
        <Radar class="h-3.5 w-3.5" style="color: var(--accent);" />
        <span>扩扫更多排位对局</span>
      </button>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="flex min-h-[220px] items-center justify-center gap-2.5 text-[14px]" style="color: var(--text-2);">
      <Loader2 class="h-4.5 w-4.5 animate-spin" style="color: var(--accent);" />
      <span>正在扫描近期排位十人数据…</span>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="rounded-lg border p-4 text-[13px]" style="background: var(--loss-tint); border-color: rgba(238,82,98,0.28); color: var(--text);">
      分析暂不可用：{{ error }}
    </div>

    <!-- Empty -->
    <div
      v-else-if="!companions || companions.scanned?.completed === 0"
      class="rounded-xl border py-12 text-center text-[13.5px]"
      style="border-color: var(--border); background: var(--surface-subtle); color: var(--text-3);"
    >
      近期未检测到单双排 / 灵活排位对局（红黑榜已自动排除大乱斗与匹配）。
    </div>

    <!-- Body -->
    <div v-else>
      <!-- Hero Spotlight Pair -->
      <div class="mb-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <!-- Worst Card -->
        <div
          class="rounded-xl border p-5"
          style="background: linear-gradient(135deg, var(--loss-tint), var(--surface) 65%); border-color: rgba(238,82,98,0.28);"
        >
          <div class="flex items-center justify-between gap-3">
            <span
              class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold"
              style="background: var(--loss-strip); color: var(--loss-bright);"
            >
              <Skull class="h-3.5 w-3.5" />
              {{ companions.weakestPartner ? `黑榜 · 最菜搭子（同队 ${companions.weakestPartner.games} 场）` : '黑榜 · 排位最坑同队队友' }}
            </span>

            <div v-if="worstSpot?.champions?.length" class="flex items-center">
              <img
                v-for="(ch, i) in worstSpot.champions.slice(0, 3)"
                :key="i"
                :src="ch.icon"
                :alt="ch.name"
                :title="`${ch.name} (${ch.kda})`"
                referrerpolicy="no-referrer"
                class="h-8.5 w-8.5 rounded-full border-2 object-cover first:ml-0 -ml-2"
                style="border-color: var(--surface); background: var(--surface-2);"
              />
            </div>
          </div>

          <template v-if="worstSpot">
            <div class="mt-3 flex flex-wrap items-baseline justify-between gap-2">
              <button
                type="button"
                class="cursor-pointer truncate bg-transparent p-0 text-left text-[19px] font-bold hover:underline"
                style="color: var(--text);"
                @click="emit('select-player', { riotId: worstSpot.name, region })"
              >
                {{ worstSpot.name }}
              </button>
              <div class="tnum flex items-baseline gap-2">
                <strong class="text-[32px] font-bold leading-none" style="font-family: var(--font-num); color: var(--loss-bright);">
                  {{ worstSpot.avgScore ?? '—' }}
                </strong>
                <span
                  v-if="worstSpot.scoreDiffVsMe !== null"
                  class="rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold"
                  style="background: var(--surface-2); color: var(--text-2);"
                >
                  比你{{ worstSpot.scoreDiffVsMe >= 0 ? '高' : '低' }} {{ Math.abs(worstSpot.scoreDiffVsMe) }}
                </span>
              </div>
            </div>

            <div class="mt-3 grid grid-cols-3 gap-2.5 border-t pt-3" style="border-color: var(--border);">
              <div>
                <div class="text-[11px]" style="color: var(--text-3);">同队战绩</div>
                <div class="tnum mt-0.5 font-mono text-[12.5px] font-semibold" style="color: var(--text);">
                  {{ worstSpot.games }}局 · {{ worstSpot.wins }}胜{{ worstSpot.losses }}负
                </div>
              </div>
              <div>
                <div class="text-[11px]" style="color: var(--text-3);">场均阵亡 / KDA</div>
                <div class="tnum mt-0.5 font-mono text-[12.5px] font-semibold" style="color: var(--text);">
                  {{ worstSpot.avgDeaths }} 死 · {{ worstSpot.kda }}
                </div>
              </div>
              <div>
                <div class="text-[11px]" style="color: var(--text-3);">平均伤害占比</div>
                <div class="tnum mt-0.5 font-mono text-[12.5px] font-semibold" style="color: var(--text);">
                  {{ worstSpot.avgDamageSharePct }}%
                </div>
              </div>
            </div>
          </template>
          <div v-else class="mt-3 text-[12.5px]" style="color: var(--text-3);">暂无样本</div>
        </div>

        <!-- Best Card -->
        <div
          class="rounded-xl border p-5"
          style="background: linear-gradient(135deg, var(--win-tint), var(--surface) 65%); border-color: rgba(59,142,255,0.3);"
        >
          <div class="flex items-center justify-between gap-3">
            <span
              class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold"
              style="background: var(--win-strip); color: var(--win-bright);"
            >
              <Trophy class="h-3.5 w-3.5" />
              {{ companions.bestPartner ? `红榜 · 最粗大腿（同队 ${companions.bestPartner.games} 场）` : '红榜 · 排位最粗同队大腿' }}
            </span>

            <div v-if="bestSpot?.champions?.length" class="flex items-center">
              <img
                v-for="(ch, i) in bestSpot.champions.slice(0, 3)"
                :key="i"
                :src="ch.icon"
                :alt="ch.name"
                :title="`${ch.name} (${ch.kda})`"
                referrerpolicy="no-referrer"
                class="h-8.5 w-8.5 rounded-full border-2 object-cover first:ml-0 -ml-2"
                style="border-color: var(--surface); background: var(--surface-2);"
              />
            </div>
          </div>

          <template v-if="bestSpot">
            <div class="mt-3 flex flex-wrap items-baseline justify-between gap-2">
              <button
                type="button"
                class="cursor-pointer truncate bg-transparent p-0 text-left text-[19px] font-bold hover:underline"
                style="color: var(--text);"
                @click="emit('select-player', { riotId: bestSpot.name, region })"
              >
                {{ bestSpot.name }}
              </button>
              <div class="tnum flex items-baseline gap-2">
                <strong class="text-[32px] font-bold leading-none" style="font-family: var(--font-num); color: var(--win-bright);">
                  {{ bestSpot.avgScore ?? '—' }}
                </strong>
                <span
                  v-if="bestSpot.scoreDiffVsMe !== null"
                  class="rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold"
                  style="background: var(--surface-2); color: var(--text-2);"
                >
                  比你{{ bestSpot.scoreDiffVsMe >= 0 ? '高' : '低' }} {{ Math.abs(bestSpot.scoreDiffVsMe) }}
                </span>
              </div>
            </div>

            <div class="mt-3 grid grid-cols-3 gap-2.5 border-t pt-3" style="border-color: var(--border);">
              <div>
                <div class="text-[11px]" style="color: var(--text-3);">同队战绩</div>
                <div class="tnum mt-0.5 font-mono text-[12.5px] font-semibold" style="color: var(--text);">
                  {{ bestSpot.games }}局 · {{ bestSpot.wins }}胜{{ bestSpot.losses }}负
                </div>
              </div>
              <div>
                <div class="text-[11px]" style="color: var(--text-3);">场均阵亡 / KDA</div>
                <div class="tnum mt-0.5 font-mono text-[12.5px] font-semibold" style="color: var(--text);">
                  {{ bestSpot.avgDeaths }} 死 · {{ bestSpot.kda }}
                </div>
              </div>
              <div>
                <div class="text-[11px]" style="color: var(--text-3);">平均伤害占比</div>
                <div class="tnum mt-0.5 font-mono text-[12.5px] font-semibold" style="color: var(--text);">
                  {{ bestSpot.avgDamageSharePct }}%
                </div>
              </div>
            </div>
          </template>
          <div v-else class="mt-3 text-[12.5px]" style="color: var(--text-3);">暂无样本</div>
        </div>
      </div>

      <!-- Filter Tabs -->
      <div class="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div
          class="inline-flex gap-1 rounded-lg border p-0.5"
          style="background: var(--surface-2); border-color: var(--border);"
        >
          <button
            v-for="t in [
              { id: 'partners', label: `双排 / 常遇搭子 (${companions.partners?.length || 0})` },
              { id: 'worst', label: '排位黑榜' },
              { id: 'best', label: '排位红榜' },
            ]"
            :key="t.id"
            type="button"
            class="cursor-pointer rounded-md px-3 py-1.5 text-[13px] transition"
            :class="subTab === t.id ? 'font-semibold text-white' : 'font-medium'"
            :style="subTab === t.id ? { background: 'var(--accent)' } : { color: 'var(--text-2)' }"
            @click="subTab = t.id; sortField = 'default'"
          >
            {{ t.label }}
          </button>
        </div>

        <span class="inline-flex items-center gap-1 text-[11.5px]" style="color: var(--text-3);">
          <Flame class="h-3.5 w-3.5" /> 点击列标题支持即时排序
        </span>
      </div>

      <!-- Leaderboard Table (Icon-Only Champions + Dual W/L Bars) -->
      <div
        v-if="!tableRows.length"
        class="rounded-xl border py-10 text-center text-[13px]"
        style="border-color: var(--border); color: var(--text-3);"
      >
        {{ subTab === 'partners' ? '暂无重复同队的双排搭子，可点击右上角扩扫更多排位或切换到「排位黑榜」查看。' : '暂无队友数据' }}
      </div>

      <div
        v-else
        class="overflow-x-auto rounded-xl border"
        style="border-color: var(--border); background: var(--surface);"
      >
        <table class="w-full min-w-[720px] border-collapse text-[13.5px]">
          <thead>
            <tr style="background: var(--table-head-bg); color: var(--text-3);">
              <th class="border-b px-3.5 py-2.5 text-left text-[11.5px] font-semibold" style="border-color: var(--border);">#</th>
              <th class="border-b px-3.5 py-2.5 text-left text-[11.5px] font-semibold" style="border-color: var(--border);">队友 / 段位</th>
              <th class="border-b px-3.5 py-2.5 text-left text-[11.5px] font-semibold" style="border-color: var(--border);">使用英雄</th>
              <th class="border-b px-3.5 py-2.5 text-left text-[11.5px] font-semibold" style="border-color: var(--border);">
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text)]"
                  :style="sortField === 'winRate' ? { color: 'var(--win-bright)' } : {}"
                  @click="toggleSort('winRate')"
                >
                  同队胜率 <ArrowUpDown class="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th class="border-b px-3.5 py-2.5 text-right text-[11.5px] font-semibold" style="border-color: var(--border);">
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text)]"
                  :style="sortField === 'kda' ? { color: 'var(--win-bright)' } : {}"
                  @click="toggleSort('kda')"
                >
                  KDA / 阵亡 <ArrowUpDown class="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th class="border-b px-3.5 py-2.5 text-right text-[11.5px] font-semibold" style="border-color: var(--border);">
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text)]"
                  :style="sortField === 'damage' ? { color: 'var(--win-bright)' } : {}"
                  @click="toggleSort('damage')"
                >
                  伤害占比 <ArrowUpDown class="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th class="border-b px-3.5 py-2.5 text-right text-[11.5px] font-semibold" style="border-color: var(--border);">
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text)]"
                  :style="sortField === 'score' ? { color: 'var(--win-bright)' } : {}"
                  @click="toggleSort('score')"
                >
                  场均评分 <ArrowUpDown class="h-3 w-3 opacity-60" />
                </button>
              </th>
            </tr>
          </thead>

          <tbody>
            <tr
              v-for="(p, idx) in tableRows"
              :key="p.name"
              class="border-b last:border-b-0 transition-colors hover:bg-[var(--surface-hover)]"
              style="border-color: var(--border);"
            >
              <td class="px-3.5 py-3 align-middle">
                <span
                  class="tnum inline-grid h-6 w-6 place-items-center rounded-md font-mono text-[12px] font-bold"
                  :style="idx === 0 && subTab === 'best'
                    ? { background: 'var(--gold-soft)', color: 'var(--gold)' }
                    : idx === 0 && subTab === 'worst'
                      ? { background: 'var(--loss-strip)', color: 'var(--loss-bright)' }
                      : { background: 'var(--surface-2)', color: 'var(--text-2)' }"
                >
                  {{ idx + 1 }}
                </span>
              </td>

              <td class="px-3.5 py-3 align-middle">
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    class="cursor-pointer bg-transparent p-0 text-left text-[14px] font-semibold hover:underline"
                    style="color: var(--text);"
                    @click="emit('select-player', { riotId: p.name, region })"
                  >
                    {{ p.name }}
                  </button>
                  <span
                    v-if="p.games >= 2"
                    class="rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold"
                    style="background: var(--win-tint); color: var(--win-bright);"
                  >
                    同队 {{ p.games }} 局
                  </span>
                </div>
                <div class="mt-0.5 text-[11.5px]" style="color: var(--text-3);">{{ p.rank || '段位未公开' }}</div>
              </td>

              <!-- Icon-only champions + compact KDA -->
              <td class="px-3.5 py-3 align-middle">
                <div class="flex items-center gap-2.5">
                  <div class="flex items-center">
                    <img
                      v-for="(ch, ci) in (p.champions || []).slice(0, 3)"
                      :key="ci"
                      :src="ch.icon"
                      :alt="ch.name"
                      :title="`${ch.name} (${ch.kda})`"
                      loading="lazy"
                      referrerpolicy="no-referrer"
                      class="h-8 w-8 rounded-full border-2 object-cover first:ml-0 -ml-2"
                      style="border-color: var(--surface); background: var(--surface-2);"
                    />
                  </div>
                  <span class="tnum font-mono text-[12px] font-semibold" style="color: var(--text-2);">
                    {{ p.champions?.[0]?.kda || '—' }}
                  </span>
                </div>
              </td>

              <!-- Dual Blue/Red W/L Bar -->
              <td class="min-w-[154px] px-3.5 py-3 align-middle">
                <div class="flex items-center gap-2">
                  <div
                    class="tnum flex h-[18px] flex-1 overflow-hidden rounded-[5px] font-mono text-[10px] font-semibold text-white"
                    style="background: var(--surface-2);"
                  >
                    <div
                      v-if="p.wins > 0"
                      class="flex min-w-0 items-center overflow-hidden whitespace-nowrap px-1.5"
                      :style="{ width: `${(100 * p.wins) / Math.max(1, p.games)}%`, background: 'var(--win-bar)' }"
                    >
                      {{ p.wins }}胜
                    </div>
                    <div
                      v-if="p.losses > 0"
                      class="flex min-w-0 items-center justify-end overflow-hidden whitespace-nowrap px-1.5"
                      :style="{ width: `${(100 * p.losses) / Math.max(1, p.games)}%`, background: 'var(--loss-bar)' }"
                    >
                      {{ p.losses }}负
                    </div>
                  </div>
                  <span
                    class="tnum min-w-[38px] text-right font-mono text-[12.5px] font-bold"
                    :style="{ color: p.winRatePct >= 60 ? 'var(--win-bright)' : p.winRatePct < 45 ? 'var(--loss-bright)' : 'var(--text)' }"
                  >
                    {{ Math.round(p.winRatePct) }}%
                  </span>
                </div>
              </td>

              <td class="tnum px-3.5 py-3 text-right align-middle">
                <div
                  class="font-mono text-[13px] font-semibold"
                  :style="{ color: p.avgDeaths >= 7 ? 'var(--loss-bright)' : p.kda >= 4 ? 'var(--good)' : 'var(--text)' }"
                >
                  {{ p.kda }} KDA
                </div>
                <div class="mt-0.5 font-mono text-[11px]" style="color: var(--text-3);">
                  场均 {{ p.avgDeaths }} 死
                </div>
              </td>

              <td class="tnum px-3.5 py-3 text-right align-middle">
                <div
                  class="font-mono text-[13px] font-semibold"
                  :style="{ color: p.avgDamageSharePct >= 28 ? 'var(--good)' : 'var(--text)' }"
                >
                  {{ p.avgDamageSharePct }}%
                </div>
                <div class="mt-0.5 font-mono text-[11px]" style="color: var(--text-3);">
                  {{ p.avgKpPct !== null ? `参团 ${p.avgKpPct}%` : '团队占比' }}
                </div>
              </td>

              <td class="tnum min-w-[138px] px-3.5 py-3 text-right align-middle">
                <div class="flex items-baseline justify-end gap-1.5">
                  <span
                    class="font-mono text-[14.5px] font-bold"
                    :style="{ color: (p.avgScore ?? 0) < 6.5 ? 'var(--loss-bright)' : (p.avgScore ?? 0) >= 8.5 ? 'var(--win-bright)' : 'var(--text)' }"
                  >
                    {{ p.avgScore !== null ? p.avgScore.toFixed(1) : '—' }}
                  </span>
                  <span
                    v-if="p.scoreDiffVsMe !== null"
                    class="rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold"
                    :style="p.scoreDiffVsMe > 0
                      ? { background: 'rgba(45,212,159,0.14)', color: 'var(--good)' }
                      : p.scoreDiffVsMe < 0
                        ? { background: 'var(--loss-tint)', color: 'var(--loss-bright)' }
                        : { background: 'var(--surface-2)', color: 'var(--text-2)' }"
                  >
                    {{ p.scoreDiffVsMe >= 0 ? '+' : '' }}{{ p.scoreDiffVsMe }}
                  </span>
                </div>
                <div class="mt-1.5 h-[5px] overflow-hidden rounded-full" style="background: var(--surface-2);">
                  <div
                    class="h-full rounded-full"
                    :style="{
                      width: `${Math.min(100, Math.round(((p.avgScore ?? 0) / 14) * 100))}%`,
                      background: (p.avgScore ?? 0) < 6.5 ? 'var(--loss)' : (p.avgScore ?? 0) >= 8.5 ? 'var(--win)' : 'var(--text-3)',
                    }"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
