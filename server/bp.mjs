import { setTimeout as sleep } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { analyze } from './radar-analyzer.mjs';
import { historyRole, participant, summary } from './lcu-report.mjs';
import { safeError } from './lcu-connector.mjs';

const heroes = createRequire(import.meta.url)('./heroes.json');
const heroName = id => heroes[id] ?? '英雄 #' + id;

const roles = new Map(Object.entries({top:'TOP', jungle:'JUNGLE', middle:'MIDDLE',
  bottom:'CARRY', utility:'SUPPORT', support:'SUPPORT'}));
const usable = id => typeof id === 'string' && /^[\w-]{1,160}$/.test(id) && !/^[0-]+$/.test(id);

export function historyRows(data, puuid, limit=20) {
  const games = data?.games?.games;
  if (!Array.isArray(games)) throw Error('INVALID_HISTORY');
  const seen = new Set();
  return games.slice(0,limit).map(g => {
    if (!g.gameId || seen.has(String(g.gameId)) || !Number.isSafeInteger(g.gameCreation) ||
        !Number.isInteger(g.queueId)) throw Error('INVALID_HISTORY');
    seen.add(String(g.gameId));
    const p = participant(g,{puuid});
    const s = summary(g,{puuid});
    return { game: String(g.gameId), team: p.teamId, started: g.gameCreation, queue: g.queueId,
      champion: s.championId, role: historyRole(p.timeline ?? {}), seconds: s.seconds, win: +s.win,
      kills: s.kills, deaths: s.deaths, assists: s.assists, spell1: p.spell1Id, spell2: p.spell2Id,
      remake: s.seconds < 300 && !!(p.stats.gameEndedInSurrender || p.stats.gameEndedInEarlySurrender) };
  }).sort((a,b) => b.started-a.started);
}

function failure(e) {
  const code = safeError(e);
  if (code === 'HTTP_403') return 'DENIED';
  if (code === 'ABORT_ERR' || code === 'ETIMEDOUT') return 'TIMEOUT';
  return code;
}

// Allocate one cache per ChampSelect. Never use previous matches to identify an anonymous slot.
export function createBP(api, display) {
  const cache = new Map();
  let self;
  return async function scan(signal, progress) {
    const session = await api.champSelect(signal);
    const team = session?.myTeam;
    if (session?.isSpectating || !Array.isArray(team) || !team.length || team.length > 5 ||
        team.some(p => !Number.isInteger(p?.cellId) || p.cellId < 0) ||
        new Set(team.map(p => p.cellId)).size !== team.length) throw Error('INVALID_TEAM');
    const histories = new Map();
    const myBan = Array.isArray(session.actions) && Number.isInteger(session.localPlayerCellId)
      ? session.actions.flat().find(a => a?.actorCellId === session.localPlayerCellId &&
        a.type === 'ban' && a.completed === true && Number.isInteger(a.championId) && a.championId > 0)
      : null;
    const ordered = [...team].sort((a,b)=>a.cellId-b.cellId);
    const cards = ordered.map((p,i) => {
      const mine = p.cellId === session.localPlayerCellId;
      const role = roles.get(typeof p.assignedPosition === 'string' ? p.assignedPosition.toLowerCase() : '') ?? null;
      const champion = Number.isInteger(p.championId) && p.championId > 0 ? p.championId : null;
      return { slot:i+1, cell:p.cellId, mine, role, champion,
        ...(mine && myBan ? { banned:myBan.championId } : {}), state:'LOADING' };
    });
    let pending = cards.length;
    const fetchCard = async (p,i) => {
      const card = cards[i];
      const { mine, role, champion } = card;
      if (!mine && p.nameVisibilityType !== 'VISIBLE')
        return { ...card, state: p.nameVisibilityType === 'HIDDEN' ? 'HIDDEN' : 'UNCONFIRMED' };
      if (mine && !usable(self)) {
        try { self = (await api.self(signal)).puuid; } catch { self = undefined; }
      }
      const id = mine ? self : p.puuid;
      if (!usable(id)) return { ...card, state:'NO_ID' };
      if (mine && usable(p.puuid) && p.puuid !== id) return { ...card, state:'PLAYER_MISMATCH' };
      if (display) {
        Object.assign(card,display(id,p,mine));
        const picks=session.actions?.flat?.().filter(a=>a?.actorCellId===p.cellId && a.type==='pick');
        if(picks?.length && champion)card.locked=picks.some(a=>a.completed===true);
      }
      let saved = cache.get(id);
      if (!saved || saved.expires <= Date.now()) {
        try {
          const rows = historyRows(await api.games(id,signal),id);
          saved = { rows, expires:rows.length ? Infinity : Date.now()+30000 };
        } catch (e) {
          const state = failure(e);
          const attempts = (saved?.attempts ?? 0) + 1;
          saved = { state, attempts, expires: ['DENIED','HTTP_429','PLAYER_MISMATCH'].includes(state)
            ? Infinity : Date.now() + (attempts === 1 ? 1000 : attempts === 2 ? 3000 : 10000) };
        }
        cache.set(id,saved);
      }
      if (!saved.rows?.length) return { ...card, state:saved.state ?? 'EMPTY' };
      const a = analyze(saved.rows, {role, champion});
      histories.set(card.slot,saved.rows.filter(r=>!r.remake).slice(0,10));
      return { ...card, state:'OK', games:a.all.games, valid:a.effective.games,
        ...(display ? {rows:saved.rows.map(({game,team,started,...row})=>row)} : {}),
        winRate:a.effective.winRate, kda:a.effective.kda, ranked:a.ranked, aram:a.aram,
        flash:a.flash, streak:a.streak, deathsPerGame5:a.deathsPerGame5, tags:a.tags };
    };
    const slots = await Promise.all(ordered.map(async (p,i) => {
      const card = await fetchCard(p,i);
      cards[i] = card;
      if (--pending && progress && !signal?.aborted && card.state === 'OK') {
        progress({ received:cards.length, analyzed:cards.filter(s=>s.state==='OK').length,
          slots:[...cards], repeated:[], partial:true });
      }
      return card;
    }));
    const repeated = [];
    for (const [i,rows] of histories) for (const [j,other] of histories) {
      if (i >= j) continue;
      const count = rows.filter(r => [100,200].includes(r.team) &&
        other.some(s => s.game === r.game && s.team === r.team && s.started === r.started)).length;
      if (count >= 2) repeated.push({slots:[i,j],count});
    }
    repeated.sort((a,b)=>a.slots[0]-b.slots[0] || a.slots[1]-b.slots[1]);
    return { received:slots.length, analyzed:histories.size, slots, repeated };
  };
}

