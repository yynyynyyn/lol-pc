# 国服 LOL 战绩查询后端

基于纯 Node.js（v20+，零 npm 依赖，无需 `--experimental-vm-modules`、游戏客户端或浏览器），提供多线路容灾、全大区支持、翻页、任意对局十人详情、符文/技能/装备中文映射与本地持久化缓存。

## 快速启动

```powershell
# 启动本地 HTTP API 服务（默认 http://127.0.0.1:3080）
node server/api-server.mjs

# 命令行直接查询
node server/cli.mjs regions
node server/cli.mjs player "最近喜欢叉烧酥#65853" --region 联盟一区 --count 30
node server/cli.mjs match  "最近喜欢叉烧酥#65853" --region 联盟一区 --index 1

# 运行离线回归校验 + 后端端到端测试
node server/verify.mjs
node server/test-backend.mjs
```

## HTTP API 接口

| 接口 | 说明 | 示例 |
|---|---|---|
| `GET /api/health` | 各线路健康状态与缓存命中统计 | `/api/health` |
| `GET /api/regions` | 支持的全部国服大区列表 | `/api/regions` |
| `GET /api/player` | 玩家资料、胜率/常用英雄汇总与战绩列表 | `/api/player?id=最近喜欢叉烧酥%2365853&region=联盟一区&count=30&mode=单双排` |
| `GET /api/match` | 任意对局十人详情（支持直接传 `gameId+openId+areaId`，或 `id+region+index`） | `/api/match?id=最近喜欢叉烧酥%2365853&region=联盟一区&index=1` |
| `GET /api/companions` | 排位队友/开黑红黑榜（默认 `rankedOnly=1`，**仅统计单双排/灵活排位，严格排除大乱斗与匹配**） | `/api/companions?id=最近喜欢叉烧酥%2365853&region=联盟一区&scan=10` |

## 业务口径约定

- **开黑/队友红黑榜**：仅计入排位赛（`单双排`、`灵活排位`），自动排除 `大乱斗`、`匹配赛`、`海斗`、`无限火力`、`斗魂竞技场` 等非排位模式及疑似重开局。

## 多线路与容灾策略

1. **默认免登录双镜像线路（`providers/lzyumi.mjs`）**：
   - 主备自动切换：`a.lzyumi.top`（带 Referer）与 `a.2025lol.top`，单节点超时或异常自动进入冷却并切换备用节点。
   - 支持全大区、自定义 `count`（10–50 场翻页）、任意历史 `gameId` 十人详情，提取了每位玩家的段位（`rank`）、参团率（`killParticipationPct`）、伤害/承伤/经济占比、队伍均分（`teamElo`）、组队标识及官图 CDN 地址。
2. **可选 WeGame 官方接口直连（`providers/wegame.mjs`）**：
   - 当服务端设置环境变量 `WEGAME_COOKIE` 时自动启用作为优先源；若 Cookie 过期（`8000102`）或触发官方人机校验（`8000120`/`8000022`），自动降级到免登录镜像并在 `/api/health` 标注原因（绝不绕过验证码）。
3. **缓存与防刷（`cache.mjs` + `api-server.mjs`）**：
   - 玩家列表：内存 TTL 缓存（默认 3 分钟）+ 单飞并发合并（single-flight）。
   - 单局详情：内存 + 磁盘持久化缓存（`server/.cache/matches/`），查过的对局毫秒级返回。
   - HTTP 层内置按 IP 限流（默认 30 次/分钟）与全字段 HTML/XSS 清洗。

## 保留的原有脚本

`latest.mjs`、`detail.mjs`、`public-client.mjs`、`verify.mjs` 均原样保留，用于复核既有快照。
