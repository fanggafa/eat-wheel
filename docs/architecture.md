# 架构与数据流

> 说明「代码怎么组织、数据从哪来到哪去、每个模块负责什么」。
> 代码规范见 [conventions](conventions.md)，部署见 [deployment](deployment.md)。

## 一、整体形态

```
┌─────────────────────────────────────────────┐
│  浏览器（手机为主，375–430px）                │
│                                             │
│  Vue 3 SPA（hash 路由，12 条）                  │
│    ↓ 读写                                    │
│  Pinia store（4 个，内存缓存）                │
│    ↓ 读写                                    │
│  IndexedDB「what-to-eat-db」（唯一的持久层）     │
│                                             │
│  Service Worker（离线缓存，用户确认后更新）    │
└─────────────────────────────────────────────┘
        ↑ 无后端、无网络请求、无账号
```

**没有后端。** 静态文件 + 浏览器本地存储就是全部。这也意味着：

| 事实 | 后果 |
|---|---|
| 数据在 IndexedDB | 换设备 / 清缓存即丢失，是**预期行为**，不是 bug |
| 无网络请求 | 断网可用，推荐逻辑全是本地计算 |
| 无账号 | 不需要登录、不需要同步、没有隐私风险 |

## 二、启动流程

`src/main.ts` 只有 18 行，顺序很重要：

```ts
async function bootstrap(): Promise<void> {
  initInstall()      // ① 先注册 beforeinstallprompt 监听
  await initDB()     // ② 打开 DB 并灌入/刷新预设菜品
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  app.mount('#app')  // ③ DB 就绪后才挂载
}
bootstrap()
```

**为什么 ① 在 ② 之前**：`beforeinstallprompt` 事件可能在应用挂载前就触发，
晚注册会彻底漏掉，导致「安装到桌面」按钮永远不出现（Chrome 只发一次）。

**为什么 ② 在挂载之前**：页面 `onMounted` 里直接 `await dishStore.load()`，
如果 DB 还没打开会读到空结果，转盘显示「0 道候选」然后跳回来，闪一下很难看。

## 三、路由表

hash 模式（`createWebHashHistory`），共 **12 条 + 1 条兜底**：

| 路径 | 组件 | `meta.nav` | 说明 |
|---|---|---|---|
| `/` | `WheelPage` | ✅ | 转盘 |
| `/ingredients` | `IngredientsPage` | ✅ | 食材选做法 |
| `/recipes` | `RecipesPage` | ✅ | 菜谱列表 |
| `/recipes/new` | `RecipeEditPage` | — | 新建（支持 `?name=xxx` 预填） |
| `/recipes/:id/edit` | `RecipeEditPage` | — | 编辑 |
| `/recipes/:id` | `RecipeDetailPage` | — | 详情 |
| `/logs` | `LogsPage` | ✅ | 记录 |
| `/logs/add` | `LogAddPage` | — | 独立新增页 |
| `/logs/:id/edit` | `LogAddPage` | — | 独立编辑页 |
| `/my` | `MyPage` | ✅ | 我的 |
| `/pool` | `PoolPage` | — | 候选池（`?add=1` 自动开表单） |
| `/settings` | `SettingsPage` | — | 设置（安装、数据、关于） |
| `/:pathMatch(.*)*` | → `/` | — | 兜底重定向 |

`meta.nav === true` 的 5 条显示底部导航（对应 5 个 Tab）。
`meta.fallback` 给子页指定「直接打开时返回哪」，目前 `/pool` 和 `/settings` 用到（都回 `/my`）。

**为什么用 hash 模式**：GitHub Pages / 任意静态托管都不支持服务端 rewrite，
history 模式刷新子路由必然 404。hash 模式配合 `base: './'`，部署到任何子路径都不用改配置。

