import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { get } from 'node:https';
import WebSocket from 'ws';

const riotCA = readFileSync(new URL('./riotgames.pem', import.meta.url));
const host = '127.0.0.1';
const phasePath = '/lol-gameflow/v1/gameflow-phase';
const history = '/lol-match-history/v1';
const discovery = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$clients = @(Get-CimInstance Win32_Process -Filter "Name='LeagueClientUx.exe'")
if (!$clients.Count) { return }
if ($clients.Count -ne 1) { throw 'multiple clients' }
$p = $clients[0]
$port = [regex]::Match($p.CommandLine,'--app-port=(\d+)').Groups[1].Value
$token = [regex]::Match($p.CommandLine,'--remoting-auth-token=([^\s"]+)').Groups[1].Value
if (!$port -or !$token) {
  $path = Join-Path (Split-Path $p.ExecutablePath) 'lockfile'
  $fields = (Get-Content -Raw -LiteralPath $path).Trim().Split(':')
  if ($fields.Count -ne 5 -or $fields[4] -ne 'https') { throw 'invalid lockfile' }
  $port = $fields[2]
  $token = $fields[3]
}
@{port=$port;token=$token} | ConvertTo-Json -Compress
`;

export async function discover() {
  if (process.platform !== 'win32') throw Error('WINDOWS_ONLY');
  try {
    const { stdout } = await promisify(execFile)('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', discovery],
      { windowsHide: true, timeout: 8000 });
    return stdout.trim() ? JSON.parse(stdout) : null;
  } catch {
    // Never propagate the command, stdout or lockfile contents.
    throw Error('DISCOVERY_FAILED');
  }
}

export function connect({ port, token }, ca = riotCA) {
  if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535 ||
      typeof token !== 'string' || !/^[!-~]+$/.test(token)) throw Error('INVALID_CLIENT');
  const headers = { Authorization: 'Basic ' + Buffer.from('riot:' + token).toString('base64') };
  const opts = { ca, headers, rejectUnauthorized: true, agent: false };
  function read(path, signal, binary=false) {
    return new Promise((resolve, reject) => {
      const req = get({ ...opts, host, port: +port, path, signal }, res => {
        res.on('error', () => reject(Error('RESPONSE_ERROR')));
        if (res.statusCode !== 200) {
          res.destroy();
          return reject(Error('HTTP_' + res.statusCode));
        }
        let size = 0;
        const chunks = [];
        res.on('data', chunk => {
          size += chunk.length;
          if (size > 16 * 1024 * 1024) {
            reject(Error('RESPONSE_TOO_LARGE'));
            req.destroy();
          } else chunks.push(chunk);
        });
        res.on('end', () => {
          try { resolve(binary ? Buffer.concat(chunks) : JSON.parse(Buffer.concat(chunks).toString())); }
          catch { reject(Error('INVALID_JSON')); }
        });
      });
      const timer = setTimeout(() => req.destroy(Object.assign(Error('TIMEOUT'), {code:'ETIMEDOUT'})), 6000);
      req.on('close', () => clearTimeout(timer));
      req.on('error', e => reject(Error(e.code || 'CONNECTION_FAILED')));
    });
  }
  function player(id) {
    if (typeof id !== 'string' || !/^[\w-]{1,160}$/.test(id) || /^[0-]+$/.test(id)) throw Error('INVALID_PLAYER');
    return id;
  }
  return {
    rank: (id,signal) => read('/lol-ranked/v1/ranked-stats/' + player(id),signal),
    profile: (id,signal) => read('/lol-summoner/v2/summoners/puuid/' + player(id),signal),
    icon: (type,id) => {
      if(!['champion-icons','profile-icons'].includes(type)||!Number.isSafeInteger(id)||id<0) throw Error('INVALID_ICON');
      return read('/lol-game-data/assets/v1/'+type+'/'+id+(type==='profile-icons'?'.jpg':'.png'),undefined,true);
    },
    mastery: (id,signal) => read('/lol-champion-mastery/v1/' + player(id) + '/champion-mastery',signal),
    phase: () => read(phasePath),
    session: () => read('/lol-gameflow/v1/session'),
    myRank: () => read('/lol-ranked/v1/current-ranked-stats'),
    myMastery: () => read('/lol-champion-mastery/v1/local-player/champion-mastery'),
    endStats: () => read('/lol-end-of-game/v1/eog-stats-block'),
    champSelect: signal => read('/lol-champ-select/v1/session', signal),
    self: signal => read('/lol-summoner/v1/current-summoner', signal),
    games: (puuid, signal, begin=0, count=20) => {
      if (!Number.isSafeInteger(begin) || begin<0 || begin>100 || ![20,40].includes(count)) throw Error('INVALID_PAGE');
      return read(history + '/products/lol/' + player(puuid) + '/matches?begIndex='+begin+'&endIndex='+(begin+count-1), signal);
    },
    game: (id, timeline = false) => {
      if (!/^\d+$/.test(id)) throw Error('INVALID_GAME');
      return read(history + (timeline ? '/game-timelines/' : '/games/') + id);
    },
    subscribe(onPhase, onState) {
      const ws = new WebSocket('wss://' + host + ':' + port + '/',
        { ...opts, handshakeTimeout: 5000, maxPayload: 16 * 1024 * 1024 });
      ws.on('open', () => {
        ws.send(JSON.stringify([5, 'OnJsonApiEvent']));
        onState('WS_OPEN');
      });
      ws.on('message', raw => {
        let message;
        try { message = JSON.parse(raw.toString()); } catch { return; }
        if (message?.[0] === 8 && message[1] === 'OnJsonApiEvent' &&
            message[2]?.uri === phasePath) onPhase(message[2].data);
      });
      ws.on('error', () => ws.terminate());
      ws.on('close', () => onState('WS_CLOSED'));
      return ws;
    }
  };
}

export function safeError(e) {
  return /^[A-Z][A-Z_0-9]{1,64}$/.test(e?.message) ? e.message : 'UNKNOWN_ERROR';
}

// Re-discover after HTTPS failures. A broken socket alone falls back to polling.
export async function monitor({ emit, find = discover, create = connect, interval = 3000, signal }) {
  const { setTimeout: sleep } = await import('node:timers/promises');
  let api, ws, phase, status, revision = 0;
  function state(value) {
    if (value !== status) emit({ status: status = value });
  }
  function change(value, via) {
    if (typeof value !== 'string' || !/^[A-Za-z]{1,48}$/.test(value)) return;
    revision++;
    if (phase !== value) emit({ phase: phase = value, via }, api);
  }
  function reset() {
    const old = ws;
    ws = api = phase = undefined;
    old?.terminate();
  }
  try {
    while (!signal.aborted) {
      try {
        if (!api) {
          const credentials = await find();
          if (credentials) api = create(credentials);
          else state('WAITING_FOR_CLIENT');
        }
        if (api && !signal.aborted) {
          const before = revision;
          const value = await api.phase();
          if (signal.aborted) break;
          if (typeof value !== 'string' || !/^[A-Za-z]{1,48}$/.test(value)) throw Error('INVALID_PHASE');
          state('CONNECTED');
          if (revision === before) change(value, 'HTTPS');
          if (!ws && !signal.aborted) {
            const socket = api.subscribe(v => { if (ws === socket) change(v, 'WSS'); }, status => {
              if (ws !== socket) return;
              if (status === 'WS_CLOSED') ws = undefined;
              emit({ socket: status });
            });
            ws = socket;
          }
        }
      } catch (e) {
        reset();
        state(safeError(e));
      }
      await sleep(interval, null, { signal }).catch(() => {});
    }
  } finally { reset(); }
}
