# 今天吃什么（What to eat）

转盘随机选餐 + 饮食记录 + 菜谱收藏的 H5 / PWA 小工具：想不出吃什么就转一下，吃完了顺手记一笔。

- 技术栈：Vue 3 + Vite + Vue Router（hash）+ Pinia + IndexedDB（`idb`）+ TypeScript
- 形态：SPA，移动端优先（375–430px），**无后端、无登录、无 API Key**，可部署到任意静态托管
- 数据：**542 道内置菜品**（每道自带做法、自带图标）；**139 种食材**（6 个大类 / 20 个小分类）；全部存在浏览器本地
- 线上演示：本地运行（见下方「快速开始」）

> **装到手机桌面**：iPhone 用 **Safari** 打开后「分享 → 添加到主屏幕」；Android 用 **Chrome** 的「安装应用」。
> 装完是全屏应用、可离线使用核心页面。安装入口在「我的 → 安装到桌面」，导航页顶部也有提示条。

> **只在本机存数据**：所有记录、菜谱、菜品都存在浏览器的 IndexedDB 里，不上传、不同步、不联网推荐。
> 换设备或清缓存即丢失，属预期行为。

---

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:5180
```

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发服务器（Vite 默认端口，本机用 5180） |
| `npm run build` | 类型检查 + 生产构建到 `dist/`（含 Service Worker） |
| `npm run preview` | 预览构建产物（离线 / PWA 相关行为在这里验证） |
| `npm run check:palette` | 断言马卡龙配色的 WCAG AA 对比度（20 对颜色） |
| `npm run check:data` | 校验菜品 / 食材数据（542 道菜、139 种食材） |
| `npm run check:dist` | 校验构建产物能否安装、离线、子路径部署 |
| `npm run check:version` | 版本号与 tag 一致性（防版本号漏升） |
| `npm run check:pr` | PR 模板类型项与分支前缀一一对应（防两套分类走偏） |
| `npm run e2e` | Playwright 冒烟验收（56 项检查，需开发服务器已启动） |
| `npm run shots` | 出截图到 `shots/` 供人工核对（不做断言） |
| `npm run pr-url` | 生成预填标题的 compare 链接 + 可复制的改动说明 |
| `npm run verify` | build + palette + data + dist + version + pr + e2e 串起来跑一遍 |

环境要求：Node.js ≥ 18（推荐 20+）。

> 开发模式下不注册 Service Worker；**离线、安装、版本更新提示**需要 `npm run build && npm run preview` 后在浏览器里验证。

> `npm run e2e` 需要能解析到 `playwright`。本机没在本项目里装它，用环境变量指向已有副本：
> ```powershell
> $env:PLAYWRIGHT_MODULE='C:\...\ops-interview-h5\node_modules\playwright'
> npm run e2e
> ```

---

## 功能一览

| 页面 | 说明 |
|---|---|
| `/` 转盘 | 从**全部候选**等概率抽一道，转盘 12 格（结果 + 随机 11 道陪衬）；结果卡按菜品真实餐段给出「就吃这个 / 再转一次 / 看做法」 |
| `/ingredients` 食材 | **三级选择**：顶部 6 个大类 → 左栏小分类 → 右侧该小类的食材；实时搜、3 个快捷场景；按命中食材数从多到少给推荐做法，可按**口味 / 分类**筛（与菜谱页同一组标签）；整卡可点进详情，收藏即给候选池那条记录置 `isFavorite` |
| `/recipes` 菜谱 | 独立 Tab：搜索（菜名 / 食材）、口味 / 分类筛选（常用的 5 + 4 项默认露出，其余收进「更多」）、右上角「只看收藏」开关；**每张卡片自带图标与 ★ 收藏按钮**；卡片可点进详情 |
| `/recipes/:id` | 菜谱详情：**食材准备**（含用量）、**制作步骤**（带小标题）、**小贴士**、口味 / 餐段标签；右上角可编辑 / 删除 |
| `/recipes/:id/edit` | 编辑菜谱的做法；菜品只来自内置数据，不提供新建 |
| `/logs` 记录 | 今日概览（进度环、今日菜名、四餐配色与点亮、不统计热量）、早 / 午 / 晚 / 加餐时间线；**行内新增与编辑，不跳页**；历史**按月折叠、默认只展开最近一个月**（月 → 日两层），支持今天 / 昨天 / 近 7 天 + 日期选择 |
| `/logs/add`、`/logs/:id/edit` | 独立的新增 / 编辑记录页 |
| `/pool` 候选池 | 全部 / 已启用 / 自建筛选；**按食材大类分组 + 顶部跳转条**，菜再多也不用滑半天；预设菜品只能停用不能删 |
| `/my` 我的 | 问候语、3 个统计卡、**设置**入口（唯一入口，提示「安装 · 候选池 · 数据」）；底部声明数据只存本地 |
| `/settings` 设置 | 安装到桌面（**折叠的三端指引** + 可选一键安装）、候选池管理（全站唯一入口）；本地数据概览、清空饮食记录；版本号 |

共 12 条路由（含 4 条新建 / 编辑页与 1 条设置页）。底部导航 5 项：转盘 / 食材 / 菜谱 / 记录 / 我的。

**详细需求与验收标准**：[DESIGN.md](DESIGN.md)（原始规格说明书）

---

## 文档索引

文档按职责拆分，**不要把内容全塞进 README**：

| 文档 | 职责 |
|---|---|
| [DESIGN.md](DESIGN.md) | 规格说明书：需求、数据、功能、组件与 PWA、视觉规范、验收清单 |
| [docs/architecture.md](docs/architecture.md) | 架构与数据流：启动顺序、路由表、DB schema、store、转盘绘制、PWA 层 |
| [docs/conventions.md](docs/conventions.md) | 编码约定：代码风格、配色与可访问性、路由 query 处理、测试、提交、已知的坑 |
| [docs/deployment.md](docs/deployment.md) | 部署与 PWA：产物结构、部署目标、Service Worker 更新、离线、图标生成 |
| [docs/versioning.md](docs/versioning.md) | 版本与发布：版本位规则、何时升版本、DB schema 迁移、`SEED_VERSION` |
| [docs/dish-authoring.md](docs/dish-authoring.md) | 菜品与做法数据：怎么加菜、怎么加做法、标签规则、计数维护 |
| 本 README | 快速开始、功能一览、目录结构、关键约定、常见问题 |

**改动前的必读顺序**：要改交互 → [DESIGN.md](DESIGN.md) 第 5 章 +
[conventions §3](docs/conventions.md)（路由 query 的坑）；
要改数据 → 第 4 章 + [dish-authoring](docs/dish-authoring.md)；
要改组件 / PWA → 第 6、7 章 + [deployment](docs/deployment.md)；
要改样式 → 第 8 章 + [conventions §2](docs/conventions.md)（马卡龙配色的三条铁律）；
提交前对照第 9 章验收清单，并跑 `npm run verify`。

---

## 目录结构

```
what-to-eat/
├── .github/
│   ├── workflows/ci.yml        # push/PR：配色 + 数据 + 产物 + 版本 + 模板 + 构建七步断言
│   ├── workflows/deploy-pages.yml  # push main：自动部署 GitHub Pages
│   ├── pull_request_template.md
│   └── ISSUE_TEMPLATE/         # bug_report.md / dish_data.md
├── docs/                       # 详细文档（见上方「文档索引」）
├── public/icons/               # PWA 图标（192 / 512 / maskable）与 favicon
├── scripts/
│   ├── generate-icons.py       # 用 Pillow 生成马卡龙图标（4× 超采样）
│   ├── check-palette.mjs       # 20 对颜色的 WCAG AA 断言
│   ├── check-data.mjs          # 菜品 / 做法 / 食材数据校验
│   ├── check-dist.mjs          # 构建产物校验（可安装 / 可离线 / 子路径部署）
│   ├── check-version.mjs       # 版本号与 tag 一致性校验
│   ├── shots.mjs               # 截图脚本（只出图供人工核对，不做断言）
│   └── e2e-check.mjs           # Playwright 冒烟验收脚本（56 项检查）
├── src/
│   ├── components/             # WheelCanvas / FilterDrawer / TopBar / BottomNav / InstallPrompt
│   ├── composables/useInstall.ts  # beforeinstallprompt、iOS 检测、安装状态
│   ├── db/
│   │   ├── index.ts            # IndexedDB 封装（dishes / mealLogs）
│   │   ├── catalog.ts          # 542 道菜品（唯一数据源：做法就是菜品字段）
│   │   ├── details.ts          # 518 道详细做法（用量 / 小标题步骤 / 小贴士，懒加载）
│   │   ├── seed.ts             # 把 catalog 转成 Dish 记录 + SEED_VERSION
│   │   └── knowledge.ts        # 90 种食材分组
│   ├── pages/                  # 转盘 / 食材 / 菜谱 / 记录 / 我的 / 候选池等 8 个页面
│   ├── router/index.ts         # 12 条路由（hash 模式）+ 兜底
│   ├── stores/index.ts         # dish / log / ui 三个 Pinia store
│   ├── types/index.ts          # 类型与标签常量
│   ├── utils/                  # common.ts（工具）/ ai.ts（本地推荐，无 AI）
│   ├── App.vue                 # 布局、更新提示条、Toast、安装提示
│   ├── main.ts                 # 启动：初始化安装监听与数据库
│   └── style.css               # 设计变量与全局样式
├── index.html
├── vite.config.ts              # Vite + vite-plugin-pwa（manifest / Workbox）
├── tsconfig.json
└── package.json
```

---

## 几个关键约定（速查）

| 项 | 约定 |
|---|---|
| **转盘候选** | 永远从**全部已启用候选**里抽，不是固定 12 道；12 格 = 结果 + 随机陪衬 |
| **转盘随机** | 等概率抽取，`easeOutCubic` 缓动、至少 5 圈、精确停在对应扇区 |
| **筛选维度** | 时段 / 口味·食材 / 菜品分类：**同维取或、跨维取与**；改筛选会清空上次结果 |
| **推荐方式** | 纯本地知识库匹配，**不调用任何大模型 / 网络 AI**，离线可用、按命中食材数排序 |
| **餐段** | 按菜品真实 `mealTimes` 决定；默认选当前时段，不支持时给出提示 |
| **记录** | 只记菜名、时间、来源，**不做热量 / 营养 / 健康分析** |
| **数据存储** | IndexedDB（`what-to-eat-db`），无账号、无云同步、无后端 |
| **预设菜品** | 可停用、**不可删除**；版本升级时只刷新预设字段，保留用户的启停状态与改过的做法 |
| **PWA 更新** | 发现新版本时顶部提示「发现新版本」，**由用户点刷新**，不静默更新 |
| **配色** | 马卡龙六色（树莓 / 蜜桃 / 柠檬 / 薄荷 / 海盐 / 香芋），浅糖果底 + 同族深墨字；所有色值走 `:root` 变量，`npm run check:palette` 断言 WCAG AA |
| **素材** | 不使用图片上传 / 相机；图标由菜名哈希稳定映射为 emoji |

**为什么这样定**：DESIGN.md 里有理由与边界说明。

---

## 常见问题

| 问题 | 答案 |
|---|---|
| 数据会丢吗 | 存在**浏览器 IndexedDB**，换设备 / 清缓存即丢失（无后端，属预期） |
| 需要后端吗 | 不需要。纯静态托管即可 |
| 能离线用吗 | 能，构建产物已预缓存核心页面与静态资源，图片走运行时缓存 |
| 怎么装到手机桌面 | iPhone：Safari → 添加到主屏幕；Android：Chrome → 安装应用；也可在「我的 → 安装到桌面」 |
| 开发时怎么看不到安装按钮 | 开发模式不注册 Service Worker，且部分浏览器需 HTTPS / localhost；请用 `npm run preview` 验证 |
| 转盘为什么不是固定 12 道 | 规格要求从全部候选等概率抽取，12 格只是展示 |
| 想加一道菜 | 顶部右上角的「＋ 添加」。首页和候选池页不再各放一个入口 —— 同一件事只留一个按钮 |
| 候选池里预设菜能删吗 | 不能，只能停用 |
| 会不会联网推荐 / 算热量 | 不会。推荐完全本地，且不做任何热量、营养、健康类计算 |

---

## 许可

个人学习项目，仅用于日常选餐与练习。
