import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { awards } from './radar-analyzer.mjs';

const require=createRequire(import.meta.url);
const heroes=require('./heroes.json'), items=require('./items-16.24.1.json'), runes=require('./runes-16.24.1.json');

function goldFrames(samples,roster) {
  const byTime=new Map();
  for (const row of samples) {
    if (!byTime.has(row.ms)) byTime.set(row.ms,[]);
    byTime.get(row.ms).push(row);
  }
  return [...byTime].filter(([,group])=>group.length===roster.length && group.every(p=>Number.isFinite(p.gold)))
    .map(([ms,group])=>{
      const totals=[100,200].map(team=>group.filter(p=>roster.find(q=>q.pid===p.pid)?.team===team)
        .reduce((n,p)=>n+p.gold,0));
      return {time:ms/1000,blue:totals[0],red:totals[1],rows:group.map(({pid,gold,xp,minions,jungle,x,y})=>
        ({pid,gold,xp,cs:minions==null||jungle==null?null:minions+jungle,x,y}))};
    });
}

export function buildReport(replay) {
  const { roster,frames,seconds,me,context,detail,events }=replay;
  const self=roster.find(p=>p.pid===me);
  const key=p=>p.team+'-'+p.champion;
  const roles=new Map(context.roster.map(p=>[key(p),p.role]));
  const people=roster.map(p=>{
    const s=detail.players.find(q=>q.pid===p.pid)?.stats??{};
    return {pid:p.pid,team:p.team,champion:p.champion,name:heroes[p.champion]?.split(' · ').at(-1)??String(p.champion),
      role:roles.get(key(p))??p.role,win:p.win,k:p.kills,d:p.deaths,a:p.assists,damage:p.damage,
      gold:p.gold,vision:p.vision,wards:p.wards,turret:p.turret,taken:s.totalDamageTaken,healed:s.totalHeal,
      pink:s.visionWardsBoughtInGame,cleared:s.wardsKilled,cc:s.timeCCingOthers,objectives:s.damageDealtToObjectives,
      cs:p.minions==null||p.jungle==null?null:p.minions+p.jungle,
      items:Array.from({length:7},(_,i)=>s['item'+i]).filter(Boolean)};
  });
  const used=new Set(people.flatMap(p=>p.items));
  const snapshots=frames.map(f=>({
    t:f.time,g:f.gold,skills:f.skills,hp:f.stats?.currentHealth,maxHp:f.stats?.maxHealth,
    ap:f.stats?.abilityPower,mp:f.stats?.resourceValue,
    players:f.players.map(p=>{
      const actor=people.find(q=>key(q)===key(p));
      if (!actor) throw Error('UNKNOWN_CHAMPION');
      const equipped=p.items.filter(i=>i[1]).map(i=>{used.add(i[1]);return [i[1],i[2]];});
      return {pid:actor.pid,l:p.level,dead:p.dead,respawn:p.respawn,cs:p.score.creepScore,k:p.score.kills,
        d:p.score.deaths,a:p.score.assists,vision:p.score.wardScore,items:equipped};
    })
  }));
  const gold=goldFrames(replay.samples,roster);
  const at14=gold.filter(f=>Math.abs(f.time-840)<=1).sort((a,b)=>Math.abs(a.time-840)-Math.abs(b.time-840))[0];
  const role=roles.get(key(self));
  const same=role ? people.filter(p=>p.role===role) : [];
  const other=same.length===2?same.find(p=>p.team!==self.team):null;
  let diff=null;
  if(at14 && other) {
    const a=at14.rows.find(p=>p.pid===me), b=at14.rows.find(p=>p.pid===other.pid);
    if(a && b && [a.xp,b.xp,a.cs,b.cs].every(Number.isFinite))
      diff={time:at14.time,opponent:other.name,gold:a.gold-b.gold,xp:a.xp-b.xp,cs:a.cs-b.cs};
  }
  const changes=[],levels=[];
  let inventory='',skills={};
  for (const f of snapshots) {
    const mine=f.players.find(p=>p.pid===me);
    const sorted=[...mine.items].sort((a,b)=>a[0]-b[0]);
    const text=JSON.stringify(sorted);
    if(inventory!==text && (sorted.length || inventory)) {
      changes.push({t:f.t,items:mine.items});
      inventory=text;
    }
    for(const spell of ['Q','W','E','R']){
      if(f.skills[spell]>(skills[spell]??0))levels.push({t:f.t,spell,level:f.skills[spell]});
    }
    skills=f.skills;
  }
  const kills=detail.events.filter(e=>e.type==='CHAMPION_KILL');
  const liveKills=events.filter(e=>e.kind==='ChampionKill');
  const eventMatches=people.filter(p=>{
    const isPlayer=actor=>actor && actor.champion===p.champion && actor.team===p.team;
    return liveKills.filter(e=>isPlayer(e.killer)).length===p.k &&
      liveKills.filter(e=>isPlayer(e.victim)).length===p.d &&
      liveKills.filter(e=>e.assists?.some(isPlayer)).length===p.a;
  }).length;
  const deathSeconds=snapshots.slice(1).reduce((sum,row,i)=>{
    const gap=row.t-snapshots[i].t;
    return sum+(gap<=6 && snapshots[i].players.find(p=>p.pid===me).dead ? gap : 0);
  },0);
  const checks={liveKills:liveKills.length,recordedDeaths:kills.length,eventMatches,
    liveUnknownVictims:liveKills.filter(e=>!e.victim).length,
    start:snapshots[0].t,last:snapshots.at(-1).t,maxGap:replay.maxGap,
    finalKdaMatches:people.filter(p=>{
      const q=snapshots.at(-1).players.find(x=>x.pid===p.pid);
      return p.k===q.k&&p.d===q.d&&p.a===q.a;
    }).length};
  return {people,me,five:replay.five,started:replay.started,seconds,queue:context.queue,patch:detail.patch,
    gold,snapshots,changes,levels,events,kills,teams:detail.teams,diff,checks,
    finalLevels:Object.fromEntries(detail.players.map(p=>[p.pid,p.stats.champLevel])),
    deathSeconds:Math.round(deathSeconds),awards:awards(roster,seconds),
    mastery:context.profile?.mastery,after:replay.end?.after?.mastery,
    names:Object.fromEntries([...used].map(i=>[i,items[i]??'#'+i])),
    runes:(frames[0].runes??[]).map(i=>runes[i]?.name??'#'+i)};
}

export function writeReport(replay,path) {
  const data=buildReport(replay);
  const template=readFileSync(new URL('./replay.html',import.meta.url),'utf8');
  const encoded=JSON.stringify(data).replaceAll('<','\\u003c');
  writeFileSync(path,template.replace('/*REPLAY_DATA*/null',()=>encoded));
  return data.checks;
}
