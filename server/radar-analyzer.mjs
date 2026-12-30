const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
const rounded = n => Number(n.toFixed(2));
const ranked = r => r.queue === 420 || r.queue === 440;
const end = r => r.started + 1000 * r.seconds;

export function aggregate(rows) {
  const n = rows.length, wins = sum(rows, 'win');
  return { games: n, wins, losses: n - wins, winRate: n ? rounded(wins * 100 / n) : null,
    kda: n ? rounded((sum(rows, 'kills') + sum(rows, 'assists')) / Math.max(1, sum(rows, 'deaths'))) : null };
}

function flashEvidence(rows) {
  const keys = rows.map(r => r.spell1 === 4 ? 'D' : r.spell2 === 4 ? 'F' : null).filter(Boolean);
  const changed = keys.findIndex(key => key !== keys[0]);
  const past = keys.slice(changed);
  const opposite = past.filter(key => key !== keys[0]).length;
  const shift = changed >= 3 && changed <= 5 && past.length >= 10 && opposite / past.length >= 0.85;
  return { D: keys.filter(k => k === 'D').length, F: keys.filter(k => k === 'F').length,
    shift: shift ? { recent: changed, to: keys[0], previous: past.length, opposite } : null };
}

// Input is the current player's own history. Context is optional and never inferred from the last game.
export function analyze(history, { now = Date.now(), champion, role, highRank = false } = {}) {
  const rows = [...history].sort((a,b) => b.started - a.started).slice(0,20);
  const valid = rows.filter(r => !r.remake);
  const ladder = valid.filter(ranked);
  const flash = flashEvidence(ladder);
  const mayhem = valid.filter(r => r.queue === 2400).length;
  const aram = valid.filter(r => r.queue === 450).length + mayhem;
  const tags = [];
  function add(label, evidence) { tags.push({ label, evidence }); }
  if (flash.shift) add('闪现换栏', flash.shift);
  const latest = ladder[0];
  const streak = [];
  for (const row of ladder) {
    if (row.win !== latest.win) break;
    streak.push(row);
  }
  const inWindow = row => now >= end(row) && now - end(row) <= 3 * 3600000;
  const recent = streak.filter(inWindow).length;
  const quick = !!latest && inWindow(latest) && now - end(latest) <= 300000 && latest.deaths >= 7;
  if (latest && !latest.win && streak.length >= 3 && (recent >= 3 || quick))
    add('连败提醒', { consecutive: streak.length, within3h: recent, recentHighDeaths: quick });
  if (role && champion && ladder.length === 20 && ladder.every(r => r.role)) {
    const played = ladder.filter(r => r.role === role).length;
    if (played <= 2 && !ladder.some(r => r.champion === champion)) add('少玩此路', { played, sample: 20 });
  }
  if (valid.length >= 10 && aram / valid.length >= 0.6) {
    add(highRank ? '高段乱斗' : '常玩乱斗', { aram, sample: valid.length });
  }
  if (latest?.win && streak.length >= 4 && streak.every(r => Number.isFinite(r.score)) &&
      sum(streak, 'score') / streak.length >= 8) add('连胜发烫', { consecutive: streak.length });
  if (champion) {
    const pool = valid.filter(r => r.champion === champion);
    if (pool.length >= 6 && sum(pool, 'win') / pool.length >= 0.65) add('绝活英雄', aggregate(pool));
  }
  const recentFive = ladder.slice(0,5);
  return { all: aggregate(rows), effective: aggregate(valid), possibleRemakes: rows.length - valid.length,
    ranked: ladder.length, aram, mayhem, flash, streak: latest ? { win: !!latest.win, count: streak.length } : null,
    deathsPerGame5: recentFive.length === 5 ? sum(recentFive, 'deaths') / 5 : null,
    tags: tags.slice(0,2) };
}

// Count prior same-team appearances only. Never assert a premade party.
export function teammates(history, roster) {
  const counts = new Map();
  for (const row of history.filter(r => !r.remake).slice(0,10)) {
    const others = roster(row.mid).filter(p => p.pid !== row.me && p.team === row.team && p.alias);
    for (const alias of new Set(others.map(p => p.alias))) counts.set(alias, (counts.get(alias) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= 2).map(([alias, games]) => ({ alias, games }));
}

// Evaluate each historical endpoint using only matches available at that time.
export function replay(history) {
  const ordered = [...history].sort((a,b) => b.started - a.started).slice(0,20);
  let longestLossRun = 0, alerts = 0;
  for (const [index, row] of ordered.entries()) {
    if (row.remake || !ranked(row)) continue;
    const result = analyze(ordered.slice(index), { now: end(row) + 60000 });
    if (!result.streak.win) longestLossRun = Math.max(longestLossRun, result.streak.count);
    if (result.tags.some(t => t.label === '连败提醒')) alerts++;
  }
  return { minutesAfterGame: 1, longestLossRun, alerts };
}

// Only issue awards with sufficient evidence. Do not substitute an invented overall score.
export function awards(players, seconds) {
  const output = [];
  const add = (label, p, value) => output.push({ label, pid: p.pid, value: rounded(value) });
  const complete = field => players.every(p => Number.isFinite(p[field]));
  const best = (rows, field, sign = 1) => [...rows].sort((a,b) => sign * (b[field] - a[field]))[0];
  if (players.length !== 10 || seconds < 300) return output;
  const metrics = players.map(p => {
    const team = players.filter(q => q.team === p.team);
    const kills = sum(team, 'kills');
    const efficient = complete('gold') && complete('damage') && p.gold > 0 && sum(team,'damage') > 0 &&
      team.filter(q => q.damage > p.damage).length < 2 && team.filter(q => q.gold > p.gold).length >= 2;
    return { ...p, participation: kills ? (p.kills + p.assists) / kills : null,
      ratio: efficient ? p.damage * sum(team,'gold') / (sum(team,'damage') * p.gold) : null };
  });
  const efficient = best(metrics.filter(p => p.ratio != null), 'ratio');
  if (efficient) add('吃草挤奶', efficient, efficient.ratio);
  const turret = best(players, 'turret');
  if (complete('turret') && turret.turret >= 6000) add('推塔拆迁', turret, turret.turret);
  const quiet = best(metrics, 'participation', -1);
  if (seconds >= 1200 && metrics.every(p => p.participation != null) && quiet.participation < 0.3)
    add('和平使者', quiet, quiet.participation * 100);
  const wards = best(players, 'wards', -1);
  if (seconds >= 1500 && complete('wards') && wards.wards <= 4) add('插眼偏少', wards, wards.wards);
  return output.slice(0,3);
}
