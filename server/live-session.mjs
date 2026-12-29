import { get } from 'node:https';
import { readFileSync } from 'node:fs';
import { keys } from './match-store.mjs';
import { safeError } from './lcu-connector.mjs';

const ca = readFileSync(new URL('./riotgames.pem',import.meta.url));
export function fetchLocal() {
  return new Promise((resolve,reject)=>{
    const req=get({host:'127.0.0.1',port:2999,path:'/liveclientdata/allgamedata',ca},res=>{
      let body='';
      res.setEncoding('utf8');
      res.on('error',reject);
      res.on('data',chunk=>{body+=chunk;if(body.length>8000000)req.destroy(Error('SIZE'));});
      res.on('end',()=>{
        if(res.statusCode!==200)return reject(Error('HTTP_'+res.statusCode));
        try{resolve(JSON.parse(body))}catch{reject(Error('JSON'))}
      });
    });
    req.on('error',reject);
    req.setTimeout(3000,()=>req.destroy(Error('TIMEOUT')));
  });
}

export async function profile(api, champion) {
  const [rank,mastery] = await Promise.allSettled([api.myRank(),api.myMastery()]);
  const queues = rank.value?.queues?.filter(q=>['RANKED_SOLO_5x5','RANKED_FLEX_SR'].includes(q.queueType))
    .map(q=>({queue:q.queueType,tier:q.tier,division:q.division,lp:q.leaguePoints,provisional:q.isProvisional}));
  const m = mastery.value?.find(p=>p.championId===champion);
  return { queues:queues ?? null, mastery:m?{level:m.championLevel,points:m.championPoints}:null };
}

export async function currentContext(api, live) {
  const [session,self] = await Promise.all([api.session(),api.self()]);
  const game=session.gameData;
  const teams=[game.teamOne,game.teamTwo];
  const me=teams.flat().find(p=>p.puuid===self.puuid);
  if (!me || !game.gameId || !me.championId || !teams.every(t=>t.length===5)) throw Error('NO_ACTIVE_MATCH');
  const last = (await api.games(self.puuid)).games.games[0];
  if (!last?.platformId) throw Error('NO_PLATFORM');
  const {key} = keys(self,{gameId:game.gameId,platformId:last.platformId});
  const roster=teams.flatMap((team,i)=>team.map(p=>{
    const choice=game.playerChampionSelections?.find(s=>s.puuid===p.puuid);
    return {team:i?200:100,champion:p.championId,role:p.selectedPosition,
      spells:choice?[choice.spell1Id,choice.spell2Id]:null};
  }));
  return { key, champion:me.championId, queue:game.queue.id, roster,
    profile:await profile(api,me.championId), map:live.gameData.mapNumber,
    runes: live.allPlayers.map(p=>({champion:p.championName,team:p.team,keystone:p.runes?.keystone?.id,
      primary:p.runes?.primaryRuneTree?.id,secondary:p.runes?.secondaryRuneTree?.id})),
    shards:live.activePlayer.fullRunes?.statRunes?.map(r=>r.id),
    skillOrder:Object.keys(live.activePlayer.abilities??{}) };
}

export async function endSnapshot(api, context) {
  const after=await profile(api,context.champion);
  try {
    const result=await api.endStats();
    const self=await api.self();
    const latest=(await api.games(self.puuid)).games.games[0];
    if (!result.gameId || !latest || keys(self,{...latest,gameId:result.gameId}).key!==context.key)
      return {after,status:'UNVERIFIED_END'};
    const fields=['CHAMPIONS_KILLED','NUM_DEATHS','ASSISTS','GOLD_EARNED','VISION_SCORE',
      'TOTAL_TIME_SPENT_DEAD','TIME_PLAYED','DAMAGE_DEALT_TO_TURRETS','TOTAL_DAMAGE_DEALT_TO_CHAMPIONS',
      'HEAL_ON_TEAMMATES','TOTAL_HEAL','TOTAL_DAMAGE_TAKEN','WARDS_PLACED','WARD_KILLED','MINIONS_KILLED'];
    const summary=result.teams.flatMap(team=>team.players.map(p=>({
      champion:p.championId, team:team.teamId, stats:Object.fromEntries(fields.filter(k=>
        Number.isFinite(p.stats?.[k])).map(k=>[k,p.stats[k]]))
    })));
    return {after,status:'OK',summary};
  } catch(e){return {after,status:safeError(e)};}
}
