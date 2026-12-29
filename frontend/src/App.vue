<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { AlertCircle, X } from 'lucide-vue-next';
import {
  FALLBACK_REGIONS,
  THEME_KEY,
  fetchCompanionsData,
  fetchMatchDetailData,
  fetchPlayerData,
  fetchPlayerDna,
  fetchRegionsAndHealth,
  getRecents,
  normalizeId,
  persistRecents,
} from '@/utils/api.js';

import TopBar from '@/components/TopBar.vue';
import LandingHero from '@/components/LandingHero.vue';
import ProfileBanner from '@/components/ProfileBanner.vue';
import RankCard from '@/components/RankCard.vue';
import ChampionPoolCard from '@/components/ChampionPoolCard.vue';
import RolePrefCard from '@/components/RolePrefCard.vue';
import PlayerDnaOverviewCard from '@/components/PlayerDnaOverviewCard.vue';
import PlayerDnaView from '@/components/PlayerDnaView.vue';
import RecentSummaryCard from '@/components/RecentSummaryCard.vue';
import AiRoastCard from '@/components/AiRoastCard.vue';
import MatchCard from '@/components/MatchCard.vue';
import CompanionsView from '@/components/CompanionsView.vue';
import PosterModal from '@/components/PosterModal.vue';

const theme = ref('dark');
const regions = ref(FALLBACK_REGIONS);
const online = ref(null);
const recents = ref(getRecents());

const viewMode = ref('home'); // 'home' | 'loading' | 'dashboard'
const activeTab = ref('overview'); // 'overview' | 'dna' | 'companions'
const modeFilter = ref('all');
const loading = ref(false);

const lastQuery = ref('');
const lastRegion = ref('联盟一区');

const errorState = ref(null); // { title, message } | null
const current = ref(null); // { riotId, region, count, data }

const expandedIds = reactive(new Set());
const detailMap = reactive(new Map()); // gameId -> { loading, error, data }

const dna = ref(null);
const dnaLoading = ref(false);
const dnaError = ref('');
const dnaRankedOnly = ref(true);
let dnaScanSeq = 0;

const companions = ref(null);
const compLoading = ref(false);
const compError = ref('');
let compScanSeq = 0;

const posterOpen = ref(false);

// Theme
function initTheme() {
  let saved = 'dark';
  try { saved = localStorage.getItem(THEME_KEY) || 'dark'; } catch { /* ignore */ }
  theme.value = saved === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme.value;
}

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme.value;
  try { localStorage.setItem(THEME_KEY, theme.value); } catch { /* ignore */ }
}

// URL sync
function syncUrl(riotId, region, replace = false) {
  const url = new URL(location.href);
  if (riotId) {
    url.searchParams.set('id', riotId);
    url.searchParams.set('region', region);
  } else {
    url.searchParams.delete('id');
    url.searchParams.delete('region');
  }
  history[replace ? 'replaceState' : 'pushState']({ riotId, region }, '', url);
}

// Recents
function saveRecent(riotId, region) {
  const next = recents.value.filter(x => !(x.riotId === riotId && x.region === region));
  next.unshift({ riotId, region });
  recents.value = next.slice(0, 8);
  persistRecents(recents.value);
}

function removeRecent(item) {
  recents.value = recents.value.filter(x => !(x.riotId === item.riotId && x.region === item.region));
  persistRecents(recents.value);
}

// Derived data
const player = computed(() => current.value?.data?.player || null);
const meta = computed(() => current.value?.data?.meta || {});
const summary = computed(() => current.value?.data?.summary || null);
const matches = computed(() => current.value?.data?.matches || []);

const activeStats = computed(() => summary.value?.excludingPossibleRemakes || summary.value?.all || { wins: 0, losses: 0 });
const fallbackHeroIcon = computed(() => summary.value?.champions?.[0]?.championIcon || matches.value[0]?.championIcon || '');

const modeTabs = computed(() => {
  const counts = new Map([['all', matches.value.length]]);
  for (const m of matches.value) counts.set(m.mode, (counts.get(m.mode) || 0) + 1);
  return [...counts.entries()].map(([id, count]) => ({
    id,
    label: id === 'all' ? `全部 ${count}` : `${id} ${count}`,
  }));
});

const visibleMatches = computed(() => (
  modeFilter.value === 'all'
    ? matches.value
    : matches.value.filter(m => m.mode === modeFilter.value)
));

const canLoadMore = computed(() => {
  if (!current.value) return false;
  return current.value.count < 50 && matches.value.length >= current.value.count;
});

