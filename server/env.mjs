// Zero-dependency .env loader for server/.env and root .env
import { readFileSync } from 'node:fs';

function parseEnvFile(fileUrl) {
  let text;
  try {
    text = readFileSync(fileUrl, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

export function loadLocalEnv() {
  parseEnvFile(new URL('./.env', import.meta.url));
  parseEnvFile(new URL('../.env', import.meta.url));
}
