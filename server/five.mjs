import { historyRows } from './bp.mjs';
import { analyze } from './radar-analyzer.mjs';
import { keys,normalize } from './match-store.mjs';
import { safeError } from './lcu-connector.mjs';

const lane = new Map([['TOP','TOP'],['MIDDLE','MIDDLE'],['JUNGLE','JUNGLE'],['UTILITY','SUPPORT'],['BOTTOM','CARRY']]);
export async function prior(api,id,game) {
  const rows=new Map();
  let recent=0, latest, gap=null;
  for(const begin of [0,20,40]) {
    let page;
    try {page=historyRows(await api.games(id,undefined,begin),id,50);}
    catch(e) { if(!begin) throw e; gap=safeError(e);break; }
    if(!begin){
      recent=Math.min(20,page.length);
      latest=analyze(page.slice(0,20)).all;
    }
    const old=rows.size;
    for(const r of page) if(r.game!==String(game.gameId) && r.started<game.gameCreation &&
        r.started+r.seconds*1000<=game.gameCreation) rows.set(r.game,r);
    if(rows.size>=20 || !page.length || (begin && rows.size===old))break;
  }
  return {recent,latest,gap,rows:[...rows.values()].sort((a,b)=>b.started-a.started).slice(0,20)};
}
function ranks(raw){
  if(!Array.isArray(raw?.queues))throw Error('INVALID_RANK');
  const rank=type=>{
    const r=raw.queues.find(q=>q.queueType===type);
    if(!r?.tier||r.tier==='NONE'||r.tier==='UNRANKED')return null;
    return {tier:r.tier,division:r.division,lp:r.leaguePoints,provisional:!!r.isProvisional};
  };
  return {solo:rank('RANKED_SOLO_5x5'),flex:rank('RANKED_FLEX_SR')};
}
function mastery(raw,id,champion){
  if(!Array.isArray(raw))throw Error('INVALID_MASTERY');
  const m=raw.find(v=>v.championId===champion);
  if(!m)throw Error('NO_CHAMPION');
  if(m.puuid && m.puuid!==id) throw Error('PLAYER_MISMATCH');
  if(!Number.isFinite(m.championLevel)||!Number.isFinite(m.championPoints))throw Error('INVALID_MASTERY');
  return {level:m.championLevel,points:m.championPoints};
}
export async function five(api,context){
  const self=await api.self(),list=(await api.games(self.puuid)).games.games;
  const entry=list.find(g=>keys(self,g).key===context.key);
  if(!entry)throw Error('MATCH_NOT_FOUND');
  const g=await api.game(String(entry.gameId));
  normalize(self,entry,g);
  const cards=[], histories=new Map();
  const ids=g.participantIdentities.map(p=>p.player?.puuid);
  let limited=false;
  async function query(card,key,fn){
    if(limited){card.errors[key]='RATE_LIMIT';return;}
    try{return await fn();}catch(e){
      card.errors[key]=safeError(e);
      if(e.message==='HTTP_429')limited=true;
    }
  }
  async function inspect(p){
    const id=g.participantIdentities.find(x=>x.participantId===p.participantId)?.player?.puuid;
    const role=context.roster.find(r=>r.team===p.teamId&&r.champion===p.championId)?.role;
    const card={pid:p.participantId,team:p.teamId,champion:p.championId,role,mine:id===self.puuid,errors:{}};
    cards.push(card);
    if(!id||ids.filter(x=>x===id).length!==1){card.errors.identity='NO_UNIQUE_ID';return;}
    const h=await query(card,'history',()=>prior(api,id,g));
    if(h) {
      card.recent=h.recent;
      card.latest=h.latest;
      if(h.gap)card.errors.page=h.gap;
      const rows=h.rows, valid=rows.filter(r=>!r.remake),played=valid.filter(r=>r.champion===p.championId);
      card.prior=rows.length;
      card.played=played.length;
      card.wins=played.filter(r=>r.win).length;
      if(rows.length)card.analysis=analyze(rows,{now:g.gameCreation,champion:p.championId,role:lane.get(role)});
      histories.set(card.pid,valid.slice(0,10));
    }
    card.rank=await query(card,'rank',async()=>ranks(await api.rank(id)));
    card.mastery=await query(card,'mastery',async()=>mastery(await api.mastery(id),id,p.championId));
  }
  for(let i=0;i<10;i+=2) await Promise.all(g.participants.slice(i,i+2).map(inspect));
  const links=[];
  for(const a of cards)for(const b of cards)if(a.team===b.team && a.pid<b.pid){
    const count=histories.get(a.pid)?.filter(r=>[100,200].includes(r.team)&&histories.get(b.pid)?.some(s=>
      s.game===r.game && s.started===r.started && s.team===r.team)).length;
    if(count>=2)links.push({a:a.pid,b:b.pid,count});
  }
  return {asOf:Date.now(),start:g.gameCreation,cards,links};
}
