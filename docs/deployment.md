# 部署与 PWA

> 说明「产物长什么样、能部署到哪、Service Worker 怎么更新、离线为什么失效」。
> 架构与路由见 [architecture](architecture.md)，提交规范见 [conventions](conventions.md)。

## 一、构建产物

```powershell
npm run build   # = vue-tsc --noEmit && vite build
```

`dist/` 的实际结构（34 个预缓存条目，约 314 KiB）：

```
dist/
├── index.html                     873 B
├── manifest.webmanifest           496 B    PWA 清单
├── sw.js                          3.0 KB   Service Worker
├── workbox-cf7f91f8.js           21.6 KB   Workbox 运行时
├── icons/
│   ├── favicon.svg                821 B
│   ├── icon-192.png              14.8 KB
│   ├── icon-512.png              40.1 KB
│   └── maskable-512.png          33.7 KB
└── assets/
    ├── index-*.js               131.7 KB   vue + router + pinia + 启动逻辑
    ├── index-*.css                7.4 KB   全部共享样式
    ├── WheelPage-*.js            11.1 KB   以下为按路由懒加载的页面 chunk
    ├── IngredientsPage-*.js      19.6 KB
    ├── LogsPage-*.js              7.9 KB
    ├── PoolPage-*.js              7.0 KB
    ├── RecipesPage-*.js           5.3 KB
    ├── RecipeEditPage-*.js        4.6 KB
    ├── RecipeDetailPage-*.js      3.6 KB
    ├── MyPage-*.js                3.1 KB
    ├── LogAddPage-*.js            2.7 KB
    ├── TopBar-*.js                827 B
    └── workbox-window.prod.es5-*.js  5.7 KB
```

**全部路由都是懒加载的**（`component: () => import(...)`），首屏只装载
`index-*.js` + `WheelPage-*.js`。这是移动端首屏体验的关键，不要为了「少几个请求」
改成静态 import —— 那会让首屏多背 60 KB 的菜谱页和候选池页代码。

## 二、能部署到哪

| 目标 | 命令 | 说明 |
|---|---|---|
| 任意静态托管 | `npm run build` → 上传 `dist/` | Netlify / Vercel / Cloudflare Pages / 对象存储均可 |
| GitHub Pages | 见 §2.1 | 已配好 workflow |
| 本地验证 | `npm run preview` | **离线 / 安装 / 更新提示只能在这里验** |

### 2.1 `base: './'` 与 hash 路由（子路径部署的两块基石）

`vite.config.ts`：

```ts
base: './',
// router: createWebHashHistory()
```

| 配置 | 解决什么 |
|---|---|
| `base: './'` | 资源用相对路径引用，部署到 `/<repo>/` 子路径不用改任何配置 |
| hash 路由 | 刷新子路由不会有服务端 404 —— 静态托管没有 rewrite 能力 |

**这两条必须成对存在。** 改成 `base: '/'` 会让子路径部署全线 404；
改成 history 模式则所有 `/#/xxx` 直接刷新就白屏。改动前先想清楚目标托管环境。

### 2.2 GitHub Pages 工作流

`.github/workflows/deploy-pages.yml`：push 到 `main` 后自动构建并发布。

```
push → main
  → npm ci
  → npm run build
  → 产物完整性断言（index.html / sw.js / manifest / 三个图标）
  → touch dist/.nojekyll      防止 Jekyll 吞掉下划线开头的文件
  → actions/configure-pages   读取 Pages 站点配置
  → actions/deploy-pages
```

**前提：仓库必须先手动开启一次 Pages。** Settings → Pages → Source 选 `GitHub Actions`。

> ⚠️ **`enablement: true` 自举并不可靠。** 本仓库实测失败 4 次，报：
>
> ```
> Get Pages site failed. Error: Not Found
> Create Pages site failed. Error: Resource not accessible by integration
> ```
>
> workflow 的 `GITHUB_TOKEN` 即使声明了 `pages: write`，也**没有创建 Pages 站点的权限**
> —— 这一步只能用有 `Administration` 权限的个人凭据在 Settings 里点，
> 或调用 `POST /repos/{owner}/{repo}/pages` 且 PAT 带 Pages 写权限。
> 开启之后，后续 push 就能正常自动部署，不再需要人工介入。

部署地址形如 `https://fanggafa.github.io/what-to-eat/`（子路径 = 仓库名）。

## 三、Service Worker 的更新策略（本项目最容易踩的地方）

### 3.1 三个配置项互相咬合

`vite.config.ts` 里：

```ts
VitePWA({
  registerType: 'prompt',   // ① 由用户确认才更新
  workbox: {
    skipWaiting: false,     // ② 新 SW 不自动接管
    clientsClaim: false,    // ③ 不自动接管已打开的页面
  },
})
```

| 配置 | 改成 true 的后果 |
|---|---|
| `registerType: 'autoUpdate'` | 用户无感知地换版本。**规格明确禁止静默更新** |
| `skipWaiting: true` | 提示条还没弹出来，页面已经换成新版本了 |
| `clientsClaim: true` | 同上，且可能让正在填的表单突然重置 |

**这三个值是一组，改一个必须检查另两个。** 单独看每个都「更先进」，
合起来就是「提示永远来不及弹」。

### 3.2 更新流程

