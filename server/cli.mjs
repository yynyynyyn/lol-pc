// Enhanced CLI for the upgraded CN LoL backend (zero VM flags required).
// Examples:
//   node server/cli.mjs regions
//   node server/cli.mjs player "最近喜欢叉烧酥#65853" --region 联盟一区 --count 30
//   node server/cli.mjs match "最近喜欢叉烧酥#65853" --region 联盟一区 --index 1

import { LolDataService } from './service.mjs';

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) flags[key] = true;
      else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

const { positional, flags } = parseArgs(process.argv.slice(2));
const cmd = positional[0] || 'help';
const service = new LolDataService();

try {
  if (cmd === 'regions') {
    console.table(service.getRegions().map(r => ({ areaId: r.areaId, code: r.code, name: r.name, group: r.group })));
  } else if (cmd === 'player') {
    const riotId = positional[1] || '最近喜欢叉烧酥#65853';
    const res = await service.getPlayer({
      riotId,
      region: flags.region || 'NJ100',
      count: Number(flags.count || 20),
      mode: flags.mode || '',
      refresh: Boolean(flags.refresh),
      source: flags.source || 'auto',
    });
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(
        `${res.player.riotId} | ${res.player.region} | ${res.player.privacyLabel || '状态未知'} | Lv.${res.player.level ?? '-'} | ${res.player.rank ?? '-'} ${res.player.lp ?? ''}LP`
      );
      console.log(`来源: ${res.meta.provider}/${res.meta.mirror} (${res.meta.elapsedMs}ms, cached=${res.meta.cached})`);
      console.log('全部场次:', res.summary.all);
      console.log('排除疑似重开:', res.summary.excludingPossibleRemakes);
      console.table(
        res.matches.slice(0, 15).map((m, idx) => ({
          idx,
          时间: m.start,
          英雄: m.champion,
          分路: m.position,
          模式: m.mode,
          组队: m.partyLabel || '-',
          结果: m.possibleRemake ? '疑似重开' : m.win ? '胜' : '负',
          KDA: `${m.kills}/${m.deaths}/${m.assists}`,
          评分: m.listScore ?? '-',
          时长: m.durationText || '-',
        }))
      );
    }
  } else if (cmd === 'match') {
    const riotId = positional[1] || '最近喜欢叉烧酥#65853';
    const res = await service.getMatchDetail({
      riotId,
      region: flags.region || 'NJ100',
      index: Number(flags.index || 0),
      gameId: flags.gameId || '',
      source: flags.source || 'auto',
    });
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`对局 ${res.match.gameId} | ${res.match.region} | 来源: ${res.meta.provider}/${res.meta.mirror} (cached=${res.meta.cached})`);
      for (const t of res.match.teams) {
        console.log(
          `${t.side} (${t.win ? '胜' : '负'}) | 击杀 ${t.totalKills} | 经济 ${t.totalGoldEarned} | 伤害 ${t.totalDamage} | 塔 ${t.totalTurretsKilled} 龙 ${t.totalDragonKills} 大龙 ${t.totalBaronKills} | 队均分 ${t.teamElo ?? '-'}`
        );
      }
      console.table(
        res.match.players.map(p => ({
          队伍: p.side,
          位置: p.position,
          玩家: p.name,
          段位: p.rank || '-',
          英雄: p.champion,
          KDA: `${p.kills}/${p.deaths}/${p.assists}`,
          参团: p.killParticipationPct != null ? `${p.killParticipationPct}%` : '-',
          伤害: p.damage,
          伤占: `${p.damageSharePct}%`,
          评分: p.score ?? '-',
          标记: p.award || '-',
          技能: p.spells.map(s => s.name).join('/'),
          基石: p.runes[0]?.name || '-',
        }))
      );
    }
  } else {
    console.log('用法:');
    console.log('  node server/cli.mjs regions');
    console.log('  node server/cli.mjs player "昵称#编号" [--region 联盟一区] [--count 20] [--mode 单双排] [--json]');
    console.log('  node server/cli.mjs match  "昵称#编号" [--region 联盟一区] [--index 0] [--gameId xxx] [--json]');
  }
} catch (err) {
  console.error(`[${err.code || 'ERROR'}] ${err.message}`);
  process.exitCode = 1;
}
