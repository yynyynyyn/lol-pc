import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:https';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { connect, monitor } from './lcu-connector.mjs';
import { report } from './lcu-report.mjs';

function certificate() {
  const cwd = mkdtempSync(join(tmpdir(), 'radar-test-'));
  try {
    let openssl = 'openssl';
    if (process.platform === 'win32') {
      const git = execFileSync('where.exe', ['git.exe'], { encoding: 'utf8' }).split(/\r?\n/)[0];
      openssl = resolve(git, '../../usr/bin/openssl.exe');
    }
    execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1',
      '-keyout', 'key.pem', '-out', 'cert.pem'], { cwd, stdio: 'pipe' });
    return { key: readFileSync(join(cwd, 'key.pem')), cert: readFileSync(join(cwd, 'cert.pem')) };
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

const self = { puuid: randomUUID() };
const first = {
  gameId: 42, gameDuration: 1800,
  participantIdentities: [{ participantId: 2, player: self }],
  participants: [{ participantId: 1 }, { participantId: 2, championId: 33,
    stats: { kills: 2, deaths: 1, assists: 8, win: true } }]
};
const timeline = { frames: [{ timestamp: 840000, participantFrames: { 2: { totalGold: 5000 } },
  events: [{ type: 'CHAMPION_KILL', timestamp: 810000, position: { x: 4, y: 5 } },
    { type: 'WARD_PLACED', timestamp: 820000 }] }] };

test('missing information stays distinct from zero games and mismatched identities', async () => {
  const api = { self: async () => self, games: async () => ({ games: { games: [] } }) };
  assert.deepEqual(await report(api), { self: 'OK', history: 0 });
  api.games = async () => null;
  assert.equal((await report(api)).history, 'INVALID_HISTORY');
  api.games = async () => ({ games: { games: [first] } });
  api.game = async (id, isTimeline) => isTimeline ? null : { ...first, participantIdentities: [] };
  const data = await report(api);
  assert.equal(data.detail, 'PLAYER_MISMATCH');
  assert.equal(data.timeline, 'INVALID_TIMELINE');
  api.game = async () => ({ gameId: 999 });
  assert.equal((await report(api)).detail, 'GAME_MISMATCH');
  api.game = async () => ({ ...first, gameDuration: 10 });
  assert.equal((await report(api)).detail, 'STATS_MISMATCH');
});

test('near-minute actual frame, no estimation for missing or ambiguous matchups', async () => {
  const timeline = { lane: 'BOTTOM', role: 'SUPPORT' };
  const game = { ...first, participants: first.participants.map((p, i) => ({
    ...p, teamId: i ? 100 : 200, timeline
  })) };
  const frame = { timestamp: 840227, participantFrames: {
    1: { participantId: 1, totalGold: 4000, xp: 3000, minionsKilled: 20, jungleMinionsKilled: 1 },
    2: { participantId: 2, totalGold: 3900, xp: 3200, minionsKilled: 12, jungleMinionsKilled: 3 }
  } };
  const run = async () => (await report({ self: async () => self,
    games: async () => ({ games: { games: [first] } }),
    game: async (_, isTimeline) => isTimeline ? { frames: [frame] } : game })).timeline;
  assert.deepEqual((await run()).matchup, { goldDiff: -100, xpDiff: 200, csDiff: -6 });
  game.participants.push({ participantId: 3, teamId: 200, timeline });
  assert.equal((await run()).matchup, null);
  frame.timestamp = 841001;
  assert.equal((await run()).minute14, false);
  frame.timestamp = 208000;
  assert.equal((await run()).frameMs, null);
});

test('loopback HTTPS, WSS, polling, restart and token rotation', { timeout: 15000 }, async t => {
  const tls = certificate();
  let token = randomUUID(), phase = 'Lobby';
  const authorized = req => req.headers.authorization === 'Basic ' + Buffer.from('riot:' + token).toString('base64');
  const server = createServer(tls, (req, res) => {
    assert.equal(req.method, 'GET');
    if (!authorized(req)) return res.writeHead(401).end();
    const endpoints = {
      '/lol-gameflow/v1/gameflow-phase': phase,
      '/lol-champ-select/v1/session': {localPlayerCellId:0,myTeam:[{cellId:0}]},
      '/lol-summoner/v1/current-summoner': self,
      ['/lol-match-history/v1/products/lol/' + self.puuid + '/matches?begIndex=0&endIndex=19']: { games: { games: [first] } },
      '/lol-match-history/v1/games/42': first,
      '/lol-match-history/v1/game-timelines/42': timeline
    };
    if (!(req.url in endpoints)) return res.writeHead(404).end();
    res.end(JSON.stringify(endpoints[req.url]));
  });
  const wss = new WebSocketServer({ server });
  const stop = new AbortController();
  t.after(() => {
    stop.abort();
    for (const socket of wss.clients) socket.terminate();
    wss.close();
    server.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const credentials = () => ({ port: server.address().port, token });
  const create = c => connect(c, tls.cert);
  await assert.rejects(connect(credentials()).phase());
  const api = create(credentials());
  assert.equal((await api.champSelect()).myTeam.length,1);
  assert.throws(() => api.games('../outside'));
  assert.throws(() => api.game('1/other'));
  const data = await report(api);
  assert.equal(data.history, 1);
  assert.equal(data.detail.assists, 8);
  assert.deepEqual(data.timeline, { frames: 1, minute14: true, frameMs: 840000, matchup: null,
    killPositions: 1, wardEvents: 1, wardPositions: 0 });
  assert.ok(!JSON.stringify(data).includes(self.puuid));
  const events = [];
  let connections = 0, checks = 0;
  wss.on('connection', (socket, req) => {
    assert.ok(authorized(req));
    socket.on('message', raw => {
      assert.deepEqual(JSON.parse(raw), [5, 'OnJsonApiEvent']);
      connections++;
      if (connections === 1) {
        for (const value of ['ReadyCheck', 'ChampSelect', 'ChampSelect', 'InProgress']) {
          socket.send(JSON.stringify([8, 'OnJsonApiEvent', { uri: '/lol-gameflow/v1/gameflow-phase', data: value }]));
        }
        phase = 'InProgress';
        socket.close();
      } else if (connections === 2) {
        token = randomUUID();
        phase = 'EndOfGame';
      }
    });
  });
  await monitor({ create, interval: 50, signal: stop.signal,
    find: async () => checks++ ? credentials() : null,
    emit(event) {
      events.push(event);
      if (event.phase === 'EndOfGame') stop.abort();
    } });
  assert.deepEqual(events.map(e => e.phase).filter(Boolean), ['Lobby', 'ReadyCheck', 'ChampSelect', 'InProgress', 'EndOfGame']);
  assert.equal(events[0].status, 'WAITING_FOR_CLIENT');
  assert.equal(events.find(e => e.phase === 'Lobby').via, 'HTTPS');
  assert.equal(events.find(e => e.phase === 'ChampSelect').via, 'WSS');
  assert.ok(events.some(e => e.status === 'HTTP_401'));
  assert.ok(events.some(e => e.socket === 'WS_CLOSED'));
  assert.ok(!JSON.stringify(events).includes(token));
});
