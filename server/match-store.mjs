import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { historyRole, participant, summary } from './lcu-report.mjs';

const digest = (...fields) => createHash('sha256').update(JSON.stringify(fields)).digest('hex');
const valid = n => Number.isSafeInteger(n) && n >= 0;
const stat = n => valid(n) ? n : null;

export function keys(self, g) {
  if (!self?.puuid || !g.platformId || !/^\d+$/.test(g.gameId) ||
      (typeof g.gameId !== 'string' && !valid(g.gameId))) throw Error('INVALID_KEY');
  const owner = digest(g.platformId, self.puuid);
  return { owner, key: digest(owner, String(g.gameId)) };
}


export function normalize(self, entry, g) {
  const { owner, key } = keys(self, entry);
  const a = summary(entry, self), b = summary(g, self);
  if (key !== keys(self, g).key || Object.keys(a).some(k => a[k] !== b[k]) ||
      ![g.gameCreation, g.queueId].every(valid) || g.gameCreation !== entry.gameCreation ||
      g.queueId !== entry.queueId) throw Error('MATCH_MISMATCH');
  const me = participant(g, self);
  const players = g.participants.map(p => {
    const s = p.stats;
    if (![p.participantId, p.championId, s.kills, s.deaths, s.assists].every(valid) ||
        !p.participantId || typeof s.win !== 'boolean') throw Error('BAD_PLAYER');
    const id = g.participantIdentities.find(i => i.participantId === p.participantId)?.player?.puuid;
    return [key, p.participantId, id ? digest(owner, id) : null, p.teamId, p.championId,
      historyRole(p.timeline ?? {}), stat(p.spell1Id), stat(p.spell2Id), +s.win, s.kills, s.deaths, s.assists,
      stat(s.goldEarned), stat(s.totalDamageDealtToChampions), stat(s.damageDealtToTurrets),
      stat(s.visionScore), stat(s.wardsPlaced), stat(s.totalMinionsKilled), stat(s.neutralMinionsKilled)];
  });
  const teams = [100,200].map(team => players.filter(p => p[3] === team));
  if (players.length !== 10 || new Set(players.map(p => p[1])).size !== 10 ||
      teams.some(t => t.length !== 5 || !t.every(p => p[8] === t[0][8])) ||
      teams[0][0][8] === teams[1][0][8]) throw Error('UNSUPPORTED_ROSTER');
  const remake = g.gameDuration < 300 && (me.stats.gameEndedInSurrender || me.stats.gameEndedInEarlySurrender);
  return { key, owner, players, match: [key, owner, g.gameCreation, g.gameDuration, g.queueId,
    me.participantId, remake ? 1 : 0] };
}

export function coordinates(record, timeline, id) {
  const frames = timeline?.frames;
  if (!Array.isArray(frames) || !frames.length ||
      (timeline.gameId != null && String(timeline.gameId) !== String(id)) ||
      Math.abs(frames.at(-1).timestamp - record.match[3] * 1000) > 5000) throw Error('TIMELINE_MISMATCH');
  const samples = [], events = [];
  const ids = new Set(record.players.map(p => p[1]));
  let previous = -1;
  for (const frame of frames) {
    const ms = frame.timestamp;
    if (!valid(ms) || ms <= previous) throw Error('INVALID_FRAME');
    previous = ms;
    for (const p of Object.values(frame.participantFrames ?? {})) {
      if (!ids.has(p.participantId)) throw Error('FRAME_PLAYER_MISMATCH');
      samples.push([record.key, ms, p.participantId, stat(p.totalGold), stat(p.xp), stat(p.minionsKilled),
        stat(p.jungleMinionsKilled), stat(p.position?.x), stat(p.position?.y)]);
    }
    for (const e of frame.events ?? []) {
      if (!['CHAMPION_KILL','WARD_PLACED'].includes(e.type) || !valid(e.timestamp)) continue;
      const { x, y } = e.position ?? {};
      if (!valid(x) || !valid(y) || (!x && !y)) continue;
      events.push([record.key, events.length, e.timestamp, e.type, stat(e.killerId ?? e.creatorId),
        stat(e.victimId), x, y]);
    }
  }
  if (samples.length !== frames.length * record.players.length) throw Error('INCOMPLETE_SAMPLES');
  const kills = events.filter(e => e[3] === 'CHAMPION_KILL');
  for (const [, pid, , , , , , , , k, d] of record.players) {
    if (kills.filter(e => e[4] === pid).length !== k || kills.filter(e => e[5] === pid).length !== d)
      throw Error('EVENT_MISMATCH');
  }
  return { samples, events };
}

