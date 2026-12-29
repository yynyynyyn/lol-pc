// Player evolution & role-verdict analytics strictly derived from real match data.
// Answers two core questions:
// 1. Am I carrying or getting carried (真C / 孤勇者 / 快乐混子 / 状态低迷)?
// 2. How have I changed recently (earlier half vs recent half: score, win rate, deaths, KDA)?

export const CARRY_SCORE_LINE = 8.0;
export const MIX_SCORE_LINE = 6.5;

function avg(arr) {
  return arr.length ? arr.reduce((s, n) => s + n, 0) / arr.length : null;
}

function summarizeSlice(list) {
  const count = list.length;
  const wins = list.filter(m => m.win).length;
  const kills = list.reduce((s, m) => s + (m.kills || 0), 0);
  const deaths = list.reduce((s, m) => s + (m.deaths || 0), 0);
  const assists = list.reduce((s, m) => s + (m.assists || 0), 0);
  const scores = list.map(m => m.listScore).filter(Number.isFinite);
  return {
    count,
    wins,
    losses: count - wins,
    winRatePct: count ? Number(((100 * wins) / count).toFixed(1)) : null,
    avgScore: scores.length ? Number(avg(scores).toFixed(2)) : null,
    avgDeaths: count ? Number((deaths / count).toFixed(1)) : null,
    kda: count ? Number(((kills + assists) / Math.max(1, deaths)).toFixed(2)) : null,
  };
}

function roundDelta(a, b, digits = 1) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Number((a - b).toFixed(digits));
}

function classifyIdentity(overall, counts) {
  const { count, winRatePct, avgScore } = overall;
  if (!count) {
    return {
      code: 'NONE',
      title: '暂无评估',
      badge: '样本不足',
      tone: 'info',
      summary: '暂无足够的公开对局用于评估定位。',
    };
  }

  const wr = winRatePct ?? 0;
  const sc = avgScore ?? 7.0;
  const carryRate = counts.scored ? counts.carry / counts.scored : 0;
  const heroLossRate = counts.scored ? counts.heroLoss / counts.scored : 0;
  const carriedRate = counts.scored ? counts.carried / counts.scored : 0;

  // High score + high win rate -> True Carry
  if (sc >= 8.2 && wr >= 52) {
    return {
      code: 'TRUE_CARRY',
      title: '峡谷真 C',
      badge: '大腿本腿',
      tone: 'win',
      summary: `场均评分高达 ${sc.toFixed(2)}，胜率 ${wr}%，硬 C 了 ${counts.carry} 场，妥妥的车队核心。`,
    };
  }
  // High score but losing -> Unlucky Carry / Lone Hero
  if ((sc >= 7.8 || heroLossRate >= 0.28) && wr < 50) {
    return {
      code: 'LONE_HERO',
      title: '败方孤勇者',
      badge: '尽力但带不动',
      tone: 'gold',
      summary: `场均评分 ${sc.toFixed(2)}（${counts.heroLoss} 场高分尽力局），不是你菜，是胜率被队友拖了后腿。`,
    };
  }
  // Lower score but winning -> Lucky / Happy Mixer
  if (sc < 7.2 && wr >= 52) {
    return {
      code: 'HAPPY_MIXER',
      title: '快乐混子',
      badge: '稳健躺赢王',
      tone: 'info',
      summary: `场均评分 ${sc.toFixed(2)} 却打出了 ${wr}% 胜率（躺赢 ${counts.carried} 场），主打一个不给机会抱紧大腿。`,
    };
  }
  // Low score and losing -> Slumping / Heavy Mixer
  if (sc < 6.8 && wr < 45) {
    return {
      code: 'SLUMPING',
      title: '状态拉胯',
      badge: '疑似有点混',
      tone: 'danger',
      summary: `场均评分仅 ${sc.toFixed(2)}，胜率 ${wr}%，下饭局占了 ${counts.intLoss} 场，最近确实不在状态。`,
    };
  }
  // High carry rate even if average score is moderate
  if (carryRate >= 0.35) {
    return {
      code: 'CLUTCH_CARRY',
      title: '节奏带动者',
      badge: '能 C 能稳',
      tone: 'win',
      summary: `近 ${count} 场里有 ${counts.carry} 场打出 ≥${CARRY_SCORE_LINE} 高分带飞，胜率 ${wr}%。`,
    };
  }
  // Mixed / steady
  if (carriedRate >= 0.3) {
    return {
      code: 'STEADY_MIXER',
      title: '团队蓝领',
      badge: '半 C 半混',
      tone: 'info',
      summary: `场均评分 ${sc.toFixed(2)}，胜率 ${wr}%，顺风能跟着赢，逆风翻盘略显吃力。`,
    };
  }
  return {
    code: 'BALANCED',
    title: '中规中矩',
    badge: '发挥平稳',
    tone: 'gold',
    summary: `近 ${count} 场评分 ${sc.toFixed(2)}、胜率 ${wr}%，发挥介于 C 与混之间，状态比较平稳。`,
  };
}

