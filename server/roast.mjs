// Playstyle profiling + DeepSeek/OpenAI-compatible LLM Roast & Coach Review engine.
// Grounded 100% in real player/match statistics, with TTL caching + single-flight deduplication
// so refreshing the page does not re-bill the LLM API, while clicking "换一句" (seed++) generates fresh takes.

import { PersistentMatchCache, singleFlight } from './cache.mjs';

const roastCache = new PersistentMatchCache(new URL('./.cache/roasts/', import.meta.url));

function pick(arr, seed = 0) {
  if (!arr.length) return '';
  const idx = Math.abs(Number(seed) || 0) % arr.length;
  return arr[idx];
}

function shortChampName(fullName) {
  const s = String(fullName || '').trim();
  if (!s) return '某英雄';
  const parts = s.split(/[·・]/).map(x => x.trim()).filter(Boolean);
  return parts[0] || s;
}

export function extractPlaystyleProfile(playerData) {
  const { player, summary, matches = [] } = playerData;
  const valid = matches.filter(m => !m.possibleRemake);
  const s = summary?.excludingPossibleRemakes || summary?.all || {};
  const ins = summary?.insights?.excludingPossibleRemakes || summary?.insights?.all || {};
  const champs = summary?.champions || [];

  const count = valid.length;
  const wr = s.winRatePct ?? 0;
  const kda = s.kda ?? 0;
  const avgScore = s.avgListScore ?? 7.0;
  const avgK = count ? Number((s.kills / count).toFixed(1)) : 0;
  const avgD = count ? Number((s.deaths / count).toFixed(1)) : 0;
  const avgA = count ? Number((s.assists / count).toFixed(1)) : 0;
  const mvpCount = valid.filter(m => m.mvp).length;
  const svpCount = valid.filter(m => m.svp).length;

  const surrenderMatches = valid.filter(m => m.endMethod === '投票');
  const surrenderRatePct = count ? Math.round((100 * surrenderMatches.length) / count) : 0;
  const lossCount = valid.filter(m => !m.win).length;
  const lossSurrenderRatePct = lossCount
    ? Math.round((100 * valid.filter(m => !m.win && m.endMethod === '投票').length) / lossCount)
    : 0;

  const soloGames = valid.filter(m => m.partySize === 1).length;
  const premadeGames = valid.filter(m => (m.partySize || 0) >= 2).length;
  const soloPct = count ? Math.round((100 * soloGames) / count) : 0;

  const roleMap = new Map();
  for (const m of valid) {
    if (!m.position || m.position === '未知') continue;
    const cur = roleMap.get(m.position) || { role: m.position, games: 0, wins: 0 };
    cur.games++;
    if (m.win) cur.wins++;
    roleMap.set(m.position, cur);
  }
  const roles = [...roleMap.values()]
    .map(r => ({ ...r, winRatePct: Math.round((100 * r.wins) / r.games) }))
    .sort((a, b) => b.games - a.games);
  const mainRole = roles[0] || null;
  const altRole = roles.find(r => r.games >= 2 && r.role !== mainRole?.role) || null;

  const topChamp = champs[0] ? { ...champs[0], shortName: shortChampName(champs[0].champion) } : null;
  const trapChampRaw = champs
    .filter(c => c.games >= 3 && c.winRatePct <= 40)
    .sort((a, b) => a.winRatePct - b.winRatePct || b.games - a.games)[0];
  const trapChamp = trapChampRaw ? { ...trapChampRaw, shortName: shortChampName(trapChampRaw.champion) } : null;

  const pocketChampRaw = champs
    .filter(c => c.games >= 2 && c.winRatePct >= 60)
    .sort((a, b) => b.winRatePct - a.winRatePct || b.games - a.games)[0];
  const pocketChamp = pocketChampRaw ? { ...pocketChampRaw, shortName: shortChampName(pocketChampRaw.champion) } : null;

  const scored = valid.filter(m => Number.isFinite(m.listScore));
  const bestMatch = scored.length
    ? [...scored].sort((a, b) => b.listScore - a.listScore || b.kda - a.kda)[0]
    : null;
  const worstMatch = scored.length
    ? [...scored].sort((a, b) => a.listScore - b.listScore || b.deaths - a.deaths)[0]
    : null;

  const assistRatio = avgA / Math.max(0.5, avgK);
  let archetype = { title: '全能均衡型', desc: '攻守兼备、节奏稳定' };
  if (avgK >= 7.5 && avgD <= 5.5) {
    archetype = { title: '绝对大核收割流', desc: '吃资源能兜底，主打高击杀终结比赛' };
  } else if (avgK >= 6.5 && avgD >= 6.5) {
    archetype = { title: '一换一拼命三郎', desc: '非死即杀的血腥打法，把峡谷当斗兽场' };
  } else if (assistRatio >= 2.2 && avgD <= 5.2) {
    archetype = { title: '团队蓝领工具人', desc: '不抢人头专混助攻，主打一个死道友不死贫道' };
  } else if (avgD >= 6.5 && avgK < 4.5) {
    archetype = { title: '峡谷慈善提款机', desc: '场均阵亡偏高，对面打野的移动赏金包' };
  } else if (avgD <= 3.8 && avgScore >= 7.8) {
    archetype = { title: '稳健运营老油条', desc: 'KDA 极度克制，绝不轻易给对面送节奏' };
  } else if (avgD <= 4.5 && wr < 45) {
    archetype = { title: '保KDA边缘OB流', desc: '战绩看着不惨，但关键团战存在感偏低' };
  }

  const tags = [archetype.title];
  if (soloPct >= 75) tags.push('纯单排孤狼');
  else if (premadeGames >= Math.ceil(count * 0.4)) tags.push('车队常客');

  if (trapChamp) tags.push(`绝活陷阱:${trapChamp.shortName}`);
  else if (pocketChamp) tags.push(`上分密码:${pocketChamp.shortName}`);

  if (lossSurrenderRatePct >= 65 && lossCount >= 4) tags.push('逆风秒点投降');
  else if (svpCount >= 3) tags.push('败方常驻SVP');
  else if (mvpCount >= 3) tags.push('MVP收割机');
  else if (avgD >= 6.5) tags.push('场均阵亡偏高');

  const breakdown = ins.breakdown || {
    carry: { count: 0, pct: 0 },
    carried: { count: 0, pct: 0 },
    heroLoss: { count: 0, pct: 0 },
    intLoss: { count: 0, pct: 0 },
  };
  const evolution = ins.evolution || {};

  return {
    playerName: String(player?.riotId || '').split('#')[0] || '该玩家',
    riotId: player?.riotId || '',
    region: player?.region || '',
    rank: player?.rank || '未公开段位',
    lp: player?.lp,
    rankedWins: player?.rankedWins,
    rankedLosses: player?.rankedLosses,
    rankedRate: player?.rankedRate,
    maxTier: player?.maxTier,
    latestGameId: matches[0]?.gameId || '',
    count,
    wins: s.wins ?? 0,
    losses: s.losses ?? 0,
    wr,
    kda,
    avgScore,
    avgK,
    avgD,
    avgA,
    mvpCount,
    svpCount,
    surrenderRatePct,
    lossSurrenderRatePct,
    soloPct,
    premadeGames,
    roles: roles.slice(0, 4),
    mainRole,
    altRole,
    topChamps: champs.slice(0, 5).map(c => ({
      name: shortChampName(c.champion),
      games: c.games,
      wins: c.wins,
      losses: c.losses,
      wr: Math.round(c.winRatePct),
      kda: Number(c.kda.toFixed(1)),
    })),
    topChamp,
    trapChamp,
    pocketChamp,
    bestMatch: bestMatch ? { ...bestMatch, shortName: shortChampName(bestMatch.champion) } : null,
    worstMatch: worstMatch ? { ...worstMatch, shortName: shortChampName(worstMatch.champion) } : null,
    archetype,
    tags: tags.slice(0, 4),
    breakdown,
    evolution,
    identity: ins.identity || {},
  };
}

