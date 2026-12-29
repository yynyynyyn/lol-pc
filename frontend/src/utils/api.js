export const RECENT_KEY = 'rift_observatory_recent_v1';
export const THEME_KEY = 'rift_observatory_theme_v1';

export const ROLE_SHORT = {
  上单: '上',
  打野: '野',
  中单: '中',
  下路: '下',
  辅助: '辅',
};

export const FALLBACK_REGIONS = [
  { name: '联盟一区' },
  { name: '联盟二区' },
  { name: '联盟三区' },
  { name: '联盟四区' },
  { name: '联盟五区' },
  { name: '艾欧尼亚' },
  { name: '黑色玫瑰' },
  { name: '峡谷之巅' },
];

export function normalizeId(raw) {
  return String(raw || '').trim().replace(/\s*[＃#]\s*/g, '#');
}

export function formatNum(n) {
  return Number(n || 0).toLocaleString('zh-CN');
}

export function formatGold(n) {
  const v = Number(n || 0);
  return v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v);
}

export function formatRelativeTime(startStr, nowMs = Date.now()) {
  const raw = String(startStr || '').trim();
  const m = raw.match(/^(?:(\d{4})-)?(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return raw || '—';

  const now = new Date(nowMs);
  let year = m[1] ? Number(m[1]) : now.getFullYear();
  const [, , mo, d, hh, mm, ss = '00'] = m;

  let ts = Date.parse(`${year}-${mo}-${d}T${hh}:${mm}:${ss}+08:00`);
  if (!m[1] && Number.isFinite(ts) && ts - nowMs > 24 * 3600 * 1000) {
    year -= 1;
    ts = Date.parse(`${year}-${mo}-${d}T${hh}:${mm}:${ss}+08:00`);
  }
  if (!Number.isFinite(ts)) return raw;

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}天前`;
  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth}个月前`;
  return `${year}-${mo}-${d}`;
}

export function scoreTone(score, award) {
  if (award === 'MVP' || (Number.isFinite(score) && score >= 9.5)) return 'elite';
  if (Number.isFinite(score) && score >= 8.0) return 'good';
  if (Number.isFinite(score) && score < 6.0) return 'low';
  return 'mid';
}

export function rankTierInfo(rankStr) {
  const r = String(rankStr || '');
  if (r.includes('王者')) return { key: 'challenger', label: r, color: '#eab95c' };
  if (r.includes('宗师')) return { key: 'grandmaster', label: r, color: '#f05262' };
  if (r.includes('大师')) return { key: 'master', label: r, color: '#c084fc' };
  if (r.includes('钻石')) return { key: 'diamond', label: r, color: '#60a5fa' };
  if (r.includes('翡翠')) return { key: 'emerald', label: r, color: '#34d399' };
  if (r.includes('铂金') || r.includes('华贵铂金')) return { key: 'platinum', label: r, color: '#38bdf8' };
  if (r.includes('黄金')) return { key: 'gold', label: r, color: '#eab95c' };
  if (r.includes('白银')) return { key: 'silver', label: r, color: '#94a3b8' };
  if (r.includes('青铜')) return { key: 'bronze', label: r, color: '#c2815c' };
  if (r.includes('黑铁')) return { key: 'iron', label: r, color: '#78716c' };
  return { key: 'unranked', label: r || '段位未公开', color: '#8592a8' };
}

export function getRankEmblemUrl(rankStr) {
  const { key } = rankTierInfo(rankStr);
  return `/ranks/${key}.png`;
}

export function singleMatchPerfTag(m) {
  if (m.possibleRemake || !Number.isFinite(m.listScore)) return null;
  if (m.win && m.listScore >= 8.0) return { label: '硬C取胜', cls: 'carry' };
  if (m.win && m.listScore < 8.0) return { label: '团队胜利', cls: 'neutral' };
  if (!m.win && m.listScore >= 8.0) return { label: '尽力局', cls: 'hero' };
  if (!m.win && m.listScore < 6.0) return { label: '低迷局', cls: 'low' };
  return null;
}

export function getRecents() {
  try {
    const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(arr) ? arr.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function persistRecents(list) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* ignore */
  }
}

export async function fetchRegionsAndHealth() {
  const [regRes, healthRes] = await Promise.all([
    fetch('/api/regions').then(r => r.json()),
    fetch('/api/health').then(r => r.json()),
  ]);
  return {
    regions: regRes.ok && Array.isArray(regRes.regions) ? regRes.regions : FALLBACK_REGIONS,
    online: Boolean(healthRes.ok),
  };
}

export async function fetchPlayerData({ riotId, region, count = 20, refresh = false }) {
  const qs = new URLSearchParams({
    id: riotId,
    region,
    count: String(count),
    ...(refresh ? { refresh: '1' } : {}),
  });
  const resp = await fetch(`/api/player?${qs}`);
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    const err = new Error(data.error || `请求失败 (${resp.status})`);
    err.code = data.code;
    throw err;
  }
  return data;
}

export async function fetchMatchDetailData({ gameId, openId, areaId }) {
  const qs = new URLSearchParams({
    gameId,
    openId: openId || '',
    areaId: String(areaId),
  });
  const resp = await fetch(`/api/match?${qs}`);
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || `加载失败 (${resp.status})`);
  }
  return data;
}

export async function fetchCompanionsData({ riotId, region, scan = 10 }) {
  const qs = new URLSearchParams({ id: riotId, region, scan: String(scan) });
  const resp = await fetch(`/api/companions?${qs}`);
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || '扫描失败');
  }
  return data;
}

export async function fetchPlayerDna({ riotId, region, scan = 20, rankedOnly = true }) {
  const qs = new URLSearchParams({
    id: riotId,
    region,
    scan: String(scan),
    rankedOnly: rankedOnly ? '1' : '0',
  });
  const resp = await fetch(`/api/dna?${qs}`);
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Player DNA 计算失败');
  }
  return data.dna;
}

export async function fetchPlayerRoast({ riotId, region, count = 20, style = 'tieba', seed = 0 }) {
  const qs = new URLSearchParams({
    id: riotId,
    region,
    count: String(count),
    style,
    seed: String(seed),
  });
  const resp = await fetch(`/api/roast?${qs}`);
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || '评价生成失败');
  }
  return data.roast;
}
