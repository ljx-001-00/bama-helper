# 爸妈办事我帮忙

> 让子女远程陪着爸妈办事——单页 Web 应用，操作端给爸妈用大字步骤，子女端看进度、看照片、随时搭把手。

## 产品简介

面向老年人群体的办事辅助工具，解决"手机上办手续太复杂、老人看不懂、子女不在身边"的痛点。

- **10 项常用服务**：社保资格认证、异地就医备案、医保电子凭证、居民医保缴费、社保卡挂失补换、高龄津贴、养老金账户变更、医院挂号、居民养老金申领、老年公交卡年审
- **双端协同**：爸妈用操作端按大字步骤走，子女用观看端实时看进度、看当前步骤、看待核对照片，还能照着话术念给爸妈听
- **不需要 App**：浏览器打开就能用，微信/支付宝里也能打开，零安装零注册

## 功能清单

| 能力 | 说明 |
|------|------|
| 大字步骤指引 | 每步大字号说明 + 示意图 + 语音朗读（Web Speech API） |
| 语音朗读 | 一键朗读当前步骤内容，帮眼睛不好的老人"听"清楚 |
| 拍给子女核对 | 照片在手机上压缩后上传，子女端能看、能用快捷回复告诉爸妈「字太小 / 有反光」怎么改 |
| AI 看图提示（可选） | 子女点「让 AI 帮我看看」，由云函数调用智谱 GLM-4V-Flash 识别页面并给出 60 字内的下一步建议；未配置 key 时自动隐藏降级提示 |
| 实时进度同步 | 操作端和子女端通过腾讯云 CloudBase 实时同步，跨设备无缝衔接 |
| 房间机制 | 10 位 Base32 房间号，数据按房间隔离，分享链接带房间号直达；支持一键「更换房间号」让旧链接立即失效 |
| 角色入口 | 首页一键切换「我是爸妈 / 我是子女」；子女端可直接粘贴整条分享链接，自动解析事项与房间号 |
| 本地降级 | 云端不可用时自动降级为同设备多标签同步（BroadcastChannel + localStorage），不会白屏 |
| 长者友好 | 大字/标准字号一键切换、高对比配色、语音朗读、"照着念"话术 |
| 无障碍 | aria 标签、弹窗焦点陷阱、`prefers-reduced-motion` 支持 |
| 离线可用 | PWA Service Worker 缓存，飞机模式下仍可查看全部步骤内容 |
| 定时清理 | 云端云函数每日清理过期房间（90 天）和过期照片（72 小时） |

## 技术架构

```
┌─────────────────────────────────────────────┐
│                  浏览器                       │
│  Vue 3 + Vue Router + Vite (PWA)              │
│  ├─ HomeView      首页（办事卡片列表）         │
│  ├─ GuideView     操作端（大字步骤 + 拍照）   │
│  ├─ WatchView     子女端（进度 + 话术）       │
│  └─ PrivacyView   隐私说明                    │
│                                               │
│  同步层 (src/sync.js)                         │
│  ├─ LocalSync     BroadcastChannel + Storage  │
│  └─ CloudSync     CloudBase JS SDK 动态加载   │
└─────────────────────────────────────────────┘
                     │
          ┌──────────┴──────────┐
          │                     │
   云端可用时              云端不可用时
          │                     │
   CloudBase              本地多标签
   ├─ 文档数据库            BroadcastChannel
   │  progress 集合          + Storage 事件
   ├─ 云函数
   │  cleanup（每日 3 点清过期）
   └─ 匿名登录
```

- **前端**：Vue 3（Composition API + `<script setup>`）、Vue Router（Hash 模式，兼容 GitHub Pages 子路径部署）、Vite 5
- **同步**：腾讯云 CloudBase 文档数据库，匿名登录 + 客户端最佳努力接入；云端失败自动降级到本地 BroadcastChannel
- **测试**：ESLint（代码风格）、Node 内置 test runner（数据完整性与同步层单测）、Playwright（3 条 E2E 冒烟测试），CI 里全部自动跑
- **部署**：GitHub Actions 自动构建 → GitHub Pages，推 main 分支即部署

