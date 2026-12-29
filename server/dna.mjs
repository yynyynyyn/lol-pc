// Hardcore NBA-style Player DNA analytics engine strictly derived from real match list + 10-player detail data.
// Never fabricates timeline coordinates, CS, or vision metrics when absent from upstream data.

const ROLE_BASELINES = {
  上单: { dpm: 680, dmgShare: 21.5, gpm: 405, goldShare: 21.5, kp: 50, deathsPerMin: 0.19, takenShare: 25.0, takenPerDeath: 4800 },
  打野: { dpm: 580, dmgShare: 18.0, gpm: 390, goldShare: 20.5, kp: 64, deathsPerMin: 0.18, takenShare: 24.0, takenPerDeath: 5200 },
  中单: { dpm: 760, dmgShare: 24.0, gpm: 410, goldShare: 22.0, kp: 57, deathsPerMin: 0.18, takenShare: 17.5, takenPerDeath: 3600 },
  下路: { dpm: 800, dmgShare: 25.5, gpm: 430, goldShare: 23.0, kp: 55, deathsPerMin: 0.18, takenShare: 15.5, takenPerDeath: 3200 },
  辅助: { dpm: 340, dmgShare: 11.0, gpm: 295, goldShare: 13.0, kp: 66, deathsPerMin: 0.19, takenShare: 18.0, takenPerDeath: 3500 },
  默认: { dpm: 640, dmgShare: 20.0, gpm: 385, goldShare: 20.0, kp: 58, deathsPerMin: 0.185, takenShare: 20.0, takenPerDeath: 4000 },
};

const ROLE_ORDER = ['上单', '打野', '中单', '下路', '辅助'];