function generateLocalTiebaRoast(p, seed = 0) {
  const rankStr = p.lp !== null && p.lp !== undefined ? `${p.rank} ${p.lp}点` : p.rank;
  const highTier = /大师|宗师|王者|钻石/.test(p.rank);

  let headline;
  if (p.wr < 42) {
    headline = pick([
      highTier
        ? `「${rankStr}打出 ${p.wr}% 胜率，兄弟这号是租的还是在峡谷做慈善？」`
        : `「近 ${p.count} 把 ${p.wins} 胜 ${p.losses} 负，峡谷连败指定赞助商来了」`,
      p.trapChamp
        ? `「${p.trapChamp.shortName} ${p.trapChamp.games} 把只赢 ${p.trapChamp.wins} 把还在硬锁，队友看见你亮英雄直接想秒」`
        : `「胜率 ${p.wr}%、下饭局占了 ${p.breakdown.intLoss.count} 把，建议先去人机找找手感」`,
      `「场均 ${p.avgK}/${p.avgD}/${p.avgA} 配 ${p.wr}% 胜率，抗吧老哥看了都要给你点根烟」`,
    ], seed);
  } else if (p.wr >= 58 && p.avgScore >= 8.0) {
    headline = pick([
      `「${rankStr} 近 ${p.count} 把 ${p.wr}% 胜率 + 均分 ${p.avgScore}，这数据放贴吧都没人敢喷」`,
      `「硬C ${p.breakdown.carry.count} 场、KDA ${p.kda}，对面排到你直接算倒血霉」`,
    ], seed);
  } else if (p.wr >= 52 && p.avgScore < 7.4) {
    headline = pick([
      `「均分 ${p.avgScore} 居然能混出 ${p.wr}% 胜率，这辈子积的德全用在排好队友上了吧？」`,
      `「躺赢 ${p.breakdown.carried.count} 场还美滋滋，主打一个不抢C位专抱大腿」`,
    ], seed);
  } else {
    headline = pick([
      `「${rankStr} 近 ${p.count} 把 ${p.wr}% 胜率均分 ${p.avgScore}，典型的顺风我重拳出击、逆风我秒点投降」`,
      `「${p.archetype.title}本尊：${p.wins} 胜 ${p.losses} 负，既不至于当战犯也别指望能一打九」`,
    ], seed);
  }

  const lines = [];
  if (p.avgK < 3.5 && p.avgA >= 8) {
    lines.push(`场均 ${p.avgK} 杀 ${p.avgD} 死 ${p.avgA} 助攻（KDA ${p.kda}），典型「${p.archetype.title}」——人头是一个不拿，助攻是一个不落，主打一个“伤害不一定最高但混分必须最稳”。`);
  } else if (p.avgD >= 6.0) {
    lines.push(`场均阵亡 ${p.avgD} 次是什么概念？一局游戏差不多四分之一时间都在看黑白电视，对面打野来你这路抓人跟回自己家提款机一样丝滑。`);
  } else {
    lines.push(`近 ${p.count} 把打出 ${p.wins} 胜 ${p.losses} 负（胜率 ${p.wr}%），场均 ${p.avgK}/${p.avgD}/${p.avgA}、均分 ${p.avgScore}，属于标准的「${p.archetype.title}」。`);
  }

  const receipts = [];
  if (p.trapChamp) {
    receipts.push(`重点点名你的「${p.trapChamp.shortName}」：选了 ${p.trapChamp.games} 把只赢 ${p.trapChamp.wins} 把（胜率 ${Math.round(p.trapChamp.winRatePct)}%），兄弟别执着了，这英雄跟你八字相克。`);
  }
  if (p.pocketChamp && (!p.trapChamp || p.pocketChamp.shortName !== p.trapChamp.shortName)) {
    receipts.push(`反倒是「${p.pocketChamp.shortName}」${p.pocketChamp.games} 把 ${Math.round(p.pocketChamp.winRatePct)}% 胜率，明明手里有上分密码，非要整活掉分。`);
  }
  if (p.worstMatch && p.worstMatch.listScore <= 5.5) {
    receipts.push(`顺便翻下黑历史：那把 ${p.worstMatch.shortName} 打出 ${p.worstMatch.kills}/${p.worstMatch.deaths}/${p.worstMatch.assists}（评分 ${p.worstMatch.listScore.toFixed(1)}），放背锅吧能盖 500 楼。`);
  }
  if (receipts.length) lines.push(receipts.slice(0, 2).join(''));

  const punchline = p.wr < 45
    ? '热评第一：这胜率放翡翠局都要被队友问候，大师号能保住全靠赛季初老本厚。'
    : '楼下吧友锐评：主打一个 50% 胜率守恒定律，系统安排得明明白白。';

  return {
    style: 'tieba',
    styleLabel: '贴吧锐评',
    source: 'local',
    archetype: p.archetype,
    tags: p.tags,
    headline,
    paragraphs: lines,
    punchline,
  };
}