export function openStore(filename) {
  if (!filename) {
    mkdirSync(new URL('./data/', import.meta.url), { recursive: true });
    filename = fileURLToPath(new URL('./data/radar.sqlite', import.meta.url));
  }
  const db = new Database(filename);
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS matches(
      mid TEXT PRIMARY KEY, owner TEXT NOT NULL, started INTEGER, seconds INTEGER, queue INTEGER,
      me INTEGER, remake INTEGER, complete INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS recent ON matches(owner, started DESC);
    CREATE TABLE IF NOT EXISTS players(
      mid TEXT REFERENCES matches ON DELETE CASCADE, pid INTEGER, alias TEXT, team INTEGER,
      champion INTEGER, role TEXT, spell1 INTEGER, spell2 INTEGER, win INTEGER, kills INTEGER,
      deaths INTEGER, assists INTEGER, gold INTEGER, damage INTEGER, turret INTEGER, vision INTEGER,
      wards INTEGER, minions INTEGER, jungle INTEGER, PRIMARY KEY(mid,pid));
    CREATE TABLE IF NOT EXISTS samples(
      mid TEXT, ms INTEGER, pid INTEGER, gold INTEGER, xp INTEGER, minions INTEGER, jungle INTEGER,
      x INTEGER, y INTEGER, PRIMARY KEY(mid,ms,pid), FOREIGN KEY(mid,pid) REFERENCES players(mid,pid));
    CREATE TABLE IF NOT EXISTS events(
      mid TEXT REFERENCES matches ON DELETE CASCADE, seq INTEGER, ms INTEGER, kind TEXT,
      actor INTEGER, victim INTEGER, x INTEGER, y INTEGER, PRIMARY KEY(mid,seq));
  `);
  const insert = table => {
    const count = db.pragma('table_info(' + table + ')').length;
    return db.prepare('INSERT INTO ' + table + ' VALUES (' + Array(count).fill('?').join(',') + ')');
  };
  const addMatch = insert('matches'), addPlayer = insert('players');
  const addSample = insert('samples'), addEvent = insert('events');
  const lookup = db.prepare('SELECT complete FROM matches WHERE mid=?');
  const save = db.transaction((record, timeline) => {
    const existing = lookup.get(record.key);
    if (existing?.complete) return false;
    if (!existing) {
      addMatch.run(...record.match, 0);
      for (const row of record.players) addPlayer.run(...row);
    }
    if (timeline) {
      for (const row of timeline.samples) addSample.run(...row);
      for (const row of timeline.events) addEvent.run(...row);
      db.prepare('UPDATE matches SET complete=1 WHERE mid=?').run(record.key);
    }
    return !existing;
  });
  return {
    db, save: save.immediate, complete: key => !!lookup.get(key)?.complete,
    history: owner => db.prepare(`SELECT m.*, p.* FROM matches m JOIN players p
      ON m.mid=p.mid AND m.me=p.pid WHERE owner=? ORDER BY started DESC LIMIT 20`).all(owner),
    roster: key => db.prepare('SELECT * FROM players WHERE mid=? ORDER BY pid').all(key),
    audit() {
      const count = sql => db.prepare(sql).pluck().get();
      const health = db.pragma('integrity_check');
      return {
        integrity: health.length === 1 && health[0].integrity_check === 'ok',
        foreignKeyErrors: db.pragma('foreign_key_check').length,
        matches: count('SELECT count(*) FROM matches'),
        players: count('SELECT count(*) FROM players'),
        incomplete: count('SELECT count(*) FROM matches WHERE complete=0'),
        samples: count('SELECT count(*) FROM samples'),
        frames: count('SELECT count(*) FROM (SELECT mid,ms FROM samples GROUP BY mid,ms)'),
        events: count('SELECT count(*) FROM events'),
        rosterErrors: count(`SELECT count(*) FROM matches m WHERE
          (SELECT count(*) FROM players p WHERE p.mid=m.mid) != 10 OR
          NOT EXISTS(SELECT 1 FROM players p WHERE p.mid=m.mid AND p.pid=m.me)`),
        eventErrors: count(`SELECT count(*) FROM players p JOIN matches m USING(mid) WHERE m.complete=1 AND
          (p.kills != (SELECT count(*) FROM events e WHERE e.mid=p.mid AND e.actor=p.pid AND e.kind='CHAMPION_KILL')
          OR p.deaths != (SELECT count(*) FROM events e WHERE e.mid=p.mid AND e.victim=p.pid AND e.kind='CHAMPION_KILL'))`)
      };
    },
    close: () => db.close()
  };
}
