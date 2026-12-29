// Pure Node.js multi-mirror provider for lzyumi-compatible CN LoL endpoints.
// No experimental VM modules and no runtime GitHub downloads required.

import { createHash } from 'node:crypto';
import { resolveRegion, regionNameByAreaId, ICON_URLS } from '../regions.mjs';
import { heroInfo, itemInfo, spellInfo, runeInfo, stripHtml } from '../dictionaries.mjs';
import { buildInsights } from '../insights.mjs';

export const DEFAULT_MIRRORS = [
  { id: '2025lol', base: 'https://a.2025lol.top', sendReferer: false, timeoutMs: 12_000 },
  { id: 'lzyumi-a', base: 'https://a.lzyumi.top', sendReferer: true, timeoutMs: 12_000 },
  { id: 'lzelo-6', base: 'https://6.lzelo.top', sendReferer: true, timeoutMs: 6_000, fallbackOnly: true },
];

const POSITION_MAP = {
  上: '上单',
  野: '打野',
  中: '中单',
  下: '下路',
  辅: '辅助',
  TOP: '上单',
  JUNGLE: '打野',
  MIDDLE: '中单',
  BOTTOM: '下路',
  UTILITY: '辅助',
};

const ROLE_ORDER = ['上单', '打野', '中单', '下路', '辅助'];

const PARTY_RULES = [
  { size: 5, label: '五排', keywords: ['五子登科', '满载SUV'] },
  { size: 4, label: '四排', keywords: ['四大天王', '面包车'] },
  { size: 3, label: '三排', keywords: ['桃园三杰', '三蹦子'] },
  { size: 2, label: '双排', keywords: ['双剑合璧', '自行车'] },
  { size: 1, label: '单排', keywords: ['独闯天涯', '独轮车'] },
];

export function makeSign(nowMs = Date.now()) {
  const d = new Date(nowMs - 5000);
  const pad = n => (n < 10 ? '0' + n : String(n));
  const M = String(d.getMonth() + 1);
  const D = String(d.getDate());
  const h = String(d.getHours());
  const m = String(d.getMinutes());
  const s = String(d.getSeconds());
  const raw = `dd${pad(+M)}o${pad(+D)}u${pad(+h)}d${pad(+m)}o${pad(+s)}dd`;
  const lzyumiSign = createHash('md5').update(raw).digest('hex');
  const signStr = `${M}${D}${h}${m}${s}${M.length * 3}${D.length * 3}${h.length * 3}${m.length * 3}${s.length * 3}`;
  return { lzyumiSign, signStr };
}

function detectParty(titleText) {
  for (const rule of PARTY_RULES) {
    if (rule.keywords.some(kw => titleText.includes(kw))) {
      return { size: rule.size, label: rule.label };
    }
  }
  return { size: null, label: null };
}

function normalizeMode(rawMode) {
  const m = String(rawMode || '').trim();
  if (m === '单双') return '单双排';
  if (m === '灵活') return '灵活排位';
  if (m === '极地' || m === '乱斗') return '大乱斗';
  if (m === '匹配') return '匹配赛';
  return m || '未知模式';
}