function generateLocalCoachReview(p) {
  const strengths = [];
  if (p.pocketChamp) strengths.push(`高胜率王牌清晰：「${p.pocketChamp.shortName}」${p.pocketChamp.games} 场胜率 ${Math.round(p.pocketChamp.winRatePct)}%。`);
  if (p.avgD <= 4.6) strengths.push(`阵亡控制优秀：场均仅阵亡 ${p.avgD} 次，防 Gank 意识在线。`);
  if (!strengths.length) strengths.push(`整体发挥平稳，具备稳定跟团基础。`);

  const issues = [];
  if (p.trapChamp) issues.push(`英雄池止损迫切：「${p.trapChamp.shortName}」${p.trapChamp.games} 场仅 ${Math.round(p.trapChamp.winRatePct)}% 胜率。`);
  if (p.breakdown.intLoss.pct >= 35) issues.push(`低分败局占比达 ${p.breakdown.intLoss.pct}%（${p.breakdown.intLoss.count} 场），逆风容易被滚雪球。`);
  if (!issues.length) issues.push(`当前无明显短板，可继续提升中期资源团转换率。`);

  const actions = [];
  if (p.trapChamp && p.pocketChamp) actions.push(`收缩英雄池：暂停「${p.trapChamp.shortName}」，围绕「${p.pocketChamp.shortName}」集中上分。`);
  else actions.push(`控制场均阵亡在 4.0 以内，优先放大擅长分路的胜率优势。`);

  return {
    style: 'coach',
    styleLabel: '教练复盘',
    source: 'local',
    archetype: p.archetype,
    tags: p.tags,
    headline: `打法画像：${p.archetype.title}（${p.archetype.desc}）`,
    sections: [
      { title: '核心亮点', tone: 'good', items: strengths.slice(0, 2) },
      { title: '掉分症结', tone: 'warn', items: issues.slice(0, 2) },
      { title: '上分建议', tone: 'info', items: actions.slice(0, 2) },
    ],
    punchline: p.evolution?.headline || `当前有效样本 ${p.count} 场，场均评分 ${p.avgScore}，综合 KDA ${p.kda}。`,
  };
}

