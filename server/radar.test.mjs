import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, normalize, coordinates } from './match-store.mjs';
import { syncHistory, review } from './sync-history.mjs';
import { analyze, teammates, awards, replay } from './radar-analyzer.mjs';

const now = 1800000000000;
function history(n = 20) {
  return Array.from({length:n}, (_, i) => ({
    started: now - (i + 1) * 1800000, seconds: 1700, queue: 420,
    win: 0, kills: 1, deaths: 7, assists: 1, champion: 2, spell1: 4, spell2: 14, role: 'TOP'
  }));
}
test('flash change requires a long baseline and a consistent recent run', () => {
  const rows = history();
  const reverse = r => Object.assign(r, {spell1: 14, spell2: 4});
  rows.slice(0,3).forEach(reverse);
  assert.equal(analyze(rows, {now}).flash.shift.to, 'F');
  assert.equal(analyze(rows.slice(0,12), {now}).flash.shift, null);
  rows.slice(3,6).forEach(reverse);
  assert.equal(analyze(rows, {now}).flash.shift, null);
  rows.forEach(r => r.spell2 = 7);
  assert.equal(analyze(rows, {now}).flash.F, 0);
});

test('ranked loss triggers expire, suspected remake retained separately', () => {
  const rows = history(4);
  rows[1].remake = 1;
  rows[1].win = 1;
  const a = analyze(rows, {now});
  assert.equal(a.all.wins, 1);
  assert.equal(a.effective.games, 3);
  assert.equal(a.tags[0].label, '连败提醒');
  assert.deepEqual(analyze(rows, {now: now + 86400000}).tags, []);
  rows[2].started -= 86400000;
  rows[3].started -= 86400000;
  assert.equal(analyze(rows, {now: now + 200000}).tags.length, 1);
  assert.equal(analyze(rows, {now: now + 200001}).tags.length, 0);
  assert.equal(analyze([]).all.winRate, null);
});

test('historical alerts do not leak into the present or count remakes', () => {
  const rows = history(7);
  rows[0].win = 1;
  rows[3].remake = 1;
  assert.deepEqual(replay(rows.reverse()), { minutesAfterGame: 1, longestLossRun: 5, alerts: 3 });
  assert.deepEqual(analyze(rows, {now}).tags, []);
});

test('mode, role and champion rules need their context', () => {
  const rows = history();
  assert.equal(analyze(rows, {now, role:'JUNGLE', champion:3}).tags[1].label, '少玩此路');
  rows[0].role = null;
  assert.equal(analyze(rows, {now, role:'JUNGLE', champion:3}).tags.length, 1);
  rows.forEach(r => r.win = 1);
  assert.equal(analyze(rows, {champion:2}).tags[0].label, '绝活英雄');
  rows.slice(0,12).forEach(r => r.queue = 450);
  assert.equal(analyze(rows).tags[0].label, '常玩乱斗');
  assert.equal(analyze(rows).ranked, 8);
});

function fixture() {
  const self = { puuid:'synthetic-account' };
  const participants = Array.from({length:10}, (_,i) => ({
    participantId:i+1, teamId:i<5?100:200, championId:i+1, spell1Id:4, spell2Id:7,
    stats:{ win:i<5, kills:+(i===0), deaths:+(i===5), assists:0, damageDealtToTurrets: i*1000 }
  }));
  const participantIdentities = participants.map(({participantId}, i) => ({
    participantId, player:i===0?self:{puuid:'synthetic-'+i}
  }));
  const game = { gameId:12, queueId:420, platformId:'test', gameCreation:now, gameDuration:1800,
    participantIdentities, participants };
  const last = { timestamp:1800222, participantFrames:participants.map(({participantId})=>({participantId})),
    events:[{type:'CHAMPION_KILL', timestamp:100, killerId:1, victimId:6, position:{x:22,y:45}}] };
  const timeline = {frames:[last]};
  const api = { self:async()=>self, games:async()=>({games:{games:[game]}}),
    game:async(_,isTimeline)=>isTimeline?timeline:game };
  return {self, game, api, timeline};
}

test('transaction rollback, incomplete timeline repair, repeat sync and offline review', async t => {
  const store = openStore(':memory:');
  t.after(()=>store.close());
  const {self, game, api, timeline} = fixture();
  const record = normalize(self,game,game);
  const coords = coordinates(record,timeline,12);
  coords.samples.push(coords.samples[0]);
  assert.throws(()=>store.save(record,coords));
  assert.equal(store.history(record.owner).length,0);
  const first = await syncHistory({...api, game: async (_,tl)=>tl?null:game},store);
  assert.equal(first.stats.timelines,0);
  assert.equal(first.stats.added,1);
  const next = await syncHistory(api,store);
  assert.equal(next.stats.timelines,1);
  assert.equal(next.stats.added,0);
  const again = await syncHistory({...api, game:async()=>assert.fail('cache miss')},store);
  assert.equal(again.stats.cached,1);
  assert.equal(store.roster(record.key).length,10);
  assert.equal(store.db.prepare('SELECT count(*) n FROM events').get().n,1);
  assert.deepEqual(store.db.pragma('foreign_key_check'),[]);
  assert.equal(store.audit().eventErrors,0);
  store.db.prepare('UPDATE events SET actor=0').run();
  assert.equal(store.audit().eventErrors,1);
  assert.equal(JSON.stringify(review(store,next.rows)).includes(self.puuid),false);
  assert.equal(awards(store.roster(record.key),1800)[0].value,9000);
  assert.equal(store.db.serialize().includes(Buffer.from(self.puuid)),false);
});

test('wrong match, event mismatch, account isolation and teammate evidence', () => {
  const {self, game, timeline} = fixture();
  assert.throws(()=>normalize(self,game,{...game,gameId:99}),/MATCH_MISMATCH/);
  const record = normalize(self,game,game);
  const other = normalize(game.participantIdentities[1].player,game,game);
  assert.notEqual(record.key,other.key);
  timeline.frames[0].events[0].killerId = 2;
  assert.throws(()=>coordinates(record,timeline,12),/EVENT_MISMATCH/);
  const roster = () => [{pid:1, team:100, alias:'me'}, {pid:2,team:100,alias:'friend'},
    {pid:3,team:200,alias:'enemy'}];
  const row = {me:1,team:100};
  assert.deepEqual(teammates([row,row], roster),[{alias:'friend',games:2}]);
});