export function parseListMatch(raw) {
  const titleClean = stripHtml(raw.title);
  const stamp = String(raw.titleTime || '').match(
    /^(?:(\d{4})-)?(\d{2}-\d{2} \d{2}:\d{2}:\d{2})(?:【([^】]+)】)?\s*([胜败负])?/
  );
  const dur = titleClean.match(/用时(?:(\d+)分)?(\d+)秒/);
  const kdaMatch = titleClean.match(/\((\d+)-(\d+)-(\d+)\)/);
  const scoreMatch = String(raw.title || '').match(/<br\s*\/?>\s*([\d.]+)\s*\(/i);
  const rawMode = titleClean.split(/[（(\-\s]/)[0];

  const kills = kdaMatch ? Number(kdaMatch[1]) : 0;
  const deaths = kdaMatch ? Number(kdaMatch[2]) : 0;
  const assists = kdaMatch ? Number(kdaMatch[3]) : 0;
  const durationSeconds = dur ? Number(dur[1] || 0) * 60 + Number(dur[2]) : null;
  const endMethod = stripHtml(raw.wasSurrenderStr);
  const win = Number(raw.isWin) === 1 || stamp?.[4] === '胜';
  const possibleRemake =
    titleClean.includes('重开') ||
    (durationSeconds !== null && durationSeconds < 300 && endMethod === '投票');
  const party = detectParty(titleClean);
  const hero = heroInfo(raw.championId);

  return {
    gameId: String(raw.gameId || ''),
    start: stamp ? (stamp[1] ? `${stamp[1]}-${stamp[2]}` : stamp[2]) : stripHtml(raw.titleTime),
    mode: normalizeMode(rawMode),
    position: POSITION_MAP[stamp?.[3]] || stamp?.[3] || '未知',
    championId: hero.id,
    champion: hero.name,
    championIcon: hero.icon,
    skinName: stripHtml(raw.skinIndexName) || null,
    win,
    kills,
    deaths,
    assists,
    kda: Number(((kills + assists) / Math.max(1, deaths)).toFixed(2)),
    listScore: scoreMatch ? Number(scoreMatch[1]) : null,
    durationSeconds,
    durationText:
      durationSeconds !== null
        ? `${Math.floor(durationSeconds / 60)}分${durationSeconds % 60}秒`
        : null,
    endMethod: endMethod || null,
    possibleRemake,
    partySize: party.size,
    partyLabel: party.label,
    mvp: Boolean(raw.wasMvp && raw.wasMvp !== '0'),
    svp: Boolean(raw.wasSvp && raw.wasSvp !== '0'),
  };
}

export function summarizeMatches(matches) {
  const wins = matches.filter(m => m.win).length;
  const kills = matches.reduce((s, m) => s + m.kills, 0);
  const deaths = matches.reduce((s, m) => s + m.deaths, 0);
  const assists = matches.reduce((s, m) => s + m.assists, 0);
  const scored = matches.filter(m => Number.isFinite(m.listScore));
  const avgScore = scored.length
    ? Number((scored.reduce((s, m) => s + m.listScore, 0) / scored.length).toFixed(2))
    : null;
  return {
    count: matches.length,
    wins,
    losses: matches.length - wins,
    winRatePct: matches.length ? Number(((100 * wins) / matches.length).toFixed(1)) : null,
    kills,
    deaths,
    assists,
    kda: Number(((kills + assists) / Math.max(1, deaths)).toFixed(2)),
    avgListScore: avgScore,
  };
}

export function summarizeChampions(matches, limit = 8) {
  const byChamp = new Map();
  for (const m of matches) {
    if (m.possibleRemake) continue;
    let cur = byChamp.get(m.championId);
    if (!cur) {
      cur = {
        championId: m.championId,
        champion: m.champion,
        championIcon: m.championIcon,
        games: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
      };
      byChamp.set(m.championId, cur);
    }
    cur.games++;
    if (m.win) cur.wins++;
    cur.kills += m.kills;
    cur.deaths += m.deaths;
    cur.assists += m.assists;
  }
  return [...byChamp.values()]
    .map(c => ({
      ...c,
      losses: c.games - c.wins,
      winRatePct: Number(((100 * c.wins) / c.games).toFixed(1)),
      kda: Number(((c.kills + c.assists) / Math.max(1, c.deaths)).toFixed(2)),
    }))
    .sort((a, b) => b.games - a.games || b.winRatePct - a.winRatePct)
    .slice(0, limit);
}

export function parseMatchDetail(detail, meta = {}) {
  const rawPlayers = Array.isArray(detail?.wgBattleDetailInfo) ? detail.wgBattleDetailInfo : [];
  const rawTeams = Array.isArray(detail?.teamDetails) ? detail.teamDetails : [];
  if (!rawPlayers.length || !rawTeams.length) {
    throw Object.assign(new Error('上游返回的对局详情不完整'), { code: 'UPSTREAM_INCOMPLETE' });
  }

  const players = rawPlayers
    .map(p => {
      const e = p.echartsMap || {};
      const [kills = 0, deaths = 0, assists = 0] = String(p.scoreInfo || '0/0/0')
        .split('/')
        .map(n => Number(n) || 0);
      const hero = heroInfo(p.detailChampionId);
      const slots = Array.from({ length: 7 }, (_, i) => {
        const item = itemInfo(p['zhuangbei' + (i + 1)]);
        return { slot: i + 1, ...item };
      });
      const spells = [p.detailRune1, p.detailRune2].map(spellInfo);
      const runes = Array.from({ length: 6 }, (_, i) => runeInfo(p['detailSperk' + (i + 1)]));
      const damage = Number(e.totalDamageDealt ?? 0);
      const taken = Number(e.totalDamageTaken ?? 0);
      const gold = Number(e.goldEarned ?? 0);
      const score = Number.isFinite(Number(e.score))
        ? Number(e.score)
        : Number.isFinite(Number(p.scoreInfoNum))
          ? Number(p.scoreInfoNum)
          : null;

      return {
        team: String(p.teamId),
        side: String(p.teamId) === '100' ? '蓝方' : '红方',
        win: p.win === 'Win',
        position: POSITION_MAP[p.position] || p.position || '未知',
        name: stripHtml(p.nickNameStr),
        rank: stripHtml(p.duanweiInfo) || null,
        areaId: Number(p.translateAreaId) || meta.areaId || null,
        championId: hero.id,
        champion: hero.name,
        championIcon: hero.icon,
        skinName: stripHtml(p.skinIndexName) || null,
        level: Number(p.dengji) || 0,
        kills,
        deaths,
        assists,
        kda: Number(((kills + assists) / Math.max(1, deaths)).toFixed(2)),
        killParticipationPct: Number.isFinite(Number(e.killAssisScore)) ? Number(e.killAssisScore) : null,
        damage,
        taken,
        gold,
        score,
        award: Number(p.wasMvp) === 1 ? 'MVP' : Number(p.wasSvp) === 1 ? 'SVP' : '',
        slots,
        spells,
        runes,
      };
    })
    .sort(
      (a, b) =>
        Number(a.team) - Number(b.team) ||
        (ROLE_ORDER.indexOf(a.position) === -1 ? 99 : ROLE_ORDER.indexOf(a.position)) -
          (ROLE_ORDER.indexOf(b.position) === -1 ? 99 : ROLE_ORDER.indexOf(b.position))
    );

  // Compute team totals and per-player share percentages
  const teams = rawTeams.map(t => {
    const teamId = String(t.teamId);
    const members = players.filter(p => p.team === teamId);
    const totalDamage = members.reduce((s, p) => s + p.damage, 0);
    const totalTaken = members.reduce((s, p) => s + p.taken, 0);
    const totalGold = members.reduce((s, p) => s + p.gold, 0);
    for (const m of members) {
      m.damageSharePct = totalDamage > 0 ? Number(((100 * m.damage) / totalDamage).toFixed(1)) : 0;
      m.takenSharePct = totalTaken > 0 ? Number(((100 * m.taken) / totalTaken).toFixed(1)) : 0;
      m.goldSharePct = totalGold > 0 ? Number(((100 * m.gold) / totalGold).toFixed(1)) : 0;
    }
    return {
      teamId,
      side: teamId === '100' ? '蓝方' : '红方',
      win: t.win === 'Win',
      isSurrender: Number(t.isSurrender) === 1,
      teamElo: Number(t.teamElo) || null,
      totalKills: Number(t.totalKills ?? members.reduce((s, p) => s + p.kills, 0)),
      totalDeaths: Number(t.totalDeaths ?? members.reduce((s, p) => s + p.deaths, 0)),
      totalAssists: Number(t.totalAssists ?? members.reduce((s, p) => s + p.assists, 0)),
      totalGoldEarned: Number(t.totalGoldEarned ?? totalGold),
      totalDamage: totalDamage,
      totalTaken: totalTaken,
      totalTurretsKilled: Number(t.totalTurretsKilled ?? 0),
      totalDragonKills: Number(t.totalDragonKills ?? 0),
      totalBaronKills: Number(t.totalBaronKills ?? 0),
      totalDampenKilled: Number(t.totalDampenKilled ?? 0),
      totalBaseKilled: Number(t.totalBaseKilled ?? 0),
      bans: (Array.isArray(t.banInfoList) ? t.banInfoList : []).map(b => ({
        pickTurn: b.pickTurn,
        ...heroInfo(b.championId),
      })),
    };
  });

  return {
    gameId: meta.gameId || null,
    gameType: detail.gameType || null,
    gameMode: detail.gameMode || null,
    areaId: meta.areaId || null,
    region: meta.areaId ? regionNameByAreaId(meta.areaId) : meta.region || null,
    teams,
    players,
    timeline: null,
    limitations: [
      '该线路仅返回终局统计，不包含逐分钟时间线、补刀数与视野得分。',
      '装备/符文/召唤师技能中文名基于 Data Dragon 16.24.1 本地字典。',
    ],
  };
}

export class LzyumiProvider {
  constructor(mirrors = DEFAULT_MIRRORS) {
    this.name = 'lzyumi';
    this.mirrors = mirrors.map(m => ({ ...m, cooldownUntil: 0, lastError: null, lastLatencyMs: null }));
  }

  status() {
    const now = Date.now();
    return {
      name: this.name,
      enabled: true,
      mirrors: this.mirrors.map(m => ({
        id: m.id,
        base: m.base,
        fallbackOnly: Boolean(m.fallbackOnly),
        coolingDown: now < m.cooldownUntil,
        lastLatencyMs: m.lastLatencyMs,
        lastError: m.lastError,
      })),
    };
  }

  #orderedMirrors() {
    const now = Date.now();
    const active = this.mirrors.filter(m => !m.fallbackOnly && now >= m.cooldownUntil);
    const cooling = this.mirrors.filter(m => !m.fallbackOnly && now < m.cooldownUntil);
    const fallback = this.mirrors.filter(m => m.fallbackOnly && now >= m.cooldownUntil);
    return [...active, ...fallback, ...cooling];
  }

  async #request(path, params) {
    const errors = [];
    for (const mirror of this.#orderedMirrors()) {
      const t0 = Date.now();
      try {
        const qs = new URLSearchParams({ ...params, ...makeSign() });
        const headers = { Accept: 'application/json' };
        if (mirror.sendReferer) headers.Referer = `${mirror.base}/`;

        const res = await fetch(`${mirror.base}${path}?${qs}`, {
          method: 'GET',
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(mirror.timeoutMs),
        });
        mirror.lastLatencyMs = Date.now() - t0;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const text = await res.text();
        let json;
        try {
          json = JSON.parse(text);
        } catch {
          throw new Error('非 JSON 响应');
        }
        if (json?.code !== 1) {
          const msg = stripHtml(json?.msg || json?.message || '');
          // Distinguish hidden/private career from player-not-found (neither should cool down the mirror)
          if (/隐藏|隐私|私密/.test(msg)) {
            throw Object.assign(new Error(msg || '该召唤师已隐藏生涯战绩'), {
              code: 'PRIVATE',
              businessError: true,
            });
          }
          if (/未找到|不存在|查无/.test(msg)) {
            throw Object.assign(new Error(msg || '未查询到该召唤师'), {
              code: 'NOT_FOUND',
              businessError: true,
            });
          }
          throw new Error(`业务码 ${json?.code}: ${msg.slice(0, 80)}`);
        }
        mirror.lastError = null;
        mirror.cooldownUntil = 0;
        return { json, mirror: mirror.id, base: mirror.base, elapsedMs: mirror.lastLatencyMs };
      } catch (err) {
        if (err.businessError) throw err;
        mirror.lastError = err.message;
        mirror.cooldownUntil = Date.now() + 60_000;
        errors.push(`${mirror.id}: ${err.message}`);
      }
    }
    throw Object.assign(new Error(`所有 lzyumi 镜像线路均失败 (${errors.join('; ')})`), {
      code: 'UPSTREAM_ERROR',
    });
  }

  async fetchPlayer({ riotId, region = 'NJ100', count = 20 }) {
    const normalizedId = String(riotId || '')
      .trim()
      .replace(/\s*[＃#]\s*/g, '#');
    if (!/^[^#\r\n]{1,36}#[a-zA-Z0-9]{3,8}$/.test(normalizedId)) {
      throw Object.assign(new Error('请输入完整的国服 ID（格式：昵称#编号）'), {
        code: 'INVALID_PARAM',
      });
    }
    const regionObj = resolveRegion(region);
    if (!regionObj) {
      throw Object.assign(new Error(`不支持的大区：${region}`), { code: 'INVALID_PARAM' });
    }
    const safeCount = Math.min(50, Math.max(10, Number(count) || 20));
    const [game, tag] = normalizedId.split('#');

    const { json, mirror, base, elapsedMs } = await this.#request('/lzyumi/lol/info', {
      nickname: `${game}*~*~*${tag}`,
      allCount: String(safeCount),
      areaId: String(regionObj.areaId),
      areaName: regionObj.name,
      seleMe: '1',
      filter: '1',
      openId: '',
    });

    const info = json.battleInfo;
    const rawList = Array.isArray(json.data) ? json.data : [];
    if (!info) {
      throw Object.assign(new Error('上游未返回召唤师基础资料（可能角色不存在或区服不匹配）'), {
        code: 'NOT_FOUND',
      });
    }

    // Deduplicate by gameId while preserving upstream order
    const seen = new Set();
    const matches = [];
    for (const row of rawList) {
      if (!row?.gameId || seen.has(row.gameId)) continue;
      seen.add(row.gameId);
      matches.push(parseListMatch(row));
    }

    const seasonMap = info.seasonInfoMap || {};
    const season = seasonMap.nowSeason || {};
    const areaId = Number(info.areaId ?? regionObj.areaId);
    const rawPublicInfo = stripHtml(json.publicInfo);
    const privacy = /公开|public/i.test(rawPublicInfo)
      ? 'PUBLIC'
      : /隐藏|私密|private/i.test(rawPublicInfo)
        ? 'PRIVATE'
        : 'UNKNOWN';
    const privacyLabel =
      privacy === 'PUBLIC'
        ? '生涯公开'
        : privacy === 'PRIVATE'
          ? '已隐藏战绩'
          : rawPublicInfo || '隐私状态未知';
    const iconId = Number(info.iconId) || null;
    const numOrNull = v => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
    const flexTierRaw = typeof season.teamTier === 'string' && season.teamTier.trim() && season.teamTier.trim() !== '-' ? season.teamTier.trim() : null;

    return {
      meta: {
        provider: this.name,
        mirror,
        source: base,
        elapsedMs,
        fetchedAt: new Date().toISOString(),
        requestedCount: safeCount,
        returnedCount: matches.length,
      },
      player: {
        riotId: info.nameInfoNew || normalizedId,
        openId: info.openId || null,
        areaId,
        region: regionNameByAreaId(areaId),
        level: Number(info.level) || null,
        iconId,
        profileIcon: iconId ? ICON_URLS.profileIcon(iconId) : null,
        rank: season.tier && season.tier !== '-' ? season.tier : null,
        lp: numOrNull(season.winPoint),
        rankedWins: numOrNull(season.wins),
        rankedLosses: numOrNull(season.losses),
        rankedTotal: numOrNull(season.total),
        rankedRate: season.rate || null,
        flexRank: flexTierRaw,
        flexLp: flexTierRaw ? numOrNull(season.teamWinPoint) : null,
        flexWins: numOrNull(season.teamWins),
        flexLosses: numOrNull(season.teamLosses),
        totalGames: numOrNull(seasonMap.totalGames),
        totalRate: seasonMap.totalRate || null,
        maxTier: seasonMap.maxTier || null,
        privacy,
        privacyLabel,
        rawPublicInfo: rawPublicInfo || null,
        onlineInfo: stripHtml(json.onlineInfo) || null,
      },
      summary: {
        all: summarizeMatches(matches),
        excludingPossibleRemakes: summarizeMatches(matches.filter(m => !m.possibleRemake)),
        champions: summarizeChampions(matches),
        insights: {
          all: buildInsights(matches),
          excludingPossibleRemakes: buildInsights(matches.filter(m => !m.possibleRemake)),
        },
      },
      matches,
    };
  }

  async fetchMatchDetail({ openId, areaId, gameId }) {
    if (!openId || !areaId || !gameId) {
      throw Object.assign(new Error('查询单局详情需要 openId、areaId 和 gameId'), {
        code: 'INVALID_PARAM',
      });
    }
    const { json, mirror, base, elapsedMs } = await this.#request(
      '/lzyumi/lol/info/findOrderDetailInfoAll',
      {
        openId: String(openId),
        areaId: String(areaId),
        gameId: String(gameId),
      }
    );
    if (!json?.data) {
      throw Object.assign(new Error('上游未返回该场对局详情'), { code: 'NOT_FOUND' });
    }
    const parsed = parseMatchDetail(json.data, { gameId: String(gameId), areaId: Number(areaId) });
    return {
      meta: {
        provider: this.name,
        mirror,
        source: base,
        elapsedMs,
        fetchedAt: new Date().toISOString(),
      },
      match: parsed,
    };
  }
}
