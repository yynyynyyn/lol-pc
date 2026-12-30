import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {analysisError,demo,describe,inspect,rankInfo} from './desk-analysis.mjs';
import {createBP} from './bp.mjs';

test('mixed queues, remake exclusion and shift evidence',()=>{
  const cards=demo();
  assert.equal(describe(cards[1],440).facts.flash.to,'D');
  cards[3].rows[0].remake=true;
  const c=describe(cards[3],440);
  assert.equal(c.rows.length,20);
  assert.equal(c.facts.history.length,19);
  assert.equal(c.facts.aram[0],16);
  assert.equal(c.facts.sameQueue[0],3);
  assert.match(c.evidence,/灵排 3场/);
  assert.equal(c.facts.flash,null);
});
test('hidden data never reaches profile or history lookup',async()=>{
  let count=0;
  const scan=createBP({champSelect:async()=>({myTeam:[{cellId:1,nameVisibilityType:'HIDDEN',puuid:'hidden'}]}),games:()=>count++},()=>count++);
  const result=await scan();
  assert.equal(result.slots[0].state,'HIDDEN');
  assert.equal(count,0);
});
const mockReport=players=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({players})}}]})});
test('one manual request keeps full teammate histories and excludes self, even in links',async()=>{
  const cards=demo().map(c=>describe(c,440,[{slots:[4,3],count:3},{slots:[4,1],count:2}]));
  let calls=0;
  const result=await inspect(440,cards,'','deepseek-flash',new AbortController().signal,async(url,opts)=>{
    calls++;
    assert.doesNotMatch(opts.body,/今晚吃什么|峡谷第一深情|puuid|gameId|started|profileIconId/);
    const data=JSON.parse(JSON.parse(opts.body).messages[1].content);
    assert.equal(data.players.flatMap(c=>c.history).length,80);
    assert.deepEqual(data.players.map(c=>c.slot),[4,1,5,2]);
    assert.deepEqual(data.players[0].links,[[1,2]]);
    assert.equal(data.queue,'灵排');
    return mockReport(data.players.map(({slot},i)=>({slot,grade:'SACD'[i],text:'测试',refs:[1,1,100]})).reverse());
  });
  assert.equal(calls,1);
  assert.deepEqual(result.players.map(a=>a.title),['院长','人上人','狗操','糖宝']);
  assert.deepEqual(result.players[0].refs,[1]);
});
test('no self, ambiguous self or no teammate history prevents request',async()=>{
  const cards=demo().map(c=>describe(c,440));
  for(const set of [cards.filter(c=>!c.mine),cards.map(c=>({...c,mine:true})),cards.filter(c=>c.mine)]){
    await assert.rejects(inspect(440,set,'','',new AbortController().signal,()=>assert.fail()),/NOT_READY/);
  }
});
test('low samples never get insulted, bad grades and fabricated references rejected',async()=>{
  const run=(queue,grade,refs)=>inspect(queue,demo().map(c=>describe(c,queue)),'','',new AbortController().signal,
    ()=>mockReport([4,1,5,2].map(slot=>({slot,grade,text:'测试',refs}))));
  for(const q of [420,undefined]){
    const report=await run(q,'D',[3]);
    assert.ok(report.players.every(p=>p.grade==='?' && p.text!=='测试'));
  }
  assert.equal((await run(440,'B',[1])).players[0].title,'正常人');
  await assert.rejects(run(440,'X',[1]),/INVALID_REPORT/);
  await assert.rejects(run(440,'S',[21]),/INVALID_REPORT/);
});
test('missing teammate stays out of the report and a seat change clears cached grades',async()=>{
  const r=newRound();
  r.queue=440;
  const slots=demo();
  slots[0].rows=[];
  slots[0].state='HIDDEN';
  slots[3].rows.shift();
  slots[3].rows.pop();
  updateRound(r,{slots});
  r.report=await inspect(440,r.cards,'','',r.controller.signal,async(_,opts)=>{
    const data=JSON.parse(JSON.parse(opts.body).messages[1].content);
    assert.deepEqual(data.players.map(p=>p.slot),[1,5,2]);
    return mockReport(data.players.map(({slot})=>({slot,grade:'C',text:'测试',refs:[1]})));
  });
  assert.deepEqual(r.report.players[1].refs,[17,18]);
  assert.equal(r.report.players[1].grade,'?');
  updateRound(r,{slots:slots.map(c=>({...c,mine:c.slot===1}))});
  assert.equal(r.report,null);
});
test('three flex games and seventeen ARAM games can get ? without losing the other three ratings',async()=>{
  const cards=demo().map(c=>describe(c,440));
  const response=[[4,'S',[1,2,4,5]],[1,'D',[1,2,4,5]],[5,'?',[18,19,20]],[2,'C',[1,4,7,13]]];
  for(const uncertain of ['?','？']){
    const report=await inspect(440,cards,'','',new AbortController().signal,
      ()=>mockReport(response.map(([slot,grade,refs])=>({slot,grade:slot===5?uncertain:grade,text:'模拟短评',refs}))));
    assert.deepEqual(report.players.map(p=>p.title),['院长','糖宝','待观察','狗操']);
    assert.deepEqual(report.players[2].refs,[18,19,20]);
    assert.equal(report.players[2].text,'模拟短评');
  }
});
test('analysis messages distinguish provider errors, network and response format without leaking raw errors',async()=>{
  assert.match(analysisError(Error('DeepSeek HTTP 401')),/密钥/);
  assert.match(analysisError(Error('fetch failed')),/网络/);
  assert.match(analysisError(Error('INVALID_REPORT')),/楼层/);
  assert.match(analysisError(new DOMException('','TimeoutError')),/超时/);
  assert.doesNotMatch(analysisError(Error('private message')),/private/);
  await assert.rejects(inspect(440,demo().map(c=>describe(c,440)),'','',new AbortController().signal,
    ()=>({ok:true,json:async()=>({choices:[{message:{content:'{'}}]})})),/INVALID_JSON/);
});
test('Windows encrypted storage round trip in an isolated directory',{skip:process.platform!=='win32'},async()=>{
  const prev=process.env.LOCALAPPDATA;
  const dir=mkdtempSync(join(tmpdir(),'radar-'));
  process.env.LOCALAPPDATA=dir;
  try{
    const vault=await import('./desk-key.mjs');
    vault.saveKey('local test value');
    assert.equal(vault.readKey(),'local test value');
    vault.saveKey('');
    assert.equal(vault.readKey(),'');
    rmdirSync(join(dir,'RiftRadar'));
    rmdirSync(dir);
  }finally{process.env.LOCALAPPDATA=prev}
});

