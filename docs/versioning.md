# 版本与发布

> 说明「版本号怎么定、什么时候算一次发布、CHANGELOG 要不要写」。
> 提交规范见 [conventions §5](conventions.md#五提交与-pr)。

## 一、当前版本策略

`package.json` 的 `version` 目前是 **`1.0.0`**。

这是一个**个人使用的 H5 / PWA 小工具**，没有 npm 发布、没有第三方依赖它，
所以版本号的作用只有两个：

1. 让自己知道「手机上装的是哪一版」
2. 出现问题时能对应到某次提交

因此采用**简化的 SemVer**，不追求严格语义：

| 版本位 | 何时 +1 | 例子 |
|---|---|---|
| MAJOR | 数据不兼容变更（DB schema 变了、老数据读不出来） | 未来若把 `dishes` 拆表 |
| MINOR | 新增用户可见功能 | 加「本周吃了什么」统计 |
| PATCH | 修 bug、改样式、改文案、改文档 | 换马卡龙配色、修转盘文字倒立 |

**现在的实际状态**：`1.0.0` 是「功能完整、可安装、可离线」的第一个版本，
马卡龙配色重做属于 `1.1.0`（视觉是用户可见的变化）。

## 二、什么时候该升版本号

**只有「部署出去了、用户手机上会变」的改动才升版本号。**

| 改动 | 升版本？ | 说明 |
|---|---|---|
| 加一个新页面 | ✅ MINOR | 用户可见 |
| 改配色 / 改图标 | ✅ MINOR | 用户可见，且 SW 会拉新资源 |
| 修一个交互 bug | ✅ PATCH | 用户可见 |
| 改 DB schema | ✅ MAJOR | 老数据可能读不出来 |
| 改 README / docs | ❌ | 不影响产物 |
| 改 CI 配置 | ❌ | 不影响产物 |
| 重构但行为完全不变 | ❌ | diff 大不等于要发版 |
| 加开发脚本（`check:palette`） | ❌ | 不进产物 |

> **判断标准**：`dist/` 的内容会不会变？会不会影响已安装用户的体验？
> 两个都不会，就不用升。

## 三、版本号会出现在哪里

| 位置 | 是否同步 | 说明 |
|---|---|---|
| `package.json` `version` | ✅ 手动改 | 唯一真相 |
| PWA manifest | ❌ | `vite-plugin-pwa` 生成的 manifest 不含 version 字段 |
| 页面 UI | ❌ | 界面上**不显示**版本号（这是生活工具，不是需要查版本的软件） |
| Service Worker 缓存名 | ⚠️ 自动 | Workbox 用内容哈希做 revision，不用版本号 |

> **本项目刻意不在 UI 里显示版本号。** 与「运维面试题库」那类需要用户反馈版本的
> 项目不同，这个应用的目标用户只有自己，加一行 `v1.1.0` 只会增加视觉噪音。

## 四、发布流程

```powershell
# 1. 确认在 main 且工作区干净
git status

# 2. 跑完整验证（任一失败都不要发）
npm run verify

# 3. 按上面的规则改 package.json 的 version
#    （只有用户可见改动才需要）

# 4. 提交
git add -A
git commit -m "feat(palette): 换成马卡龙六色配色"

# 5. 推送，触发 CI 与 GitHub Pages 部署
git push origin main
```

**没有 `npm version` 脚本，没有自动 CHANGELOG。** 提交信息本身按
`<type>(<scope>): <中文简述>` 写，`git log --oneline` 就是变更记录。
为这个体量的项目维护 CHANGELOG 是纯粹的负担。

## 五、Service Worker 与版本的关系（重点）

版本号和 SW 更新**没有直接关系**，但有一件事必须知道：

**每次 `npm run build` 产出的资源文件名都带内容哈希，所以每次 build 都是一个「新版本」。**

```
assets/WheelPage-BIRE5-KK.js   ← 这次 build
assets/WheelPage-Cx7fQ2ab.js   ← 下次 build（改了代码）
```

只要 `dist/` 内容变了，`sw.js` 的预缓存清单就变，用户下次打开就会看到
「发现新版本」提示。**这正是设计意图**：不发版也能让改动生效，
而是否更新由用户决定（`registerType: 'prompt'`）。

**推论**：不要为了「让用户拿到新版本」而频繁升 `package.json` 的版本号 ——
那个数字不进产物，对更新提示毫无影响。

## 六、DB schema 变更（唯一需要 MAJOR 的情况）

`eat-wheel-db` 目前是 **version 1**。要加表 / 加索引 / 改字段时：

```ts
// src/db/index.ts
dbPromise = openDB<EatWheelDB>(DB_NAME, 2, {   // ← 版本号 +1
  upgrade(db, oldVersion) {
    if (oldVersion < 2) {
      // 增量迁移：只做「从 1 到 2」需要的操作
      // 注意：不能直接 createObjectStore 已存在的表，会抛 ConstraintError
    }
  },
})
```

三条必须遵守：

1. **`upgrade` 回调里必须判断 `oldVersion`**，否则老用户升级时会重复执行、
   或者对新用户执行了不该执行的迁移。
2. **不要用「删库重建」解决 schema 变更** —— 那会连带删掉用户的菜品和记录。
3. **改了 schema 要在 [architecture §4.1](architecture.md#41-db-schemaeat-wheel-dbversion-1) 同步**，
   并把这一节也更新。

如果某个变更真的无法迁移（例如彻底换存储方案），那才需要：

```ts
// 清库前必须让用户明确知道数据会丢 —— 本应用不做「静默清库」
await deleteDB('eat-wheel-db')
localStorage.removeItem('eat-wheel-seed-version')
```

**本项目至今没有做过破坏性迁移**，也尽量别做。

## 七、种子数据的版本号是另一回事

别把 `package.json` 的 `version` 和 `SEED_VERSION` 搞混：

| | `package.json` `version` | `SEED_VERSION`（`src/db/seed.ts`） |
|---|---|---|
| 管什么 | 发布批次 | **预设菜品数据**的批次 |
| 存在哪 | 仓库 | `localStorage['eat-wheel-seed-version']` |
| 改了会怎样 | 什么都不发生（不进产物） | **老用户下次打开会重新灌入预设菜品** |
| 什么时候改 | 用户可见的发版 | 改了 `SEED_TUPLES` 的菜品 / 标签 / 餐段 |

当前 `SEED_VERSION = 2`。加菜品、改标签、调餐段都要 +1，
否则老用户永远看不到新菜（`seedPresets()` 里 `stored < SEED_VERSION` 才写入）。

**升 `SEED_VERSION` 是安全的**：它会保留用户的启停状态、不碰自建菜品
（详见 [architecture §4.2](architecture.md#42-预设菜品种子带版本号的幂等刷新)）。