**`router-view` 的 key 是 `route.path` 而不是 `fullPath`** —— 原因见
[conventions §3.1](conventions.md#31-router-view-的-key-用-path不用-fullpath)。

## 四、数据层

### 4.1 DB schema（`what-to-eat-db`，version 2）

| 表 | keyPath | 索引 | 用途 |
|---|---|---|---|
| `dishes` | `id` | — | 全部菜品（预设 + 自建），做法、收藏都是它自己的字段 |
| `mealLogs` | `id` | `by-dateKey`、`by-loggedAt` | 饮食记录 |

**一道菜只有一行。** v1 时期 `dishes` 与 `recipes` 是两张表，靠 `dishName` 同名隐式关联，
同一道菜存在两份记录、两个 id：

- 改菜名 → 关联立刻断开，候选池的菜在菜谱页搜不到
- 口味、餐段各写一遍 → 实测 9 处口味、3 处餐段对不上
- 内置 224 道菜只写了 `dishes`，`recipes` 里没有 → 「候选池的菜没有菜谱」
- 食材页推荐来自第三份数据（`knowledge.ts` 的 `RAW`，307 条）→ 推荐的做法不在池里

这些都不是显示 bug，是数据模型把一件事拆成了三份。v2 合并成一张表：

```
Dish { id, name, steps, videoUrl, mealTimes, flavorTags,
       ingredientTags, categoryTags, isPreset, isEnabled, isFavorite, createdAt }
```

于是「关联」这个概念不存在了 —— 转盘转出的 `dish.id` 直接就是详情页的路由参数，
收藏就是这一行的 `isFavorite`，候选池 / 菜谱 / 食材 / 我的 / 设置读到的是同一行。

v1 → v2 升级时 `recipes` 表被 `deleteObjectStore` 丢弃，旧的同名字段直接消失，
不做迁移 —— 那份数据本来就是 `dishes` 的副本，且大多是空步骤的壳。

`src/db/index.ts` 用 `idb` 的 `openDB` 封装，导出的函数都是裸 CRUD：
`getAllDishes` / `putDish` / `deleteDish`、`getAllLogs` / `getLogsByDate` / `putLog` / `deleteLog` / `clearLogs`。

### 4.2 唯一数据源：`catalog.ts`

518 道菜全部在 `src/db/catalog.ts` 里，一行一道；详细做法（用量 / 小标题步骤 / 小贴士）单独在 `src/db/details.ts`，按菜名挂接、懒加载：

```ts
const ROWS: Row[] = [
  // 名, 餐段, 口味, 食材, 分类, 做法
  ['番茄炒蛋', 'b/l/d', '鲜/酸甜', '番茄/鸡蛋', '家常菜/快手菜', '鸡蛋炒散盛出，番茄炒出汁后回锅翻炒'],
]
```

`seed.ts` 不再维护自己的菜名清单，只负责把 catalog 转成 `Dish` 并分配稳定 id
（`preset-001`…）。`knowledge.ts` 只剩食材的三级分类表。

`check:data` 会断言这件事：`seed.ts` 里若再次出现 `SEED_TUPLES` 就报错，
防止数据重新分叉成两份。

### 4.2.1 详细做法：`details.ts` 为什么要单独一个文件

`DETAILS` 按菜名挂接三段内容（`prep` 食材用量 / `steps` 带小标题的步骤 / `tips` 小贴士），
当前覆盖**全部 518 道**，catalog 的简版做法只作兜底。

拆开的原因只有一条：**首屏体积**。这段数据约 633 KB（518 道 × 约 250 字正文，共 3103 步），
拼进 `catalog.ts` 会让首屏 JS 从 364 KB 涨到近 1 MB，直接撞破 `check:dist` 的 400 KB 门禁。

做法是 `db/index.ts` 在灌种子时**动态 import**：

```ts
const { DETAILS } = await import('./details')
const presets = buildPresetDishes(DETAILS)
```

Rollup 把它切成独立 chunk，只在播种那一次加载。Service Worker 照常预缓存，
离线依旧可用 —— 代价是首屏那次 seeding 多一个本地 chunk 的读取。

键是菜名，写错就静悄悄退回简版（界面上看不出任何异常），所以 `check:data`
断言每个键都能在 `ROWS` 里找到。

### 4.3 预设菜品种子：带版本号的幂等刷新

`SEED_VERSION`（当前 **8**）+ localStorage key `what-to-eat-seed-version`。

三条必须保住的语义：

1. **用户的启停与收藏不能被刷掉** —— 写入时用旧记录的 `isEnabled` / `isFavorite` 覆盖种子默认值。
2. **自建菜品绝不能被删** —— 删除只在 `isPreset === true` 范围内进行。
3. **用户改过的做法不被空值覆盖** —— `steps` / `prep` / `tips` 都写成
   `dish.x || old?.x || ''`：新种子没这段内容时保留用户填的，而不是清空。

### 4.4 数据规模（写文档 / 改数据时必须同步）

| 数据 | 数量 | 来源 |
|---|---|---|
| 菜品 | **518**（含全部预设菜） | `src/db/catalog.ts` 的 `ROWS` |
| 详细做法 | **518**（全部菜品） | `src/db/details.ts` 的 `DETAILS` |
| 食材 | **139**（6 大类 / 20 小分类） | `src/db/knowledge.ts` 的 `INGREDIENT_GROUPS` |

`ROWS` 用紧凑元组存：`[菜名, 餐段码(b/l/d), 口味, 食材, 分类, 做法]`，多值用 `/` 分隔，
启动时由 `buildPresetDishes()` 展开成 `Dish`。每道菜自带做法，所以不存在
「菜品数」和「做法数」两个数字 —— 它们天然相等。

## 五、状态层：3 个 Pinia store

`src/stores/index.ts` 全部用 setup 语法（`defineStore('x', () => {...})`）。

| store | 持有 | 关键方法 |
|---|---|---|
| `useDishStore` | `dishes`、`loaded`、`enabledDishes`、`favorites` | `load(force)`、`filter(params)`、`create`、`save`、`toggle`、`toggleFavorite`、`byId`、`byName`、`remove` |
| `useLogStore` | `todayLogs`、`allLogs`、`today` | `loadToday`、`loadAll`、`add`、`update`、`remove` |
| `useUiStore` | `toast` | `showToast(msg, duration)` |

`favorites` 是 `dishes.filter(d => d.isFavorite)`，收藏状态只有这一处 ——
候选池、菜谱、食材、我的页计数、设置页统计读的都是它，不会各算一套。

### 5.1 `filter()` 是唯一的筛选实现

```ts
function filter(params: Partial<DishFilterParams>): Dish[] {
  return enabledDishes.value.filter((dish) => {
    if (mealTime && !dish.mealTimes.includes(mealTime)) return false
    if (flavors.length && !flavors.some((f) => dish.flavorTags.includes(f))) return false
    if (ingredients.length && !ingredients.some((i) => dish.ingredientTags.includes(i))) return false
    if (categories.length && !categories.some((c) => dish.categoryTags.includes(c))) return false
    return true
  })
}
```

**「同维取或、跨维取与」**：每一维内部用 `.some()`（有一个命中就算），
维与维之间用 `return false`（必须全部满足）。

> **不要在页面里再写一份筛选逻辑。** 转盘页和候选池页都用这个方法，
> 两处各写一份必然出现「转盘筛出来的和候选池显示的不一致」这种幽灵 bug。

### 5.2 store 是内存缓存，DB 是真相

`load()` 用 `loaded` 标记避免重复读表；所有写操作都是
**先写 DB → 再 `load(true)` 强制重读**。不维护「本地数组 + DB」两份状态，
避免写了一半的不一致。数据量只有几十到几百条，重读的成本可以忽略。

## 六、页面层：10 个页面 + 5 个组件

```
src/pages/
├── WheelPage.vue          656 行  转盘（结果卡是停稳后弹出的浮层）
├── IngredientsPage.vue    728 行  食材选做法
├── RecipesPage.vue        441 行  菜谱列表
├── RecipeDetailPage.vue   252 行  菜谱详情
├── RecipeEditPage.vue     211 行  菜谱新建/编辑（同一组件）
├── LogsPage.vue           618 行  记录（今日概览 + 时间线 + 历史）
├── LogAddPage.vue         125 行  独立记一笔（新建/编辑共用）
├── MyPage.vue             202 行  我的
├── PoolPage.vue           823 行  候选池管理
└── SettingsPage.vue       232 行  设置（安装 / 数据 / 清空记录）

src/components/
├── WheelCanvas.vue        232 行  Canvas 2D 转盘（纯绘制 + 动画）
├── FilterDrawer.vue       234 行  三维筛选抽屉
├── ConfirmDialog.vue      141 行  自绘二次确认弹层（替代 window.confirm）
├── TopBar.vue              88 行  返回 + 标题 + 右侧插槽
└── BottomNav.vue           79 行  5 项底部导航
```

`ConfirmDialog` 存在的原因值得单独记一笔：它要替代的不是「丑一点的 confirm」，
而是**一个在 PWA standalone 模式下不工作的 confirm**。iOS 添加到主屏、Android TWA
启动时系统会静默拦掉 `window.confirm` 并返回 `false`，于是删除按钮点了没反应 ——
用户看到的是「删除按钮是没用的」，而代码逻辑本身完全正确。
所以这不只是样式统一，是功能可用性问题。

**新建 / 编辑共用组件、集中在同一文件里** 是刻意的：
`RecipeEditPage` 靠 `route.params.id` 判断模式，`LogAddPage` 同理。
两份几乎一样的表单分开维护，一定会漂移。

### 6.1 转盘的三段式数据流

```
dishStore.filter(filters)   →  candidates（全部已启用候选）
        ↓ pickRandom
    chosen（真正被抽中的那一道）
        ↓ shuffle(其余).slice(0, 11)
    11 道陪衬
        ↓ shuffle([chosen, ...rest])
    wheelDishes（12 格，顺序打乱，chosen 位置随机）
        ↓ wheelRef.spin(index)
    Canvas 转到 index 对应扇区
```

**关键点**：12 格只是「展示」。
抽取永远在**全部候选**上等概率进行，不是「从 12 格里选」——
这是规格的硬要求（DESIGN.md §5），也是这个转盘和市面上固定 12 格的转盘的根本区别。

### 6.2 `WheelCanvas` 的绘制要点

| 项 | 实现 |
|---|---|
| 半径 | `size * 0.43`，起始角 `-π/2`（12 点方向） |
| 停位 | `targetRotation = -(index + 0.5) * angle` |
| 缓动 | `easeOutCubic`，5–7 圈，`2800 + random() * 500` ms |
| 扇区色 | 6 色马卡龙循环，相邻刻意不同族 |
| 分割线 | 白色 1.5px 描边 |
| 文字 | 15/13/11px，`radius - 14` 处右对齐 |
| 左半边文字倒立 | `cos(mid) < 0` 时 `rotate(π)` + 左对齐（仅静止态） |
| DPR | 上限 3，避免高分屏撑爆 canvas |
| 中心 | 白底 GO + 树莓描边 + 深墨字，半径 `radius * 0.2` |

旋转结束的顺序是 `rotation = finalRotation` → `spinning = false` → `draw()` → `emit(...)`，
**先落值再重绘再通知**，否则会闪一帧到错误角度。

### 6.3 推荐（食材页）的数据流

```
用户勾选食材（最多若干）
        ↓
recommendByIngredients(selected)   ← src/utils/ai.ts
        ↓
CATALOG（src/db/catalog.ts，518 道）
        ↓ 按「命中食材数」降序，同分按菜名 localeCompare('zh')，取前 8
        ↓ 再按口味 / 分类过滤（与菜谱页同一组 FLAVOR_TAGS / CATEGORY_TAGS）
SuggestedRecipe[]
```

**`src/utils/ai.ts` 的名字是历史遗留**，里面**没有任何 AI**：
只是给本地 catalog 套了层命名。看到这个文件名不要以为项目接了模型 ——
规格明确禁止联网 AI 与 API Key。

### 6.4 记录页的「行内编辑」

`LogsPage` 的时间线里每条记录可以就地改成别的餐段 / 删除，
每个餐段底部有输入框可以直接新增 —— **全程不跳页**。
这是 DESIGN.md §5 的明确要求（早期版本跳页体验太差）。

`/logs/add` 和 `/logs/:id/edit` 两条独立路由仍然保留，
用于「我的」页的快捷入口和直接打开链接的场景。

## 七、样式层

只有两个地方定义样式：

| 位置 | 内容 |
|---|---|
| `src/style.css`（383 行） | `:root` 设计变量、reset、共享类（`.card` `.btn` `.tag` `.chip` `.page` `.empty` 等） |
| 各组件 `<style scoped>` | 组件私有布局 |

没有 CSS 框架，没有预处理器，没有 CSS-in-JS。
**共享类只能有一个定义处**（`style.css`），页面里不要复制粘贴一份改改
—— 曾经出现过三个页面各有一份 `.tag` 定义，改配色时漏掉两个。

配色与可访问性约定见 [conventions §2](conventions.md#二配色与可访问性本项目的核心约定)。

## 八、PWA 层

`vite-plugin-pwa` + Workbox，配置在 `vite.config.ts`。

| 项 | 值 | 理由 |
|---|---|---|
| `registerType` | `prompt` | **不静默更新**，规格要求由用户点刷新 |
| `skipWaiting` / `clientsClaim` | 均 `false` | 同上，配合 prompt 模式 |
| `navigateFallback` | `index.html` | SPA 兜底 |
| `globPatterns` | `js css html svg png ico woff2` | 预缓存 34 个条目，约 314 KiB |
| 运行时缓存 | `request.destination === 'image'` → `StaleWhileRevalidate`（80 条 / 30 天） | 图片走运行时，不进预缓存 |
| `devOptions.enabled` | `false` | 开发模式不注册 SW |

`App.vue` 用 `useRegisterSW()` 拿到 `needRefresh`，顶部弹「发现新版本 → 立即刷新 / 稍后」。

**这三个值互相咬合，改一个必须检查另两个**：`registerType: 'prompt'` 配
`skipWaiting: true` 会导致「提示还没弹出来，页面已经自己换了」。
细节见 [deployment](deployment.md)。

## 九、类型层

`src/types/index.ts`（68 行）是唯一的类型来源：

```ts
type MealTime = 'breakfast' | 'lunch' | 'dinner' | 'snack'

interface Dish      { id, name, mealTimes, flavorTags, ingredientTags, categoryTags, isPreset, isEnabled, createdAt }
interface Recipe    { id, dishName, videoUrl, steps, ingredients, flavorTags, mealTimes, createdAt }
interface MealLog   { id, dishName, mealTime, imageBlob: null, source: 'wheel' | 'manual', loggedAt, dateKey }
interface WheelFilters { mealTime, flavors, ingredients, categories }
```

`imageBlob` 恒为 `null` —— 这是**刻意保留的字段**，与规格「不允许图片上传」呼应：
类型上留了位置，实现上永远不填，任何人想加图片功能时都会先看到它并读到这条注释。

三个标签常量 `FLAVOR_TAGS` / `INGREDIENT_TAGS` / `CATEGORY_TAGS` 用 `as const`，
UI 里的可选按钮从这个数组渲染，**不要另写一份字符串数组**。

## 十、目录速查

```
what-to-eat/
├── .github/                    CI、PR 模板、Issue 模板
├── docs/                       本目录：约定 / 架构 / 部署 / 版本 / 菜品
├── public/icons/               PWA 图标（192 / 512 / maskable）+ favicon.svg
├── scripts/
│   ├── generate-icons.py       马卡龙图标生成（Pillow，4× 超采样）
│   ├── check-palette.mjs       20 对颜色的 WCAG AA 断言
│   ├── check-data.mjs          菜品 / 做法 / 食材数据校验
│   ├── check-dist.mjs          构建产物校验（可安装 / 可离线 / 可子路径部署）
│   ├── check-version.mjs       版本号与 tag 一致性校验
│   ├── check-pr.mjs            PR 模板类型项与分支前缀一致性校验
│   ├── pr-url.mjs              生成预填标题的 compare 链接 + 改动说明
│   ├── shots.mjs               截图脚本（人工核对视觉用，输出到 shots/）
│   └── e2e-check.mjs           Playwright 冒烟验收（56 项）
├── src/
│   ├── components/             5 个共享组件
│   ├── composables/useInstall.ts   安装状态（单例，模块级 ref）
│   ├── db/                     index.ts / seed.ts / knowledge.ts
│   ├── pages/                  10 个页面
│   ├── router/index.ts         12 条路由 + 兜底
│   ├── stores/index.ts         4 个 Pinia store
│   ├── types/index.ts          类型与标签常量
│   ├── utils/                  common.ts（工具）/ wheel.ts（转盘角度数学）/ ai.ts（本地推荐的皮）
│   ├── App.vue                 布局、更新提示、Toast、安装提示
│   ├── main.ts                 启动
│   └── style.css               设计变量 + 共享类
├── index.html
├── vite.config.ts              Vite + PWA
├── tsconfig.json
└── package.json
```
