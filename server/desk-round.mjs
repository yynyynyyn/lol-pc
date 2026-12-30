import {randomUUID} from 'node:crypto';
import {describe} from './desk-analysis.mjs';

const keep=new Set(['GameStart','InProgress','Reconnect','WaitingForStats','PreEndOfGame','EndOfGame']);
export const newRound=()=>({
  id:randomUUID(),cards:[],profiles:new Map(),controller:new AbortController(),scan:new AbortController()
});

// Stop polling on launch but keep the same report, including an in-flight manual request.
export function transition(round,phase){
  round?.scan.abort();
  if(round && keep.has(phase)){
    round.frozen=true;
    round.partial=false;
    round.error=null;
    round.profiles.clear();
    for(const card of round.cards)if(card.state==='LOADING')card.state='INCOMPLETE';
    return round;
  }
  round?.controller.abort();
  return phase==='ChampSelect'?newRound():null;
}

export function updateRound(r,bp){
  if(r.scan.signal.aborted)return;
  if(bp.error && bp.error!=='INVALID_TEAM'){
    r.error=bp.error;
    return;
  }
  r.bp=bp;
  const {slots=[],error,repeated,partial}=bp;
  r.partial=!!partial;
  r.error=error;
  r.cards=slots.map(c=>describe({...c,rows:c.rows||[]},r.queue,repeated));
  const roster=String(r.queue)+'/'+r.cards.map(c=>[c.slot,c.mine,c.ref,c.state].join('/')).join(',');
  if(r.roster!==roster){
    r.roster=roster;
    r.id=randomUUID();
    r.report=null;
    r.job?.abort();
  }
}