const AXIS_WEIGHTS = {
  diff: 0.22,
  cons: 0.20,
  off: 0.17,
  kp: 0.15,
  surv: 0.14,
  econ: 0.12,
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function avg(arr) {
  return arr.length ? arr.reduce((s, n) => s + n, 0) / arr.length : null;
}

function stdDev(arr) {
  if (arr.length < 2) return null;
  const mean = avg(arr);
  const variance = arr.reduce((s, x) => s + (x - mean) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

function round(v, digits = 1) {
  return Number.isFinite(v) ? Number(v.toFixed(digits)) : null;
}

function scoreRatio(ratio, center = 60, spread = 54) {
  if (!Number.isFinite(ratio)) return 60;
  return Math.round(clamp(center + (ratio - 1) * spread, 18, 99));
}

function gradeFromOvr(ovr) {
  if (ovr >= 90) return { grade: 'S+', tier: 'elite' };
  if (ovr >= 83) return { grade: 'S', tier: 'elite' };
  if (ovr >= 76) return { grade: 'A+', tier: 'strong' };
  if (ovr >= 69) return { grade: 'A', tier: 'strong' };
  if (ovr >= 62) return { grade: 'B+', tier: 'solid' };
  if (ovr >= 54) return { grade: 'B', tier: 'solid' };
  return { grade: 'C', tier: 'developing' };
}

function roleBaseline(role) {
  return ROLE_BASELINES[role] || ROLE_BASELINES.默认;
}

function resolveSelfPlayer(detail, selfName, listMatch) {
  const players = detail?.players || [];
  let me = players.find(p => p.name === selfName);
  if (!me && listMatch) {
    me = players.find(
      p =>
        p.championId === listMatch.championId &&
        p.kills === listMatch.kills &&
        p.deaths === listMatch.deaths &&
        p.assists === listMatch.assists
    );
  }
  return me || null;
}

function classifyArchetype({ axes, metrics, ovr }) {
  const vals = Object.values(axes);
  const minAxis = Math.min(...vals);

  if (metrics.efficiencyRatio !== null && metrics.efficiencyRatio >= 1.15 && axes.off >= 65) {
    return {
      code: 'EFFICIENCY_CARRY',
      eng: 'HIGH-EFFICIENCY CARRY',
      title: '高转化输出核',
      summary: `资源转化率达 ${metrics.efficiencyRatio.toFixed(2)}x，能以相对克制的经济占比稳定产出高于基准的输出火力。`,
    };
  }
  if (axes.diff >= 72 && (metrics.matchupWinRatePct ?? 0) >= 60) {
    return {
      code: 'LANE_DOMINATOR',
      eng: 'MATCHUP DOMINATOR',
      title: '对位压制核心',
      summary: `对位评分净胜 ${metrics.matchupScoreDiff >= 0 ? '+' : ''}${metrics.matchupScoreDiff}、对位胜率 ${metrics.matchupWinRatePct}%，同分路对抗具备显著优势。`,
    };
  }
  if (axes.kp >= 70 && (metrics.avgKpPct ?? 0) >= 62) {
    return {
      code: 'PLAYMAKING_ENGINE',
      eng: 'PLAYMAKING ENGINE',
      title: '团队节奏引擎',
      summary: `场均参团率 ${metrics.avgKpPct}%，高度深度参与团队击杀与小规模团战，是局内节奏枢纽。`,
    };
  }
  if ((metrics.avgTakenSharePct ?? 0) >= 24 && axes.surv >= 64) {
    return {
      code: 'FRONTLINE_ANCHOR',
      eng: 'FRONTLINE ANCHOR',
      title: '前排承伤铁壁',
      summary: `场均承担全队 ${metrics.avgTakenSharePct}% 伤害且每死承伤 ${Math.round(metrics.takenPerDeath || 0).toLocaleString('zh-CN')}，具备极强的团战容错支撑。`,
    };
  }
  if (metrics.scoreStdDev !== null && metrics.scoreStdDev <= 1.25 && axes.cons >= 65) {
    return {
      code: 'STABLE_ANCHOR',
      eng: 'LOW-VARIANCE ANCHOR',
      title: '低波动基本盘',
      summary: `场均评分 ${metrics.avgScore} 且标准差仅 ±${metrics.scoreStdDev}，下限扎实、发挥极少断崖波动。`,
    };
  }
  if (minAxis >= 60 && ovr >= 73) {
    return {
      code: 'ALL_ROUNDER',
      eng: 'SIX-TOOL COMPLETE',
      title: '全能六边形选手',
      summary: '六项能力无明显短板且均高于同分路基准，能根据阵容与局势切换输出与团队职责。',
    };
  }
  if (metrics.scoreStdDev !== null && metrics.scoreStdDev >= 1.8 && (metrics.maxScore ?? 0) >= 10.2) {
    return {
      code: 'HIGH_VARIANCE',
      eng: 'HIGH-VARIANCE PLAYMAKER',
      title: '高方差上限手',
      summary: `单局峰值评分高达 ${metrics.maxScore}，但评分波动 σ=±${metrics.scoreStdDev}，上限与下限跨度较大。`,
    };
  }
  if (axes.econ >= 68) {
    return {
      code: 'ECONOMY_SCALER',
      eng: 'RESOURCE SCALER',
      title: '经济发育型核心',
      summary: `分均经济 ${Math.round(metrics.gpm || 0)} 领先基准，偏向通过稳健发育与装备曲线接管中后期。`,
    };
  }
  if (axes.surv >= 68) {
    return {
      code: 'DISCIPLINED_OPERATOR',
      eng: 'DISCIPLINED OPERATOR',
      title: '纪律稳健型选手',
      summary: `场均仅阵亡 ${metrics.avgDeaths} 次，站位与风险控制克制，极少给对手提供突破口。`,
    };
  }
  return {
    code: 'BALANCED_SYSTEM',
    eng: 'BALANCED SYSTEM PLAYER',
    title: '均衡体系选手',
    summary: '各项能力分布贴近同分路平均水平，整体打法偏体系配合与团队节奏协同。',
  };
}

function buildBadges({ metrics, paceSplits, samples, lossHighScoreRatePct }) {
  const badges = [];
  const push = (id, name, eng, tier, metricLabel, actualText, thresholdText, description) => {
    badges.push({ id, name, eng, tier, metricLabel, actualText, thresholdText, description });
  };

  // 1. Damage Efficiency (TS% analog)
  if (metrics.efficiencyRatio !== null) {
    if (metrics.efficiencyRatio >= 1.25) {
      push('eff', '极致转化率', 'ELITE EFFICIENCY', 'gold', '转化率', `${metrics.efficiencyRatio.toFixed(2)}x`, '≥ 1.25x', '伤害占比显著高于经济占比，极低的资源消耗换取顶级输出。');
    } else if (metrics.efficiencyRatio >= 1.12) {
      push('eff', '高效输出转化', 'HIGH EFFICIENCY', 'silver', '转化率', `${metrics.efficiencyRatio.toFixed(2)}x`, '≥ 1.12x', '单位经济打出的伤害占比高于全队均值，资源利用率优秀。');
    }
  }

  // 2. Matchup Dominance (+/- analog)
  if (metrics.matchupScoreDiff !== null && samples.matchupGames >= 3) {
    if (metrics.matchupScoreDiff >= 1.1) {
      push('diff', '对位压制者', 'MATCHUP +/-', 'gold', '对位评分差', `+${metrics.matchupScoreDiff.toFixed(2)}`, '≥ +1.10', `对位评分胜率 ${metrics.matchupWinRatePct}%，持续压制敌方同位置对手。`);
    } else if (metrics.matchupScoreDiff >= 0.5) {
      push('diff', '对位优势方', 'LANE EDGE', 'silver', '对位评分差', `+${metrics.matchupScoreDiff.toFixed(2)}`, '≥ +0.50', `同分路综合评分稳定领先对手，对位胜率 ${metrics.matchupWinRatePct}%。`);
    }
  }

  // 3. Playmaking / KP%
  if (metrics.avgKpPct !== null) {
    if (metrics.avgKpPct >= 68) {
      push('kp', '核心节奏引擎', 'PLAYMAKER', 'gold', '参团率', `${metrics.avgKpPct}%`, '≥ 68%', '深度介入全队近七成以上击杀，团队联动与支援半径极强。');
    } else if (metrics.avgKpPct >= 60) {
      push('kp', '高频团战参与', 'TEAM LINK', 'silver', '参团率', `${metrics.avgKpPct}%`, '≥ 60%', '保持较高的团战出勤率与助攻贡献。');
    }
  }

  // 4. Consistency (Low Variance Anchor)
  if (metrics.avgScore !== null && metrics.scoreStdDev !== null && samples.detailGames >= 4) {
    if (metrics.avgScore >= 8.0 && metrics.scoreStdDev <= 1.25) {
      push('cons', '铁血基本盘', 'IRON ANCHOR', 'gold', '评分 / 波动', `${metrics.avgScore} (±${metrics.scoreStdDev})`, '≥8.0 & σ≤1.25', '高水准输出的同时保持极低波动，属于最可靠的局内底盘。');
    } else if (metrics.avgScore >= 7.5 && metrics.scoreStdDev <= 1.45) {
      push('cons', '稳定输出源', 'STEADY FLOOR', 'silver', '评分 / 波动', `${metrics.avgScore} (±${metrics.scoreStdDev})`, '≥7.5 & σ≤1.45', '状态曲线平缓，鲜少出现断崖式崩盘对局。');
    }
  }

  // 5. Survivor / Risk Control
  if (metrics.avgDeaths !== null) {
    if (metrics.avgDeaths <= 3.2) {
      push('surv', '极致生存控制', 'ZERO-FEED', 'gold', '场均死亡', `${metrics.avgDeaths}`, '≤ 3.2', '阵亡控制极为严苛，极少在关键资源期白给掉点。');
    } else if (metrics.avgDeaths <= 4.3) {
      push('surv', '克制阵亡率', 'DISCIPLINED', 'silver', '场均死亡', `${metrics.avgDeaths}`, '≤ 4.3', '整体防 Gank 与团战站位较为谨慎。');
    }
  }

  // 6. Frontline Absorber
  if (metrics.avgTakenSharePct !== null && metrics.takenPerDeath !== null) {
    if (metrics.avgTakenSharePct >= 25 && metrics.takenPerDeath >= 4600) {
      push('tank', '前排承伤铁壁', 'FRONTLINE', 'gold', '承伤占比', `${metrics.avgTakenSharePct}%`, '≥25% & ≥4.6k/死', '以高效承伤比扛住前排火力，为后排撑开充足输出空间。');
    } else if (metrics.avgTakenSharePct >= 22) {
      push('tank', '阵地吸收者', 'ABSORBER', 'bronze', '承伤占比', `${metrics.avgTakenSharePct}%`, '≥ 22%', '承担了团队较高比例的火力吸收职责。');
    }
  }

  // 7. Late-Game Clutch (32m+)
  const late = paceSplits.find(s => s.key === 'late');
  if (late && late.count >= 3 && late.winRatePct >= 60) {
    push(
      'clutch',
      '大后期决胜手',
      'CLUTCH 32M+',
      late.winRatePct >= 70 ? 'gold' : 'silver',
      '32m+ 胜率',
      `${late.winRatePct}% (${late.wins}胜${late.losses}负)`,
      '≥ 60%',
      '在 32 分钟以上的胶着后期局中具备显著的终结与决策能力。'
    );
  }

  // 8. MVP / High Ceiling
  const awardRate = (metrics.mvpRatePct || 0) + (metrics.svpRatePct || 0);
  if (awardRate >= 30 && samples.detailGames >= 4) {
    push(
      'ceiling',
      '全场核心统治',
      'MVP MAGNET',
      awardRate >= 45 ? 'gold' : 'silver',
      'MVP/SVP率',
      `${round(awardRate, 1)}%`,
      '≥ 30%',
      '高频拿下全场最佳或败方最佳，个人影响力持续处于局内第一梯队。'
    );
  }

  // 9. Resilience in losses
  if (lossHighScoreRatePct !== null && lossHighScoreRatePct >= 30 && samples.losses >= 3) {
    push(
      'resilience',
      '逆风兜底韧性',
      'LOSS RESILIENCE',
      lossHighScoreRatePct >= 45 ? 'silver' : 'bronze',
      '败局高分率',
      `${lossHighScoreRatePct}%`,
      '≥ 30% (≥8.0分)',
      '即使在失利对局中也经常维持 8.0+ 高评分，极少随局势摆烂。'
    );
  }

  const tierOrder = { gold: 0, silver: 1, bronze: 2 };
  return badges.sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier]).slice(0, 6);
}

/**
 * Computes full NBA-grade Player DNA profile from real eligible matches & 10-player details.
 */
export function buildPlayerDna({
  player,
  eligibleMatches = [],
  detailPairs = [],
  rankedOnly = true,
  requestedScan = 20,
  skippedNonRanked = 0,
  cachedMatches = 0,
}) {
  // Sort detail pairs chronologically (oldest -> newest) for charts, while keeping match order consistent
  const records = [];
  const peerPoints = [];

  for (const { listMatch, detail } of detailPairs) {
    const me = resolveSelfPlayer(detail, player.riotId, listMatch);
    if (!me) continue;

    const durSec = Number(listMatch.durationSeconds) || 1800;
    const durMin = Math.max(8, durSec / 60);
    const pos = ROLE_BASELINES[me.position] ? me.position : ROLE_BASELINES[listMatch.position] ? listMatch.position : '默认';
    const base = roleBaseline(pos);

    const dpm = me.damage / durMin;
    const gpm = me.gold / durMin;
    const deathsPerMin = me.deaths / durMin;
    const takenPerDeath = me.taken / Math.max(1, me.deaths);

    // Derive KP% from team total kills if upstream killParticipationPct is missing
    const myTeam = (detail.teams || []).find(t => t.teamId === me.team);
    const teamKills = myTeam?.totalKills || 0;
    const kpPct = Number.isFinite(me.killParticipationPct)
      ? me.killParticipationPct
      : teamKills > 0
        ? Math.round(((me.kills + me.assists) * 100) / teamKills)
        : null;

    const score = Number.isFinite(me.score)
      ? me.score
      : Number.isFinite(listMatch.listScore)
        ? listMatch.listScore
        : null;

    // Opposing same-role lane matchup
    const enemy = (detail.players || []).find(
      p => p.team !== me.team && p.position === me.position && me.position !== '未知'
    );
    const scoreDiff = enemy && Number.isFinite(score) && Number.isFinite(enemy.score) ? score - enemy.score : null;
    const goldDiff = enemy ? me.gold - enemy.gold : null;
    const goldDiffPerMin = goldDiff !== null ? goldDiff / durMin : null;
    const dmgDiff = enemy ? me.damage - enemy.damage : null;
    const dmgDiffRatio = enemy ? clamp((me.damage - enemy.damage) / Math.max(1500, enemy.damage), -0.65, 0.85) : null;

    const efficiency = me.goldSharePct > 0 ? me.damageSharePct / me.goldSharePct : null;

    records.push({
      gameId: listMatch.gameId,
      start: listMatch.start,
      mode: listMatch.mode,
      win: Boolean(me.win),
      position: pos,
      champion: me.champion,
      championIcon: me.championIcon,
      kills: me.kills,
      deaths: me.deaths,
      assists: me.assists,
      kda: me.kda,
      score,
      award: me.award || (listMatch.mvp ? 'MVP' : listMatch.svp ? 'SVP' : ''),
      durationSec: durSec,
      durationMin: round(durMin, 1),
      partySize: listMatch.partySize,
      damage: me.damage,
      taken: me.taken,
      gold: me.gold,
      dpm,
      gpm,
      deathsPerMin,
      takenPerDeath,
      damageSharePct: me.damageSharePct || 0,
      goldSharePct: me.goldSharePct || 0,
      takenSharePct: me.takenSharePct || 0,
      kpPct,
      efficiency,
      enemyChampion: enemy?.champion || null,
      enemyScore: enemy?.score ?? null,
      scoreDiff,
      goldDiff,
      goldDiffPerMin,
      dmgDiff,
      dmgDiffRatio,
      // Per-match normalized ratios vs own role baseline
      ratios: {
        off: 0.55 * (dpm / base.dpm) + 0.45 * ((me.damageSharePct || 0) / base.dmgShare),
        econ: 0.6 * (gpm / base.gpm) + 0.4 * ((me.goldSharePct || 0) / base.goldShare),
        kp: kpPct !== null ? kpPct / base.kp : 1.0,
        surv:
          0.65 * clamp(base.deathsPerMin / Math.max(0.065, deathsPerMin), 0.45, 1.85) +
          0.35 * clamp(takenPerDeath / base.takenPerDeath, 0.5, 1.85),
      },
    });

    // Collect non-self peers from same matches as background cloud for the efficiency quadrant
    for (const p of detail.players || []) {
      if (p.name === me.name) continue;
      if (p.goldSharePct > 0 && p.damageSharePct > 0) {
        peerPoints.push({
          goldSharePct: p.goldSharePct,
          damageSharePct: p.damageSharePct,
        });
      }
    }
  }

  // Insufficient data guard (< 3 detail matches)
  if (records.length < 3) {
    return {
      sufficient: false,
      minRequired: 3,
      player,
      scope: {
        rankedOnly,
        requestedScan,
        eligibleMatches: eligibleMatches.length,
        detailGames: records.length,
        skippedNonRanked,
        cachedMatches,
      },
      reason: rankedOnly
        ? `近 ${eligibleMatches.length + skippedNonRanked} 场有效对局中仅找到 ${records.length} 场可解析的排位赛详情（至少需要 3 场生成排位基因）。`
        : `当前仅找到 ${records.length} 场可解析的对局详情（至少需要 3 场）。`,
    };
  }

  const n = records.length;
  const wins = records.filter(r => r.win).length;
  const losses = n - wins;
  const winRatePct = round((100 * wins) / n, 1);

  const scores = records.map(r => r.score).filter(Number.isFinite);
  const avgScore = round(avg(scores), 2);
  const scoreStd = round(stdDev(scores), 2);
  const maxScore = scores.length ? round(Math.max(...scores), 2) : null;
  const minScore = scores.length ? round(Math.min(...scores), 2) : null;

  const avgDpm = round(avg(records.map(r => r.dpm)), 0);
  const avgGpm = round(avg(records.map(r => r.gpm)), 0);
  const avgDmgShare = round(avg(records.map(r => r.damageSharePct)), 1);
  const avgGoldShare = round(avg(records.map(r => r.goldSharePct)), 1);
  const avgTakenShare = round(avg(records.map(r => r.takenSharePct)), 1);
  const avgKp = round(avg(records.map(r => r.kpPct).filter(Number.isFinite)), 1);
  const avgDeaths = round(avg(records.map(r => r.deaths)), 2);
  const avgDeathsPerMin = avg(records.map(r => r.deathsPerMin));
  const avgTakenPerDeath = round(avg(records.map(r => r.takenPerDeath)), 0);
  const totalDmg = records.reduce((s, r) => s + r.damage, 0);
  const totalGold = records.reduce((s, r) => s + r.gold, 0);
  const dmgPer1kGold = totalGold > 0 ? round((totalDmg / totalGold) * 1000, 0) : null;
  const efficiencyRatio = avgGoldShare > 0 ? round(avgDmgShare / avgGoldShare, 2) : null;

  const killsSum = records.reduce((s, r) => s + r.kills, 0);
  const deathsSum = records.reduce((s, r) => s + r.deaths, 0);
  const assistsSum = records.reduce((s, r) => s + r.assists, 0);
  const kda = round((killsSum + assistsSum) / Math.max(1, deathsSum), 2);

  const mvpCount = records.filter(r => r.award === 'MVP').length;
  const svpCount = records.filter(r => r.award === 'SVP').length;
  const mvpRatePct = round((100 * mvpCount) / n, 1);
  const svpRatePct = round((100 * svpCount) / n, 1);

  const lossRecords = records.filter(r => !r.win && Number.isFinite(r.score));
  const lossHighScoreRatePct = lossRecords.length
    ? round((100 * lossRecords.filter(r => r.score >= 8.0).length) / lossRecords.length, 1)
    : null;

  // Matchup stats
  const matchupRecords = records.filter(r => r.scoreDiff !== null);
  const avgScoreDiff = matchupRecords.length ? round(avg(matchupRecords.map(r => r.scoreDiff)), 2) : null;
  const avgGoldDiff = matchupRecords.length ? round(avg(matchupRecords.map(r => r.goldDiff)), 0) : null;
  const avgGoldDiffPerMin = matchupRecords.length ? avg(matchupRecords.map(r => r.goldDiffPerMin)) : 0;
  const avgDmgDiff = matchupRecords.length ? round(avg(matchupRecords.map(r => r.dmgDiff)), 0) : null;
  const avgDmgDiffRatio = matchupRecords.length ? avg(matchupRecords.map(r => r.dmgDiffRatio)) : 0;
  const matchupWinRatePct = matchupRecords.length
    ? round((100 * matchupRecords.filter(r => r.scoreDiff > 0).length) / matchupRecords.length, 1)
    : null;

  // Role breakdown
  const roleMap = new Map();
  for (const r of records) {
    if (!ROLE_ORDER.includes(r.position)) continue;
    let cur = roleMap.get(r.position);
    if (!cur) {
      cur = { role: r.position, count: 0, wins: 0, scores: [] };
      roleMap.set(r.position, cur);
    }
    cur.count++;
    if (r.win) cur.wins++;
    if (Number.isFinite(r.score)) cur.scores.push(r.score);
  }
  const roleBreakdown = [...roleMap.values()]
    .map(r => ({
      role: r.role,
      count: r.count,
      pct: round((100 * r.count) / n, 1),
      winRatePct: round((100 * r.wins) / r.count, 1),
      avgScore: round(avg(r.scores), 2),
    }))
    .sort((a, b) => b.count - a.count);
  const primaryRole = roleBreakdown[0]?.role || '默认';
  const primaryBase = roleBaseline(primaryRole);

  // --- 6-Axis Radar Scores ---
  // 1) Role-normalized (fair comparison across roles; 60 = role average baseline)
  const normOff = scoreRatio(avg(records.map(r => r.ratios.off)), 60, 56);
  const normEcon = scoreRatio(avg(records.map(r => r.ratios.econ)), 60, 74);
  const normKp = scoreRatio(avg(records.map(r => r.ratios.kp)), 60, 68);
  const normSurv = scoreRatio(avg(records.map(r => r.ratios.surv)), 60, 48);

  // 2) Absolute (vs Summoner's Rift overall average baseline)
  const def = ROLE_BASELINES.默认;
  const absOff = scoreRatio(0.55 * ((avgDpm || def.dpm) / def.dpm) + 0.45 * ((avgDmgShare || def.dmgShare) / def.dmgShare), 60, 56);
  const absEcon = scoreRatio(0.6 * ((avgGpm || def.gpm) / def.gpm) + 0.4 * ((avgGoldShare || def.goldShare) / def.goldShare), 60, 74);
  const absKp = scoreRatio((avgKp || def.kp) / def.kp, 60, 68);
  const absSurv = scoreRatio(
    0.65 * clamp(def.deathsPerMin / Math.max(0.065, avgDeathsPerMin || def.deathsPerMin), 0.45, 1.85) +
      0.35 * clamp((avgTakenPerDeath || def.takenPerDeath) / def.takenPerDeath, 0.5, 1.85),
    60,
    48
  );

  // 3) Matchup Differential (inherently role-fair)
  const diffScore = matchupRecords.length
    ? Math.round(clamp(60 + (avgScoreDiff || 0) * 12 + avgGoldDiffPerMin / 11 + avgDmgDiffRatio * 22, 18, 99))
    : 60;

  // 4) Consistency (avg score + MVP/SVP impact + low variance bonus)
  const awardBonus = Math.min(14, ((mvpCount + svpCount) / n) * 28);
  const stabilityDelta = scoreStd !== null ? clamp((1.55 - scoreStd) * 10, -14, 12) : 0;
  const consScore = Math.round(clamp(62 + ((avgScore ?? 7.3) - 7.3) * 14 + awardBonus + stabilityDelta, 18, 99));

  const axesNormalized = { off: normOff, econ: normEcon, kp: normKp, surv: normSurv, diff: diffScore, cons: consScore };
  const axesAbsolute = { off: absOff, econ: absEcon, kp: absKp, surv: absSurv, diff: diffScore, cons: consScore };

  const computeOvr = axes => {
    const weighted =
      axes.diff * AXIS_WEIGHTS.diff +
      axes.cons * AXIS_WEIGHTS.cons +
      axes.off * AXIS_WEIGHTS.off +
      axes.kp * AXIS_WEIGHTS.kp +
      axes.surv * AXIS_WEIGHTS.surv +
      axes.econ * AXIS_WEIGHTS.econ;
    const wrAdj = clamp(((winRatePct ?? 50) - 50) * 0.22, -5.5, 5.5);
    return Math.round(clamp(weighted + 6 + wrAdj, 42, 99));
  };

  const ovrNormalized = computeOvr(axesNormalized);
  const ovrAbsolute = computeOvr(axesAbsolute);

  // Solo vs Premade split
  const soloRecs = records.filter(r => r.partySize === 1);
  const premadeRecs = records.filter(r => r.partySize !== null && r.partySize >= 2);
  const summarizeSub = list =>
    list.length
      ? {
          count: list.length,
          wins: list.filter(r => r.win).length,
          winRatePct: round((100 * list.filter(r => r.win).length) / list.length, 1),
          avgScore: round(avg(list.map(r => r.score).filter(Number.isFinite)), 2),
        }
      : null;

  // Game Pace / Duration Splits (<25m / 25-32m / 32m+)
  const splitBuckets = [
    { key: 'early', label: '前期速战', rangeText: '< 25 分钟', filter: r => r.durationMin < 25 },
    { key: 'mid', label: '常规运营', rangeText: '25 – 32 分钟', filter: r => r.durationMin >= 25 && r.durationMin < 32 },
    { key: 'late', label: '大后期决胜', rangeText: '≥ 32 分钟', filter: r => r.durationMin >= 32 },
  ];
  const paceSplits = splitBuckets.map(b => {
    const sub = records.filter(b.filter);
    const w = sub.filter(r => r.win).length;
    const scs = sub.map(r => r.score).filter(Number.isFinite);
    const diffs = sub.map(r => r.scoreDiff).filter(Number.isFinite);
    return {
      key: b.key,
      label: b.label,
      rangeText: b.rangeText,
      count: sub.length,
      wins: w,
      losses: sub.length - w,
      winRatePct: sub.length ? round((100 * w) / sub.length, 1) : null,
      avgScore: scs.length ? round(avg(scs), 2) : null,
      avgScoreDiff: diffs.length ? round(avg(diffs), 2) : null,
    };
  });

  const metrics = {
    winRatePct,
    wins,
    losses,
    kda,
    avgScore,
    scoreStdDev: scoreStd,
    maxScore,
    minScore,
    dpm: avgDpm,
    gpm: avgGpm,
    dmgPer1kGold,
    efficiencyRatio,
    avgDmgSharePct: avgDmgShare,
    avgGoldSharePct: avgGoldShare,
    avgTakenSharePct: avgTakenShare,
    avgKpPct: avgKp,
    avgDeaths,
    takenPerDeath: avgTakenPerDeath,
    mvpRatePct,
    svpRatePct,
    matchupScoreDiff: avgScoreDiff,
    matchupGoldDiff: avgGoldDiff,
    matchupDmgDiff: avgDmgDiff,
    matchupWinRatePct,
    soloVsPremade: {
      solo: summarizeSub(soloRecs),
      premade: summarizeSub(premadeRecs),
    },
  };

  const archetype = classifyArchetype({ axes: axesNormalized, metrics, ovr: ovrNormalized });
  const badges = buildBadges({
    metrics,
    paceSplits,
    samples: { detailGames: n, matchupGames: matchupRecords.length, losses },
    lossHighScoreRatePct,
  });

  // Rich axis descriptors for radar tooltip & breakdown table
  const axisMeta = [
    {
      key: 'off',
      code: 'OFF',
      label: '输出火力',
      score: axesNormalized.off,
      absoluteScore: axesAbsolute.off,
      baseline: 60,
      rawSummary: `${avgDpm} DPM · 伤害占比 ${avgDmgShare}%`,
      roleRef: `${primaryRole}基准 ${primaryBase.dpm} DPM / ${primaryBase.dmgShare}%`,
    },
    {
      key: 'econ',
      code: 'ECON',
      label: '发育经济',
      score: axesNormalized.econ,
      absoluteScore: axesAbsolute.econ,
      baseline: 60,
      rawSummary: `${avgGpm} GPM · 经济占比 ${avgGoldShare}%`,
      roleRef: `${primaryRole}基准 ${primaryBase.gpm} GPM / ${primaryBase.goldShare}%`,
    },
    {
      key: 'kp',
      code: 'KP',
      label: '参团驱动',
      score: axesNormalized.kp,
      absoluteScore: axesAbsolute.kp,
      baseline: 60,
      rawSummary: `参团率 ${avgKp ?? '—'}%`,
      roleRef: `${primaryRole}基准 ${primaryBase.kp}%`,
    },
    {
      key: 'surv',
      code: 'SURV',
      label: '生存抗压',
      score: axesNormalized.surv,
      absoluteScore: axesAbsolute.surv,
      baseline: 60,
      rawSummary: `场均死 ${avgDeaths} · 承伤占比 ${avgTakenShare}%`,
      roleRef: `${primaryRole}基准 ${(primaryBase.deathsPerMin * 30).toFixed(1)} 死/30m`,
    },
    {
      key: 'diff',
      code: 'DIFF',
      label: '对位压制',
      score: axesNormalized.diff,
      absoluteScore: axesAbsolute.diff,
      baseline: 60,
      rawSummary: `评分差 ${avgScoreDiff !== null ? (avgScoreDiff >= 0 ? '+' : '') + avgScoreDiff : '—'} · 经济差 ${avgGoldDiff !== null ? (avgGoldDiff >= 0 ? '+' : '') + avgGoldDiff : '—'}`,
      roleRef: `同局敌方同位置实测对比 (${matchupRecords.length}场)`,
    },
    {
      key: 'cons',
      code: 'CONS',
      label: '发挥稳定',
      score: axesNormalized.cons,
      absoluteScore: axesAbsolute.cons,
      baseline: 60,
      rawSummary: `均分 ${avgScore ?? '—'} · 波动 ±${scoreStd ?? '—'} · MVP/SVP ${round(mvpRatePct + svpRatePct, 0)}%`,
      roleRef: '综合均分、Carry率与评分方差',
    },
  ];

  // Chronological order (oldest -> newest) for charts
  const chronological = [...records].reverse();

  const matchupSeries = chronological.map((r, idx) => ({
    seq: idx + 1,
    gameId: r.gameId,
    start: r.start,
    champion: r.champion,
    championIcon: r.championIcon,
    position: r.position,
    enemyChampion: r.enemyChampion,
    win: r.win,
    kda: `${r.kills}/${r.deaths}/${r.assists}`,
    myScore: r.score,
    enemyScore: r.enemyScore,
    scoreDiff: round(r.scoreDiff, 2),
    goldDiff: r.goldDiff,
    dmgDiff: r.dmgDiff,
  }));

  const quadrant = {
    playerPoints: chronological.map((r, idx) => ({
      seq: idx + 1,
      gameId: r.gameId,
      champion: r.champion,
      championIcon: r.championIcon,
      position: r.position,
      win: r.win,
      score: r.score,
      kda: `${r.kills}/${r.deaths}/${r.assists}`,
      goldSharePct: r.goldSharePct,
      damageSharePct: r.damageSharePct,
      efficiency: round(r.efficiency, 2),
      durationMin: r.durationMin,
    })),
    peerPoints: peerPoints.slice(0, 180),
    playerMean: {
      goldSharePct: avgGoldShare,
      damageSharePct: avgDmgShare,
      efficiency: efficiencyRatio,
    },
  };

  return {
    sufficient: true,
    player,
    scope: {
      rankedOnly,
      requestedScan,
      eligibleMatches: eligibleMatches.length,
      detailGames: n,
      matchupGames: matchupRecords.length,
      skippedNonRanked,
      cachedMatches,
      primaryRole,
    },
    composite: {
      ovr: ovrNormalized,
      absoluteOvr: ovrAbsolute,
      ...gradeFromOvr(ovrNormalized),
      absoluteGrade: gradeFromOvr(ovrAbsolute).grade,
    },
    archetype,
    axes: axisMeta,
    metrics,
    badges,
    roleBreakdown,
    paceSplits,
    matchupSeries,
    quadrant,
    capabilities: {
      spatialHeatmap: false,
      spatialNote: '当前国服数据源仅提供终局十人统计，不含逐分钟地图坐标帧；已为未来时间线/回放源预留热力图扩展位。',
    },
  };
}
