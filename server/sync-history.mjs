import { keys, normalize, coordinates } from './match-store.mjs';
import { safeError } from './lcu-connector.mjs';
import { analyze, awards, teammates, replay } from './radar-analyzer.mjs';

export async function syncHistory(api, store, { active = () => true } = {}) {
  const self = await api.self();
  const list = (await api.games(self.puuid))?.games?.games;
  if (!Array.isArray(list)) throw Error('INVALID_HISTORY');
  const games = list.slice(0, 20);
  const owner = games.length ? keys(self, games[0]).owner : null;
  const selected = new Set();
  const stats = { requested: games.length, added: 0, cached: 0, errors: [] };
  for (const [index, entry] of games.entries()) {
    if (!active()) throw Error('INTERRUPTED');
    try {
      const identity = keys(self, entry);
      if (identity.owner !== owner || selected.has(identity.key)) throw Error('INVALID_HISTORY');
      selected.add(identity.key);
      if (store.complete(identity.key)) {
        stats.cached++;
        continue;
      }
      const id = String(entry.gameId);
      const record = normalize(self, entry, await api.game(id));
      let timeline;
      try { timeline = coordinates(record, await api.game(id, true), id); }
      catch (e) { stats.errors.push({ at: index + 1, timeline: safeError(e) }); }
      if (store.save(record, timeline)) stats.added++;
    } catch (e) { stats.errors.push({ at: index + 1, match: safeError(e) }); }
  }
  const rows = owner ? store.history(owner).filter(r => selected.has(r.mid)) : [];
  stats.archived = rows.length;
  stats.timelines = rows.filter(r => r.complete).length;
  return { rows, stats };
}

export function review(store, rows) {
  return {
    analysis: analyze(rows),
    replay: replay(rows),
    repeatedTeammates: teammates(rows, store.roster).map(p => p.games).sort((a,b) => b-a),
    lastAwards: rows.length ? awards(store.roster(rows[0].mid), rows[0].seconds) : []
  };
}
