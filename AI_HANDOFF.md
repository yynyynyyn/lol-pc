# 国服 LOL 战绩查询｜历史交接（网页版取数实验）

> **当前项目已转向峡谷雷达 Windows 桌面端。** 请先读 [工作约定](AGENTS.md) 和 [当前进度](docs/00-项目总览与进度.md)。以下为历史记录，第 7 节的开场指令已失效，文中快照未随当前仓库提供。

更新于 2026-12-29。本文以项目根目录为起点，适用于 Windows PowerShell。结论来自本地代码、四次取数快照及此前站点实测。本次整理重新做了离线核验，没有重新请求玩家数据。

## 1. 先读这一页

用户的最终目标是让访客在一个网页里输入国服「昵称#编号」，在站内查看历史战绩和单局详情。参考体验是搜联盟。用户不希望跳站、安装扩展、安装 LOL 或让每名访客登录 WeGame。**当前只研究服务端数据能力，未要求开发网页。**

| 状态 | 可以确认的事 | 边界 |
|---|---|---|
| 已跑通 | Node.js 按完整 ID 取联盟一区近期 20 场，另可取最新一场双方 10 人详情 | 本次实测仅覆盖一个玩家、一个大区、单双排。现有程序是命令行工具，尚未部署 HTTP 服务 |
| 已跑通 | 两次列表的 20 条记录一致，两次详情的玩家与团队数据一致，详情 ID 对上列表第一场 | 证明样本可重复获取，不能证明来源实时、长期可用或适合商业部署 |
| 部分完成 | 英雄与装备中文名、符文和技能编号、赛后评分、部分团队目标 | 装备是终局栏位，评分是上游口径。没有完整出装顺序和评分公式 |
| 仍缺 | 分钟帧、事件时间线、历史任意一局详情、全区检索、翻页、其他模式验证 | 当前 `timeline: null`。禁止用终局值插值冒充真实记录 |
| 未核实 | 上游实际供应商、数据授权、隐私状态、更新延迟和限流条件 | 本项目直接请求第三方，未直接请求搜联盟。无法据此证明第三方内部完全独立于其他平台 |

**建议接手顺序**：先读 [主查询模块](server/public-client.mjs)，再读 [列表解析](server/latest.mjs) 和 [十人详情](server/detail.mjs)。先离线复核，再决定是否联网。不要从根目录旧 HTML 或 `server/query.mjs` 开始。

## 2. 可直接复跑的命令

实测环境为 Windows、Node.js v20.19.4。主流程不需要 npm install、Python、浏览器、QQ 密码或 Cookie。若拿到 ZIP，先完整解压，在包含 `server` 的目录打开终端。

```powershell
node -v

# 离线。读取已经随包提供的两份列表快照
node server/verify.mjs

# 以下两条各自联网。按需执行，不要循环请求
node server/latest.mjs "最近喜欢叉烧酥#65853"
node server/detail.mjs "最近喜欢叉烧酥#65853"
```

- 两条联网命令省略参数时都使用上述测试角色。`detail.mjs` 会重新取列表，再查当时的第一条，不会自动读取上一次 `latest.mjs` 的文件。两次调用中间若又开了一局，必须用 `gameId` 核对。
- 首次联网需能从 GitHub 下载固定版本的四个模块，再访问第三方服务。后续缓存模块在 `server/.client/`。命令会自行启用 Node 的实验性 VM Modules。出现实验特性警告时，结合退出码和新输出目录判断成败。
- 每次成功会在 `server/out/` 下创建独立目录。目录名用 UTC 采集时间，详情目录以 `detail-` 开头。目录名不是开局时间。
- `server/.gitignore` 忽略了 `.client/`、`out/` 和 `node_modules/`。仅复制 Git 跟踪文件可能丢失快照。交接包显式收录 4 份快照，不含模块缓存。离线核验不需要这些缓存。
- `verify.mjs` 只校验默认玩家的列表快照。期望本交接包有 2 份通过，20 场逐字段一致。以后新比赛导致两次列表不同是正常现象。脚本仅报告相同数量，不会因差异自动失败。

## 3. 取数过程与文件职责

### 3.1 服务端如何请求

