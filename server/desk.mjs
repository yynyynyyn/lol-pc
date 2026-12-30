import {openWindow} from './desk-window.mjs';
import {setTimeout as sleep} from 'node:timers/promises';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {newRound,transition,updateRound} from './desk-round.mjs';
import {monitor} from './lcu-connector.mjs';
import {watchBP} from './bp.mjs';
import {readKey,saveKey} from './desk-key.mjs';
import {analysisError,demo,describe,inspect,teammates,mode,rankInfo} from './desk-analysis.mjs';

const port=17654, host='127.0.0.1:'+port;
let key='',stored=false,model='deepseek-flash',client,status='连接中',phase='',round;
try{key=readKey();stored=!!key}catch{console.warn('Unable to open Windows key store')}
const assets=new Map(['/desk.js','/desk.css','/floors.png','/rift.png','/desk.html'].map(path=>[path,readFileSync(new URL('.'+path,import.meta.url))]));
const lifetime=new AbortController();
const example={...newRound(),queue:440,cards:demo().map(c=>describe(c,440))};
async function readExtra(request,signal){
  try{return await request()}
  catch(e){
    if(signal.aborted || !/^(TIMEOUT|ETIMEDOUT|ECONNRESET|HTTP_5\d\d)$/.test(e.message))throw e;
    await sleep(2000,null,{signal});
    return request();
  }
}
function displayFor(r,api){
  const signal=r.scan.signal;
  const levels=new Map();
  return (id,p,mine)=>{
    if(!r.profiles.has(id)){
      const meta={ref:r.profiles.size+1,name:p.gameName||p.summonerName||'',icon:p.profileIconId};
      r.profiles.set(id,meta);
      readExtra(()=>mine?api.self(signal):api.profile(id,signal),signal).then(s=>{
        if(s.puuid===id){
          meta.name=s.gameName||s.displayName||meta.name;
          meta.icon=s.profileIconId;
        }
      }).catch(()=>{});
      readExtra(()=>api.rank(id,signal),signal).then(rank=>{
        for(const q of rank.queues||[]){
          const lane={RANKED_SOLO_5x5:'solo',RANKED_FLEX_SR:'flex'}[q.queueType];
          if(lane)meta[lane]=rankInfo(q);
        }
      }).catch(()=>{});
    }
    // Keep the full mastery response off the card and fetch it only once per visible player.
    if(p.championId>0&&!levels.has(id)){
      levels.set(id,[]);
      readExtra(()=>api.mastery(id,signal),signal).then(items=>{
        if(Array.isArray(items))levels.set(id,items);
      }).catch(()=>{});
    }
    const item=levels.get(id)?.find(x=>x.championId===p.championId);
    const mastery=item&&Number.isInteger(item.championLevel)?{level:item.championLevel,points:item.championPoints}:null;
    return {...r.profiles.get(id),mastery};
  };
}
function start(api,r){
  const signal=r.scan.signal;
  readExtra(()=>api.session(),signal).then(s=>{
    if(signal.aborted)return;
    r.queue=s.gameData?.queue?.id;
    if(r.bp)updateRound(r,r.bp);
  }).catch(()=>{});
  void watchBP(api,signal,({bp})=>updateRound(r,bp),1200,displayFor(r,api));
}
void monitor({signal:lifetime.signal,emit(e,api){
  if(e.socket)return;
  if(e.status){status=e.status;phase='';client=null}
  if(e.phase){phase=e.phase;client=api}
  round=transition(round,phase);
  if(phase==='ChampSelect')start(api,round);
}});
const icons=new Map();
async function icon(type,id){
  const name=type+id;
  if(!client)throw Error();
  if(!icons.has(name)){
    if(icons.size>=280)icons.delete(icons.keys().next().value);
    icons.set(name,client.icon(type,id).catch(e=>{icons.delete(name);throw e}));
  }
  return icons.get(name);
}
function snapshot(r){
  return {status,phase,model,stored,configured:!!key,id:r?.id,frozen:!!r?.frozen,error:r?.error,partial:r?.partial,
    queue:r?.queue?mode(r.queue):'队列待确认',available:r?teammates(r.cards).length:0,busy:!!r?.job,report:r?.report,
    cards:r?.cards.map(({facts,ref,...c})=>({...c,same:facts.sameQueue,aramRecord:facts.aram}))||[]};
}
async function check(r){
  if(r.report)return r.report;
  if(!key)throw Error('NO_KEY');
  if(r.job)throw Error('BUSY');
  if(r.partial||!teammates(r.cards).length)throw Error('NOT_READY');
  const job=r.job=new AbortController();
  const signal=AbortSignal.any([job.signal,r.controller.signal]);
  const cards=r.cards;
  try{
    const report=await inspect(r.queue,cards,key,model,signal);
    if(signal.aborted)throw Error('EXPIRED');
    report.players.forEach(a=>{
      const c=cards.find(c=>c.slot===a.slot);
      a.summary=c.evidence;
      a.pick=c.pick;
      a.lane=c.lane;
      a.evidence=a.refs.map(n=>c.rows.filter(row=>!row.remake)[n-1]);
    });
    return r.report=report;
  }finally{r.job=null}
}
const server=createServer(async(req,res)=>{
  const send=(data,code=200,mime='application/json')=>{
    res.writeHead(code,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
    res.end(Buffer.isBuffer(data)?data:JSON.stringify(data));
  };
  if(req.headers.host!==host)return send({},403);
  try{
    const url=new URL(req.url,'http://'+host);
    const path=url.pathname==='/'?'/desk.html':url.pathname;
    const r=url.searchParams.has('demo')&&!round?example:round;
    if(req.method==='GET'){
      if(assets.has(path))return send(assets.get(path),200,{'html':'text/html; charset=utf-8','js':'text/javascript','css':'text/css','png':'image/png'}[path.split('.').pop()]);
      if(path==='/state')return send({...snapshot(r),demo:r===example});
      const m=path.match(/^\/(champion-icons|profile-icons)\/(\d{1,7})$/);
      if(m)return send(await icon(m[1],Number(m[2])),200,m[1]==='profile-icons'?'image/jpeg':'image/png');
      return send({},404);
    }
    if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return send({},403);
    let body='';
    for await(const chunk of req){body+=chunk;if(body.length>1024)return send({},413)}
    const args=JSON.parse(body);
    if(path==='/settings'){
      if(!['deepseek-flash','deepseek-v4-pro'].includes(args.model))return send({},400);
      if(args.clear){saveKey('');key='';stored=false}
      else if(args.key){
        if(!/^sk-[A-Za-z0-9_-]{12,200}$/.test(args.key))return send({error:'请检查密钥格式'},400);
        if(args.remember)saveKey(args.key);
        key=args.key;stored=!!args.remember;
      }
      model=args.model;
      return send({ok:true});
    }
    if(path==='/check'&&r&&args.id===r.id)return send(await check(r));
    return send({error:'选人信息已变化，请重新检查'},409);
  }catch(e){
    const reason=req.url.split('?')[0]==='/check'?analysisError(e):'本地操作未完成，请检查设置。';
    return send({error:reason},502);
  }
});
server.listen(port,'127.0.0.1',()=>{
  console.log('RiftRadar http://'+host);
  if(process.argv.includes('--open'))openWindow();
});
process.on('SIGINT',()=>{lifetime.abort();transition(round,null);server.close();server.closeAllConnections()});
