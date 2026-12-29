// Sharp-edge neutral-surface chart poster (1080 x 1360) with blue/red left accents and visual bar chart.

function trimText(ctx, text, maxWidth) {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) out = out.slice(0, -1);
  return out + '…';
}

export function renderSharePoster(canvas, { data, companions = null, excludeRemakes = true }) {
  const W = 1080;
  const H = 1360;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const { player, summary } = data;
  const stats = excludeRemakes ? summary.excludingPossibleRemakes : summary.all;
  const ins = excludeRemakes ? summary.insights.excludingPossibleRemakes : summary.insights.all;
  const champs = (summary.champions || []).slice(0, 3);
  const { identity, evolution, breakdown } = ins;

  const FONT = '"PingFangCustom", -apple-system, "PingFang SC", "Microsoft YaHei UI", sans-serif';

  // Flat dark background
  ctx.fillStyle = '#14161c';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#2c3140';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  // Header
  ctx.fillStyle = '#c4cbd8';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText('峡谷战绩 · 状态走势与排位红黑榜', 64, 82);

  const nowStr = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const scopeText = `近 ${stats.count} 场${excludeRemakes ? '有效对局' : '全部对局'} · ${nowStr}`;
  ctx.fillStyle = '#8f98aa';
  ctx.font = `400 18px ${FONT}`;
  ctx.fillText(scopeText, W - 64 - ctx.measureText(scopeText).width, 82);

  ctx.strokeStyle = '#2c3140';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(64, 106); ctx.lineTo(W - 64, 106); ctx.stroke();

  // Player Identity
  const [namePart, tagPart] = String(player.riotId || '').split('#');
  ctx.fillStyle = '#f4f6fa';
  ctx.font = `600 44px ${FONT}`;
  const mainName = trimText(ctx, namePart || player.riotId, 560);
  ctx.fillText(mainName, 64, 170);
  if (tagPart) {
    const nw = ctx.measureText(mainName).width;
    ctx.fillStyle = '#c4cbd8';
    ctx.font = `400 24px ${FONT}`;
    ctx.fillText(`#${tagPart}`, 64 + nw + 12, 168);
  }

  const rankText = player.rank ? `${player.rank}${player.lp !== null ? ` ${player.lp} LP` : ''}` : '段位未公开';
  ctx.fillStyle = '#c4cbd8';
  ctx.font = `500 21px ${FONT}`;
  ctx.fillText(`${player.region} · Lv.${player.level ?? '--'} · ${rankText}`, 64, 210);

  // Sharp-edge Verdict Block
  const toneColor = { win: '#5592ff', danger: '#ee5d6c', gold: '#ebb452', info: '#5592ff' }[identity.tone] || '#f4f6fa';
  ctx.fillStyle = '#1c1f28';
  ctx.fillRect(W - 306, 130, 242, 86);
  ctx.strokeStyle = '#2c3140';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(W - 306, 130, 242, 86);
  ctx.fillStyle = toneColor;
  ctx.fillRect(W - 306, 130, 5, 86);

  ctx.fillStyle = toneColor;
  ctx.font = `600 30px ${FONT}`;
  ctx.fillText(identity.title, W - 282, 172);
  ctx.fillStyle = '#c4cbd8';
  ctx.font = `400 17px ${FONT}`;
  ctx.fillText(identity.badge, W - 282, 202);

  // Bar Chart Panel (Visual Score Bars + Before/After Mean Lines)
  const evoY = 256;
  const evoH = 368;
  ctx.fillStyle = '#1c1f28';
  ctx.fillRect(64, evoY, W - 128, evoH);
  ctx.strokeStyle = '#2c3140';
  ctx.strokeRect(64, evoY, W - 128, evoH);

  ctx.fillStyle = '#f4f6fa';
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('近期每局评分走势', 92, evoY + 42);

  ctx.fillStyle = evolution.direction === 'up' ? '#5592ff' : evolution.direction === 'down' ? '#ee5d6c' : '#c4cbd8';
  ctx.font = `500 18px ${FONT}`;
  ctx.fillText(trimText(ctx, evolution.headline, W - 360), 290, evoY + 41);

  const cX = 110;
  const cY = evoY + 76;
  const cW = W - 220;
  const cH = 214;
  const pts = (evolution.series || []).filter(p => Number.isFinite(p.score));
  if (pts.length >= 2) {
    const maxS = Math.max(13, ...pts.map(p => p.score));
    const yOf = sc => cY + cH - (Math.max(0, sc) / maxS) * cH;

    // 8.0 reference line
    const y8 = yOf(8.0);
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#ebb452';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cX, y8); ctx.lineTo(cX + cW, y8); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ebb452';
    ctx.font = `500 14px ${FONT}`;
    ctx.fillText('8.0', cX - 30, y8 + 5);

    const step = cW / pts.length;
    const barW = Math.max(10, Math.min(28, step * 0.62));
    pts.forEach((p, i) => {
      const bx = cX + i * step + (step - barW) / 2;
      const by = yOf(p.score);
      const bh = cY + cH - by;
      ctx.fillStyle = p.win ? '#5592ff' : '#ee5d6c';
      ctx.fillRect(bx, by, barW, bh);
    });

    // Earlier vs Recent mean step lines
    if (evolution.canCompare && evolution.earlier.avgScore && evolution.recent.avgScore) {
      const midX = cX + Math.floor(pts.length / 2) * step;
      const yE = yOf(evolution.earlier.avgScore);
      const yR = yOf(evolution.recent.avgScore);
      ctx.strokeStyle = '#f4f6fa';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cX, yE); ctx.lineTo(midX, yE);
      ctx.lineTo(midX, yR); ctx.lineTo(cX + cW, yR);
      ctx.stroke();
    }
  }

  // Bottom KPI summary strip inside chart panel
  ctx.fillStyle = '#c4cbd8';
  ctx.font = `500 18px ${FONT}`;
  ctx.fillText(
    `胜率 ${stats.winRatePct ?? 0}%（${stats.wins}胜 ${stats.losses}负）   ·   KDA ${stats.kda.toFixed(2)}   ·   均分 ${stats.avgListScore ?? '-'}   ·   硬C ${breakdown.carry.count} / 躺赢 ${breakdown.carried.count} / 孤勇 ${breakdown.heroLoss.count} / 下饭 ${breakdown.intLoss.count}`,
    92,
    evoY + 336
  );

  // Ranked Teammates (Neutral surface + Left Blue/Red edge)
  const compY = 668;
  ctx.fillStyle = '#f4f6fa';
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('排位队友红黑榜（不含大乱斗）', 64, compY);

  const halfW = (W - 128 - 18) / 2;
  const boxH = 198;
  const worst = companions?.weakestPartner || companions?.worstTeammates?.[0] || null;
  const best = companions?.bestPartner || companions?.bestTeammates?.[0] || null;

  const drawSpot = (x, label, person, color) => {
    ctx.fillStyle = '#1c1f28';
    ctx.fillRect(x, compY + 18, halfW, boxH);
    ctx.strokeStyle = '#2c3140';
    ctx.strokeRect(x, compY + 18, halfW, boxH);
    ctx.fillStyle = color;
    ctx.fillRect(x, compY + 18, 5, boxH);

    ctx.fillStyle = color;
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText(label, x + 26, compY + 56);

    if (!person) {
      ctx.fillStyle = '#8f98aa';
      ctx.font = `400 18px ${FONT}`;
      ctx.fillText('暂无排位队友样本', x + 26, compY + 118);
      return;
    }

    ctx.fillStyle = '#f4f6fa';
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(trimText(ctx, person.name, halfW - 52), x + 26, compY + 104);

    ctx.fillStyle = color;
    ctx.font = `600 32px ${FONT}`;
    ctx.fillText(`评分 ${person.avgScore ?? '-'}`, x + 26, compY + 150);

    const diff = person.scoreDiffVsMe !== null
      ? `（比你${person.scoreDiffVsMe >= 0 ? '高' : '低'} ${Math.abs(person.scoreDiffVsMe)}）`
      : '';
    ctx.fillStyle = '#c4cbd8';
    ctx.font = `400 16px ${FONT}`;
    ctx.fillText(
      trimText(ctx, `同队 ${person.games}局 ${person.wins}胜${person.losses}负 · 阵亡 ${person.avgDeaths} ${diff}`, halfW - 52),
      x + 26,
      compY + 188
    );
  };

  drawSpot(
    64,
    companions?.weakestPartner ? `黑榜 · 最菜搭子（同队 ${companions.weakestPartner.games} 场）` : '黑榜 · 排位最坑队友',
    worst,
    '#ee5d6c'
  );
  drawSpot(
    64 + halfW + 18,
    companions?.bestPartner ? `红榜 · 最粗搭子（同队 ${companions.bestPartner.games} 场）` : '红榜 · 排位最粗大腿',
    best,
    '#5592ff'
  );

  // Top 3 Champions
  const chY = 946;
  ctx.fillStyle = '#f4f6fa';
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('常用英雄', 64, chY);

  const cw = (W - 128 - 24) / 3;
  const ch = 136;
  champs.forEach((c, i) => {
    const x = 64 + i * (cw + 12);
    const y = chY + 18;
    ctx.fillStyle = '#1c1f28';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = '#2c3140';
    ctx.strokeRect(x, y, cw, ch);

    ctx.fillStyle = '#f4f6fa';
    ctx.font = `600 21px ${FONT}`;
    ctx.fillText(trimText(ctx, c.champion, cw - 36), x + 18, y + 46);

    ctx.fillStyle = c.winRatePct >= 55 ? '#5592ff' : c.winRatePct >= 45 ? '#f4f6fa' : '#ee5d6c';
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(`${c.winRatePct}%`, x + 18, y + 90);

    ctx.fillStyle = '#c4cbd8';
    ctx.font = `400 16px ${FONT}`;
    ctx.fillText(`${c.wins}胜 ${c.losses}负 · KDA ${c.kda.toFixed(2)}`, x + 18, y + 118);
  });

  // Footer
  ctx.strokeStyle = '#2c3140';
  ctx.beginPath(); ctx.moveTo(64, H - 96); ctx.lineTo(W - 64, H - 96); ctx.stroke();

  ctx.fillStyle = '#8f98aa';
  ctx.font = `400 17px ${FONT}`;
  ctx.fillText('峡谷战绩 · 基于近期公开对局与十人赛后数据生成', 64, H - 58);
}
