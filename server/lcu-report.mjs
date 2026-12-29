import { safeError } from './lcu-connector.mjs';

export function historyRole({ lane, role } = {}) {
  if (lane === 'BOTTOM') return ['SUPPORT', 'CARRY'].includes(role) ? role : null;
  return ['TOP','MIDDLE','JUNGLE'].includes(lane) ? lane : null;
}

export function participant(game, self) {
  const identities = game?.participantIdentities;
  const players = game?.participants;
  if (!Array.isArray(identities) || !Array.isArray(players)) throw Error('INVALID_MATCH');
  const matches = identities.filter(({ player }) => player?.puuid
    ? player.puuid === self.puuid
    : self.summonerId && String(player?.summonerId) === String(self.summonerId));
  if (matches.length !== 1 || !Number.isInteger(matches[0].participantId)) throw Error('PLAYER_MISMATCH');
  const me = players.find(p => p.participantId === matches[0].participantId);
  if (!me) throw Error('PLAYER_MISMATCH');
  return me;
}

export function summary(game, self) {
  const me = participant(game, self);
  const { kills, deaths, assists, win } = me?.stats ?? {};
  const values = [me?.championId, game.gameDuration, kills, deaths, assists];
  if (!values.every(n => Number.isSafeInteger(n) && n >= 0) || typeof win !== 'boolean')
    throw Error('INVALID_STATS');
  return { championId: me.championId, seconds: game.gameDuration, kills, deaths, assists, win };
}

function matchup(frame, game, self) {
  if (!game || !frame) return null;
  const me = participant(game, self);
  const { lane, role } = me.timeline ?? {};
  if (!['TOP', 'MIDDLE', 'BOTTOM', 'JUNGLE'].includes(lane) || !role ||
      (lane === 'BOTTOM' && !['CARRY', 'SUPPORT'].includes(role))) return null;
  const pair = game.participants.filter(p => p.timeline?.lane === lane && p.timeline.role === role);
  const enemy = pair.find(p => p.teamId !== me.teamId);
  if (pair.length !== 2 || !enemy || ![100, 200].includes(me.teamId) || ![100, 200].includes(enemy.teamId)) return null;
  const rows = [me, enemy].map(p => frame.participantFrames[p.participantId]);
  const fields = ['totalGold', 'xp', 'minionsKilled', 'jungleMinionsKilled'];
  if (!rows.every((row, i) => row?.participantId === [me, enemy][i].participantId &&
      fields.every(k => Number.isSafeInteger(row[k]) && row[k] >= 0))) return null;
  const diff = key => rows[0][key] - rows[1][key];
  return { goldDiff: diff('totalGold'), xpDiff: diff('xp'),
    csDiff: diff('minionsKilled') + diff('jungleMinionsKilled') };
}

function timelineCoverage(data, id, game, self) {
  if (data?.gameId != null && String(data.gameId) !== id) throw Error('GAME_MISMATCH');
  if (!Array.isArray(data?.frames)) throw Error('INVALID_TIMELINE');
  const events = data.frames.flatMap(f => Array.isArray(f.events) ? f.events : []);
  const positions = type => events.filter(e => e?.type === type && Number.isFinite(e.timestamp)
    && Number.isFinite(e.position?.x) && Number.isFinite(e.position?.y)
    && (e.position.x !== 0 || e.position.y !== 0)).length;
  // LCU samples drift slightly from the nominal minute. Never interpolate.
  const distance = f => Math.abs(f.timestamp - 840000);
  const frame = data.frames.filter(f => Number.isSafeInteger(f?.timestamp) && distance(f) <= 1000 &&
    Object.keys(f.participantFrames ?? {}).length).sort((a, b) => distance(a) - distance(b))[0];
  return {
    frames: data.frames.length,
    minute14: !!frame, frameMs: frame?.timestamp ?? null, matchup: matchup(frame, game, self),
    wardEvents: events.filter(e => e?.type === 'WARD_PLACED').length,
    killPositions: positions('CHAMPION_KILL'), wardPositions: positions('WARD_PLACED')
  };
}

// Only return whitelisted diagnostics. Keep identifiers and response bodies in memory.
export async function report(api) {
  const result = {};
  let step = 'self';
  try {
    const self = await api.self();
    if (!self?.puuid || typeof self.puuid !== 'string') throw Error('NO_PLAYER');
    result.self = 'OK';
    step = 'history';
    const list = (await api.games(self.puuid))?.games?.games;
    if (!Array.isArray(list)) throw Error('INVALID_HISTORY');
    const games = list.slice(0, 20);
    result.history = games.length;
    if (!games.length) return result;
    const first = games[0];
    if (!first?.gameId || (typeof first.gameId !== 'string' && !Number.isSafeInteger(first.gameId)))
      throw Error('INVALID_GAME');
    const id = String(first.gameId);
    const summaries = games.map(game => {
      try { return summary(game, self); }
      catch (e) { return safeError(e); }
    });
    result.parsed = summaries.filter(row => typeof row === 'object').length;
    result.listFirst = summaries[0];
    let verified;
    try {
      const game = await api.game(id);
      if (String(game?.gameId) !== id) throw Error('GAME_MISMATCH');
      const stats = summary(game, self);
      if (typeof result.listFirst === 'object' && Object.keys(stats).some(k => stats[k] !== result.listFirst[k]))
        throw Error('STATS_MISMATCH');
      result.detail = stats;
      result.players = game.participants.length;
      verified = game;
    } catch (e) { result.detail = safeError(e); }
    try { result.timeline = timelineCoverage(await api.game(id, true), id, verified, self); }
    catch (e) { result.timeline = safeError(e); }
  } catch (e) { result[step] = safeError(e); }
  return result;
}
