import {readFile,writeFile,mkdir} from 'node:fs/promises';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {latestDetail,base,target} from './public-client.mjs';
const read=async name=>JSON.parse(await readFile(new URL(name,import.meta.url),'utf8'));
const heroes=await read('heroes.json'),items=await read('items-16.24.1.json');
const role={TOP:'上单',JUNGLE:'打野',MIDDLE:'中单',BOTTOM:'下路',UTILITY:'辅助'};
const total=(a,k)=>a.reduce((n,p)=>n+p[k],0);
const group=(p,key,n)=>Array.from({length:n},(_,i)=>p[key+(i+1)]);
const cell=x=>'"'+String(x).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
const pretty=x=>JSON.stringify(x,null,2)+'\n';
export async function exportMatch(r,keyword=target){
  const {nameInfoNew,areaId,first,detail,retrievedAt}=r;
  assert.equal(keyword,nameInfoNew);assert.equal(+areaId,3);
  const raw=detail.wgBattleDetailInfo,teams=detail.teamDetails;
  assert.equal(raw.length,10);assert.equal(teams.length,2);
  assert.equal(new Set(raw.map(p=>p.nickNameStr)).size,10);
  const players=raw.map(p=>{
    const e=p.echartsMap;
    const [kills,deaths,assists]=p.scoreInfo.split('/').map(Number);
    const slots=group(p,'zhuangbei',7).map((v,i)=>{
      const id=Number(v);assert.ok(Number.isInteger(id)&&id>=0);
      return {slot:i+1,id,name:id===0?'空位':items[id]||'ID '+id};
    });
    assert.ok([kills,deaths,assists,e.totalDamageDealt,e.totalDamageTaken,e.goldEarned,e.score].every(Number.isFinite));
    assert.equal(e.score,p.scoreInfoNum);
    return {team:p.teamId,win:p.win==='Win',position:role[p.position]||p.position,
      name:p.nickNameStr,championId:p.detailChampionId,hero:heroes[p.detailChampionId],
      level:Number(p.dengji),kills,deaths,assists,damage:e.totalDamageDealt,taken:e.totalDamageTaken,
      gold:e.goldEarned,score:e.score,award:+p.wasMvp?'MVP':+p.wasSvp?'SVP':'',slots,
      spells:group(p,'detailRune',2),runes:group(p,'detailSperk',6)};
  }).sort((a,b)=>Number(a.team)-Number(b.team)||Object.values(role).indexOf(a.position)-Object.values(role).indexOf(b.position));
  const me=players.find(p=>p.name===keyword);
  assert.ok(me&&String(me.championId)===String(first.championId));
  assert.ok(first.title.includes('('+[me.kills,me.deaths,me.assists].join('-')+')'));
  assert.equal(me.win,Number(first.isWin)===1);
  const summary=teams.map(t=>{
    const five=players.filter(p=>p.team===t.teamId);
    assert.equal(five.length,5);
    assert.ok(five.every(p=>p.win===(t.win==='Win')));
    for(const [k,tkey] of Object.entries({kills:'totalKills',deaths:'totalDeaths',assists:'totalAssists',gold:'totalGoldEarned'}))assert.equal(total(five,k),t[tkey]);
    return {...t,side:t.teamId==='100'?'蓝方':'红方',damage:total(five,'damage'),bans:t.banInfoList.map(b=>heroes[b.championId]||b.championId)};
  });
  const result={source:base,retrievedAt,player:keyword,region:'联盟一区',gameId:first.gameId,
    startAsDisplayed:first.titleTime.split('【')[0],mode:first.title.split('(')[0],duration:first.title.match(/用时(\d+分\d+秒)/)?.[1],
    listScore:Number(first.title.match(/<br>([\d.]+)/)?.[1]),detailScore:me.score,teams:summary,players,
    timeline:null,notes:['该数据源仅返回终局统计，未提供时间线。','装备名称按 Riot Data Dragon 16.24.1 zh_CN 解析，保留原始编号。','详情评分采用 echartsMap.score，列表分数单列。']};
  const dir=new URL('./out/detail-'+retrievedAt.replace(/[:.]/g,'-')+'/',import.meta.url);
  await mkdir(dir,{recursive:true});
  const rows=players.map(p=>[p.team==='100'?'蓝方':'红方',p.win?'胜':'负',p.position,p.name,p.hero,p.level,p.kills,p.deaths,p.assists,p.damage,p.taken,p.gold,p.score,p.award,...p.slots.map(s=>s.name)]);
  const csv=[['队伍','结果','位置','玩家','英雄','等级','击杀','死亡','助攻','英雄伤害','承伤','金币','详情评分','标记','装备1','装备2','装备3','装备4','装备5','装备6','饰品'],...rows].map(row=>row.map(cell).join(',')).join('\r\n');
  await writeFile(new URL('players.csv',dir),'\ufeff'+csv+'\r\n');
  await writeFile(new URL('match.json',dir),pretty(result));
  const safe=JSON.stringify(r,(k,v)=>/openid|^nickName$|^skinUrlInfo$/i.test(k)?undefined:v,2);
  await writeFile(new URL('source.json',dir),safe);
  console.log(fileURLToPath(dir),result.startAsDisplayed,me.hero,me.score,summary.map(t=>[t.side,t.totalGoldEarned,t.damage]));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!vm.SourceTextModule){
    const p=spawnSync(process.execPath,['--experimental-vm-modules',...process.argv.slice(1)],{stdio:'inherit'});
    process.exitCode=p.status??1;
  }else{
    const name=process.argv[2]||target;
    await exportMatch(await latestDetail(name),name);
  }
}