function generateLocalHype(p, seed = 0) {
  const rankStr = p.lp !== null && p.lp !== undefined ? `${p.rank} ${p.lp} 点` : p.rank;
  return {
    style: 'hype',
    styleLabel: '彩虹屁',
    source: 'local',
    archetype: p.archetype,
    tags: p.tags,
    headline: pick([`「${rankStr} 的含金量无需多言，这才是峡谷真大腿！」`, `「${p.archetype.title}天花板，排到就是赚到！」`], seed),
    paragraphs: [
      `${rankStr}${p.rankedWins ? `、本赛季已豪取 ${p.rankedWins} 场排位胜利` : ''}，光是站在选人界面就已经给对面施加了无形压迫感。`,
      `场均 ${p.avgK}/${p.avgD}/${p.avgA}（KDA ${p.kda}），关键局稳如磐石，绝对是车队里最让人安心的定海神针！`,
    ],
    punchline: '群友评价：抱紧这位大佬的大腿，赛季末大师王者不是梦！',
  };
}

function buildLlmPrompts(profile, style, seed) {
  const angleHints = [
    '重点吐槽他的段位与近期胜率反差、以及最坑的“绝活陷阱”英雄和最下饭的那一局。',
    '重点锐评他的 KDA 比例、打法风格（工具人/混子/硬C/孤勇者）、分路胜率反差和单排/组排心态。',
    '从“抗压背锅吧高赞帖”的视角写，先夸后贬或阴阳怪气，把他的高光局和下饭局放一起对比玩梗。',
  ];
  const angle = angleHints[Math.abs(Number(seed) || 0) % angleHints.length];

  if (style === 'coach') {
    return {
      temperature: 0.5,
      system: `你是 LPL/LCK 资深数据分析教练，擅长从国服排位战绩一眼看穿玩家打法与掉分原因。
要求：
1. 严格基于用户提供的真实 JSON 数据，禁止编造不存在的场次、英雄、补刀或视野数据。
2. 语气专业、干练、一针见血，不要空话套话，直接引用具体英雄名、胜率、KDA、分路数据。
3. 必须只输出合法 JSON，格式严格为：
{
  "headline": "打法画像：一句话概括打法定位（20-35字）",
  "sections": [
    {"title": "核心亮点", "tone": "good", "items": ["亮点1（带具体数据，30-50字）", "亮点2（带具体数据，30-50字）"]},
    {"title": "掉分症结", "tone": "warn", "items": ["问题1（带具体数据，30-50字）", "问题2（带具体数据，30-50字）"]},
    {"title": "上分建议", "tone": "info", "items": ["可执行建议1（30-50字）", "可执行建议2（30-50字）"]}
  ],
  "punchline": "一句简短有力的教练结语（20-40字）"
}`,
    };
  }

  if (style === 'hype') {
    return {
      temperature: 0.92,
      system: `你是微信群里最会吹彩虹屁的电竞损友，不管战绩胜率高还是低，都能从真实数据里硬找出闪光点狂夸一顿，幽默夸张、适合截图发群装杯。
要求：
1. 必须基于提供的真实 JSON 数据，引用真实段位、总胜场、高光局、高胜率英雄、SVP/MVP 或高助攻等细节，禁止编造数据。
2. 切入角度参考：${angle}
3. 只输出合法 JSON：
{
  "headline": "一句带「」的霸气彩虹屁标题（18-32字）",
  "paragraphs": ["第1段（55-85字，吹排面/段位/气场）", "第2段（55-85字，吹打法/高光局/英雄绝活）"],
  "punchline": "群友评价：一句搞笑捧哏（18-36字）"
}`,
    };
  }

  // Default: Tieba Roast (抗压背锅吧老哥风 + Few-shot)
  return {
    temperature: 0.95,
    system: `你是百度贴吧「抗压背锅吧 / 英雄联盟吧」十年老哥，最擅长看战绩面板写犀利、爆笑、带梗的贴吧锐评。
要求：
1. 风格地道：口语化、毒舌但不带脏字和人身攻击、不官方、不客服腔，善用 LOL 圈子黑话（如“硬锁、八字相克、提款机、败方战神、死道友不死贫道、买号/租号、顺风重拳出击逆风秒点投降、抗吧盖楼”等）。
2. 严格基于提供的 JSON 真实数据，必须点出具体英雄、胜率、场均 K/D/A、分路反差或最下饭/高光对局，禁止编造任何未提供的数据（如补刀、插眼数）。
3. 本次切入角度：${angle}
4. 参考风格（仅学习语气，不要照抄内容）：
   - 标题示例：「大师505点打出36.8%胜率，酒桶10把2胜还在硬锁，队友看见直接想秒」
   - 热评示例：「楼下吧友锐评：赢一把吹三天，输五把怪匹配机制，建议把酒桶从键盘上抠了。」
5. 必须只输出合法 JSON：
{
  "headline": "一句带「」的爆款贴吧标题（18-34字）",
  "paragraphs": ["第1段（55-90字，锐评打法与面板）", "第2段（55-90字，点名英雄/分路/名场面战绩）"],
  "punchline": "热评第一：一句一针见血的吧友神评（20-40字）"
}`,
  };
}

