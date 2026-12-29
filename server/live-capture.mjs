import { connect, discover, safeError } from './lcu-connector.mjs';
import { archiveLive, captureMatch } from './live-run.mjs';

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
try {
  const credentials = await discover();
  if (!credentials) throw Error('WAITING_FOR_CLIENT');
  const api = connect(credentials);
  const result = process.argv[2] === '--import'
    ? await archiveLive(api, process.argv[3])
    : await captureMatch(api, stop.signal, data => console.log(JSON.stringify(data)));
  if (result) console.log(JSON.stringify(result));
} catch(e) {
  console.error(safeError(e));
  process.exitCode = 1;
}