## 同步机制与降级策略

### 云端同步
1. 客户端动态加载 `@cloudbase/js-sdk`（约 200KB），避免首屏白屏
2. 匿名登录（CloudBase `anonymousAuthProvider`），不收集任何个人身份
3. 所有读写都按 `_id = roomCode` 精确操作，不遍历全集合
4. 安全规则限制未登录访客访问集合（`read: auth != null`, `write: auth != null`）
5. 房间文档写入 `expireAt = now + 90 天`，照片单独写 `photoExpireAt = now + 72 小时`

### 本地降级
云端连接失败或超时时，自动切换到 `LocalSync` 模式：
- 用 `BroadcastChannel` 在同源多标签页间实时广播
- `storage` 事件兜底兼容不支持 BroadcastChannel 的浏览器
- 数据存入 `localStorage`，按 `bama_room_<roomCode>` 键隔离
- 云端恢复后，以 `updatedAt` 较新的一方为准合并

### 轮询策略
- 优先使用 CloudBase 实时监听（`watch()`）推送变更，监听建立后轮询降为 15 秒兜底
- 实时监听不可用时退回 2 秒轮询；页面隐藏时暂停
- 失败退避：2s → 4s → 8s → 16s → 32s 上限
- 回到前台立刻补一次并恢复轮询间隔
- 云端写入做 400ms 节流：连续勾选步骤只提交最后一次完整快照

### 版本号与冲突处理
- 每次写入让 `rev` 自增，比较新旧时优先比 `rev`，`rev` 相同才比 `updatedAt`
- 「重来一次」写入持久化 `resetAt`，比本地时间窗更可靠

## 隐私与数据保留策略

### 数据隔离
- 每个房间由 10 位 Base32 随机码（去掉 0/O/1/I 易混淆字符）标识
- 房间号作为唯一访问密钥，出现在分享链接、localStorage、云端文档 `_id`
- CloudBase 安全规则：`{"read": "auth != null", "write": "auth != null"}`，未登录访客无法读取集合
- 客户端所有操作都是按 `_id` 精确查询，不枚举全集合

### 数据保留
| 数据类型 | 保留时长 | 清理方式 |
|----------|----------|----------|
| 进度（doneIds、当前步骤） | 90 天 | 云端 cleanup 云函数每日 3 点扫描 `expireAt` |
| 照片 | 72 小时 | 云端 cleanup 云函数扫描 `photoExpireAt` |
| localStorage | 同保留期 | 无自动清理（浏览器机制） |

### 第三方 AI
- 仅在子女主动点击「让 AI 帮我看看」时，照片经 `aiHint` 云函数转发给智谱 AI 做单次识别
- API Key 只存在云函数环境变量，不进前端、不进仓库
- 服务端不留存照片副本；未配置 key 时前端自动降级为「没连上」提示

### 安全边界与改进计划
- **当前**：匿名登录用户知道房间号即可读写对应文档；全集合读已被安全规则阻止
- **已知局限**：同一匿名身份可对已知房间号执行写入；照片以 base64 dataURL 形式存入数据库
- **改进路线**：
  1. 访问 token 机制：分享链接附带独立 token，安全规则校验 `doc.accessKey == query.accessKey`
  2. 云函数中转：客户端不直连数据库，所有读写走云函数并校验 token
  3. 照片分离存储：照片存云存储，返回临时签名 URL，数据库只存元数据

