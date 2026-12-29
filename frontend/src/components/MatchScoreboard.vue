<script setup>
import { computed, ref } from 'vue';
import { ArrowUpDown, Flame, Shield, Coins, Trophy } from 'lucide-vue-next';
import { ROLE_SHORT, formatGold, formatNum, scoreTone } from '@/utils/api.js';

const props = defineProps({
  payload: { type: Object, required: true },
  selfName: { type: String, required: true },
  region: { type: String, required: true },
});

const emit = defineEmits(['select-player']);

const metricMode = ref('damage'); // 'damage' | 'taken'
const sortKey = ref('default'); // 'default' | 'kda' | 'metric' | 'gold' | 'score'

const match = computed(() => props.payload.match);
const meta = computed(() => props.payload.meta || {});

const blueTeam = computed(() => match.value.teams.find(t => t.teamId === '100'));
const redTeam = computed(() => match.value.teams.find(t => t.teamId === '200'));
const maxDamage = computed(() => Math.max(1, ...match.value.players.map(p => p.damage || 0)));
const maxTaken = computed(() => Math.max(1, ...match.value.players.map(p => p.taken || 0)));

function toggleSort(key) {
  sortKey.value = sortKey.value === key ? 'default' : key;
}

function teamPlayers(teamId) {
  const list = match.value.players.filter(p => p.team === teamId);
  if (sortKey.value === 'default') return list;
  return [...list].sort((a, b) => {
    if (sortKey.value === 'kda') return (b.kda || 0) - (a.kda || 0);
    if (sortKey.value === 'gold') return (b.gold || 0) - (a.gold || 0);
    if (sortKey.value === 'score') return (b.score ?? -1) - (a.score ?? -1);
    if (sortKey.value === 'metric') {
      return metricMode.value === 'damage'
        ? (b.damage || 0) - (a.damage || 0)
        : (b.taken || 0) - (a.taken || 0);
    }
    return 0;
  });
}

function pillStyle(score, award) {
  const t = scoreTone(score, award);
  if (t === 'elite') return { background: 'var(--gold-soft)', color: 'var(--gold)', border: '1px solid rgba(234,185,92,0.35)' };
  if (t === 'good') return { background: 'var(--win-tint)', color: 'var(--win-bright)', border: '1px solid rgba(59,142,255,0.28)' };
  if (t === 'low') return { background: 'var(--loss-tint)', color: 'var(--loss-bright)', border: '1px solid rgba(238,82,98,0.28)' };
  return { background: 'var(--surface-2)', color: 'var(--text)' };
}
</script>

