import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import {base,commit,target,lookup} from './public-client.mjs';

const heroes=JSON.parse(await readFile(new URL('./heroes.json',import.meta.url)));
const asJSON=obj=>JSON.stringify(obj,null,2)+'\n';
function check(condition,why){if(!condition)throw Error(why)}
const positions={上:'上单',辅:'辅助',野:'打野',中:'中单',下:'下路'};
function parse(b){
  const stamp=b.titleTime?.match(/^(?:(\d{4})-)?(\d{2}-\d{2} \d{2}:\d{2}:\d{2})(?:【([^】]+)】)?\s*([胜败负])/);
  const duration=b.title?.match(/用时(\d+)分(\d+)秒/);
  const stats=b.title?.match(/\((\d+)-(\d+)-(\d+)\)/);
  const mode=b.title?.split(/[（(\- ]/)[0];
  check(stamp&&duration&&stats&&mode&&b.gameId&&Number(b.championId)>0,'对局字段不完整');
  const won=stamp[4]==='胜';
  check(Number(b.isWin)===(won?1:2),'胜负字段冲突');
  const durationSeconds=+duration[1]*60+(+duration[2]);
  const endMethod=String(b.wasSurrenderStr||'').replace(/<[^>]*>/g,'');
  const [kills,deaths,assists]=stats.slice(1).map(Number);
  return {gameId:b.gameId,start:(stamp[1]?stamp[1]+'-':'')+stamp[2],
    mode:mode==='单双'?'单双排':mode,position:positions[stamp[3]]||stamp[3]||'未知',
    championId:Number(b.championId),champion:heroes[b.championId]||'ID '+b.championId,
    win:won,kills,deaths,assists,durationSeconds,endMethod,
    possibleRemake:durationSeconds<300&&endMethod==='投票'};
}
function stats(list){
  const wins=list.filter(x=>x.win).length;
  const sum=field=>list.reduce((n,x)=>n+x[field],0);
  const kills=sum('kills'),deaths=sum('deaths'),assists=sum('assists');
  return {count:list.length,wins,losses:list.length-wins,winRatePct:list.length?+(100*wins/list.length).toFixed(1):null,
    kills,deaths,assists,kda:+((kills+assists)/Math.max(1,deaths)).toFixed(2)};
}
export function validate(data,keyword,when){
  const info=data.battleInfo;
  check(data.code===1&&info?.nameInfoNew===keyword,'召唤师完整 ID 不匹配');
  check(Number(info.areaId)===3,'区服不匹配，仅实现联盟一区');
  check(data.data?.length===20,'需要 20 场，实际 '+data.data?.length);
  const matches=data.data.map(parse);
  check(new Set(matches.map(x=>x.gameId)).size===20,'存在重复对局');
  let year=Number(new Date(when.getTime()+8*3600000).toISOString().slice(0,4)),last=when.getTime()+300000;
  for(const m of matches){
    const short=m.start.length===14;
    const month=Number(m.start.slice(0,2));
    if(short&&month===12&&new Date(last+8*3600000).getUTCMonth()===0)year--;
    const time=Date.parse((short?year+'-':'')+m.start.replace(' ','T')+'+08:00');
    check(time<last,'上游时间异常或非倒序');
    last=time;
  }
  const season=info.seasonInfoMap?.nowSeason;
  return {source:base,client:'https://github.com/taxilng/lol-uniapp/tree/'+commit,
    retrievedAt:when.toISOString(),riotId:info.nameInfoNew,area:'联盟一区',areaId:info.areaId,
    level:info.level,rank:season?.tier,lp:season?.winPoint,
    notes:['时间按上游展示，缺省年份不补入结果。','保留源数据胜负。5 分钟内投票结束标为疑似重开，未获官方标记。','gameId 是数据源返回的对局标识。'],
    all:stats(matches),excludingPossibleRemakes:stats(matches.filter(m=>!m.possibleRemake)),matches};
}
const fields=m=>[m.start,m.champion,m.position,m.mode,m.win?'胜':'负',m.kills,m.deaths,m.assists,
  Math.floor(m.durationSeconds/60)+'分'+m.durationSeconds%60+'秒',m.endMethod,m.possibleRemake?'疑似重开':''];
const cell=v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
export async function output(data,name,when){
  const report=validate(data,name,when);
  const folder=new URL('./out/'+when.toISOString().replace(/[:.]/g,'-')+'/',import.meta.url);
  await mkdir(folder,{recursive:true});
  const csv=[['日期时间','英雄','分路','模式','来源胜负','击杀','死亡','助攻','时长','结束方式','备注'],...report.matches.map(fields)]
    .map(row=>row.map(cell).join(',')).join('\r\n');
  await writeFile(new URL('matches.json',folder),asJSON(report));
  await writeFile(new URL('matches.csv',folder),'\uFEFF'+csv+'\r\n');
  // Preserve the 20 unmodified source rows, without unrelated profile or online-status fields.
  const {areaId,level,nameInfoNew}=data.battleInfo;
  await writeFile(new URL('source.json',folder),asJSON({code:data.code,battleInfo:{areaId,level,nameInfoNew},data:data.data}));
  console.log(report.riotId,report.area,report.all,report.excludingPossibleRemakes,fileURLToPath(folder));
  return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!vm.SourceTextModule){
    const sub=spawnSync(process.execPath,['--experimental-vm-modules',...process.argv.slice(1)],{stdio:'inherit'});
    process.exitCode=sub.status??1;
  }else{
    const name=process.argv[2]||target;
    try{await output(await lookup(name),name,new Date())}catch(e){console.error(e.message);process.exitCode=1}
  }
}
