import test from 'node:test';
import assert from 'node:assert/strict';
import {judge} from './court.mjs';

function sample(win=false,swap=false){
  const m={me:1,seconds:900,complete:1,queue:420,started:1};
  const roster=Array.from({length:10},(_,i)=>({pid:i+1,champion:i+1,team:(i<5)!==swap?100:200,
    win:(i<5)===win,kills:0,deaths:0,assists:0,gold:9000,vision:0,damage:0,turret:0,
    role:['TOP','MIDDLE','JUNGLE','SUPPORT','CARRY'][i%5]}));
  const samples=Array.from({length:16},(_,i)=>roster.map(p=>({pid:p.pid,ms:i*60000,
    gold:500+i*1200+(p.pid<=5?(win?-1:1)*(i<8?100*i:i===8?600:600-100*(i-8)):0)}))).flat();
  return {m,roster,samples,events:[]};
}
const run=x=>judge(x.m,x.roster,x.samples,x.events);
test('flips perspective independently of red or blue team',()=>{
  assert.equal(run(sample()).type,'优势被翻盘');
  assert.equal(run(sample(false,true)).type,'优势被翻盘');
  assert.equal(run(sample(true,true)).type,'逆风翻盘');
  assert.equal(run(sample()).facts[0].to,840000);
});
test('scoreboard takes priority over gold sign',()=>{
  const x=sample();
  for(const p of x.samples)if(p.ms===900000&&p.pid<=5)p.gold+=200;
  assert.equal(run(x).type,'经济领先落败');
});
test('missing frames, incomplete roster samples and short games withhold findings',()=>{
  const x=sample();
  x.samples.splice(40,1);
  assert.equal(run(x).facts.length,0);
  assert.equal(run({...sample(),m:{...x.m,remake:1}}).type,'疑似重开');
  assert.equal(run({...sample(),m:{...x.m,seconds:120}}).facts.length,0);
});
test('ties in time and neutral kills preserved, no invented actor',()=>{
  const x=sample();
  x.events=[0,6,6,6].map((actor,i)=>({kind:'CHAMPION_KILL',ms:850000,actor,victim:i+1}));
  x.roster[5].kills=3;
  x.roster.slice(0,4).forEach(p=>p.deaths=1);
  assert.equal(run(x).verified,true);
  assert.match(run(x).facts[1].title,/3 次/);
  x.events.pop();
  assert.equal(run(x).verified,false);
  assert.equal(run(x).facts.length,1);
});
test('ambiguous roles and zero team kills do not imply a lane deficit or 0% KP',()=>{
  const x=sample(); x.roster[1].role='TOP';
  assert.equal(run(x).players[0].diff,null);
  assert.equal(run(x).players[0].participation,null);
});
