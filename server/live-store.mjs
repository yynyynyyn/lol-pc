import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { keys, normalize, coordinates } from './match-store.mjs';

const heroes = createRequire(import.meta.url)('./heroes.json');
const side = team => team === 'ORDER' ? 100 : team === 'CHAOS' ? 200 : null;

export function readCapture(name) {
  if (!/^live-\d+$/.test(name)) throw Error('INVALID_CAPTURE');
  const read = ext => readFileSync(new URL('./data/'+name+ext,import.meta.url),'utf8');
  const optional = ext => {
    try { return JSON.parse(read(ext)); }
    catch (e) { if (e.code !== 'ENOENT') throw e; return null; }
  };
  const context=JSON.parse(read('.context.json'));
  const frames=read('.jsonl').trim().split(/\r?\n/).map(line=>JSON.parse(line));
  const events=optional('.events.json') ?? [];
  return {context, frames, events, end:optional('.end.json')};
}

// Player order can change between samples. Match only a unique team and champion title.
function resolve(context, p) {
  let matches=context.roster.filter(r=>r.team===side(p.team) &&
    heroes[r.champion]?.split(' · ')[0]===p.champion);
  // Initial live reader could split a UTF-8 character across two network chunks.
  // Only repair a broken title if the unique team + position also matches its intact suffix.
  if (!matches.length && p.champion?.includes('�') && p.role) {
    const pieces=p.champion.split(/�+/).filter(Boolean);
    const candidates=context.roster.filter(r=>r.team===side(p.team)&&r.role===p.role);
    if(candidates.length===1 && pieces.length && pieces.every(s=>
      heroes[candidates[0].champion]?.split(' · ')[0].includes(s))) matches=candidates;
  }
  if(matches.length!==1)throw Error('LIVE_ROSTER_MISMATCH');
  return matches[0].champion;
}

export function prepareFrames({context, frames, events}) {
  if (!frames.length || context.roster.length!==10) throw Error('INCOMPLETE_CAPTURE');
  const resolved=[];
  let last=-1, maxGap=0;
  for(const f of frames) {
    if (!Number.isFinite(f.time) || f.time<0 || f.time<last || f.players.length!==10)
      throw Error('INVALID_LIVE_FRAME');
    maxGap=Math.max(maxGap,last<0?0:f.time-last);
    last=f.time;
    const players=f.players.map(p=>({...p,champion:resolve(context,p),team:side(p.team),
      spells:p.spells?.map(s=>s?.includes('�')?null:s)}));
    const me=players[f.me-1];
    if(!me || me.champion!==context.champion ||
       new Set(players.map(p=>p.team+'-'+p.champion)).size!==10) throw Error('LIVE_PLAYER_MISMATCH');
    const skills=Object.fromEntries(context.skillOrder.map((key,i)=>[key,f.skills[i]])
      .filter(([key])=>['Q','W','E','R'].includes(key)));
    resolved.push({time:f.time,players,skills,gold:f.gold,stats:f.stats,runes:f.runes,me:f.me});
  }
  const who = p => p ? {champion:resolve(context,p),team:side(p.team)} : null;
  const mapped=events.map(e=>({...e,killer:who(e.killer),victim:who(e.victim),
    assists:e.assists?.map(who),ace:who(e.ace),firstBlood:who(e.firstBlood)}));
  return {frames:resolved,events:mapped,maxGap};
}

function extended(game, timeline) {
  const players=game.participants.map(p=>({
    pid:p.participantId, champion:p.championId, team:p.teamId,
    stats:Object.fromEntries(Object.entries(p.stats).filter(([k,v])=>
      (Number.isFinite(v)||typeof v==='boolean') && !/id$/i.test(k))),
    lane:p.timeline?.lane,role:p.timeline?.role
  }));
  const teams=game.teams.map(t=>({
    team:t.teamId, bans:t.bans?.map(x=>x.championId),
    ...Object.fromEntries(Object.entries(t).filter(([k,v])=>/Kills$|^first/.test(k) &&
      (Number.isFinite(v)||typeof v==='boolean')))
  }));
  const events=timeline.frames.flatMap(f=>f.events??[]).map(e=>({
    type:e.type,ms:e.timestamp,killer:e.killerId,victim:e.victimId,assists:e.assistingParticipantIds,
    team:e.teamId,monster:e.monsterType,subtype:e.monsterSubType,building:e.buildingType,
    lane:e.laneType,tower:e.towerType,x:e.position?.x,y:e.position?.y
  }));
  return {players,teams,events,patch:game.gameVersion,map:game.mapId};
}