const labels = { LOADING:'读取中', HIDDEN:'匿名', UNCONFIRMED:'可见性未知', NO_ID:'无可用身份', EMPTY:'历史为空',
  TIMEOUT:'读取超时', DENIED:'访问受限', PLAYER_MISMATCH:'身份不符', HTTP_429:'请求限流' };
const lanes = { TOP:'上路', JUNGLE:'打野', MIDDLE:'中路', CARRY:'下路', SUPPORT:'辅助' };

export function formatBP({bp,elapsedMs}) {
  if (bp.error) return '选人信息暂不可用 · ' + bp.error;
  const lines = ['选人分析  已读取 ' + bp.analyzed + '/' + bp.received + '  本次刷新 ' + elapsedMs + ' ms'];
  for (const s of bp.slots) {
    const prefix = [s.slot + (s.mine ? '（我）' : '  '), lanes[s.role] ?? '待分路',
      s.champion ? heroName(s.champion) : '待选', s.banned ? '已禁 ' + heroName(s.banned) : ''].filter(Boolean).join('  ');
    if (s.state !== 'OK') {
      lines.push(prefix + '  ' + (labels[s.state] ?? s.state));
      continue;
    }
    const evidence = s.tags.map(t=>t.label).join(' · ');
    const stats = s.valid ? s.valid + ' 场  胜率 ' + s.winRate + '%  KDA ' + s.kda : '无有效样本';
    lines.push([prefix,stats,evidence].filter(Boolean).join('  '));
  }
  for (const pair of bp.repeated)
    lines.push(pair.slots.join('、') + ' 号位近 10 场中同队 ' + pair.count + ' 次');
  return lines.join('\n');
}

export async function watchBP(api, signal, emit, interval = 1200, display) {
  const scan = createBP(api,display);
  let last;
  while (!signal.aborted) {
    const start = performance.now();
    let result;
    try {
      result = await scan(AbortSignal.any([signal,AbortSignal.timeout(6500)]),
        last ? undefined : bp => emit({bp,elapsedMs:Math.round(performance.now()-start)}));
    } catch (e) { result = { error:failure(e) }; }
    if (signal.aborted) break;
    const encoded = JSON.stringify(result);
    if (encoded !== last) {
      emit({ bp:result, elapsedMs:Math.round(performance.now()-start) });
      last = encoded;
    }
    await sleep(interval,null,{signal}).catch(()=>{});
  }
}