```
用户打开页面（旧版本已缓存）
   ↓ SW 在后台检查 sw.js
   ↓ 有新版 → useRegisterSW() 的 needRefresh 变 true
   ↓ App.vue 顶部弹出「发现新版本 / 立即刷新 / 稍后」
   ↓ 用户点「立即刷新」→ updateServiceWorker(true)
   ↓ skipWaiting + 重新加载页面
```

对应 `App.vue`：

```ts
const { needRefresh, updateServiceWorker } = useRegisterSW()
function refreshApp(): void { updateServiceWorker(true) }
```

「稍后」只是 `updateDismissed = true`，不发任何请求 —— 下次打开再提示。

### 3.3 开发模式下测不到 SW

```ts
devOptions: { enabled: false }
```

**`npm run dev` 里没有 Service Worker，没有可安装性，没有离线，没有更新提示。**
这三样只能在 `npm run build && npm run preview` 下验证。

本机上曾因为不知道这一点，把「开发模式看不到安装按钮」当成 bug 排查了很久。
`README.md` 的常见问题里已写明。

## 四、离线行为

| 资源 | 策略 | 失效场景 |
|---|---|---|
| 全部 JS / CSS / HTML / 图标 | 预缓存（34 条，314 KiB） | 首次访问必须联网；之后离线可开 |
| 运行时图片请求 | `StaleWhileRevalidate`，80 条 / 30 天 | 本项目**不使用任何图片资源**，此规则为兜底 |
| 用户数据 | IndexedDB（不走 SW） | 离线读写完全正常 |

**离线时能做什么**：转盘、筛选、食材推荐、菜谱浏览、记录读写 —— 全都是本地计算。
**离线时不能做什么**：安装到桌面（需要浏览器判断可安装性）、发现新版本（需要请求 `sw.js`）。

`cleanupOutdatedCaches: true` 让旧版本的预缓存自动清理，避免存储无限增长。

## 五、图标生成

```powershell
python scripts/generate-icons.py
```

用 Pillow 画马卡龙转盘图标，4× 超采样抗锯齿，输出 4 个文件到 `public/icons/`：

| 文件 | 尺寸 | 内容比例 | 用途 |
|---|---|---|---|
| `icon-192.png` | 192×192 | 0.40 | Android 主屏 |
| `icon-512.png` | 512×512 | 0.40 | 启动画面 / 商店 |
| `maskable-512.png` | 512×512 | **0.30** | Android 自适应图标（安全区约 80%） |
| `favicon.svg` | 矢量 | — | 浏览器标签页 |

**`maskable-512.png` 的内容比例必须更小（0.30）**：
Android 会把 maskable 图标裁成圆形 / 水滴形，只保证中心 80% 可见。
用 0.40 会导致转盘的指针被裁掉。

配色常量写在脚本顶部（`BERRY` / `PEACH` / `LEMON` / `MINT` / `SKY` / `TARO`），
**与 `style.css` 的 `--candy-*` 一一对应** —— 改配色时两边都要改，这是唯一的重复点。

## 六、本地验证清单

**自动部分**先跑一遍，能挡掉绝大多数「构建成功但装上就是坏的」问题：

```powershell
npm run check:dist   # 19 项：图标齐全、SW 预缓存主资源、base 未被改回 '/'
```

它检查的正是那些 `vite build` 不会报错、但装到手机上就出错的项：
缺 maskable 图标（Android 圆角裁切会把指针切掉）、`sw.js` 没预缓存主 JS（离线白屏）、
资源引用变成绝对路径（子路径部署 404）、`index.html` 丢了 `apple-touch-icon`
（iOS 主屏图标退化成页面截图）。

**手动部分**在 `npm run preview` 下逐项确认（自动断言覆盖不到真实安装与离线行为）：

- [ ] 首次加载正常，5 个 Tab 都能切
- [ ] 转盘能转，结果正确停在抽取的那道菜
- [ ] 应用可以安装（Chrome 地址栏出现安装图标，或 DevTools → Application → Manifest 无报错）
- [ ] 装完之后是全屏（无地址栏）、图标正确、启动画面底色是 `#fff9f5`
- [ ] 断网后刷新，核心页面仍能打开
- [ ] 改一次代码重新 build，旧页面能弹出「发现新版本」
- [ ] DevTools → Application → Cache Storage 里能看到预缓存条目

> 清缓存 / 换设备后数据全丢是**预期行为**（无后端），不要当 bug 报。

## 七、常见部署故障

| 现象 | 原因 | 处理 |
|---|---|---|
| 子路径部署后白屏、资源 404 | `base` 被改成 `'/'` | 恢复 `base: './'` |
| 刷新子路由 404（Netlify/Vercel） | 用了 history 路由 | 本项目是 hash 路由，不该出现；检查是否误改 `createWebHashHistory` |
| 装了但没离线 | `npm run dev` 下测的 | 用 `build` + `preview` 验证 |
| 一直提示有新版本 | 每次 build 的 hash 都变 | 正常。用户点刷新即消失 |
| 更新提示一直不出现 | `skipWaiting` 被改成了 `true` | 提示来不及弹页面就换了，改回 `false` |
| iOS 主屏图标是页面截图 | 缺 `apple-touch-icon` | `index.html` 里已有 `./icons/icon-192.png`，检查是否被删 |
| GitHub Pages 上文件 404（带下划线） | Jekyll 处理干扰 | workflow 里已 `touch dist/.nojekyll` |
| Pages 构建报 `Get Pages site failed` | Pages 未启用 | workflow 已带 `enablement: true`，或手动去 Settings 开 |
