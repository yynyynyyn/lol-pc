import { monitor, safeError } from './lcu-connector.mjs';
import { watchBP } from './bp.mjs';

// A bounded verification run. Persist only aggregate counts if the caller redirects stdout.
const stop = new AbortController();
const timer = setTimeout(() => stop.abort(), 15 * 60 * 1000);
process.once('SIGINT', () => stop.abort());
function log(data) {
  console.log(JSON.stringify({ at:new Date().toISOString(), ...data }));
}

let session, entered = false;
try {
  await monitor({ signal:stop.signal, interval:1500, emit(event, api) {
    log(event);
    if (event.socket) return;
    session?.abort();
    if (entered && event.phase && event.phase !== 'ChampSelect') {
      stop.abort();
      return;
    }
    if (event.phase !== 'ChampSelect') return;
    entered = true;
    session = new AbortController();
    const start = performance.now();
    void watchBP(api, AbortSignal.any([stop.signal, session.signal]), ({bp,elapsedMs}) => {
      if (bp.error) return log({ error:bp.error });
      const states = {};
      for (const s of bp.slots) states[s.state] = (states[s.state] ?? 0) + 1;
      log({ received:bp.received, analyzed:bp.analyzed, states,
        others:bp.slots.filter(s => !s.mine && s.state === 'OK').length,
        tags:bp.slots.reduce((n,s) => n + (s.tags?.length ?? 0),0),
        elapsedMs, sincePhaseMs:Math.round(performance.now()-start) });
    });
  } });
} catch (e) { log({ error:safeError(e) }); }
finally { clearTimeout(timer); stop.abort(); log({ done:true, entered }); }
