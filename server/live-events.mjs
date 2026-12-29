export function liveEvents(j) {
  const resolve = name => {
    if (!name) return null;
    const matches = j.allPlayers.filter(p=>[p.riotId,p.summonerName,p.riotIdGameName].includes(name));
    if (matches.length !== 1) return null;
    const p=matches[0];
    return { team:p.team, champion:p.championName };
  };
  return j.events.Events.map(e=>({
    id:e.EventID, time:e.EventTime, kind:e.EventName,
    killer:resolve(e.KillerName), victim:resolve(e.VictimName),
    assists:e.Assisters?.map(resolve), dragon:e.DragonType,
    tower:e.TurretKilled, inhib:e.InhibKilled, result:e.Result, streak:e.KillStreak,
    stolen:e.Stolen, ace:resolve(e.Acer), firstBlood:resolve(e.Recipient)
  }));
}
