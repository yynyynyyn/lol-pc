import { discover, connect, monitor, safeError } from './lcu-connector.mjs';
import { report } from './lcu-report.mjs';
import { watchBP, formatBP } from './bp.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

function log(event) {
  console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));
}

async function once() {
  const credentials = await discover();
  if (!credentials) {
    log({ status: 'WAITING_FOR_CLIENT' });
    return 2;
  }
  const api = connect(credentials);
  const phase = await api.phase();
  if (typeof phase !== 'string' || !/^[A-Za-z]{1,48}$/.test(phase)) throw Error('INVALID_PHASE');
  log({ status: 'CONNECTED', phase });
  const data = await report(api);
  log(data);
  return typeof data.history === 'number' && (!data.history || data.players) ? 0 : 1;
}

async function watch() {
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  let revision = 0;
  let syncing = false;
  let bp;
  let recording = false;
  async function startRecording(api) {
    recording = true;
    try {
      const {captureMatch} = await import('./live-run.mjs');
      const result = await captureMatch(api,controller.signal,log);
      if (result) log({liveArchive:result});
    } catch(e) { log({liveError:safeError(e)}); }
    finally { recording = false; }
  }
  async function refresh(api, phase, current) {
    const valid = () => current === revision && !controller.signal.aborted;
    // Allow the history service to publish the result. It may still show an older game.
    for (const delay of phase === 'EndOfGame' ? [3000, 12000] : [0, 10000]) {
      await sleep(delay, null, { signal: controller.signal }).catch(() => {});
      if (!valid()) return;
      const data = await report(api);
      if (!valid()) return;
      log({ source: 'historyFirst', ...data });
      if (process.argv.includes('--archive') && !syncing && data.history > 0) {
        syncing = true;
        try {
          const { syncAndReview } = await import('./radar.mjs');
          const { stats } = await syncAndReview(api, { active: valid });
          log({ archive: stats });
        } catch (e) { log({ archive: safeError(e) }); }
        finally { syncing = false; }
      }
      if (phase !== 'EndOfGame' && typeof data.history === 'number') break;
    }
  }
  await monitor({ signal: controller.signal, emit(event, api) {
    log(event);
    if (!event.socket) {
      revision++;
      bp?.abort();
      bp = undefined;
    }
    if (event.phase === 'ChampSelect' && process.argv.includes('--bp')) {
      bp = new AbortController();
      const print = process.argv.includes('--pretty') ? result => console.log(formatBP(result)) : log;
      void watchBP(api, AbortSignal.any([controller.signal,bp.signal]), print);
    }
    if (['GameStart','InProgress'].includes(event.phase) && !recording && process.argv.includes('--live'))
      void startRecording(api);
    if (['Lobby', 'None', 'EndOfGame'].includes(event.phase))
      void refresh(api, event.phase, revision);
  } });
}

try {
  if (process.argv.includes('--watch')) await watch();
  else process.exitCode = await once();
} catch (e) {
  log({ status: safeError(e) });
  process.exitCode = 1;
}
