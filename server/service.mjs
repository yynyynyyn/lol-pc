// Unified match-history backend service:
// - Orchestrates providers (WeGame direct when configured -> lzyumi multi-mirror failover)
// - Short-TTL memory cache + single-flight deduplication for player lists
// - Persistent disk+memory cache for immutable match details

import { resolveRegion, PRIMARY_REGIONS } from './regions.mjs';
import { MemoryTtlCache, PersistentMatchCache, singleFlight } from './cache.mjs';
import { LzyumiProvider } from './providers/lzyumi.mjs';
import { WeGameProvider } from './providers/wegame.mjs';
import { buildPlayerDna } from './dna.mjs';

export class LolDataService {
  constructor({
    listTtlMs = 180_000,
    wegameCookie = process.env.WEGAME_COOKIE || '',
  } = {}) {
    this.lzyumi = new LzyumiProvider();
    this.wegame = new WeGameProvider({ cookie: wegameCookie });
    this.listCache = new MemoryTtlCache({ ttlMs: listTtlMs, maxEntries: 500 });
    this.matchCache = new PersistentMatchCache();
  }

  getRegions() {
    return PRIMARY_REGIONS;
  }

  getStatus() {
    return {
      providers: [this.wegame.status(), this.lzyumi.status()],
      caches: {
        playerList: this.listCache.stats(),
        matchDetail: this.matchCache.stats(),
      },
    };
  }

