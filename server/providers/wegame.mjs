// Optional direct WeGame official helper adapter (wegame.pallas.game.LolBattle).
// Activated only when the operator supplies a legitimate WEGAME_COOKIE via environment variable.
// Never bypasses CAPTCHA or authentication gates: if expired (8000102) or captcha-gated (8000120/8000022),
// it reports the exact status so the orchestrator can gracefully fall back to other providers.

import { resolveRegion, regionNameByAreaId } from '../regions.mjs';
import { heroInfo, itemInfo, spellInfo, runeInfo } from '../dictionaries.mjs';
import { summarizeMatches, summarizeChampions } from './lzyumi.mjs';
import { buildInsights } from '../insights.mjs';

const WEGAME_BASE = 'https://www.wegame.com.cn/api/v1/wegame.pallas.game.LolBattle/';
const QUEUE_NAMES = {
  420: '单双排',
  430: '匹配赛',
  440: '灵活排位',
  450: '大乱斗',
  480: '匹配赛',
  490: '快速模式',
  900: '无限火力',
  1400: '终极魔典',
  1700: '斗魂竞技场',
  1900: '无限火力',
  2400: '海克斯大乱斗',
};

const ERROR_TEXT = {
  8000004: '该召唤师已隐藏战绩',
  8000021: '该召唤师已隐藏战绩',
  8000102: 'WeGame Cookie 未登录或已过期',
  8000101: 'WeGame 参数被拒绝',
  8000120: 'WeGame 触发官方人机验证，需人工处理',
  8000022: 'WeGame 触发官方人机验证，需人工处理',
};

function toMs(ts) {
  const n = Number(ts);
  return n < 1e11 ? n * 1000 : n;
}