export function buildInsights(matches) {
  const overall = summarizeSlice(matches);

  // Breakdown counts (for verdict & compact ratio bar)
  const counts = { scored: 0, carry: 0, carried: 0, heroLoss: 0, intLoss: 0 };
  for (const m of matches) {
    if (!Number.isFinite(m.listScore)) continue;
    counts.scored++;
    const high = m.listScore >= CARRY_SCORE_LINE;
    if (m.win && high) counts.carry++;
    else if (m.win && !high) counts.carried++;
    else if (!m.win && high) counts.heroLoss++;
    else counts.intLoss++;
  }

  const identity = classifyIdentity(overall, counts);

  // --- Evolution / Change Detection: Recent half vs Earlier half ---
  // Matches are newest-first: [0..half-1] = recent, [half..len-1] = earlier
  const canCompare = matches.length >= 4;
  const splitIdx = Math.floor(matches.length / 2);
  const recentList = canCompare ? matches.slice(0, splitIdx) : matches;
  const earlierList = canCompare ? matches.slice(splitIdx) : [];

  const recent = summarizeSlice(recentList);
  const earlier = summarizeSlice(earlierList);

  const deltas = canCompare
    ? {
        score: roundDelta(recent.avgScore, earlier.avgScore, 2),
        winRatePct: roundDelta(recent.winRatePct, earlier.winRatePct, 1),
        deaths: roundDelta(recent.avgDeaths, earlier.avgDeaths, 1),
        kda: roundDelta(recent.kda, earlier.kda, 2),
      }
    : { score: null, winRatePct: null, deaths: null, kda: null };

  let trendDirection = 'flat'; // 'up' | 'down' | 'flat'
  let trendHeadline = '样本较少，暂无法对比前后变化';
  if (canCompare) {
    const scoreUp = (deltas.score ?? 0) >= 0.45;
    const scoreDown = (deltas.score ?? 0) <= -0.45;
    const wrUp = (deltas.winRatePct ?? 0) >= 12;
    const wrDown = (deltas.winRatePct ?? 0) <= -12;

    if ((scoreUp && !wrDown) || (wrUp && (deltas.score ?? 0) >= 0)) {
      trendDirection = 'up';
      trendHeadline = `最近 ${recent.count} 场状态回暖！评分 ${deltas.score >= 0 ? '+' : ''}${deltas.score ?? 0}，胜率 ${deltas.winRatePct >= 0 ? '+' : ''}${deltas.winRatePct}%`;
    } else if ((scoreDown && !wrUp) || (wrDown && (deltas.score ?? 0) <= 0)) {
      trendDirection = 'down';
      trendHeadline = `最近 ${recent.count} 场状态下滑：评分 ${deltas.score ?? 0}，胜率 ${deltas.winRatePct}%，注意调整手感`;
    } else if (scoreUp && wrDown) {
      trendDirection = 'flat';
      trendHeadline = `最近 ${recent.count} 场个人变猛了（评分 +${deltas.score}），但胜率反降 ${Math.abs(deltas.winRatePct)}%，有点点背`;
    } else if (scoreDown && wrUp) {
      trendDirection = 'flat';
      trendHeadline = `最近 ${recent.count} 场评分降了 ${Math.abs(deltas.score)} 但胜率涨了 +${deltas.winRatePct}%，开始躺赢模式`;
    } else {
      trendDirection = 'flat';
      trendHeadline = `最近 ${recent.count} 场与之前 ${earlier.count} 场发挥基本持平，状态很稳定`;
    }
  }

  // Chronological timeline points (oldest -> newest) for the trend sparkline chart
  const series = [...matches]
    .reverse()
    .map((m, idx) => ({
      seq: idx + 1,
      gameId: m.gameId,
      champion: m.champion,
      start: m.start,
      win: m.win,
      score: Number.isFinite(m.listScore) ? m.listScore : null,
      kda: `${m.kills}/${m.deaths}/${m.assists}`,
      deaths: m.deaths,
      partySize: m.partySize,
      partyLabel: m.partyLabel,
    }));

  // Current streak
  let currentStreak = null;
  if (matches.length > 0) {
    const firstWin = matches[0].win;
    let len = 0;
    for (const m of matches) {
      if (m.win === firstWin) len++;
      else break;
    }
    currentStreak = { type: firstWin ? 'win' : 'loss', count: len };
  }

  // Build concise factual persona pills (max 3)
  const tags = [
    { label: identity.title, tone: identity.tone, reason: identity.summary },
  ];
  if (trendDirection === 'up') {
    tags.push({ label: '状态飙升 ↑', tone: 'win', reason: trendHeadline });
  } else if (trendDirection === 'down') {
    tags.push({ label: '状态滑坡 ↓', tone: 'danger', reason: trendHeadline });
  }
  if (currentStreak && currentStreak.count >= 3) {
    tags.push(
      currentStreak.type === 'win'
        ? { label: `${currentStreak.count} 连胜中`, tone: 'win', reason: `最近连续赢下 ${currentStreak.count} 场` }
        : { label: `${currentStreak.count} 连败中`, tone: 'danger', reason: `最近连续输掉 ${currentStreak.count} 场` }
    );
  }

  const pct = n => (counts.scored ? Number(((100 * n) / counts.scored).toFixed(1)) : 0);

  return {
    identity,
    breakdown: {
      threshold: CARRY_SCORE_LINE,
      scored: counts.scored,
      carry: { count: counts.carry, pct: pct(counts.carry) },
      carried: { count: counts.carried, pct: pct(counts.carried) },
      heroLoss: { count: counts.heroLoss, pct: pct(counts.heroLoss) },
      intLoss: { count: counts.intLoss, pct: pct(counts.intLoss) },
    },
    evolution: {
      canCompare,
      direction: trendDirection,
      headline: trendHeadline,
      earlier,
      recent,
      deltas,
      series,
    },
    currentStreak,
    tags: tags.slice(0, 3),
  };
}