// Actions
async function searchPlayer({ riotId: rawId, region, count = 20, refresh = false, pushHistory = true }) {
  const riotId = normalizeId(rawId);
  if (!/^[^#\r\n]{1,36}#[a-zA-Z0-9]{3,8}$/.test(riotId)) {
    errorState.value = { title: 'ID 格式不对', message: '请输入完整的「昵称#编号」，例如：最近喜欢叉烧酥#65853' };
    return;
  }
  if (loading.value) return;

  loading.value = true;
  errorState.value = null;
  lastQuery.value = riotId;
  lastRegion.value = region;

  const isSamePlayer = current.value?.riotId === riotId && current.value?.region === region;
  if (!isSamePlayer) {
    expandedIds.clear();
    modeFilter.value = 'all';
    activeTab.value = 'overview';
    viewMode.value = 'loading';
  }

  try {
    const data = await fetchPlayerData({ riotId, region, count, refresh });
    current.value = { riotId: data.player.riotId, region: data.player.region, count, data };
    if (!isSamePlayer || refresh) {
      companions.value = null;
      dna.value = null;
      dnaRankedOnly.value = true;
    }
    saveRecent(data.player.riotId, data.player.region);
    if (pushHistory) syncUrl(data.player.riotId, data.player.region);
    document.title = `${data.player.riotId} (${data.player.region}) · 峡谷战绩`;
    viewMode.value = 'dashboard';
    if (!isSamePlayer || refresh) {
      loadPlayerDna({ rankedOnly: true, scan: 20 });
    }
  } catch (err) {
    viewMode.value = current.value ? 'dashboard' : 'home';
    errorState.value = {
      title: err.code === 'PRIVATE' ? '该玩家已隐藏战绩' : '查询失败',
      message: err.message || '请稍后再试',
    };
  } finally {
    loading.value = false;
  }
}

async function loadPlayerDna({ rankedOnly = dnaRankedOnly.value, scan = 20 } = {}) {
  if (!current.value) return;
  const seq = ++dnaScanSeq;
  dnaRankedOnly.value = rankedOnly;
  dnaLoading.value = true;
  dnaError.value = '';
  try {
    const data = await fetchPlayerDna({
      riotId: current.value.riotId,
      region: current.value.region,
      scan,
      rankedOnly,
    });
    if (seq !== dnaScanSeq) return;
    dna.value = data;
  } catch (err) {
    if (seq !== dnaScanSeq) return;
    dnaError.value = err.message || 'Player DNA 计算失败';
  } finally {
    if (seq === dnaScanSeq) dnaLoading.value = false;
  }
}

function openDnaTab() {
  activeTab.value = 'dna';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

watch(activeTab, tab => {
  if (tab === 'companions' && current.value && !companions.value && !compLoading.value) {
    scanCompanions(10);
  } else if (tab === 'dna' && current.value && !dna.value && !dnaLoading.value) {
    loadPlayerDna({ rankedOnly: dnaRankedOnly.value, scan: 20 });
  }
});

watch(posterOpen, open => {
  if (open && current.value && !companions.value && !compLoading.value) {
    scanCompanions(10);
  }
});

async function scanCompanions(scan = 10) {
  if (!current.value) return;
  const seq = ++compScanSeq;
  compLoading.value = true;
  compError.value = '';
  try {
    const data = await fetchCompanionsData({
      riotId: current.value.riotId,
      region: current.value.region,
      scan,
    });
    if (seq !== compScanSeq) return;
    companions.value = data;
  } catch (err) {
    if (seq !== compScanSeq) return;
    compError.value = err.message || '扫描失败';
  } finally {
    if (seq === compScanSeq) compLoading.value = false;
  }
}

async function loadMatchDetail(match) {
  const existing = detailMap.get(match.gameId);
  if (existing?.data) return;
  detailMap.set(match.gameId, { loading: true, error: '', data: null });
  try {
    const data = await fetchMatchDetailData({
      gameId: match.gameId,
      openId: player.value?.openId || '',
      areaId: player.value?.areaId,
    });
    detailMap.set(match.gameId, { loading: false, error: '', data });
  } catch (err) {
    detailMap.set(match.gameId, { loading: false, error: err.message || '加载失败', data: null });
  }
}

function toggleMatch(match) {
  if (expandedIds.has(match.gameId)) {
    expandedIds.delete(match.gameId);
  } else {
    expandedIds.add(match.gameId);
    loadMatchDetail(match);
  }
}

function onSelectPlayer({ riotId, region }) {
  searchPlayer({ riotId, region, count: 20 });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goHome() {
  current.value = null;
  expandedIds.clear();
  errorState.value = null;
  syncUrl(null, null);
  document.title = '峡谷战绩 · 国服 LOL 电竞数据台';
  viewMode.value = 'home';
}

function handlePopState() {
  const url = new URL(location.href);
  const id = url.searchParams.get('id');
  const reg = url.searchParams.get('region') || '联盟一区';
  if (id) searchPlayer({ riotId: id, region: reg, count: 20, pushHistory: false });
  else {
    current.value = null;
    viewMode.value = 'home';
  }
}

onMounted(async () => {
  initTheme();
  window.addEventListener('popstate', handlePopState);
  try {
    const info = await fetchRegionsAndHealth();
    regions.value = info.regions;
    online.value = info.online;
  } catch {
    online.value = false;
  }

  const url = new URL(location.href);
  const id = url.searchParams.get('id');
  const reg = url.searchParams.get('region') || '联盟一区';
  if (id) searchPlayer({ riotId: id, region: reg, count: 20, pushHistory: false });
});

onBeforeUnmount(() => {
  window.removeEventListener('popstate', handlePopState);
});
</script>

<template>
  <div class="ambient-bg" aria-hidden="true" />

  <TopBar
    :regions="regions"
    :show-search="viewMode !== 'home'"
    :initial-query="lastQuery"
    :initial-region="lastRegion"
    :online="online"
    :theme="theme"
    @go-home="goHome"
    @search="searchPlayer"
    @toggle-theme="toggleTheme"
  />

  <main class="mx-auto max-w-[1260px] px-4 pb-18 pt-5 sm:px-6">
    <!-- Error Notice -->
    <div
      v-if="errorState"
      role="alert"
      class="mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[13.5px]"
      style="background: var(--loss-tint); border-color: rgba(238,82,98,0.3);"
    >
      <div class="flex items-center gap-2.5">
        <AlertCircle class="h-4.5 w-4.5 shrink-0" style="color: var(--loss-bright);" />
        <strong style="color: var(--loss-bright);">{{ errorState.title }}</strong>
        <span style="color: var(--text);">{{ errorState.message }}</span>
      </div>
      <button
        type="button"
        aria-label="关闭"
        class="grid h-7 w-7 cursor-pointer place-items-center rounded-lg hover:bg-[var(--surface-hover)]"
        style="color: var(--text-2);"
        @click="errorState = null"
      >
        <X class="h-4 w-4" />
      </button>
    </div>

    <!-- Landing Page -->
    <LandingHero
      v-if="viewMode === 'home'"
      :regions="regions"
      :recents="recents"
      :loading="loading"
      :initial-query="lastQuery"
      :initial-region="lastRegion"
      @search="searchPlayer"
      @remove-recent="removeRecent"
    />

    <!-- Loading Skeleton -->
    <section v-else-if="viewMode === 'loading'" class="flex flex-col gap-4" aria-live="polite">
      <div class="skel h-[118px]" />
      <div class="grid grid-cols-1 gap-4.5 lg:grid-cols-[276px_1fr]">
        <div class="skel h-[460px]" />
        <div class="flex flex-col gap-3">
          <div class="skel h-[220px]" />
          <div class="skel h-[84px]" />
          <div class="skel h-[84px]" />
          <div class="skel h-[84px]" />
        </div>
      </div>
    </section>

    <!-- Player Dashboard -->
    <section v-else-if="viewMode === 'dashboard' && player">
      <ProfileBanner
        :player="player"
        :meta="meta"
        :match-count="matches.length"
        :fallback-icon="fallbackHeroIcon"
        :active-tab="activeTab"
        :loading="loading"
        @update:active-tab="activeTab = $event"
        @refresh="searchPlayer({ riotId: current.riotId, region: current.region, count: current.count, refresh: true, pushHistory: false })"
        @share="posterOpen = true"
      />

      <!-- Tab 1: Overview -->
      <div v-if="activeTab === 'overview'" class="grid grid-cols-1 items-start gap-4.5 lg:grid-cols-[276px_minmax(0,1fr)]">
        <!-- Left Sidebar -->
        <aside class="flex flex-col gap-3.5">
          <RankCard
            :rank="player.rank"
            :lp="player.lp"
            :ranked-wins="player.rankedWins"
            :flex-rank="player.flexRank"
            :flex-lp="player.flexLp"
            :flex-wins="player.flexWins"
          />
          <ChampionPoolCard :champions="summary?.champions || []" />
          <RolePrefCard :matches="matches" />
        </aside>

        <!-- Right Main Feed -->
        <div class="min-w-0">
          <!-- Mode Filter Tabs -->
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2.5">
            <div
              class="inline-flex flex-wrap gap-1 rounded-lg border p-0.5"
              style="background: var(--surface); border-color: var(--border);"
              role="tablist"
            >
              <button
                v-for="tab in modeTabs"
                :key="tab.id"
                type="button"
                class="cursor-pointer rounded-md px-3 py-1 text-[13px] transition"
                :class="modeFilter === tab.id ? 'font-semibold text-white' : 'font-medium'"
                :style="modeFilter === tab.id
                  ? { background: theme === 'light' ? '#1c2230' : 'var(--accent)' }
                  : { color: 'var(--text-2)' }"
                @click="modeFilter = tab.id"
              >
                {{ tab.label }}
              </button>
            </div>
            <span class="tnum font-mono text-[12px]" style="color: var(--text-3);">{{ visibleMatches.length }} 场</span>
          </div>

          <!-- On-Demand 3-Button AI Prompt Strip (like SouLianMeng) -->
          <AiRoastCard
            v-if="matches.length"
            :riot-id="current.riotId"
            :region="current.region"
            :count="current.count"
          />

          <!-- Flagship Compact Player DNA Card (6-Axis Radar + Composite OVR + Badges) -->
          <PlayerDnaOverviewCard
            v-if="matches.length"
            :dna="dna"
            :loading="dnaLoading"
            :error="dnaError"
            :theme="theme"
            @open-dna="openDnaTab"
            @switch-all-modes="loadPlayerDna({ rankedOnly: false, scan: 20 })"
            @retry="loadPlayerDna({ rankedOnly: dnaRankedOnly, scan: 20 })"
          />

          <!-- Unified Recent Matches Summary + ECharts Trend Line -->
          <RecentSummaryCard
            v-if="summary"
            :summary="summary"
            :matches="matches"
            :theme="theme"
          />

          <!-- Private Notice -->
          <div
            v-if="player.privacy === 'PRIVATE'"
            class="mb-2.5 rounded-xl border px-4 py-3 text-[13px]"
            style="background: var(--loss-tint); border-color: rgba(238,82,98,0.25); color: var(--text);"
          >
            {{ visibleMatches.length ? '该玩家已隐藏生涯战绩，以下为当前可读取的部分记录。' : '该玩家已隐藏生涯战绩，暂无公开历史对局。' }}
          </div>

          <!-- Match List -->
          <div v-if="visibleMatches.length" class="flex flex-col gap-2">
            <MatchCard
              v-for="m in visibleMatches"
              :key="m.gameId"
              :match="m"
              :expanded="expandedIds.has(m.gameId)"
              :detail-state="detailMap.get(m.gameId)"
              :self-name="player.riotId"
              :region="player.region"
              @toggle="toggleMatch(m)"
              @retry="loadMatchDetail(m)"
              @select-player="onSelectPlayer"
            />
          </div>

          <div
            v-else-if="player.privacy !== 'PRIVATE'"
            class="panel-card py-10 text-center text-[13.5px]"
            style="color: var(--text-3);"
          >
            暂无符合条件的对局
          </div>

          <!-- Load More Footer -->
          <div class="mt-3.5 text-center">
            <button
              type="button"
              :disabled="!canLoadMore || loading"
              class="w-full cursor-pointer rounded-xl border px-4 py-2.5 text-[13.5px] font-semibold transition hover:bg-[var(--surface-2)] disabled:cursor-default disabled:opacity-50"
              style="background: var(--surface); border-color: var(--border); color: var(--text);"
              @click="searchPlayer({ riotId: current.riotId, region: current.region, count: Math.min(50, current.count + 10), pushHistory: false })"
            >
              {{
                canLoadMore
                  ? `加载更多对局（${matches.length} → ${Math.min(50, current.count + 10)} 场）`
                  : current.count >= 50
                    ? '已达单次最大场次（50 场）'
                    : `已加载全部 ${matches.length} 场`
              }}
            </button>
            <p class="mt-2.5 mb-0 text-[12px]" style="color: var(--text-3);">
              点击任意对局展开十人详细战报，点击同局玩家 ID 可直接跳转查询。
            </p>
          </div>
        </div>
      </div>

      <!-- Tab 2: Player DNA (能力) -->
      <PlayerDnaView
        v-else-if="activeTab === 'dna'"
        :dna="dna"
        :loading="dnaLoading"
        :error="dnaError"
        :theme="theme"
        :ranked-only="dnaRankedOnly"
        @toggle-ranked="val => loadPlayerDna({ rankedOnly: val, scan: 20 })"
        @retry="loadPlayerDna({ rankedOnly: dnaRankedOnly, scan: 20 })"
      />

      <!-- Tab 3: Ranked Teammates Red/Black Leaderboard -->
      <CompanionsView
        v-else-if="activeTab === 'companions'"
        :companions="companions"
        :loading="compLoading"
        :error="compError"
        :region="player.region"
        @deep-scan="scanCompanions(20)"
        @select-player="onSelectPlayer"
      />
    </section>
  </main>

  <PosterModal
    :open="posterOpen"
    :player-data="current?.data"
    :companions="companions"
    @close="posterOpen = false"
  />
</template>
