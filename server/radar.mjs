import { connect, discover } from './lcu-connector.mjs';
import { openStore } from './match-store.mjs';
import { review, syncHistory } from './sync-history.mjs';

export async function syncAndReview(api, options) {
  const store = openStore();
  try {
    const { rows, stats } = await syncHistory(api, store, options);
    // Do not hide gaps by computing a consecutive streak across missing matches.
    return { stats, ...(rows.length === stats.requested && rows.length ? review(store, rows) : {}) };
  } finally { store.close(); }
}

export async function run(offline) {
  if (offline) {
    const store = openStore();
    try {
      const users = store.db.prepare('SELECT DISTINCT owner FROM matches').all();
      if (users.length !== 1) throw Error(users.length ? 'MULTIPLE_ACCOUNTS_USE_SYNC' : 'NO_HISTORY');
      return { audit: store.audit(), ...review(store, store.history(users[0].owner)) };
    } finally { store.close(); }
  }
  const credentials = await discover();
  if (!credentials) throw Error('WAITING_FOR_CLIENT');
  return syncAndReview(connect(credentials));
}