1. [public-client.mjs](server/public-client.mjs) 适配公开项目 [taxilng/lol-uniapp 固定提交](https://github.com/taxilng/lol-uniapp/tree/8bbd1ca81b4a91aa623955087966cc18eb5f6ef9)。下载 `src/axios/api.js` 及 `src/utils/` 下的 `area.js`、`auth.js`、`md5.js`。加载前核对各文件 SHA-256。缓存文件损坏或版本变化会中止。
2. 本地适配层处理 H5 条件编译，用 Node VM 载入上述模块，提供它们请求数据所需的最小接口。没有运行项目页面。第三方代码仍须审核，不能把 VM 当成安全隔离边界。
3. 选用项目的第三条线路 [a.2025lol.top](https://a.2025lol.top/)。传输层仅放行该域名的两个 GET 路径，拒绝重定向，超时 45 秒。没有自动降级到搜联盟，也没有跨站复用账号凭据。
4. `lookup()` 校验完整 ID，使用项目内的 `NJ100` 映射到联盟一区、本线路 `areaId=3`，调用 [searchPlayerAll](https://github.com/taxilng/lol-uniapp/blob/8bbd1ca81b4a91aa623955087966cc18eb5f6ef9/src/axios/api.js) 获取 `/lzyumi/lol/info`。请求 20 条、跳过资产查询。名单和数据来自 `battleInfo`、`data[]`。脚本没有全球搜索或自动找区功能。
5. `latestDetail()` 使用同一份列表返回的角色标识、大区及第一条 `gameId`，调用 `searchPlayerHistory` 获取 `/lzyumi/lol/info/findOrderDetailInfoAll`。保留来源的对局标识原值，不解码，不假设它等同于腾讯、LCU 或 Riot 的数字 ID。
6. 取数依赖第三方现有服务。若需要额外授权、验证或上游停止服务，报告原因并转向有授权的接口。不要把凭据、未过滤的响应或其他玩家个人资料提交进仓库。

### 3.2 列表的转换与校验

[latest.mjs](server/latest.mjs) 中的 `validate()` 核对业务成功码、完整昵称、区服、恰好 20 条、ID 唯一、时间严格倒序及胜负标记一致。列表不足 20 条会报错，不能解释成玩家没打过。当前只验证了该种返回格式。

| 来源 | 输出 | 处理方法 |
|---|---|---|
| `battleInfo.nameInfoNew / level / seasonInfoMap.nowSeason` | `riotId / level / rank / lp` | 段位、胜点取当前赛段 |
| `titleTime` | `start / position` | 从展示文本拆出日期时间和位置。部分记录无年份，导出保持原值，排序检查暂按北京时间处理 |
| `title` | `mode / durationSeconds / kills / deaths / assists` | 解析中文模式、用时与括号内三个数字。格式变化会影响解析 |
| `championId` | `champion` | 按 [腾讯英雄资料](https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js) 的本地快照 `heroes.json` 映射 |
| `isWin / wasSurrenderStr` | `win / endMethod / possibleRemake` | 1 胜、2 负。剥离展示标签。用时小于 300 秒且投票结束仅标为疑似重开 |

`all` 保留上游全部胜负，`excludingPossibleRemakes` 另算排除疑似重开后的结果。胜率按胜场除以场次，整体 KDA 按（总击杀 + 总助攻）除以 max(1, 总死亡)。不平均每局 KDA。

### 3.3 详情的转换与校验

[detail.mjs](server/detail.mjs) 的 `exportMatch()` 读取 `detail.wgBattleDetailInfo` 和 `detail.teamDetails`。校验 10 个不同昵称、每队 5 人、胜负与团队一致、目标玩家英雄及 K/D/A 对上列表，并将五人的击杀、死亡、助攻、金币分别求和与团队字段比对。

| 字段 | 含义及注意点 |
|---|---|
| `teamId / position / detailChampionId / scoreInfo` | 示例中 100 蓝方、200 红方。依次按上野中下辅排序。K/D/A 取斜线分隔文本 |
| `echartsMap.totalDamageDealt / totalDamageTaken / goldEarned` | 个人精确伤害、承伤、金币。不要误取顶层缩放值、后缀 Prv 的参考值或 Max 字段 |
| `echartsMap.score / scoreInfoNum` | 详情评分，两字段相互校验。列表标题评分另存 `listScore`，不套用搜联盟评分 |
| `zhuangbei1…7` | 六格装备及饰品，保留编号和中文名，0 是空位。使用 [Data Dragon 16.24.1](https://ddragon.leagueoflegends.com/cdn/16.24.1/data/zh_CN/item.json) 本地词典。实际对局补丁未确认 |
| `detailRune1…2 / detailSperk1…6` | 分别存入 `spells` 与 `runes`，目前保留编号，尚未全面验证跨版本映射 |
| `teamDetails` | 胜负、金币、塔、小龙、大龙、水晶、禁用英雄等。仅终局数值，无事件时刻 |

列表和详情的英雄编号有数字和字符串之分，关联时统一类型。两种 `source.json` 都是筛选过的原始字段，保留了玩家昵称。原文件部分字段有 HTML，不要当作页面代码执行。

## 4. 已保存的实测证据

以下均为 **2026-12-29 采集时** 的数据，不代表以后执行时的最新比赛。表中链接指向本包内的实际文件。

| 内容 | 第一次 | 第二次 |
|---|---|---|
| 最近 20 场 | [列表 JSON](server/out/2026-12-29T01-53-58-739Z/matches.json) | [列表 JSON](server/out/2026-12-29T01-55-21-501Z/matches.json) · [CSV](server/out/2026-12-29T01-55-21-501Z/matches.csv) · [来源字段](server/out/2026-12-29T01-55-21-501Z/source.json) |
| 最新一场 | [十人 JSON](server/out/detail-2026-12-29T01-59-17-666Z/match.json) | [十人 JSON](server/out/detail-2026-12-29T02-00-49-673Z/match.json) · [CSV](server/out/detail-2026-12-29T02-00-49-673Z/players.csv) · [来源字段](server/out/detail-2026-12-29T02-00-49-673Z/source.json) |

- 测试目标为 **最近喜欢叉烧酥#65853**，联盟一区，878 级，大师Ⅰ 505 LP。20 场全部单双排，7 胜 13 负，胜率 35%，总 KDA 2.72。
- 第三场巴德 0/2/0，3 分 28 秒投票结束，上游标负。按疑似重开排除后 7 胜 12 负，胜率 36.8%，KDA 2.79，和此前搜联盟页面一致。不能因此把所有短局都判为重开。
- 第一场为 12-27 21:46:23，33 分 19 秒，辅助巴德胜利，2/5/14。对英雄伤害 13,224，承伤 26,933，金币 9,684。上游列表评分 8.81、详情 8.9，详情 MVP 是卡萨丁。此前搜联盟对巴德显示 64.5 和 MVP，不能合并不同平台评分。
- 蓝方 23 击杀、67,970 金币、102,880 伤害，红方 19 击杀、60,181 金币、125,028 伤害。两个详情快照的 `teams` 和 `players` 全字段一致。未取得腾讯官方独立复核或逐事件时间轴。

### 离线复查详情

以下 PowerShell 在项目根目录执行，只读固定快照。以后换样本时同步替换目录名，不能拿两场不同比赛直接比较。

```powershell
@'
const fs = require('node:fs'), assert = require('node:assert/strict')
const root = './server/out/'
const read = (dir, name) => JSON.parse(fs.readFileSync(root + dir + '/' + name + '.json', 'utf8'))
const [a,b] = ['detail-2026-12-29T01-59-17-666Z','detail-2026-12-29T02-00-49-673Z'].map(dir => read(dir,'match'))
const list = read('2026-12-29T01-55-21-501Z','matches')
assert.equal(a.gameId,b.gameId)
assert.equal(b.gameId,list.matches[0].gameId)
assert.equal(b.player,list.riotId)
assert.deepEqual(a.players,b.players)
assert.deepEqual(a.teams,b.teams)
assert.equal(b.players.length,10)
assert.equal(b.teams.length,2)
for (const team of b.teams) {
  const five = b.players.filter(p => p.team === team.teamId)
  assert.equal(five.length,5)
  assert.ok(five.every(p => p.slots.length === 7))
  for (const [key,total] of Object.entries({gold:'totalGoldEarned',kills:'totalKills',deaths:'totalDeaths',assists:'totalAssists',damage:'damage'})) {
    assert.equal(five.reduce((n,p) => n + p[key],0),team[total])
  }
}
console.log('OK',b.player,b.startAsDisplayed,b.duration)
'@ | node
```

## 5. 已尝试的其他路线

下表是此前实验记录，不是本次重新测试的在线状态。仅把成功命令当作当前主线。

| 路线 | 实测或证据 | 后续价值 |
|---|---|---|
| [搜联盟玩家页](https://lolso1.com/summoners/NJ100/23894c10-0a67-596d-a87a-b561b97825a3) | 需登录搜联盟，路径为复数 `/summoners/`。页面能展示十人详情及 14 分钟对线差。其[免责声明](https://lolso1.com/articles/disclaimer)称来自公开网络接口或快照 | 产品参考和人工核对。无法从页面断定其后端真实供应商。两个测试角色当时均显示生涯公开，未验证隐藏战绩查询 |
| [Riot 公共 API](https://developer.riotgames.com/docs/lol) 与腾讯官网 | 此前核查公共路由无大陆国服。腾讯站内搜索为内容搜索，原个人中心当时维护 | 如有新的官方文档、合作授权，先核查是否覆盖端游大陆服 |
| [WeGame 官方助手](https://www.wegame.com.cn/helper/lol/) 和 [lol-record-helper](https://github.com/entyr233/lol-record-helper) | [query.mjs](server/query.mjs) 直连 SearchPlayer 得到 HTTP 200、业务码 8000102，未登录。未成功进入 GetBattleList | 需单独验证授权会话。此错误不等于无玩家。根目录旧网页、扩展只属早期实验，未纳入交接包 |
| [show-me](https://github.com/ShawnRZ/show-me) 和 LCU | 依赖本地登录游戏。测试机器没有可用客户端 | 有条件时可作为对照来源，无法满足访客只用网页的目标 |
| 开源项目的掌盟相关线路、其他第三方节点 | 当时两条云函数线路报 502，上游配置异常。两条其他节点超时。第三条线路完成列表和详情查询 | 不把一次失败解释为永久失效。当前没有自动故障切换 |
| 本地旧 ZIP、`build.cjs`、`wegame-lite/` | 早期单项交付，部分代码版本不同 | 优先使用本交接包及工作区最新版，避免旧 ZIP 覆盖新代码 |

补充产品观察：搜联盟只输昵称可显示检索候选，直接提交要求完整 ID。用「梦醒花落孤人寂#64483」实测，全部模式 20 场中仅 13 场单双排，切换后取得 20 场单双排，加载至 40 场后顶部统计仍按前 20 场。这个玩家尚未在当前独立脚本里验证。不要将参考站能力当作本项目已实现功能。

## 6. 待探索任务及通过标准

| 优先级 | 工作 | 建议切入点与验收条件 |
|---|---|---|
| P0 | 真实时间线 | 先找允许访问的赛事时间线或该局回放。现有源没有帧和事件。先解决不同来源的比赛关联，核对角色、服务器、双方阵容、时间和时长。至少拿到带时间戳的真实帧或事件，再分别评估 14 分钟经济、经验、补刀、击杀差及出装顺序。只有部分事件时明确覆盖范围，没有则继续保留 null |
| P0 | 稳定性和使用权限 | 核实数据提供方许可、频率、私密角色处理、保存和再展示条件。用经授权的测试账号核对新对局同步延迟。重复请求相同结果无法证明实时性。未核实前不承诺生产可用 |
| P1 | 指定历史比赛 | 将 `latestDetail()` 中固定第一条的选择拆开，先支持本次列表内合法 gameId。用第 2 场及疑似重开验证。返回的玩家、英雄、时长或 KDA 冲突时拒绝关联。当前详情导出未独立验证详情时间和时长 |
| P1 | 其他角色、大区及模式 | 先用另一个已授权公开账号复测，再逐区验证。区号映射须按数据源维护，不能把联盟一区的 3 当成所有 API 的通用编号。用同名不同编号、新号不足 20 局、混合队列和重开做回归 |
| P1 | 翻页与容错 | 核实可用分页参数及终止条件。测试第 21 场，检查跨页去重、严格倒序、跨年和空页。当前固定取 20 条，不满足数量会拒绝整个结果 |
| P2 | 分析和产品化 | 校验补刀、视野、消耗品及评分含义。先明确模式、有效场次和评分来源，再考虑缓存、HTTP 服务和页面。用户当前没有要求制作网页 |

### 排错顺序

1. 区分 GitHub 下载失败、摘要校验失败、上游 HTTP 错误、业务拒绝、结构变化和数据校验失败。错误不等于 0 场。
2. 若上游返回结构改变，先在获准查看的数据中核对字段，保留旧样本做回归。不要跳过角色、区服及比赛一致性校验。
3. 若详情与列表对不上，确认两次取数是否跨过新比赛、区服是否一致、比较的是不是同一数据源内的标识。页面显示时间可能相差几十秒。
4. 若 CSV 空缺或字段错误，先对照同目录的 `source.json`。原始片段和归一化文件用途不同，无法从裁剪后的文件恢复全部上游响应。

## 7. 给下一位 AI 的开场指令

> 先读 AI_HANDOFF.md。暂不做网页，不依赖搜联盟，不要求安装游戏客户端。用 node server/verify.mjs 和第 4 节的离线命令确认样本。主线文件为 server/public-client.mjs、latest.mjs、detail.mjs。优先研究真实时间线，在原有十人对局上核对来源和比赛身份。清楚区分已实测、推断和未获得的字段。保留原始快照，新增数据另存。不要把第三方结果称为腾讯官方接口，不凭赛后统计编造时间线。
