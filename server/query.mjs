// Node 20+. WeGame web service, not a documented public developer API.
// Request formats: https://github.com/entyr233/lol-record-helper/blob/master/src/api/client.ts
import {writeFile,readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const base='https://www.wegame.com.cn/api/v1/wegame.pallas.game.LolBattle/';
export const target='最近喜欢叉烧酥#65853';
const errors={8000102:'需要有效的 WeGame 登录',8000101:'参数被拒绝',8000120:'需要官方验证',8000022:'需要官方验证'};
export async function direct(method,params){
  const response=await fetch(base+method,{...options(params),signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok)throw Error(method+' HTTP '+response.status);
  return response.json();
}
export function options(params){
  return {method:'POST',headers:{'Content-Type':'application/json','trpc-caller':'wegame.pallas.web.LolBattle'},
    body:JSON.stringify({...params,from_src:'lol_helper'})};
}
export function endpoint(method){
  if(!['SearchPlayer','GetSummonerInfo','GetBattleList'].includes(method))throw Error('未知操作');
  return base+method;
}
function ts(b){
  const n=Number(b.game_start_time);
  return n<1e11?n*1000:n;
}
function valid(b){
  return /^\d+$/.test(String(b?.game_id)) && Number(b.game_id)>0 &&
    Number.isSafeInteger(ts(b)) && ts(b)>1.25e12 && ts(b)<=Date.now()+300000 &&
    Number.isInteger(b.champion_id) && b.champion_id>0 && Number.isInteger(b.game_time_played) &&
    b.game_time_played>=0 && [b.kills,b.deaths,b.assists].every(v=>Number.isInteger(v)&&v>=0) &&
    typeof b.win==='string' && b.win.length>0;
}
export async function query(send=direct,keyword=target,area=undefined){
  const ask=async(method,params)=>{
    const data=await send(method,params);
    const code=Number(data?.result?.error_code??0);
    if(code!==0)throw Object.assign(Error(method+' '+code+' '+(errors[code]||'服务拒绝本次查询')), {code});
    return data;
  };
  const name=keyword.trim().replace(/\s*[＃#]\s*/g,'#');
  if(!/^[^#]+#[^#\s]+$/.test(name))throw Error('请使用完整昵称#编号');
  const {players}=await ask('SearchPlayer',{nickname:name});
  if(!Array.isArray(players))throw Error('查询响应缺少 players');
  const found=players.filter(p=>area==null||Number(p.area)===Number(area));
  if(!found.length)throw Error('未匹配到角色，请核实名称和区服');
  if(found.length!==1)throw Error('需选择大区编号 '+found.map(p=>p.area).join(' / '));
  const p=found[0];
  if(!Number.isInteger(Number(p.area))||Number(p.area)<=0||!p.openid)throw Error('缺少角色标识');
  const key={area:Number(p.area),id:String(p.openid),account_type:2};
  const {summoner}=await ask('GetSummonerInfo',key);
  const profileName=summoner?.name?.trim().replace(/\s*[＃#]\s*/g,'#');
  if(![name,name.split('#')[0]].includes(profileName))throw Error('返回的玩家名称与目标不符');
  const records=new Map();
  let offset=0;
  for(let page=0;page<3&&records.size<20;page++){
    const {battles}=await ask('GetBattleList',{...key,count:20,offset});
    if(!Array.isArray(battles))throw Error('响应缺少 battles');
    const before=records.size;
    for(const b of battles){
      if(!valid(b))throw Error('对局数据格式不完整，停止导出');
      records.set(String(b.game_id),b);
    }
    if(records.size===before)break;
    offset+=battles.length;
  }
  if(records.size<20)throw Error('仅获得 '+records.size+' 场不同对局，未满 20 场');
  const games=[...records.values()].sort((a,b)=>ts(b)-ts(a)).slice(0,20);
  return {source:'WeGame LolBattle',fetchedAt:new Date().toISOString(),query:name,area:key.area,
    returnedName:profileName,level:summoner.level,matchCount:games.length,battles:games};
}
export async function save(report){
  const file='wegame-'+report.fetchedAt.replace(/[:.]/g,'-')+'.json';
  const dict=await readFile(new URL('../wegame-lite/heroes.js',import.meta.url),'utf8').catch(()=>'');
  const heroes=dict.includes('{')?JSON.parse(dict.slice(dict.indexOf('{'),dict.lastIndexOf('}')+1)):{};
  const summary=report.battles.map(b=>({gameId:b.game_id,
    beijing:new Date(ts(b)+8*3600000).toISOString().slice(0,19).replace('T',' '),
    hero:heroes[b.champion_id]??b.champion_id,
    result:b.was_early_surrender?'重开':({Win:'胜',Fail:'负'}[b.win]||b.win),kda:[b.kills,b.deaths,b.assists].join('/')}));
  await mkdir(new URL('./out/',import.meta.url),{recursive:true});
  await writeFile(new URL('./out/'+file,import.meta.url),JSON.stringify({...report,summary},null,2),{flag:'wx'});
  console.table(summary);console.log('已保存 '+file);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  query(direct,process.argv[2]||target,process.argv[3]).then(save).catch(e=>{console.error(e.message);process.exitCode=1});
}