## 本地运行

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # 输出到 dist/
npm run preview    # 本地预览生产构建
npm run lint       # ESLint 检查
npm run test:unit  # Node 内置 test runner：数据完整性与同步层单测（6 条）
```

开发模式默认走本地同步（BroadcastChannel），不连 CloudBase。要测云端同步，确保 `src/sync.js` 里的 `CLOUDBASE_ENV` 是你自己的 CloudBase 环境 ID，并且该环境已：
1. 开通文档数据库，创建 `progress` 集合
2. 开启匿名登录（Auth → 登录方式 → 匿名登录开启）
3. 设置集合安全规则为 `{"read": "auth != null", "write": "auth != null"}`
4. 在 CloudBase Web 域名白名单里加上你的开发域名

## 部署

本项目通过 GitHub Actions 自动部署到 GitHub Pages：

1. Fork 本仓库，把 `ljx-001-00` 换成你自己的 GitHub 用户名
2. 进入仓库 Settings → Pages，Source 选 GitHub Actions
3. 推送 main 分支即触发 CI → 构建 → 部署
4. 线上地址：`https://<username>.github.io/bama-helper/`（因为 `vite.config.js` 里 `base: './'`，子路径部署也能工作）

CI 流程（`.github/workflows/ci.yml`）：
```
push main → npm ci → npm run lint → npm run build → npm run test:unit → npm run test:e2e → 发布 dist/ 到 gh-pages 分支
```

### 云函数

| 函数 | 作用 | 触发方式 |
|------|------|----------|
| `cleanup` | 清理 `expireAt` 已过期或 90 天未更新的房间 | 定时触发器（每日 3:00） |
| `aiHint` | 子女端「让 AI 看看」：调用智谱 GLM-4V-Flash 识别照片 | 前端 `callFunction` |

部署 `aiHint`：

1. 到智谱开放平台申请 API Key
2. 云开发控制台 → 云函数 → `aiHint` → 函数配置 → 环境变量，添加 `ZHIPU_API_KEY`
3. 部署：`tcb fn deploy aiHint --env <你的环境 ID> --force`
4. **把函数超时时间调到 20 秒**（默认 3 秒，视觉模型通常需要 5-15 秒，不调会超时失败）
5. 未部署或未配 key 时，前端按钮仍在，点击后提示「AI 暂时没连上」，不影响拍照核对与同步

## 内容复核方法

每个办事流程包含 5-6 个步骤，每个步骤有：
- `detail`：正式操作说明（含"请以当地实际为准"的免责声明）
- `script`：语音口语版（照顾老人语速和表达习惯）
- `image`：SVG 示意图（标注"示意图"字样，非真实截图）

内容复核清单见 `docs/content-review-checklist.md`，复核方法：
1. 选定一个城市，用当地官方渠道（政务 App / 社保局官网 / 社区公告）验证每个流程的实际操作路径
2. 对比 `flows.json` 里的步骤与官方渠道，标记差异
3. 差异超过 30% 的流程标注 `region` 差异提示
4. 所有流程保留 `meta.disclaimer` 通用声明和流程级 `region` 字段

## 已知局限

- **CloudBase 依赖**：云端同步需要 CloudBase 服务可用；虽然有本地降级，但跨设备同步体验会中断
- **地区差异**：10 个流程覆盖全国通用场景，但高龄津贴、居民医保缴费、公交卡年审等在不同省市可能有差异（已在 `region` 字段标注）
- **照片存储**：当前照片以 base64 dataURL 存入数据库，单文档约 30-50KB；改进计划是分离到云存储
- **语音朗读**：依赖浏览器内置 Web Speech API，各浏览器支持程度略有差异；离线环境仍可查看文字
- **实时监听依赖环境**：优先用 CloudBase `watch()` 推送；若该环境未开启实时推送，会自动退回轮询兜底，功能不受影响但延迟略高
- **跨设备时间戳**：新旧判断优先用 `rev`，仅当 `rev` 相同时才比较客户端 `updatedAt`；极端情况下（两台设备同时离线修改）仍以最后写入者为准
- **无登录体系**：不收集用户身份，纯匿名；改进计划是加可选的手机号绑定和权限管理

## 许可证

MIT License