  #providerOrder(source = 'auto') {
    if (source === 'wegame') return [this.wegame];
    if (source === 'lzyumi') return [this.lzyumi];
    return this.wegame.isEnabled() ? [this.wegame, this.lzyumi] : [this.lzyumi];
  }

  async getPlayer({ riotId, region = 'NJ100', count = 20, mode = '', refresh = false, source = 'auto' }) {
    const normalizedId = String(riotId || '').trim().replace(/\s*[＃#]\s*/g, '#');
    const regionObj = resolveRegion(region);
    if (!regionObj) {
      throw Object.assign(new Error(`未知大区：${region}`), { code: 'INVALID_PARAM' });
    }
    const safeCount = Math.min(50, Math.max(10, Number(count) || 20));
    const cacheKey = `player:${source}:${regionObj.areaId}:${normalizedId}:${safeCount}`;

    let result;
    let cacheHit = false;
    if (!refresh) {
      const cached = this.listCache.get(cacheKey);
      if (cached) {
        result = cached;
        cacheHit = true;
      }
    }

    if (!result) {
      result = await singleFlight(cacheKey, async () => {
        const errors = [];
        for (const provider of this.#providerOrder(source)) {
          try {
            const data = await provider.fetchPlayer({
              riotId: normalizedId,
              region: regionObj.code,
              count: safeCount,
            });
            this.listCache.set(cacheKey, data);
            return data;
          } catch (err) {
            if (err.code === 'INVALID_PARAM') throw err;
            if ((err.code === 'NOT_FOUND' || err.code === 'PRIVATE') && this.#providerOrder(source).length === 1) {
              throw err;
            }
            errors.push(`[${provider.name}] ${err.message}`);
          }
        }
        throw Object.assign(new Error(errors.join(' | ') || '无法获取战绩'), { code: 'UPSTREAM_ERROR' });
      });
    }

    // Optional mode filter on the normalized list
    let matches = result.matches;
    if (mode && mode !== 'all') {
      matches = matches.filter(m => m.mode.includes(mode));
    }

    return {
      ...result,
      meta: { ...result.meta, cached: cacheHit, modeFilter: mode || 'all' },
      matches,
    };
  }

  /**
   * Fetches any historical match detail.
   * Accepts either:
   * - { openId, areaId/region, gameId } directly (fastest, 0 extra list calls)
   * - { riotId, region, gameId } or { riotId, region, index } (resolves openId/gameId from cached player list)
   */
  async getMatchDetail({ openId, areaId, region = 'NJ100', gameId, riotId, index = 0, source = 'auto' }) {
    let resolvedAreaId = areaId ? Number(areaId) : resolveRegion(region)?.areaId;
    let resolvedOpenId = openId;
    let resolvedGameId = gameId;
    let listMatch = null;

    if ((!resolvedOpenId || !resolvedGameId) && riotId) {
      const playerRes = await this.getPlayer({ riotId, region: resolvedAreaId || region, count: Math.max(20, Number(index) + 1), source });
      resolvedOpenId = resolvedOpenId || playerRes.player.openId;
      resolvedAreaId = resolvedAreaId || playerRes.player.areaId;
      if (resolvedGameId) {
        listMatch = playerRes.matches.find(m => m.gameId === resolvedGameId) || null;
      } else {
        const idx = Math.max(0, Number(index) || 0);
        listMatch = playerRes.matches[idx] || null;
        resolvedGameId = listMatch?.gameId;
      }
    }

    if (!resolvedOpenId || !resolvedAreaId || !resolvedGameId) {
      throw Object.assign(new Error('缺少查询单局详情所需的 gameId、openId 或有效玩家对局索引'), {
        code: 'INVALID_PARAM',
      });
    }

    const cacheKey = `match:${resolvedAreaId}:${resolvedGameId}`;
    const cached = await this.matchCache.get(cacheKey);
    if (cached) {
      return {
        ...cached.value,
        meta: { ...cached.value.meta, cached: true, cacheLayer: cached.layer },
        listContext: listMatch,
      };
    }

    const fresh = await singleFlight(cacheKey, async () => {
      const errors = [];
      for (const provider of this.#providerOrder(source)) {
        try {
          const data = await provider.fetchMatchDetail({
            openId: resolvedOpenId,
            areaId: resolvedAreaId,
            gameId: resolvedGameId,
          });
          await this.matchCache.set(cacheKey, data);
          return data;
        } catch (err) {
          if (err.code === 'INVALID_PARAM') throw err;
          errors.push(`[${provider.name}] ${err.message}`);
        }
      }
      throw Object.assign(new Error(errors.join(' | ') || '无法获取单局详情'), { code: 'UPSTREAM_ERROR' });
    });

    return {
      ...fresh,
      meta: { ...fresh.meta, cached: false, cacheLayer: null },
      listContext: listMatch,
    };
  }

  /**
   * Scans recent RANKED match details (单双排 / 灵活排位 only by default; excludes 大乱斗/匹配/娱乐模式)
   * with polite concurrency to identify frequent teammates/premade partners, weakest teammate (最菜队友),
   * and top carry (真大腿). Every fetched match is saved to persistent disk cache.
   */
  async scanCompanions({ riotId, region = 'NJ100', scan = 10, rankedOnly = true, source = 'auto' }) {
    const safeScan = Math.min(20, Math.max(3, Number(scan) || 10));
    // Fetch a wider match window when filtering rankedOnly so ARAM/normal games don't starve ranked samples
    const fetchCount = rankedOnly ? Math.min(50, Math.max(30, safeScan * 2)) : Math.max(20, safeScan);
    const playerRes = await this.getPlayer({
      riotId,
      region,
      count: fetchCount,
      source,
    });
    const selfName = playerRes.player.riotId;
    const openId = playerRes.player.openId;
    const areaId = playerRes.player.areaId;

    const isRanked = mode => {
      const m = String(mode || '');
      if (/乱斗|海斗|匹配|人机|无限|斗魂|自定义|魔典|克隆/.test(m)) return false;
      return /单双|灵活|排位/.test(m);
    };

    const nonRemakes = playerRes.matches.filter(m => !m.possibleRemake);
    const eligible = rankedOnly ? nonRemakes.filter(m => isRanked(m.mode)) : nonRemakes;
    const skippedNonRanked = nonRemakes.length - eligible.length;
    const targetMatches = eligible.slice(0, safeScan);

    // Polite concurrency worker pool (max 3 in-flight upstream requests at once)
    const results = [];
    let cursor = 0;
    const concurrency = 3;
    const workers = Array.from({ length: Math.min(concurrency, targetMatches.length) }, async () => {
      while (cursor < targetMatches.length) {
        const m = targetMatches[cursor++];
        try {
          const detailRes = await this.getMatchDetail({
            gameId: m.gameId,
            openId,
            areaId,
            source,
          });
          results.push({ listMatch: m, detail: detailRes.match, cached: detailRes.meta.cached });
        } catch {
          // Skip individual failed matches gracefully
        }
      }
    });
    await Promise.all(workers);

    const teammates = new Map();
    let premadeGamesScanned = 0;
    let cachedCount = 0;

    for (const { listMatch, detail, cached } of results) {
      if (cached) cachedCount++;
      const players = detail?.players || [];
      const me = players.find(p => p.name === selfName);
      if (!me) continue;
      const isPremadeMatch = listMatch.partySize !== null && listMatch.partySize >= 2;
      if (isPremadeMatch) premadeGamesScanned++;

      for (const p of players) {
        if (p.name === selfName || p.team !== me.team) continue;
        let rec = teammates.get(p.name);
        if (!rec) {
          rec = {
            name: p.name,
            rank: p.rank || null,
            games: 0,
            wins: 0,
            losses: 0,
            premadeGames: 0,
            totalScore: 0,
            scoredGames: 0,
            totalMyScore: 0,
            myScoredGames: 0,
            kills: 0,
            deaths: 0,
            assists: 0,
            damageShareSum: 0,
            kpSum: 0,
            kpGames: 0,
            champions: [],
          };
          teammates.set(p.name, rec);
        }
        rec.games++;
        if (me.win) rec.wins++;
        else rec.losses++;
        if (isPremadeMatch) rec.premadeGames++;
        if (!rec.rank && p.rank) rec.rank = p.rank;
        if (Number.isFinite(p.score)) {
          rec.totalScore += p.score;
          rec.scoredGames++;
        }
        if (Number.isFinite(me.score)) {
          rec.totalMyScore += me.score;
          rec.myScoredGames++;
        }
        rec.kills += p.kills || 0;
        rec.deaths += p.deaths || 0;
        rec.assists += p.assists || 0;
        rec.damageShareSum += p.damageSharePct || 0;
        if (Number.isFinite(p.killParticipationPct)) {
          rec.kpSum += p.killParticipationPct;
          rec.kpGames++;
        }
        if (rec.champions.length < 3) {
          rec.champions.push({ name: p.champion, icon: p.championIcon, kda: `${p.kills}/${p.deaths}/${p.assists}`, score: p.score });
        }
      }
    }

    const allTeammates = [...teammates.values()].map(r => {
      const avgScore = r.scoredGames ? Number((r.totalScore / r.scoredGames).toFixed(2)) : null;
      const myAvgScore = r.myScoredGames ? Number((r.totalMyScore / r.myScoredGames).toFixed(2)) : null;
      const winRatePct = Number(((100 * r.wins) / r.games).toFixed(1));
      const avgDeaths = Number((r.deaths / r.games).toFixed(1));
      const kda = Number(((r.kills + r.assists) / Math.max(1, r.deaths)).toFixed(2));
      const avgDamageSharePct = Number((r.damageShareSum / r.games).toFixed(1));
      const avgKpPct = r.kpGames ? Math.round(r.kpSum / r.kpGames) : null;
      const likelyPartner = r.games >= 2 || (r.premadeGames >= 1 && r.games >= 2);
      return {
        name: r.name,
        rank: r.rank,
        games: r.games,
        wins: r.wins,
        losses: r.losses,
        winRatePct,
        premadeGames: r.premadeGames,
        likelyPartner,
        avgScore,
        myAvgScore,
        scoreDiffVsMe: avgScore !== null && myAvgScore !== null ? Number((avgScore - myAvgScore).toFixed(2)) : null,
        avgDeaths,
        kda,
        avgDamageSharePct,
        avgKpPct,
        champions: r.champions,
      };
    });

    // Frequent partners (teammates met >= 2 times)
    const partners = allTeammates
      .filter(t => t.games >= 2)
      .sort((a, b) => b.games - a.games || (a.avgScore ?? 99) - (b.avgScore ?? 99));

    const scoredPool = allTeammates.filter(t => t.avgScore !== null);
    const partnerPool = partners.filter(t => t.avgScore !== null);

    // Weakest partner (if >= 2-game teammates exist) vs weakest overall teammate
    const weakestPartner = partnerPool.length
      ? [...partnerPool].sort((a, b) => a.avgScore - b.avgScore || a.winRatePct - b.winRatePct)[0]
      : null;
    const bestPartner = partnerPool.length
      ? [...partnerPool].sort((a, b) => b.avgScore - a.avgScore || b.winRatePct - a.winRatePct)[0]
      : null;

    // Worst & best across all scanned teammates (fallback when solo-only with no repeat partners)
    const worstTeammates = [...scoredPool]
      .sort((a, b) => a.avgScore - b.avgScore || b.avgDeaths - a.avgDeaths)
      .slice(0, 4);
    const bestTeammates = [...scoredPool]
      .sort((a, b) => b.avgScore - a.avgScore || b.winRatePct - a.winRatePct)
      .slice(0, 4);

    return {
      player: {
        riotId: selfName,
        region: playerRes.player.region,
        areaId,
      },
      scanned: {
        rankedOnly,
        requested: safeScan,
        eligibleRanked: eligible.length,
        skippedNonRanked,
        completed: results.length,
        cachedMatches: cachedCount,
        premadeGamesScanned,
        totalTeammates: allTeammates.length,
        repeatPartnerCount: partners.length,
      },
      partners,
      weakestPartner,
      bestPartner,
      worstTeammates,
      bestTeammates,
    };
  }

  /**
   * Computes NBA-grade Player DNA profile from up to 20 ranked (default) or all-mode match details.
   * Reuses PersistentMatchCache + singleFlight so previously scanned details return immediately.
   */
  async getPlayerDna({ riotId, region = 'NJ100', scan = 20, rankedOnly = true, source = 'auto' }) {
    const safeScan = Math.min(20, Math.max(3, Number(scan) || 20));
    const fetchCount = rankedOnly ? Math.min(50, Math.max(35, safeScan * 2)) : Math.max(20, safeScan);
    const playerRes = await this.getPlayer({
      riotId,
      region,
      count: fetchCount,
      source,
    });

    const selfName = playerRes.player.riotId;
    const openId = playerRes.player.openId;
    const areaId = playerRes.player.areaId;

    const isRanked = mode => {
      const m = String(mode || '');
      if (/乱斗|海斗|匹配|人机|无限|斗魂|自定义|魔典|克隆/.test(m)) return false;
      return /单双|灵活|排位/.test(m);
    };

    const nonRemakes = playerRes.matches.filter(m => !m.possibleRemake);
    const eligible = rankedOnly ? nonRemakes.filter(m => isRanked(m.mode)) : nonRemakes;
    const skippedNonRanked = nonRemakes.length - eligible.length;
    const targetMatches = eligible.slice(0, safeScan);

    // Preserve newest-first ordering across concurrent fetches
    const ordered = new Array(targetMatches.length).fill(null);
    let cursor = 0;
    const concurrency = 4;
    const workers = Array.from({ length: Math.min(concurrency, targetMatches.length) }, async () => {
      while (cursor < targetMatches.length) {
        const idx = cursor++;
        const m = targetMatches[idx];
        try {
          const detailRes = await this.getMatchDetail({
            gameId: m.gameId,
            openId,
            areaId,
            source,
          });
          ordered[idx] = { listMatch: m, detail: detailRes.match, cached: Boolean(detailRes.meta.cached) };
        } catch {
          // Skip individual unavailable match detail gracefully
        }
      }
    });
    await Promise.all(workers);

    const detailPairs = ordered.filter(Boolean);
    const cachedMatches = detailPairs.filter(x => x.cached).length;

    return buildPlayerDna({
      player: {
        riotId: selfName,
        region: playerRes.player.region,
        areaId,
        rank: playerRes.player.rank || null,
        lp: playerRes.player.lp ?? null,
        level: playerRes.player.level ?? null,
      },
      eligibleMatches: eligible,
      detailPairs,
      rankedOnly,
      requestedScan: safeScan,
      skippedNonRanked,
      cachedMatches,
    });
  }
}
