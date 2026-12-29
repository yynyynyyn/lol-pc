// Full China (CN) LoL server / region catalog and lookup helpers.
// Covers the 5 merged cross-region clusters (联盟一~五区), standalone servers, and all classic servers.

export const REGIONS = [
  // Primary current CN clusters / popular standalone servers
  { areaId: 3, code: 'NJ100', name: '联盟一区', group: '合并大区', aliases: ['祖安', '皮尔特沃夫', '巨神峰', '教育网', '男爵领域', '电信二'] },
  { areaId: 4, code: 'GZ100', name: '联盟二区', group: '合并大区', aliases: ['诺克萨斯', '战争学院', '雷瑟守备', '暗影岛', '征服之海', '卡拉曼达', '电信三'] },
  { areaId: 5, code: 'CQ100', name: '联盟三区', group: '合并大区', aliases: ['班德尔城', '裁决之地', '水晶之痕', '钢铁烈阳', '均衡教派', '影流', '守望之海', '皮城警备', '电信四'] },
  { areaId: 2, code: 'TJ100', name: '联盟四区', group: '合并大区', aliases: ['比尔吉沃特', '弗雷尔卓德', '扭曲丛林', '网通一'] },
  { areaId: 6, code: 'TJ101', name: '联盟五区', group: '合并大区', aliases: ['德玛西亚', '无畏先锋', '恕瑞玛', '巨龙之巢', '网通二'] },
  { areaId: 1, code: 'HN1', name: '艾欧尼亚', group: '独立大区', aliases: ['电信一', '电一'] },
  { areaId: 14, code: 'HN10', name: '黑色玫瑰', group: '独立大区', aliases: ['电信十', '黑玫'] },
  { areaId: 31, code: 'BGP2', name: '峡谷之巅', group: '特殊大区', aliases: ['全网络大区二', '峡谷'] },

  // Classic individual server entries (retained for exact legacy areaId/name lookup)
  { areaId: 3, code: 'HN2', name: '祖安', group: '原大区', legacy: true },
  { areaId: 4, code: 'HN3', name: '诺克萨斯', group: '原大区', legacy: true },
  { areaId: 2, code: 'WT1', name: '比尔吉沃特', group: '原大区', legacy: true },
  { areaId: 6, code: 'WT2', name: '德玛西亚', group: '原大区', legacy: true },
  { areaId: 9, code: 'WT3', name: '弗雷尔卓德', group: '原大区', legacy: true },
  { areaId: 5, code: 'HN4', name: '班德尔城', group: '原大区', legacy: true },
  { areaId: 7, code: 'HN5', name: '皮尔特沃夫', group: '原大区', legacy: true },
  { areaId: 8, code: 'HN6', name: '战争学院', group: '原大区', legacy: true },
  { areaId: 10, code: 'HN7', name: '巨神峰', group: '原大区', legacy: true },
  { areaId: 11, code: 'HN8', name: '雷瑟守备', group: '原大区', legacy: true },
  { areaId: 12, code: 'WT4', name: '无畏先锋', group: '原大区', legacy: true },
  { areaId: 13, code: 'HN9', name: '裁决之地', group: '原大区', legacy: true },
  { areaId: 15, code: 'HN11', name: '暗影岛', group: '原大区', legacy: true },
  { areaId: 16, code: 'WT5', name: '恕瑞玛', group: '原大区', legacy: true },
  { areaId: 17, code: 'HN12', name: '钢铁烈阳', group: '原大区', legacy: true },
  { areaId: 18, code: 'HN13', name: '水晶之痕', group: '原大区', legacy: true },
  { areaId: 19, code: 'HN14', name: '均衡教派', group: '原大区', legacy: true },
  { areaId: 20, code: 'WT6', name: '扭曲丛林', group: '原大区', legacy: true },
  { areaId: 21, code: 'EDU1', name: '教育网专区', group: '原大区', legacy: true },
  { areaId: 22, code: 'HN15', name: '影流', group: '原大区', legacy: true },
  { areaId: 23, code: 'HN16', name: '守望之海', group: '原大区', legacy: true },
  { areaId: 24, code: 'HN17', name: '征服之海', group: '原大区', legacy: true },
  { areaId: 25, code: 'HN18', name: '卡拉曼达', group: '原大区', legacy: true },
  { areaId: 26, code: 'WT7', name: '巨龙之巢', group: '原大区', legacy: true },
  { areaId: 27, code: 'HN19', name: '皮城警备', group: '原大区', legacy: true },
  { areaId: 30, code: 'BGP1', name: '男爵领域', group: '原大区', legacy: true },
];

export const PRIMARY_REGIONS = REGIONS.filter(r => !r.legacy);

const byCode = new Map();
const byName = new Map();
const byAreaId = new Map();

for (const r of REGIONS) {
  byCode.set(r.code.toUpperCase(), r);
  byName.set(r.name, r);
  if (!byAreaId.has(r.areaId)) byAreaId.set(r.areaId, r);
}

export function resolveRegion(input = 'NJ100') {
  if (input == null || input === '') return byCode.get('NJ100');
  const raw = String(input).trim();
  if (/^\d+$/.test(raw)) {
    const hit = byAreaId.get(Number(raw));
    if (hit) return hit;
  }
  const upper = raw.toUpperCase();
  if (byCode.has(upper)) return byCode.get(upper);
  if (byName.has(raw)) return byName.get(raw);
  // Check primary aliases (e.g. "电一" -> 艾欧尼亚)
  for (const r of PRIMARY_REGIONS) {
    if (r.aliases?.includes(raw)) return r;
  }
  return null;
}

export function regionNameByAreaId(areaId) {
  return byAreaId.get(Number(areaId))?.name || `大区 ${areaId}`;
}

// Official Tencent CDN static asset URLs (fast in China, no overseas proxy needed)
export const ICON_URLS = {
  profileIcon: id => (Number(id) > 0 ? `https://wegame.gtimg.com/g.26-r.c2d3c/helper/lol/assis/images/resources/usericon/${id}.png` : null),
  champion: id => `https://wegame.gtimg.com/g.26-r.c2d3c/helper/lol/assis/images/resources/champions/${id}.png`,
  item: id => (Number(id) > 0 ? `https://game.gtimg.cn/images/lol/act/img/item/${id}.png` : null),
  itemFallback: id => (Number(id) > 0 ? `https://wegame.gtimg.com/g.26-r.c2d3c/helper/lol/assis/images/resources/items/${id}.png` : null),
  spell: id => (Number(id) > 0 ? `https://wegame.gtimg.com/g.26-r.c2d3c/helper/lol/assis/images/resources/summonability/${id}.png` : null),
  rune: id => (Number(id) > 0 ? `https://wegame.gtimg.com/g.26-r.c2d3c/helper/lol/assis/images/resources/runesperk/${id}.png` : null),
};
