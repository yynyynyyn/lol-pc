import { run } from './radar.mjs';
import { safeError } from './lcu-connector.mjs';

try {
  const result = await run(process.argv.includes('--offline'));
  console.log(JSON.stringify(result, null, 2));
  const a = result.audit;
  if (a && (!a.integrity || a.foreignKeyErrors || a.eventErrors || a.rosterErrors || a.incomplete)) process.exitCode = 1;
  if (result.stats?.errors.length || result.stats?.archived < result.stats?.requested) process.exitCode = 1;
} catch (e) {
  console.error(safeError(e));
  process.exitCode = 1;
}