async function tryLlmRoast(profile, style, seed) {
  const apiKey = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const baseUrl = (process.env.LLM_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const model = process.env.LLM_MODEL || process.env.OPENAI_MODEL || 'deepseek-chat';

  const { system, temperature } = buildLlmPrompts(profile, style, seed);

  const compactStats = {
    playerName: profile.playerName,
    rank: profile.rank,
    lp: profile.lp,
    seasonRankedWins: profile.rankedWins,
    seasonRankedLosses: profile.rankedLosses,
    seasonRankedRate: profile.rankedRate,
    historyMaxTier: profile.maxTier,
    recentSampleGames: profile.count,
    recentWins: profile.wins,
    recentLosses: profile.losses,
    recentWinRatePct: profile.wr,
    kda: profile.kda,
    avgScore: profile.avgScore,
    avgKDA: `${profile.avgK}/${profile.avgD}/${profile.avgA}`,
    mvp: profile.mvpCount,
    svp: profile.svpCount,
    lossSurrenderRatePct: profile.lossSurrenderRatePct,
    soloQueuePct: profile.soloPct,
    roles: profile.roles,
    topChamps: profile.topChamps,
    trapChamp: profile.trapChamp ? { name: profile.trapChamp.shortName, games: profile.trapChamp.games, wins: profile.trapChamp.wins, wr: Math.round(profile.trapChamp.winRatePct) } : null,
    pocketChamp: profile.pocketChamp ? { name: profile.pocketChamp.shortName, games: profile.pocketChamp.games, wins: profile.pocketChamp.wins, wr: Math.round(profile.pocketChamp.winRatePct) } : null,
    bestMatch: profile.bestMatch ? { champ: profile.bestMatch.shortName, kda: `${profile.bestMatch.kills}/${profile.bestMatch.deaths}/${profile.bestMatch.assists}`, score: profile.bestMatch.listScore, win: profile.bestMatch.win } : null,
    worstMatch: profile.worstMatch ? { champ: profile.worstMatch.shortName, kda: `${profile.worstMatch.kills}/${profile.worstMatch.deaths}/${profile.worstMatch.assists}`, score: profile.worstMatch.listScore, win: profile.worstMatch.win } : null,
    carryBreakdown: profile.breakdown,
    recentTrend: profile.evolution?.headline,
    archetypeHint: profile.archetype.title,
  };

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: 550,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: `玩家真实战绩数据：\n${JSON.stringify(compactStats)}` },
        ],
      }),
      signal: AbortSignal.timeout(22_000),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.error(`[roast] LLM HTTP ${res.status}: ${errTxt.slice(0, 160)}`);
      return null;
    }
    const json = await res.json();
    const raw = json?.choices?.[0]?.message?.content;
    if (!raw) return null;
    const parsed = JSON.parse(raw);

    if (style === 'coach') {
      if (!parsed?.headline || !Array.isArray(parsed?.sections) || !parsed.sections.length) return null;
      return {
        style,
        styleLabel: '教练复盘',
        source: 'llm',
        model,
        archetype: profile.archetype,
        tags: profile.tags,
        headline: String(parsed.headline),
        sections: parsed.sections.slice(0, 3).map(sec => ({
          title: String(sec.title || '分析'),
          tone: ['good', 'warn', 'info'].includes(sec.tone) ? sec.tone : 'info',
          items: Array.isArray(sec.items) ? sec.items.map(String).slice(0, 3) : [],
        })),
        punchline: String(parsed.punchline || ''),
      };
    }

    if (!parsed?.headline || !Array.isArray(parsed?.paragraphs) || !parsed.paragraphs.length) return null;
    return {
      style,
      styleLabel: style === 'hype' ? '彩虹屁' : '贴吧锐评',
      source: 'llm',
      model,
      archetype: profile.archetype,
      tags: profile.tags,
      headline: String(parsed.headline),
      paragraphs: parsed.paragraphs.map(String).slice(0, 3),
      punchline: String(parsed.punchline || ''),
    };
  } catch (err) {
    console.error(`[roast] LLM fallback (${err.message})`);
    return null;
  }
}

