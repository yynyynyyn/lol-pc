import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveRegion } from './regions.mjs';
import { stripHtml } from './dictionaries.mjs';
import { parseListMatch, parseMatchDetail } from './providers/lzyumi.mjs';
import { buildInsights } from './insights.mjs';
import { buildPlayerDna } from './dna.mjs';
import { createApiServer } from './api-server.mjs';
import { LolDataService } from './service.mjs';

// 1. Offline unit tests: region resolution
assert.equal(resolveRegion('联盟一区')?.areaId, 3);
assert.equal(resolveRegion('NJ100')?.areaId, 3);
assert.equal(resolveRegion('3')?.areaId, 3);
assert.equal(resolveRegion('艾欧尼亚')?.areaId, 1);
assert.equal(resolveRegion('电一')?.areaId, 1);
assert.equal(resolveRegion('峡谷之巅')?.areaId, 31);
assert.equal(resolveRegion('黑色玫瑰')?.areaId, 14);
assert.equal(resolveRegion('不存在的大区'), null);

// 2. Offline unit tests: HTML/XSS stripping & snapshot parsing
assert.equal(stripHtml('<gotype style="color:red">破晶</gotype>'), '破晶');
assert.equal(stripHtml('水晶巫灵 泽拉斯<br>（神话）'), '水晶巫灵 泽拉斯 （神话）');
assert.ok(!stripHtml('<img src=x onerror=alert(1)>测试').includes('<'));

const rawList = JSON.parse(
  await readFile(new URL('./out/2026-12-29T01-55-21-501Z/source.json', import.meta.url), 'utf8')
);
const parsedFirst = parseListMatch(rawList.data[0]);
assert.equal(parsedFirst.champion, '星界游神 · 巴德');
assert.equal(parsedFirst.position, '辅助');
assert.equal(parsedFirst.mode, '单双排');
assert.equal(parsedFirst.partyLabel, '单排');
assert.equal(parsedFirst.endMethod, '破晶');
assert.equal(parsedFirst.listScore, 8.81);
assert.equal(parsedFirst.possibleRemake, false);
assert.equal(parseListMatch(rawList.data[2]).possibleRemake, true);

const rawDetail = JSON.parse(
  await readFile(new URL('./out/detail-2026-12-29T02-00-49-673Z/source.json', import.meta.url), 'utf8')
);
const parsedDetail = parseMatchDetail(rawDetail.detail, { gameId: rawDetail.first.gameId, areaId: 3 });
assert.equal(parsedDetail.players.length, 10);
assert.equal(parsedDetail.teams.length, 2);
const jinx = parsedDetail.players.find(p => p.championId === 222);
assert.ok(jinx);
assert.equal(jinx.rank, '大师Ⅰ 577点');
assert.equal(jinx.killParticipationPct, 42);
assert.ok(jinx.damageSharePct > 0);
assert.deepEqual(
  jinx.spells.map(s => s.name),
  ['屏障', '闪现']
);
assert.equal(jinx.runes[0].name, '致命节奏');
assert.equal(jinx.runes[0].isKeystone, true);
assert.ok(!JSON.stringify(parsedDetail).includes('<gotype'));
assert.ok(!JSON.stringify(parsedDetail).includes('<br>'));
const parsedAll = rawList.data.map(parseListMatch);
const snapInsights = buildInsights(parsedAll);
assert.equal(snapInsights.breakdown.scored, 20);
assert.equal(
  snapInsights.breakdown.carry.count +
    snapInsights.breakdown.carried.count +
    snapInsights.breakdown.heroLoss.count +
    snapInsights.breakdown.intLoss.count,
  20
);
assert.ok(snapInsights.identity.title);
assert.equal(snapInsights.evolution.canCompare, true);
assert.equal(snapInsights.evolution.series.length, 20);
console.log(
  '[PASS] Offline unit, snapshot & evolution tests -> identity:',
  snapInsights.identity.title,
  '| headline:',
  snapInsights.evolution.headline
);

// 2b. Offline unit tests: Player DNA engine (insufficient guard + full 6-axis computation)
const dnaInsufficient = buildPlayerDna({
  player: { riotId: rawDetail.nameInfoNew, region: '联盟一区', areaId: 3 },
  eligibleMatches: [parsedFirst],
  detailPairs: [{ listMatch: parsedFirst, detail: parsedDetail }],
  rankedOnly: true,
});
assert.equal(dnaInsufficient.sufficient, false);
assert.equal(dnaInsufficient.minRequired, 3);

const dnaSnap = buildPlayerDna({
  player: { riotId: rawDetail.nameInfoNew, region: '联盟一区', areaId: 3 },
  eligibleMatches: [parsedFirst, parsedFirst, parsedFirst, parsedFirst],
  detailPairs: [
    { listMatch: parsedFirst, detail: parsedDetail },
    { listMatch: parsedFirst, detail: parsedDetail },
    { listMatch: parsedFirst, detail: parsedDetail },
    { listMatch: parsedFirst, detail: parsedDetail },
  ],
  rankedOnly: true,
  requestedScan: 20,
});
assert.equal(dnaSnap.sufficient, true);
assert.equal(dnaSnap.axes.length, 6);
assert.ok(dnaSnap.composite.ovr >= 35 && dnaSnap.composite.ovr <= 99);
assert.ok(dnaSnap.archetype.title && dnaSnap.archetype.eng);
assert.equal(dnaSnap.quadrant.playerPoints.length, 4);
assert.equal(dnaSnap.matchupSeries.length, 4);
assert.equal(dnaSnap.paceSplits.length, 3);
assert.equal(dnaSnap.capabilities.spatialHeatmap, false);
console.log(
  `[PASS] Offline Player DNA engine -> OVR=${dnaSnap.composite.ovr} (${dnaSnap.composite.grade}), archetype=${dnaSnap.archetype.title}, badges=${dnaSnap.badges.length}`
);

