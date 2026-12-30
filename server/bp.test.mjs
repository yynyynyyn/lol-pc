import test from 'node:test';
import assert from 'node:assert/strict';
import { createBP, watchBP, formatBP } from './bp.mjs';

function fixture() {
  const myTeam = Array.from({length:5}, (_,i) => ({cellId:5+i, puuid:'synthetic-'+i,
    nameVisibilityType:'VISIBLE', assignedPosition:'utility', championId:0}));
  const calls = [];
  const api = {
    champSelect: async () => ({ localPlayerCellId:5, myTeam }),
    self: async () => ({puuid:'synthetic-0'}),
    games: async puuid => {
      calls.push(puuid);
      const idx = Number(puuid.at(-1));
      const games = Array.from({length:20}, (_,i) => ({
        gameId: i<2 && idx<3 ? i+1 : (idx+1)*100+i, gameDuration:1800,
        gameCreation:1800000000000-i*3600000,queueId:420,
        participantIdentities:[{participantId:1,player:{puuid}}],
        participants:[{participantId:1,teamId:idx===2?200:100,championId:432,
          timeline:{lane:'BOTTOM',role:'SUPPORT'},spell1Id:4,spell2Id:14,
          stats:{win:true,kills:1,deaths:2,assists:3}}]
      }));
      return {games:{games}};
    }
  };
  return {myTeam,calls,api};
}

test('five cards, same-team evidence, pick and role updates without re-fetching', async () => {
  const {myTeam,calls,api} = fixture();
  const scan = createBP(api);
  const a = await scan();
  assert.equal(a.analyzed,5);
  assert.deepEqual(a.repeated,[{slots:[1,2],count:2}]);
  assert.equal(a.slots[0].valid,20);
  assert.equal(a.slots[0].tags.length,0);
  myTeam.reverse();
  myTeam[4].championId=432;
  myTeam[3].championId=7;
  myTeam[3].assignedPosition='jungle';
  const b = await scan();
  assert.equal(b.slots[0].tags[0].label,'绝活英雄');
  assert.equal(b.slots[1].tags[0].label,'少玩此路');
  assert.equal(calls.length,5);
  assert.ok(!JSON.stringify(b).includes('synthetic-'));
});

test('only completed local bans appear alongside the current hero', async () => {
  const {api,myTeam}=fixture();
  myTeam[0].championId=99;
  api.champSelect=async()=>({localPlayerCellId:5,myTeam,actions:[[
    {type:'ban',actorCellId:6,completed:true,championId:1},
    {type:'ban',actorCellId:5,completed:false,championId:2},
    {type:'ban',actorCellId:5,completed:true,championId:117}
  ]]});
  const bp=await createBP(api)();
  assert.equal(bp.slots[0].banned,117);
  assert.equal(bp.slots[1].banned,undefined);
  assert.match(formatBP({bp,elapsedMs:20}),/光辉女郎.*已禁.*璐璐/);
});

test('hidden, unconfirmed or placeholder accounts never request history', async () => {
  const {myTeam,calls,api} = fixture();
  myTeam[0].nameVisibilityType='HIDDEN';
  myTeam[1].nameVisibilityType='HIDDEN';
  delete myTeam[2].nameVisibilityType;
  myTeam[3].puuid='0000-0000';
  myTeam[4].nameVisibilityType='UNKNOWN';
  const result = await createBP(api)();
  assert.deepEqual(calls,['synthetic-0']);
  assert.deepEqual(result.slots.map(s=>s.state),['OK','HIDDEN','UNCONFIRMED','NO_ID','UNCONFIRMED']);
  assert.equal(result.analyzed,1);
  const text = formatBP({bp:result,elapsedMs:120});
  assert.match(text,/已读取 1\/5/);
  assert.match(text,/匿名/);
  assert.ok(!text.includes('synthetic-'));
});

test('isolates one denied, empty, mismatched or timed out response', async () => {
  const {api} = fixture();
  const original=api.games;
  api.games=async id=>{
    if (id.endsWith('1')) throw Error('HTTP_403');
    if (id.endsWith('2')) return {games:{games:[]}};
    if (id.endsWith('3')) return original('synthetic-0');
    if (id.endsWith('4')) throw Error('ABORT_ERR');
    return original(id);
  };
  const result=await createBP(api)();
  assert.deepEqual(result.slots.map(s=>s.state),['OK','DENIED','EMPTY','PLAYER_MISMATCH','TIMEOUT']);
  assert.equal(result.slots[1].tags,undefined);
});

test('aborting the phase discards pending cards',async()=>{
  const {api}=fixture();
  const controller=new AbortController();
  api.games=async()=>{controller.abort();return {games:{games:[]}}};
  await watchBP(api,controller.signal,()=>assert.fail('stale result'),1);
});

test('a slow seat does not block other cards or mutate earlier snapshots', async () => {
  const {api} = fixture();
  const games = api.games;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  api.games = async id => {
    if (id.endsWith('1')) await gate;
    return games(id);
  };
  const updates = [];
  const pending = createBP(api)(undefined, r => updates.push(r));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(updates.map(r => r.analyzed), [1,2,3,4]);
  release();
  assert.equal((await pending).analyzed, 5);
  assert.equal(updates.at(-1).slots[1].state,'LOADING');
});

test('partial roster stays partial, duplicate cells and spectator sessions rejected',async()=>{
  const {api,myTeam}=fixture();
  myTeam.pop();
  const scan=createBP(api);
  assert.equal((await scan()).received,4);
  myTeam[1].cellId=5;
  await assert.rejects(scan(),/INVALID_TEAM/);
  api.champSelect=async()=>({myTeam:[myTeam[0]],isSpectating:true});
  await assert.rejects(scan(),/INVALID_TEAM/);
});

test('slow self lookup does not serialize teammate histories',async()=>{
  const {api,calls}=fixture();
  let release;
  api.self=()=>new Promise(resolve=>{release=resolve});
  const scan=createBP(api)();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,4);
  release({puuid:'synthetic-0'});
  assert.equal((await scan).analyzed,5);
});