import {newRound,transition,updateRound} from './desk-round.mjs';
test('transient scan failures preserve cards, anonymity changes clear old data',()=>{
  const r=newRound();
  r.queue=440;
  const slots=demo();
  updateRound(r,{slots});
  r.report={team:'cached'};
  const before=r.cards;
  updateRound(r,{error:'TIMEOUT'});
  assert.equal(r.cards,before);
  assert.equal(r.report.team,'cached');
  updateRound(r,{slots});
  assert.equal(r.error,undefined);
  updateRound(r,{slots:[{slot:1,state:'HIDDEN'}]});
  assert.equal(r.cards[0].rows.length,0);
  assert.equal(r.report,null);
});
test('preserve last snapshot and AI through launch, reconnect and settlement, clear in lobby',()=>{
  const r=transition(null,'ChampSelect');
  updateRound(r,{slots:demo()});
  r.report={team:'cached'};
  for(const p of ['GameStart','InProgress','Reconnect','InProgress','WaitingForStats','PreEndOfGame','EndOfGame']){
    assert.equal(transition(r,p),r);
    assert.ok(r.scan.signal.aborted);
    assert.equal(r.controller.signal.aborted,false);
    updateRound(r,{error:'INVALID_TEAM'});
    assert.equal(r.cards.length,5);
    assert.equal(r.report.team,'cached');
  }
  assert.equal(transition(r,'Lobby'),null);
  assert.ok(r.controller.signal.aborted);
});
test('partial scan freezes without endless loading and next draft starts empty',()=>{
  const r=newRound();
  updateRound(r,{slots:[demo()[0],{slot:2,state:'LOADING'}],partial:true});
  transition(r,'InProgress');
  assert.equal(r.cards[1].state,'INCOMPLETE');
  assert.equal(r.partial,false);
  const next=transition(r,'ChampSelect');
  assert.ok(r.controller.signal.aborted);
  assert.equal(next.cards.length,0);
  assert.notEqual(next.id,r.id);
});

test('headline isolates ranked queues, excludes remakes and never substitutes all-mode data',()=>{
  const c=demo()[3];
  const flex=describe(c,440);
  assert.equal(flex.headline.games,3);
  assert.equal(flex.headline.winRate,66.67);
  assert.equal(flex.effective.winRate,70);
  assert.equal(describe(c,420).headline.winRate,null);
  assert.equal(describe(c,undefined).headline.kda,null);
  c.rows[0]={...c.rows[0],queue:420,win:0,kills:1,assists:2,deaths:2};
  c.rows[1]={...c.rows[1],queue:420,win:1,remake:true};
  const solo=describe(c,420);
  assert.equal(solo.headline.games,1);
  assert.equal(solo.headline.winRate,0);
  assert.equal(solo.headline.kda,1.5);
  assert.deepEqual(solo.headline.results,[0]);
  assert.equal(describe(c,440).headline.games,3);
  assert.equal(describe(c,450).headline.games,19);
});
test('LP distinguishes zero, absent, provisional and apex',()=>{
  const q={tier:'GOLD',division:'III',leaguePoints:0};
  assert.equal(rankInfo(q).label,'黄金 III · 0 LP');
  assert.equal(rankInfo({...q,leaguePoints:null}).label,'黄金 III');
  assert.equal(rankInfo({...q,isProvisional:true}).label,'定位中');
  assert.equal(rankInfo({...q,tier:'MASTER'}).label,'大师 · 0 LP');
  assert.equal(rankInfo(null),null);
});