export async function generatePlayerRoast(playerData, { style = 'tieba', seed = 0 } = {}) {
  const safeStyle = ['tieba', 'coach', 'hype'].includes(style) ? style : 'tieba';
  const safeSeed = Math.max(0, Math.min(20, Number(seed) || 0));
  const profile = extractPlaystyleProfile(playerData);
  const llmEnabled = Boolean(process.env.LLM_API_KEY || process.env.OPENAI_API_KEY);

  const cacheKey = `roast:v2:${llmEnabled ? 'llm' : 'local'}:${profile.region}:${profile.riotId}:${profile.latestGameId}:${profile.count}:${safeStyle}:${safeSeed}`;
  const cached = await roastCache.get(cacheKey);
  if (cached?.value) return { ...cached.value, cached: true, cacheLayer: cached.layer };

  return singleFlight(cacheKey, async () => {
    const llmResult = await tryLlmRoast(profile, safeStyle, safeSeed);
    const result = llmResult || (
      safeStyle === 'coach'
        ? generateLocalCoachReview(profile)
        : safeStyle === 'hype'
          ? generateLocalHype(profile, safeSeed)
          : generateLocalTiebaRoast(profile, safeSeed)
    );
    // Persist LLM results (or local when no LLM key configured) to disk + memory
    if (llmResult || !llmEnabled) {
      await roastCache.set(cacheKey, result);
    }
    return { ...result, cached: false, cacheLayer: null };
  });
}
