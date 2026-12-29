import { writeFileSync, renameSync, appendFileSync, mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { currentContext, endSnapshot, fetchLocal } from './live-session.mjs';
import { liveEvents } from './live-events.mjs';
import { openStore } from './match-store.mjs';
import { importCapture, readCapture } from './live-store.mjs';
import { safeError } from './lcu-connector.mjs';

const dir=new URL('./data/', import.meta.url);
function write(name,suffix,object) {
  const dest=new URL(name+'.'+suffix+'.json',dir);
  const temp=new URL(dest.href+'.tmp');
  writeFileSync(temp,JSON.stringify(object));
  renameSync(temp,dest);
}

export function cleanFrame(j,skillOrder) {
  const a=j.activePlayer;
  const name=a.riotId || a.summonerName;
  const me=j.allPlayers.findIndex(p=>name && [p.riotId,p.summonerName].includes(name))+1;
  if(!me || j.allPlayers.length!==10 || !Number.isFinite(j.gameData.gameTime)) throw Error('NO_ROSTER');
  // Keep the active player's numeric stats, never the original player objects.
  const stats=Object.fromEntries(Object.entries(a.championStats??{}).filter(([,v])=>Number.isFinite(v)));
  return { time:j.gameData.gameTime,me,gold:a.currentGold,stats,
    skills:skillOrder.map(key=>a.abilities?.[key]?.abilityLevel),
    runes:a.fullRunes?.generalRunes?.map(r=>r.id),
    players:j.allPlayers.map(p=>({champion:p.championName,team:p.team,role:p.position,
      level:p.level,dead:p.isDead,respawn:p.respawnTimer,
      score:{kills:p.scores.kills,deaths:p.scores.deaths,assists:p.scores.assists,
        creepScore:p.scores.creepScore,wardScore:p.scores.wardScore},
      items:p.items.map(i=>[i.slot,i.itemID,i.count]),
      spells:Object.values(p.summonerSpells??{}).map(s=>s.displayName)})) };
}

export async function archiveLive(api,name) {
  const capture=readCapture(name);
  const store=openStore();
  try { return await importCapture(api,store,capture); }
  finally { store.close(); }
}

export async function captureMatch(api, signal, log, {get=fetchLocal}={}) {
  mkdirSync(dir,{recursive:true});
  const name='live-'+Date.now();
  const file=new URL(name+'.jsonl',dir);
  const wait=ms=>sleep(ms,null,{signal}).catch(()=>{});
  let context, last=-1, count=0, lastEvents=-1, failures=0, ending=false;
  // One game per invocation. Game start, loading and temporary reconnects need separate treatment.
  for(let i=0;i<2500 && !signal.aborted;i++) {
    try {
      const phase=await api.phase();
      if (!['GameStart','InProgress','Reconnect'].includes(phase)) {
        if (context) { ending=true; break; }
        if (i>=400) throw Error('NO_LIVE_GAME');
        await wait(1500);
        continue;
      }
      const j=await get();
      if(!context) {
        context=await currentContext(api,j);
        write(name,'context',context);
        log({capture:name,queue:context.queue,champion:context.champion});
      }
      const f=cleanFrame(j,context.skillOrder);
      if(f.time<last-5)break;
      if(f.time>last) {
        appendFileSync(file,JSON.stringify(f)+'\n');
        last=f.time;
        count++;
      }
      if(j.events.Events.length>lastEvents) {
        const events=liveEvents(j);
        write(name,'events',events);
        lastEvents=events.length;
        if(events.some(e=>e.kind==='GameEnd')) {ending=true;break;}
      }
      failures=0;
    } catch(e) {
      if (!failures) log({live:safeError(e)});
      if(++failures>100 || e.message==='NO_LIVE_GAME')throw e;
    }
    await wait(context?3000:1500);
  }
  if(!ending || signal.aborted || !count) return null;
  let archived, end;
  for(let i=0;i<50 && !signal.aborted;i++){
    try {
      const phase=await api.phase();
      if(['EndOfGame','PreEndOfGame','Lobby','None'].includes(phase) && end?.status!=='OK' && i<12) {
        end=await endSnapshot(api,context);
        write(name,'end',end);
      }
      if(end?.status==='OK'||i>=12) {
        archived=await archiveLive(api,name);
        return {name,...archived};
      }
    } catch(e) {
      if(i===0 || i===49)log({archive:safeError(e)});
    }
    await wait(3000);
  }
  if(!signal.aborted)throw Error('ARCHIVE_PENDING');
  return null;
}