<template>
  <div class="border-t px-4 py-3.5" style="border-color: var(--border); background: var(--detail-bg);">
    <!-- Scoreboard Toolbar: Team Comparison + Metric Switcher -->
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2.5">
      <div v-if="blueTeam && redTeam" class="tnum inline-flex items-center gap-2.5 font-mono text-[12px]">
        <span class="font-bold" style="color: var(--win-bright);">
          蓝方 {{ blueTeam.totalKills }} 杀 · {{ formatGold(blueTeam.totalGoldEarned) }}
        </span>
        <span class="text-[11px]" style="color: var(--text-3);">VS</span>
        <span class="font-bold" style="color: var(--loss-bright);">
          红方 {{ redTeam.totalKills }} 杀 · {{ formatGold(redTeam.totalGoldEarned) }}
        </span>
      </div>

      <div
        class="inline-flex items-center gap-0.5 rounded-lg border p-0.5"
        style="background: var(--surface); border-color: var(--border);"
      >
        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition"
          :style="metricMode === 'damage' ? { background: 'var(--accent)', color: '#fff' } : { color: 'var(--text-2)' }"
          @click="metricMode = 'damage'"
        >
          <Flame class="h-3 w-3" /> 对英雄伤害
        </button>
        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition"
          :style="metricMode === 'taken' ? { background: 'var(--accent)', color: '#fff' } : { color: 'var(--text-2)' }"
          @click="metricMode = 'taken'"
        >
          <Shield class="h-3 w-3" /> 承受伤害
        </button>
      </div>
    </div>

    <!-- Blue & Red Team Scoreboard Blocks -->
    <div
      v-for="team in match.teams"
      :key="team.teamId"
      class="mb-3 overflow-hidden rounded-xl border last:mb-0"
      :style="{
        background: 'var(--surface)',
        borderColor: team.teamId === '100' ? 'rgba(59,142,255,0.22)' : 'rgba(238,82,98,0.22)',
      }"
    >
      <!-- Team Header -->
      <div
        class="flex flex-wrap items-center justify-between gap-2.5 border-b px-3.5 py-2.5 text-[12.5px]"
        :style="{
          borderColor: 'var(--border)',
          background: team.teamId === '100'
            ? 'linear-gradient(90deg, var(--win-tint) 0%, var(--surface) 60%)'
            : 'linear-gradient(90deg, var(--loss-tint) 0%, var(--surface) 60%)',
        }"
      >
        <div class="flex items-center gap-2">
          <span
            class="rounded-full px-2.5 py-0.5 text-[11.5px] font-bold"
            :style="team.teamId === '100'
              ? { background: 'var(--win-strip)', color: 'var(--win-bright)' }
              : { background: 'var(--loss-strip)', color: 'var(--loss-bright)' }"
          >
            {{ team.side }} · {{ team.win ? '胜利' : '失败' }}
          </span>
          <span class="tnum font-mono font-semibold" style="color: var(--text);">
            {{ team.totalKills }} / {{ team.totalDeaths }} / {{ team.totalAssists }}
          </span>
          <span v-if="team.teamElo" class="text-[11.5px]" style="color: var(--text-3);">
            队均分 {{ team.teamElo }}
          </span>
        </div>

        <div class="tnum flex flex-wrap items-center gap-3 font-mono text-[12px]" style="color: var(--text-2);">
          <span class="inline-flex items-center gap-1">
            <Coins class="h-3.5 w-3.5" style="color: var(--gold);" />
            <b style="color: var(--gold);">{{ formatGold(team.totalGoldEarned) }}</b>
          </span>
          <span>推塔 <b style="color: var(--text);">{{ team.totalTurretsKilled }}</b></span>
          <span>小龙 <b style="color: var(--text);">{{ team.totalDragonKills }}</b></span>
          <span>大龙 <b style="color: var(--text);">{{ team.totalBaronKills }}</b></span>

          <span
            v-if="team.bans?.length"
            class="inline-flex items-center gap-1 border-l pl-2.5 text-[10.5px]"
            style="border-color: var(--border); color: var(--text-3);"
          >
            <span>BAN</span>
            <span
              v-for="b in team.bans"
              :key="b.name"
              :title="`禁用：${b.name}`"
              class="ban-strike relative h-5 w-5 overflow-hidden rounded-[4px] border"
              style="border-color: rgba(238,82,98,0.38);"
            >
              <img
                v-if="b.icon"
                :src="b.icon"
                :alt="b.name"
                loading="lazy"
                referrerpolicy="no-referrer"
                class="block h-full w-full object-cover grayscale-[55%] brightness-75"
              />
            </span>
          </span>
        </div>
      </div>

      <!-- 10-Player Table -->
      <div class="overflow-x-auto">
        <table class="w-full min-w-[740px] border-collapse text-[13px]">
          <thead>
            <tr style="background: var(--table-head-bg); color: var(--text-3);">
              <th class="border-b py-2 pl-3 pr-2 text-left text-[11px] font-semibold whitespace-nowrap" style="border-color: var(--border);">
                英雄 / 符文
              </th>
              <th class="border-b px-2 py-2 text-left text-[11px] font-semibold whitespace-nowrap" style="border-color: var(--border);">
                召唤师
              </th>
              <th class="border-b px-2 py-2 text-center text-[11px] font-semibold whitespace-nowrap" style="border-color: var(--border);">
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text)]"
                  :style="sortKey === 'kda' ? { color: 'var(--win-bright)' } : {}"
                  @click="toggleSort('kda')"
                >
                  KDA / 参团 <ArrowUpDown class="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th class="border-b px-2 py-2 text-left text-[11px] font-semibold whitespace-nowrap" style="border-color: var(--border);">
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text)]"
                  :style="sortKey === 'metric' ? { color: 'var(--win-bright)' } : {}"
                  @click="toggleSort('metric')"
                >
                  {{ metricMode === 'damage' ? '对英雄伤害' : '承受伤害' }} <ArrowUpDown class="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th class="border-b px-2 py-2 text-right text-[11px] font-semibold whitespace-nowrap" style="border-color: var(--border);">
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text)]"
                  :style="sortKey === 'gold' ? { color: 'var(--win-bright)' } : {}"
                  @click="toggleSort('gold')"
                >
                  经济 <ArrowUpDown class="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th class="border-b px-2 py-2 text-right text-[11px] font-semibold whitespace-nowrap" style="border-color: var(--border);">
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--text)]"
                  :style="sortKey === 'score' ? { color: 'var(--win-bright)' } : {}"
                  @click="toggleSort('score')"
                >
                  评分 <ArrowUpDown class="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th class="border-b py-2 pl-2 pr-3 text-left text-[11px] font-semibold whitespace-nowrap" style="border-color: var(--border);">
                出装
              </th>
            </tr>
          </thead>

          <tbody>
            <tr
              v-for="p in teamPlayers(team.teamId)"
              :key="`${team.teamId}-${p.name}`"
              class="border-b last:border-b-0 transition-colors hover:bg-[var(--surface-hover)]"
              :style="[
                { borderColor: 'var(--border)' },
                p.name === selfName
                  ? { background: 'linear-gradient(90deg, var(--win-strip) 0%, var(--win-tint) 65%, transparent 100%)' }
                  : {},
              ]"
            >
              <!-- Col 1: Role + Champion Portrait + Spells + Circular Runes -->
              <td
                class="py-2 pl-3 pr-2 align-middle"
                :style="p.name === selfName ? { boxShadow: 'inset 3px 0 0 var(--win)' } : {}"
              >
                <div class="flex items-center gap-1.5">
                  <span
                    class="grid h-5 w-5 shrink-0 place-items-center rounded text-[10.5px] font-semibold"
                    style="background: var(--surface-2); color: var(--text-3);"
                  >
                    {{ ROLE_SHORT[p.position] || '—' }}
                  </span>

                  <div class="relative h-[38px] w-[38px] shrink-0">
                    <img
                      :src="p.championIcon"
                      :alt="p.champion"
                      :title="`${p.champion}${p.skinName ? ` (${p.skinName})` : ''}`"
                      loading="lazy"
                      referrerpolicy="no-referrer"
                      class="block h-full w-full rounded-lg border object-cover"
                      style="background: var(--surface-2); border-color: var(--border-strong);"
                    />
                    <span
                      class="tnum absolute -bottom-0.5 -right-0.5 grid h-4 min-w-[17px] place-items-center rounded border px-0.5 font-mono text-[9.5px] font-bold text-[#f3f6fc]"
                      style="background: #101521; border-color: rgba(255,255,255,0.22);"
                    >
                      {{ p.level }}
                    </span>
                  </div>

                  <div class="flex items-center gap-0.5">
                    <div class="flex flex-col gap-0.5">
                      <img
                        v-for="(sp, si) in (p.spells || []).slice(0, 2)"
                        :key="si"
                        :src="sp.icon"
                        :alt="sp.name"
                        :title="sp.name"
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        class="block h-[17px] w-[17px] rounded-[4px] border"
                        style="background: var(--surface-2); border-color: var(--border);"
                      />
                    </div>
                    <div class="flex flex-col items-center gap-0.5">
                      <img
                        v-if="p.runes?.[0]?.icon"
                        :src="p.runes[0].icon"
                        :alt="p.runes[0].name"
                        :title="`基石符文：${p.runes[0].name}`"
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        class="block h-[17px] w-[17px] rounded-full border"
                        style="background: #101521; border-color: var(--border);"
                      />
                      <img
                        v-if="p.runes?.[4]?.icon"
                        :src="p.runes[4].icon"
                        :alt="p.runes[4].name"
                        :title="p.runes[4].name"
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        class="block h-[15px] w-[15px] rounded-full opacity-85"
                        style="background: #101521;"
                      />
                    </div>
                  </div>
                </div>
              </td>

              <!-- Col 2: Summoner + Rank + MVP/SVP -->
              <td class="px-2 py-2 align-middle">
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    class="max-w-[132px] cursor-pointer truncate bg-transparent p-0 text-left text-[13px] font-semibold hover:underline"
                    :style="{ color: p.name === selfName ? 'var(--win-bright)' : 'var(--text)' }"
                    @click="emit('select-player', { riotId: p.name, region })"
                  >
                    {{ p.name }}
                  </button>
                  <span
                    v-if="p.award === 'MVP'"
                    class="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#161107]"
                    style="background: linear-gradient(135deg, #f3c86c, #d4962b);"
                  >
                    <Trophy class="h-2.5 w-2.5" /> MVP
                  </span>
                  <span
                    v-else-if="p.award === 'SVP'"
                    class="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                    style="background: var(--surface-3); border-color: var(--border-strong); color: var(--text);"
                  >
                    SVP
                  </span>
                </div>
                <div class="mt-0.5 text-[11.5px]" style="color: var(--text-3);">
                  {{ p.rank || p.position }}
                </div>
              </td>

              <!-- Col 3: KDA / KP -->
              <td class="tnum px-2 py-2 text-center align-middle whitespace-nowrap">
                <div class="font-mono text-[13px] font-semibold" style="color: var(--text);">
                  <span>{{ p.kills }}</span>
                  <span class="mx-0.5 font-normal" style="color: var(--text-3);">/</span>
                  <span :style="p.deaths >= 7 ? { color: 'var(--loss-bright)' } : {}">{{ p.deaths }}</span>
                  <span class="mx-0.5 font-normal" style="color: var(--text-3);">/</span>
                  <span>{{ p.assists }}</span>
                </div>
                <div class="mt-0.5 font-mono text-[11px]" style="color: var(--text-3);">
                  {{ p.killParticipationPct !== null ? `参团 ${p.killParticipationPct}%` : `KDA ${p.kda}` }}
                </div>
              </td>

              <!-- Col 4: Unified Damage / Taken Bar -->
              <td class="tnum min-w-[114px] px-2 py-2 align-middle">
                <div class="mb-1 flex items-baseline justify-between gap-2 font-mono text-[12px] font-semibold">
                  <span style="color: var(--text);">
                    {{ formatNum(metricMode === 'damage' ? p.damage : p.taken) }}
                  </span>
                  <span class="text-[11px] font-medium" style="color: var(--text-3);">
                    {{ metricMode === 'damage' ? p.damageSharePct : p.takenSharePct }}%
                  </span>
                </div>
                <div class="h-[5px] overflow-hidden rounded-full" style="background: var(--surface-2);">
                  <div
                    class="h-full rounded-full transition-all duration-200"
                    :style="{
                      width: `${Math.max(2, Math.round(((metricMode === 'damage' ? p.damage : p.taken) / (metricMode === 'damage' ? maxDamage : maxTaken)) * 100))}%`,
                      background: metricMode === 'damage'
                        ? 'linear-gradient(90deg, #dc4355, #f57a6c)'
                        : 'linear-gradient(90deg, #2d7be5, #69b2ff)',
                    }"
                  />
                </div>
                <div class="mt-0.5 flex justify-between font-mono text-[10.5px]" style="color: var(--text-3);">
                  <span>{{ metricMode === 'damage' ? `承伤 ${formatGold(p.taken)}` : `输出 ${formatGold(p.damage)}` }}</span>
                  <span>{{ metricMode === 'damage' ? p.takenSharePct : p.damageSharePct }}%</span>
                </div>
              </td>

              <!-- Col 5: Gold -->
              <td class="tnum px-2 py-2 text-right align-middle whitespace-nowrap">
                <div class="font-mono text-[12.5px] font-semibold" style="color: var(--gold);">
                  {{ formatGold(p.gold) }}
                </div>
                <div class="mt-0.5 font-mono text-[11px]" style="color: var(--text-3);">
                  {{ p.goldSharePct }}%
                </div>
              </td>

              <!-- Col 6: Score Pill -->
              <td class="tnum px-2 py-2 text-right align-middle">
                <span
                  class="inline-flex min-w-[44px] items-center justify-center rounded-[5px] px-2 py-0.5 font-mono text-[12.5px] font-bold"
                  :style="pillStyle(p.score, p.award)"
                >
                  {{ p.score !== null ? p.score.toFixed(1) : '—' }}
                </span>
              </td>

              <!-- Col 7: Items (6 rounded + 1 circular trinket) -->
              <td class="py-2 pl-2 pr-3 align-middle">
                <div class="flex items-center gap-[3px]">
                  <div
                    v-for="s in p.slots || []"
                    :key="s.slot"
                    :title="s.name || '空槽位'"
                    class="h-[26px] w-[26px] shrink-0 overflow-hidden border"
                    :class="s.slot === 7 ? 'ml-1 rounded-full' : 'rounded-[5px]'"
                    :style="{
                      background: 'var(--surface-2)',
                      borderColor: s.slot === 7
                        ? 'rgba(234,185,92,0.4)'
                        : s.id > 0 && s.icon
                          ? 'var(--border-strong)'
                          : 'var(--border)',
                    }"
                  >
                    <img
                      v-if="s.id > 0 && s.icon"
                      :src="s.icon"
                      :alt="s.name"
                      loading="lazy"
                      referrerpolicy="no-referrer"
                      class="block h-full w-full object-cover"
                      @error="e => { if (s.iconFallback && e.target.src !== s.iconFallback) e.target.src = s.iconFallback; }"
                    />
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="mt-2.5 flex flex-wrap justify-between gap-2 text-[11.5px]" style="color: var(--text-3);">
      <span>{{ meta.cached ? '本地缓存快照' : '实时拉取' }} · 点击表头列可排序</span>
      <span>点击任意召唤师 ID 可直接切换查询</span>
    </div>
  </div>
</template>