function schema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS live_sessions(
      mid TEXT PRIMARY KEY REFERENCES matches ON DELETE CASCADE,
      context TEXT NOT NULL, ending TEXT, detail TEXT NOT NULL, maxGap REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS live_frames(
      mid TEXT REFERENCES live_sessions ON DELETE CASCADE, seq INTEGER, seconds REAL,
      payload TEXT NOT NULL, PRIMARY KEY(mid,seq));
    CREATE TABLE IF NOT EXISTS live_events(
      mid TEXT REFERENCES live_sessions ON DELETE CASCADE, seq INTEGER, seconds REAL,
      kind TEXT, payload TEXT NOT NULL, PRIMARY KEY(mid,seq));
  `);
}

export async function importCapture(api,store,capture) {
  const {context,end}=capture;
  const {frames,events,maxGap}=prepareFrames(capture);
  const self=await api.self();
  const list=(await api.games(self.puuid)).games.games;
  const entry=list.find(g=>keys(self,g).key===context.key);
  if(!entry)throw Error('MATCH_NOT_PUBLISHED');
  const id=String(entry.gameId);
  const game=await api.game(id);
  const record=normalize(self,entry,game);
  const me=game.participants.find(p=>p.participantId===record.match[5]);
  if (me.championId!==context.champion || game.queueId!==context.queue || game.mapId!==context.map ||
      frames.at(-1).time>game.gameDuration+10 ||
      !game.participants.every(p=>context.roster.some(r=>r.team===p.teamId&&r.champion===p.championId)))
    throw Error('CAPTURE_MISMATCH');
  const timeline=await api.game(id,true);
  const coords=coordinates(record,timeline,id);
  const detail=extended(game,timeline);
  const {db}=store;
  schema(db);
  const putFrame=db.prepare('INSERT INTO live_frames VALUES (?,?,?,?)');
  const putEvent=db.prepare('INSERT INTO live_events VALUES (?,?,?,?,?)');
  const key=record.key;
  db.transaction(()=>{
    store.save(record,coords);
    const existing=db.prepare('SELECT count(*) AS n FROM live_frames WHERE mid=?').get(key).n;
    if (existing>frames.length)throw Error('SHORTER_CAPTURE');
    db.prepare('DELETE FROM live_sessions WHERE mid=?').run(key);
    db.prepare('INSERT INTO live_sessions VALUES (?,?,?,?,?)').run(key,JSON.stringify(context),
      end?JSON.stringify(end):null,JSON.stringify(detail),maxGap);
    frames.forEach((f,i)=>putFrame.run(key,i,f.time,JSON.stringify(f)));
    events.forEach(e=>putEvent.run(key,e.id,e.time,e.kind,JSON.stringify(e)));
  }).immediate();
  return {frames:frames.length,events:events.length,maxGap,seconds:game.gameDuration};
}

export function readReplay(store,key) {
  const {db}=store;
  schema(db);
  const row=db.prepare(`SELECT m.*,l.context,l.ending,l.detail,l.maxGap FROM matches m JOIN live_sessions l
    ON m.mid=l.mid WHERE (? IS NULL OR m.mid=?) ORDER BY started DESC LIMIT 1`).get(key??null,key??null);
  if(!row) throw Error('NO_REPLAY');
  const payloads=table=>db.prepare('SELECT payload FROM '+table+' WHERE mid=? ORDER BY seq')
    .all(row.mid).map(r=>JSON.parse(r.payload));
  return {
    started:row.started,seconds:row.seconds,me:row.me,roster:store.roster(row.mid),
    context:JSON.parse(row.context),end:JSON.parse(row.ending),detail:JSON.parse(row.detail),
    frames:payloads('live_frames'),events:payloads('live_events'),maxGap:row.maxGap,
    samples:db.prepare('SELECT ms,pid,gold,xp,minions,jungle,x,y FROM samples WHERE mid=? ORDER BY ms,pid').all(row.mid)
  };
}
