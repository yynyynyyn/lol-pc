import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { keys, openStore } from './match-store.mjs';
import { cleanFrame } from './live-run.mjs';
import { liveEvents } from './live-events.mjs';
import { prepareFrames, importCapture, readReplay } from './live-store.mjs';
import { currentContext, endSnapshot } from './live-session.mjs';
import { buildReport, writeReport } from './replay-report.mjs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';

const heroes=createRequire(import.meta.url)('./heroes.json');
function fixture() {
  const ids=[90,80,92,18,79,58,99,81,7,31];
  const roster=ids.map((champion,i)=>({champion,team:i<5?100:200,role:['TOP','UTILITY','MIDDLE','BOTTOM','JUNGLE'][i%5]}));
  const allPlayers=roster.map((p,i)=>({
    team:i<5?'ORDER':'CHAOS',championName:heroes[p.champion].split(' · ')[0],
    position:p.role,riotId:'sample'+i+'#123',riotIdGameName:'sample'+i,
    items:[],level:1,scores:{kills:+(i===6),deaths:+(i===1),assists:0,creepScore:0,wardScore:0}
  }));
  const j={activePlayer:{riotId:allPlayers[6].riotId,championStats:{currentHealth:999},
    abilities:{E:{abilityLevel:1},Q:{abilityLevel:0}}},allPlayers,gameData:{gameTime:1,mapNumber:11},
    events:{Events:[{EventID:0,EventTime:0.5,EventName:'ChampionKill',KillerName:'sample6',VictimName:'sample1'}]}};
  const self={puuid:'account6'};
  const participants=roster.map((p,i)=>({participantId:i+1,championId:p.champion,teamId:p.team,
    stats:{...allPlayers[i].scores,win:i>=5,totalDamageTaken:3000}}));
  const game={gameId:78,platformId:'TEST',gameCreation:1800000000000,gameDuration:100,queueId:440,mapId:11,
    participants,participantIdentities:participants.map((p,i)=>({participantId:i+1,player:{puuid:'account'+i}})),
    teams:[{teamId:100,bans:[]},{teamId:200,bans:[]}]};
  const timeline={frames:[{timestamp:100123,participantFrames:participants.map(p=>({participantId:p.participantId})),
    events:[{type:'CHAMPION_KILL',killerId:7,victimId:2,timestamp:500,position:{x:44,y:77}}]}]};
  const context={key:keys(self,game).key,champion:99,queue:440,map:11,roster,skillOrder:['E','Q']};
  const liveRoster=roster.map((p,i)=>({puuid:'account'+i,championId:p.champion,selectedPosition:p.role}));
  const api={self:async()=>self,games:async()=>({games:{games:[game]}}),
    game:async(id,tl)=>tl?timeline:game,
    session:async()=>({gameData:{gameId:78,teamOne:liveRoster.slice(0,5),teamTwo:liveRoster.slice(5),queue:{id:440}}}),
    myRank:async()=>({queues:[]}),myMastery:async()=>[{championId:99,championLevel:6,championPoints:30000}],
    endStats:async()=>({gameId:78,teams:[{teamId:100,players:[]}]})};
  const capture={context,frames:[cleanFrame(j,context.skillOrder)],events:liveEvents(j)};
  return {j,api,capture};
}

test('live events accept a unique name only and never export display names',()=>{
  const {j,capture}=fixture();
  assert.equal(capture.events[0].killer.champion,heroes[99].split(' · ')[0]);
  assert.ok(!JSON.stringify(capture).includes('sample'));
  j.allPlayers[0].riotIdGameName='sample6';
  assert.equal(liveEvents(j)[0].killer,null);
});

test('sample order changes preserve team and champion, damaged UTF-8 needs unique evidence',()=>{
  const {j,capture}=fixture();
  j.allPlayers.reverse();
  j.gameData.gameTime=4;
  capture.frames.push(cleanFrame(j,capture.context.skillOrder));
  const data=prepareFrames(capture);
  assert.deepEqual(data.frames.map(f=>f.players[f.me-1].champion),[99,99]);
  assert.equal(data.maxGap,3);
  capture.frames[0].players[3].champion='���林炮手';
  assert.equal(prepareFrames(capture).frames[0].players[3].champion,18);
  capture.frames[0].players[3].champion='���无效';
  assert.throws(()=>prepareFrames(capture),/LIVE_ROSTER_MISMATCH/);
});

test('actual match key is checked before storing or accepting end stats',async()=>{
  const {api,j,capture}=fixture();
  const c=await currentContext(api,j);
  assert.equal(c.key,capture.context.key);
  assert.equal(c.profile.mastery.level,6);
  assert.equal((await endSnapshot(api,c)).status,'OK');
  assert.equal((await endSnapshot(api,{...c,key:'different'})).status,'UNVERIFIED_END');
  assert.ok(!JSON.stringify(c).includes('account'));
});

test('verified replay imports atomically and can be viewed offline',async t=>{
  const {api,capture}=fixture();
  const store=openStore(':memory:');
  t.after(()=>store.close());
  await assert.rejects(importCapture(api,store,{...capture,context:{...capture.context,key:'bad'}}),/MATCH_NOT_PUBLISHED/);
  await importCapture(api,store,capture);
  await importCapture(api,store,capture);
  const replay=readReplay(store);
  assert.equal(replay.frames.length,1);
  assert.equal(replay.events[0].killer.champion,99);
  assert.equal(replay.detail.players[0].stats.totalDamageTaken,3000);
  assert.equal(replay.detail.events.length,1);
  assert.equal(replay.samples.length,10);
  assert.equal(store.audit().matches,1);
  assert.equal(store.db.serialize().includes(Buffer.from('sample6')),false);
  capture.events.push(capture.events[0]);
  await assert.rejects(importCapture(api,store,capture),/UNIQUE/);
  assert.equal(readReplay(store).events.length,1);
});

test('offline report contains no account fields, handles missing 14 min and escapes script data',async t=>{
  const {api,capture}=fixture();
  const store=openStore(':memory:');
  const dir=mkdtempSync(join(tmpdir(),'radar-report-'));
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  await importCapture(api,store,capture);
  const replay=readReplay(store);
  const data=buildReport(replay);
  assert.equal(data.diff,null);
  assert.equal(data.checks.finalKdaMatches,10);
  assert.equal(data.kills.length,1);
  assert.equal(data.levels[0].spell,'E');
  replay.events[0].kind='</script><script>alert(1)</script>';
  const path=join(dir,'report.html');
  writeReport(replay,path);
  const html=readFileSync(path,'utf8');
  assert.ok(!html.includes(capture.context.key));
  assert.equal(html.split('<script>').length,2);
  assert.equal(html.split('</script>').length,2);
  new Script(html.split('<script>')[1].split('</script>')[0]);
});