function formatBeijing(ms) {
  const d = new Date(ms + 8 * 3600_000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

export class WeGameProvider {
  constructor({ cookie = process.env.WEGAME_COOKIE || '' } = {}) {
    this.name = 'wegame';
    this.cookie = cookie.trim();
    this.disabledReason = null;
  }

  isEnabled() {
    return Boolean(this.cookie) && !this.disabledReason;
  }

  status() {
    return {
      name: this.name,
      enabled: this.isEnabled(),
      configured: Boolean(this.cookie),
      disabledReason: this.disabledReason,
    };
  }

  async #rpc(method, params) {
    if (!this.cookie) {
      throw Object.assign(new Error('未配置 WEGAME_COOKIE'), { code: 'PROVIDER_DISABLED' });
    }
    const t0 = Date.now();
    const res = await fetch(WEGAME_BASE + method, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
      headers: {
        'Content-Type': 'application/json',
        'trpc-caller': 'wegame.pallas.web.LolBattle',
        Referer: 'https://www.wegame.com.cn/helper/lol/',
        Origin: 'https://www.wegame.com.cn',
        Cookie: this.cookie,
      },
      body: JSON.stringify({ ...params, from_src: 'lol_helper' }),
    });
    const elapsedMs = Date.now() - t0;
    if (!res.ok) {
      throw Object.assign(new Error(`WeGame HTTP ${res.status}`), { code: 'UPSTREAM_ERROR' });
    }
    const json = await res.json();
    const errCode = Number(json?.result?.error_code ?? 0);
    if (errCode !== 0) {
      const msg = ERROR_TEXT[errCode] || json?.result?.error_message || `WeGame 错误码 ${errCode}`;
      if ([8000004, 8000021].includes(errCode)) {
        throw Object.assign(new Error(msg), { code: 'PRIVATE', wegameCode: errCode });
      }
      if ([8000102, 8000120, 8000022].includes(errCode)) {
        this.disabledReason = `${msg} (${errCode})`;
      }
      throw Object.assign(new Error(msg), {
        code: errCode === 8000102 ? 'AUTH_EXPIRED' : [8000120, 8000022].includes(errCode) ? 'CAPTCHA_REQUIRED' : 'UPSTREAM_ERROR',
        wegameCode: errCode,
      });
    }
    return { json, elapsedMs };
  }

  async searchPlayers(keyword) {
    const clean = String(keyword || '').trim().replace(/\s*[＃#]\s*/g, '#');
    const { json, elapsedMs } = await this.#rpc('SearchPlayer', { nickname: clean, tag: 0, page_size: 10 });
    const players = (json.players || []).map(p => ({
      riotId: p.name || clean,
      openId: String(p.openid || ''),
      areaId: Number(p.area),
      region: regionNameByAreaId(p.area),
      level: Number(p.level) || null,
    }));
    return { players, elapsedMs };
  }

  async fetchPlayer({ riotId, region, count = 20, offset = 0 }) {
    const regionObj = region ? resolveRegion(region) : null;
    const { players } = await this.searchPlayers(riotId);
    const matched = regionObj
      ? players.filter(p => p.areaId === regionObj.areaId)
      : players;
    if (!matched.length) {
      throw Object.assign(new Error('WeGame 未找到该大区下的匹配角色'), { code: 'NOT_FOUND' });
    }
    const target = matched[0];
    const key = { area: target.areaId, id: target.openId, account_type: 2 };
    const [{ json: sumJson }, { json: listJson, elapsedMs }] = await Promise.all([
      this.#rpc('GetSummonerInfo', key),
      this.#rpc('GetBattleList', { ...key, count: Math.min(50, Math.max(10, Number(count) || 20)), offset: Number(offset) || 0 }),
    ]);

    const battles = Array.isArray(listJson.battles) ? listJson.battles : [];
    const matches = battles.map(b => {
      const hero = heroInfo(b.champion_id);
      const kills = Number(b.kills) || 0;
      const deaths = Number(b.deaths) || 0;
      const assists = Number(b.assists) || 0;
      const dur = Number(b.game_time_played) || 0;
      const win = String(b.win).toLowerCase() === 'win';
      const possibleRemake = Number(b.was_early_surrender) === 1;
      return {
        gameId: String(b.game_id),
        start: formatBeijing(toMs(b.game_start_time)),
        mode: QUEUE_NAMES[b.game_queue_id] || `队列 ${b.game_queue_id}`,
        position: b.lane || '未知',
        championId: hero.id,
        champion: hero.name,
        championIcon: hero.icon,
        skinName: null,
        win,
        kills,
        deaths,
        assists,
        kda: Number(((kills + assists) / Math.max(1, deaths)).toFixed(2)),
        listScore: Number.isFinite(Number(b.game_score)) ? Number((Number(b.game_score) / 10000).toFixed(2)) : null,
        durationSeconds: dur,
        durationText: `${Math.floor(dur / 60)}分${dur % 60}秒`,
        endMethod: possibleRemake ? '重开' : null,
        possibleRemake,
        partySize: null,
        partyLabel: null,
        mvp: Number(b.was_mvp) === 1,
        svp: Number(b.was_svp) === 1,
      };
    });

    return {
      meta: {
        provider: this.name,
        mirror: 'wegame-direct',
        source: 'https://www.wegame.com.cn',
        elapsedMs,
        fetchedAt: new Date().toISOString(),
        requestedCount: count,
        returnedCount: matches.length,
      },
      player: {
        riotId: sumJson?.summoner?.name || target.riotId,
        openId: target.openId,
        areaId: target.areaId,
        region: target.region,
        level: Number(sumJson?.summoner?.level ?? target.level) || null,
        iconId: null,
        profileIcon: null,
        rank: null,
        lp: null,
        privacy: 'PUBLIC',
        privacyLabel: '生涯公开',
        rawPublicInfo: 'PUBLIC',
        onlineInfo: null,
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
    const { json, elapsedMs } = await this.#rpc('GetBattleDetail', {
      area: Number(areaId),
      id: String(openId),
      account_type: 2,
      game_id: String(gameId),
    });
    const detail = json?.battle_detail;
    if (!detail?.player_details?.length) {
      throw Object.assign(new Error('WeGame 未返回该场对局详情'), { code: 'NOT_FOUND' });
    }
    const players = detail.player_details.map(p => {
      const hero = heroInfo(p.championId);
      const kills = Number(p.championsKilled) || 0;
      const deaths = Number(p.numDeaths) || 0;
      const assists = Number(p.assists) || 0;
      const slots = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6].map((id, i) => ({
        slot: i + 1,
        ...itemInfo(id),
      }));
      return {
        team: String(p.team),
        side: String(p.team) === '100' ? '蓝方' : '红方',
        win: p.win === 'Win',
        position: p.position || '未知',
        name: p.name || '',
        rank: null,
        areaId: Number(areaId),
        championId: hero.id,
        champion: hero.name,
        championIcon: hero.icon,
        skinName: null,
        level: Number(p.level) || 0,
        kills,
        deaths,
        assists,
        kda: Number(((kills + assists) / Math.max(1, deaths)).toFixed(2)),
        killParticipationPct: null,
        cs: (Number(p.minionsKilled) || 0) + (Number(p.neutralMinionsKilled) || 0),
        wardsPlaced: Number(p.wardPlaced) || 0,
        wardsKilled: Number(p.wardKilled) || 0,
        partySize: Number(p.teamMadeSize) || null,
        partyGroupId: p.teamParticipantId ?? null,
        damage: Number(p.totalDamageToChampions) || 0,
        taken: Number(p.totalDamageTaken) || 0,
        gold: Number(p.goldEarned) || 0,
        score: Number.isFinite(Number(p.gameScore)) ? Number((Number(p.gameScore) / 10000).toFixed(2)) : null,
        award: Number(p.wasMvp) === 1 ? 'MVP' : Number(p.wasSvp) === 1 ? 'SVP' : '',
        slots,
        spells: [p.spell1Id, p.spell2Id].map(spellInfo),
        runes: [p.keystoneId].filter(Boolean).map(runeInfo),
      };
    });

    return {
      meta: {
        provider: this.name,
        mirror: 'wegame-direct',
        source: 'https://www.wegame.com.cn',
        elapsedMs,
        fetchedAt: new Date().toISOString(),
      },
      match: {
        gameId: String(gameId),
        areaId: Number(areaId),
        region: regionNameByAreaId(areaId),
        teams: detail.team_details || [],
        players,
        timeline: null,
        limitations: ['WeGame 直连接口不包含逐分钟事件时间线。'],
      },
    };
  }
}
