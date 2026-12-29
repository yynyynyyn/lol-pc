import test from 'node:test';
import assert from 'node:assert/strict';
import {five,prior} from './five.mjs';
import {keys} from './match-store.mjs';

const start=1800000000000;
const players=Array.from({length:10},(_,i)=>({participantId:i+1,teamId:i<5?100:200,
  championId:10+i,spell1Id:4,spell2Id:7,stats:{kills:1,deaths:2,assists:3,win:i<5}}));
const game={gameId:100,gameCreation:start,gameDuration:1500,queueId:440,platformId:'TEST',participants:players,
  participantIdentities:players.map(p=>({participantId:p.participantId,player:{puuid:'fake-user-'+p.participantId}}))};
const self=game.participantIdentities[0].player;
const page=Array.from({length:20},(_,i)=>({...game,gameId:100-i,gameCreation:start-i*2000000,queueId:i?2400:440}));
const api={self:async()=>self,game:async()=>game,games:async()=>({games:{games:page}}),
  rank:async()=>({queues:[{queueType:'RANKED_FLEX_SR',tier:'SILVER'}]}),
  mastery:async id=>[{puuid:id,championId:+id.split('-').at(-1)+9,championLevel:5,championPoints:30000}]};
const context={key:keys(self,game).key,roster:players.map(p=>({champion:p.championId,team:p.teamId,role:'TOP'}))};
test('repeated page never fills a missing match with the current game',async()=>{
  const r=await prior(api,self.puuid,game);
  assert.equal(r.recent,20);
  assert.equal(r.rows.length,19);
  assert.ok(r.rows.every(x=>x.started<start && x.game!=='100'));
});
test('older page fills 20 without later games',async()=>{
  const older={...game,gameId:12,gameCreation:start-80000000};
  const r=await prior({...api,games:async(_,__,begin)=>({games:{games:begin?[older]:page}})},self.puuid,game);
  assert.equal(r.rows.length,20);
  assert.equal(r.rows.at(-1).game,'12');
});
test('ten cards, same-team only, handles denial and corrupt mastery independently',async()=>{
  const result=await five({...api,rank:async id=>{
    if(id===self.puuid)throw Error('HTTP_403');
    return api.rank(id);
  },mastery:async id=>(await api.mastery(id)).map(m=>({...m,puuid:'different'}))},context);
  assert.equal(result.cards.length,10);
  assert.equal(result.cards[0].errors.rank,'HTTP_403');
  assert.equal(result.cards[1].rank.solo,null);
  assert.equal(result.cards[1].errors.mastery,'PLAYER_MISMATCH');
  assert.equal(result.cards[0].analysis.mayhem,19);
  assert.equal(result.links.length,20);
  assert.ok(!JSON.stringify(result).includes('fake-user'));
});