// 3. End-to-end HTTP API tests (live query + pagination + arbitrary match detail + persistent cache hit)
const service = new LolDataService();
const server = createApiServer({ service });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  // /api/regions
  const regRes = await fetch(`${baseUrl}/api/regions`).then(r => r.json());
  assert.equal(regRes.ok, true);
  assert.ok(regRes.regions.length >= 8);

  // Invalid param returns 400
  const badRes = await fetch(`${baseUrl}/api/player?id=badformat&region=联盟一区`);
  assert.equal(badRes.status, 400);

  // Live player query with count=30 (pagination!)
  const pRes = await fetch(
    `${baseUrl}/api/player?id=${encodeURIComponent('最近喜欢叉烧酥#65853')}&region=${encodeURIComponent('联盟一区')}&count=30`
  ).then(r => r.json());
  assert.equal(pRes.ok, true);
  assert.equal(pRes.player.areaId, 3);
  assert.equal(pRes.player.privacy, 'PUBLIC');
  assert.equal(pRes.player.privacyLabel, '生涯公开');
  assert.ok(pRes.summary.insights?.all?.identity?.title);
  assert.ok(pRes.summary.insights?.excludingPossibleRemakes?.evolution?.headline);
  assert.ok(pRes.matches.length >= 21, `Expected >20 matches for pagination, got ${pRes.matches.length}`);
  assert.ok(pRes.summary.champions.length > 0);
  console.log(
    `[PASS] Live /api/player count=30 -> returned ${pRes.matches.length} matches via ${pRes.meta.provider}/${pRes.meta.mirror} (${pRes.meta.elapsedMs}ms)`
  );

  // Live 2nd match detail (arbitrary gameId, not just 1st match!)
  const targetMatch = pRes.matches[1];
  const m1 = await fetch(
    `${baseUrl}/api/match?gameId=${encodeURIComponent(targetMatch.gameId)}&openId=${encodeURIComponent(pRes.player.openId)}&areaId=${pRes.player.areaId}`
  ).then(r => r.json());
  assert.equal(m1.ok, true, `Match detail failed: ${JSON.stringify(m1)}`);
  assert.equal(m1.match.players.length, 10);
  assert.ok(m1.match.players.some(p => p.rank));
  assert.ok(m1.match.players.every(p => p.spells.length === 2 && p.spells[0].name !== '未知'));
  console.log(
    `[PASS] Live /api/match (index=1, gameId=${targetMatch.gameId}) -> 10 players, cached=${m1.meta.cached}`
  );

  // Second request for the same match must hit cache fast
  const t0 = Date.now();
  const m2 = await fetch(
    `${baseUrl}/api/match?gameId=${encodeURIComponent(targetMatch.gameId)}&openId=${encodeURIComponent(pRes.player.openId)}&areaId=${pRes.player.areaId}`
  ).then(r => r.json());
  const cacheMs = Date.now() - t0;
  assert.equal(m2.ok, true);
  assert.equal(m2.meta.cached, true);
  assert.deepEqual(m2.match.players, m1.match.players);
  console.log(`[PASS] Cached /api/match hit in ${cacheMs}ms (layer=${m2.meta.cacheLayer})`);

  // Live /api/companions scan (5 matches)
  const compRes = await fetch(
    `${baseUrl}/api/companions?id=${encodeURIComponent('最近喜欢叉烧酥#65853')}&region=${encodeURIComponent('联盟一区')}&scan=5`
  ).then(r => r.json());
  assert.equal(compRes.ok, true);
  assert.equal(compRes.scanned.rankedOnly, true);
  assert.ok(compRes.scanned.completed >= 1);
  assert.ok(compRes.worstTeammates.length >= 1);
  assert.ok(compRes.bestTeammates.length >= 1);
  console.log(
    `[PASS] Live /api/companions scan=5 -> completed=${compRes.scanned.completed}, worst=${compRes.worstTeammates[0].name}(${compRes.worstTeammates[0].avgScore}), best=${compRes.bestTeammates[0].name}(${compRes.bestTeammates[0].avgScore})`
  );

  // Live /api/dna (scan=5, reuses persistent match cache from companions above)
  const dnaRes = await fetch(
    `${baseUrl}/api/dna?id=${encodeURIComponent('最近喜欢叉烧酥#65853')}&region=${encodeURIComponent('联盟一区')}&scan=5`
  ).then(r => r.json());
  assert.equal(dnaRes.ok, true);
  assert.equal(dnaRes.dna.sufficient, true);
  assert.equal(dnaRes.dna.axes.length, 6);
  assert.ok(dnaRes.dna.scope.detailGames >= 3);
  assert.ok(dnaRes.dna.composite.ovr >= 35 && dnaRes.dna.composite.ovr <= 99);
  console.log(
    `[PASS] Live /api/dna scan=5 -> OVR=${dnaRes.dna.composite.ovr} (${dnaRes.dna.composite.grade}), archetype=${dnaRes.dna.archetype.title}, detailGames=${dnaRes.dna.scope.detailGames}, cached=${dnaRes.dna.scope.cachedMatches}`
  );

  // /api/health reports provider & cache stats
  const health = await fetch(`${baseUrl}/api/health`).then(r => r.json());
  assert.equal(health.ok, true);
  assert.ok(health.caches.playerList.size >= 1);
  console.log('[PASS] /api/health:', JSON.stringify(health.caches));
} finally {
  server.close();
}
