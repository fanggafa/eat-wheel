// 冒烟验收脚本：用 Playwright 驱动 http://127.0.0.1:5180 检查核心流程。
// 运行：node scripts/e2e-check.mjs（需要能解析 playwright，见 README 说明）
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// 允许通过 PLAYWRIGHT_MODULE 指定 playwright 的绝对入口（本机装在另一个项目的 node_modules 里）。
// 传目录时自动补 index.mjs / index.js —— ESM 不允许 import 目录，
// 且必须走 .mjs 才能拿到 chromium 这个具名导出（index.js 是 CJS，具名导出会被漏掉）。
function resolvePlaywright() {
  const entry = process.env.PLAYWRIGHT_MODULE
  if (!entry) return 'playwright'
  const abs = resolve(entry)
  if (!existsSync(abs) || !statSync(abs).isDirectory()) return pathToFileURL(abs).href
  for (const name of ['index.mjs', 'index.js']) {
    const candidate = resolve(abs, name)
    if (existsSync(candidate)) return pathToFileURL(candidate).href
  }
  return pathToFileURL(abs).href
}

const { chromium } = await import(resolvePlaywright())

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5180'
const here = dirname(fileURLToPath(import.meta.url))
const SHOTS = resolve(here, '..', 'shots')
mkdirSync(SHOTS, { recursive: true })

const results = []
let failed = 0

function check(name, cond, extra = '') {
  if (cond) {
    results.push(`PASS  ${name}`)
  } else {
    failed++
    results.push(`FAIL  ${name}${extra ? ' — ' + extra : ''}`)
  }
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  isMobile: true,
  hasTouch: true,
})
const page = await context.newPage()
const consoleErrors = []
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})
page.on('pageerror', (err) => consoleErrors.push('pageerror: ' + err.message))

/*
 * 原生 confirm 一律记一次账。
 *
 * PWA 以 standalone 模式启动时（iOS 添加到主屏、Android TWA）系统会静默拦掉
 * window.confirm 并返回 false，于是「删除」点了没反应。所以应用里不该再出现
 * 原生 confirm —— 所有二次确认都走自绘的 ConfirmDialog。这里直接监听 dialog
 * 事件，只要触发过就算失败。
 */
let nativeDialogs = 0

/*
 * 食材页「最佳匹配」那张深色卡的外观（底色 / 圆角 / 高度）。
 *
 * 「我的」页的今日推荐卡要求照着这张卡做（用户原话「参考图 3 这个 ui」），
 * 所以先在这里量出基准，等到「我的」页那一段再比 —— 两个页面在脚本里
 * 相隔很远，只能用一个跨块的变量传递。
 */
let REF_CARD = null
page.on('dialog', async (d) => {
  nativeDialogs++
  await d.accept().catch(() => {})
})

async function shot(name) {
  await page.screenshot({ path: resolve(SHOTS, name + '.png'), fullPage: false })
}

// 1. 转盘页加载
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForSelector('.wheel-wrap canvas', { timeout: 15000 })
await page.waitForTimeout(600)
const candidateText = await page.locator('body').innerText()
/*
 * 文案断言跟着 UI 走：转盘底下那行现在是「从全部 N 道里随机抽一道」。
 * 原来的「每次从全部 N 道候选中真正随机抽取」已经改掉了
 * （「真正」是产品自夸，删掉更自然）。
 *
 * 正则同时兼容「收藏的」：开着「只看收藏」时那行会变成
 * 「从收藏的 N 道里随机抽一道」。默认态是全部，但写成两种都认，
 * 将来在这条路径上加收藏态检查也不用再改。
 */
const candidateMatch = candidateText.match(/从(?:全部|收藏的)\s*(\d+)\s*道(?:里|候选中)随机抽(?:一道|取)/)
check('转盘页展示候选数量文案', Boolean(candidateMatch), candidateText.slice(0, 200))
const poolCount = candidateMatch ? Number(candidateMatch[1]) : 0
check('候选池 ≥ 60', poolCount >= 60, `count=${poolCount}`)
/*
 * 底部导航 5 项：转盘 / 食材 / 菜谱 / 买菜 / 我的。
 *
 * 这一项的历史：1.9.5 删掉「记录」之后从 5 项变成 4 项，断言当场忘了跟改，
 * 一直红着没人看见。1.12.0 加回第 5 项 —— 但这次不是同一个东西：
 * 记录是「吃了什么」，这一页是「挑完之后要买什么」。
 *
 * 断言写死了数量，就一定得跟着信息架构一起改 —— 否则它不是护栏，是噪音。
 */
check('底部导航 5 项', (await page.locator('.nav .nav__item').count()) === 5)
/*
 * 页面头部统一走 PageHead（1.12.0）。
 *
 * 原来这里断言的是 `.hero__logo` / `.hero__version` —— 那是转盘页自己那套
 * 头部的类名。四个 tab 页各有一套（24/22/22/21px），用户的原话是
 * 「几个页面的都不统一啊」。合并成 PageHead 之后，断言跟着指向组件，
 * 并**在下面新增一条四页一致性检查**，防止以后又各自长回去。
 */
check('转盘页标题有图标', (await page.locator('.page-head__icon').count()) === 1)
/*
 * 图标必须真的**加载出来**，不能只看 `<img>` 在不在。
 *
 * 这条是修一个只有在**线上**才看得见的 bug 时补的：`PageHead` 的 `icon`
 * 传的是 `/icons/favicon.svg`（以域名根为起点的绝对路径），本地开发跑在
 * 根路径上怎么看都对；线上挂在 GitHub Pages 子路径 `/what-to-eat/` 下，
 * 这个地址就解析成 `https://fanggafa.github.io/icons/favicon.svg`，
 * **少了 `/what-to-eat/`**，图标 404、控制台一条红字。
 *
 * 只断言「`<img>` 存在」抓不住它 —— 元素在、`src` 有值、就是加载 404。
 * 所以查 `naturalWidth > 0`：图没取回来这个值就是 0。
 * 同时查地址跟着 `base` 走（不是以 `/` 开头），防止有人把修复改回去。
 */
const headIcon = await page.evaluate(() => {
  const el = document.querySelector('.page-head__icon')
  if (!el) return null
  return {
    attr: el.getAttribute('src'),
    natural: el.naturalWidth,
    complete: el.complete,
  }
})
check('标题图标能加载出来（naturalWidth > 0）', !!headIcon && headIcon.natural > 0, JSON.stringify(headIcon))
/*
 * 「地址跟着 base 走」这条**不在 e2e 里断**，虽然它才是那个 bug 的根因。
 *
 * 因为本地开发 `base` 是 `/`，拼出来的 `src` 和修复前一模一样 ——
 * 在这里断言等于永远绿，反而给人「已经守住了」的错觉。
 * 真正能分辨的是**构建产物**（`base: './'` 才会拼出 `./` 前缀），
 * 所以那条断言放在 `check:dist` 里查编译结果。
 */
const heroVersion = await page.locator('.page-head__badge').innerText().catch(() => '')
check('转盘页显示版本号徽章', /^v\d+\.\d+\.\d+$/.test(heroVersion.trim()), `实际：${heroVersion || '(无)'}`)
// 徽章要跟着标题，不能飘到屏幕最右上角（那是「筛选/按钮」的位置，不是版本号的位置）
const versionPlaced = await page.evaluate(() => {
  const t = document.querySelector('.page-head__title')
  const v = document.querySelector('.page-head__badge')
  if (!t || !v) return { ok: false, why: '元素缺失' }
  const tr = t.getBoundingClientRect()
  const vr = v.getBoundingClientRect()
  return {
    ok: Math.abs(vr.top - tr.top) < 24 && vr.left >= tr.right - 1,
    sameRow: Math.abs(vr.top - tr.top) < 24,
    rightOfTitle: vr.left >= tr.right - 1,
    gap: Math.round(vr.left - tr.right),
  }
})
check(
  '版本徽章贴在标题右侧',
  versionPlaced.ok,
  `同行=${versionPlaced.sameRow} 在标题右侧=${versionPlaced.rightOfTitle} 间距=${versionPlaced.gap}px`,
)
await shot('01-wheel')

// 2. 转一次
const canvas = page.locator('.wheel-wrap canvas')
const box = await canvas.boundingBox()
if (box) {
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}
await page.waitForTimeout(3600)
const resultVisible = await page.locator('.result').first().isVisible().catch(() => false)
check('点击转盘出现结果', resultVisible)
/*
 * 结果卡上只剩「看做法」这一个主按钮。
 *
 * 这一条原来是「结果包含『就吃这个』」，1.9.5 删掉记录功能之后忘了改，
 * 于是一直红着 —— 而紧接着下面又有一条「结果卡不再有『就吃这个』」。
 * 两条断言要求相反的事，说明改信息架构时漏改了一条。
 * 现在统一成后半句的语义：那个按钮**不该**在。
 */
if (resultVisible) {
  const resultText = await page.locator('.result').first().innerText()
  check('结果卡主按钮是「看做法」', resultText.includes('看做法'), resultText.slice(0, 120))
}
await shot('02-result')

/*
 * 3. 结果卡：只剩「看做法 + 启用/停用 + 收藏」三件事。
 *
 * 1.9.5 把「记到哪一餐？」「就吃这个」整块删了 —— 用户的原话是
 * 「卡片做记录的功能也可以删了」。记录功能整体下架之后，那个按钮
 * 点下去只会弹一句「已记录」，然后记录无处可看，是个假入口。
 *
 * 这里用**断言不存在**来锁住它：以后谁再把记录加回来，
 * 这几条会立刻红，而不是等到用户发现按钮点了没处去。
 */
{
  const resultText = await page.locator('.result').first().innerText()
  check('结果卡有「看做法」', resultText.includes('看做法'), resultText.slice(0, 100))
  check(
    '结果卡不再有「就吃这个」',
    !resultText.includes('就吃这个'),
    resultText.slice(0, 120),
  )
  check(
    '结果卡不再问「记到哪一餐」',
    !resultText.includes('记到哪一餐'),
    resultText.slice(0, 120),
  )
  /*
   * 这条原来断言 `.result__meals .chip` 计数为 0，但真实标记是
   * `.result__meal` —— 选择器从来没匹配到任何东西，**一直是空断言**。
   * 换成正经检查：四个餐次胶囊必须都在，且**恰好一个**处于选中态。
   */
  const mealState = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.result__meal')]
    return {
      count: chips.length,
      on: chips.filter((c) => c.classList.contains('result__meal--on')).map((c) => c.innerText.trim()),
      pressed: chips.filter((c) => c.getAttribute('aria-pressed') === 'true').length,
    }
  })
  check('结果卡有 4 个餐次胶囊', mealState.count === 4, `count = ${mealState.count}`)
  check(
    '餐次胶囊恰好选中一个',
    mealState.on.length === 1 && mealState.pressed === 1,
    `on = ${JSON.stringify(mealState.on)}, aria-pressed=true × ${mealState.pressed}`,
  )

  /*
   * 3.9 「记下来，去买菜」必须**看着能点**。
   *
   * 用户原话：「那个记下来去买菜，灰色的以为不能点击，也得改」。
   * 原来它是 `rgba(255,255,255,.2)` 半透明白，和正上方未选中的餐次胶囊
   * （`.12`）只差 0.08，在深色卡上就是「蒙了一层」的禁用态长相。
   *
   * 断言它的底色**不是半透明白**，且文字/底色对比度过 4.5:1 ——
   * 只查「不再是那个具体的旧值」的话，改成另一个同样发灰的半透明白
   * 也能混过去。
   */
  const saveBtn = await page.evaluate(() => {
    const b = document.querySelector('.result__save-btn')
    if (!b) return null
    const cs = getComputedStyle(b)

    // 解析 rgb()/rgba()，算 WCAG 相对亮度
    const parse = (s) => (s.match(/[\d.]+/g) || []).map(Number)
    const lum = (rgb) => {
      const [r, g, bl] = rgb.slice(0, 3).map((v) => {
        const c = v / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl
    }
    const fg = parse(cs.color)
    // 渐变按钮：取 background-image 里第一个色标
    const stops = [...cs.backgroundImage.matchAll(/rgba?\(([^)]+)\)/g)].map((m) => parse(m[1]))
    const bg = stops.length ? stops[0] : parse(cs.backgroundColor)
    const [a, b2] = [lum(fg), lum(bg)].sort((x, y) => y - x)
    return {
      bgImage: cs.backgroundImage,
      alpha: stops.length ? (stops[0][3] ?? 1) : (parse(cs.backgroundColor)[3] ?? 1),
      contrast: +((a + 0.05) / (b2 + 0.05)).toFixed(2),
      disabled: b.disabled,
    }
  })
  check('「记下来」按钮存在', !!saveBtn, JSON.stringify(saveBtn))
  if (saveBtn) {
    check(
      '「记下来」是实色不是半透明白',
      saveBtn.alpha >= 0.99,
      `alpha = ${saveBtn.alpha}`,
    )
    check(
      '「记下来」字色对比度过 4.5:1',
      saveBtn.contrast >= 4.5,
      `contrast = ${saveBtn.contrast}:1`,
    )
    check('「记下来」未被禁用', saveBtn.disabled === false, `disabled = ${saveBtn.disabled}`)
  }

  /*
   * 3.95 关闭按钮是画出来的向量，不是字符 `✕`。
   *
   * 用户原话：「这个退出的 x 还是不好看，改」。
   * 字符 `✕` 走系统字体：笔画粗细由字体设计者定、光学中心不受布局控制、
   * 部分中文字体里没有 U+2715 会回退成乘号或豆腐块。
   *
   * 同时查**居中** —— 换图标时最容易出的就是「块级盒子贴左上角」，
   * 抽屉那边实测偏了 10.5px 才被发现。这里留 1px 容差。
   */
  const closeBtn = await page.evaluate(() => {
    const b = document.querySelector('.result__close')
    if (!b) return null
    const svg = b.querySelector('svg')
    const bb = b.getBoundingClientRect()
    const sb = svg?.getBoundingClientRect()
    return {
      hasSvg: !!svg,
      glyph: b.innerText.trim(),
      dx: sb ? Math.abs(sb.x + sb.width / 2 - (bb.x + bb.width / 2)) : null,
      dy: sb ? Math.abs(sb.y + sb.height / 2 - (bb.y + bb.height / 2)) : null,
      size: Math.round(bb.width),
    }
  })
  check('结果卡关闭按钮存在', !!closeBtn, JSON.stringify(closeBtn))
  if (closeBtn) {
    check('关闭按钮是 svg 不是字符', closeBtn.hasSvg && closeBtn.glyph === '', JSON.stringify(closeBtn))
    check(
      '关闭叉号在按钮正中（容差 1px）',
      closeBtn.dx !== null && closeBtn.dx <= 1 && closeBtn.dy <= 1,
      `dx = ${closeBtn.dx}, dy = ${closeBtn.dy}`,
    )
  }
}

/*
 * 3.1 记录页整条链路已经不在了。
 *
 * 直接访问 /#/logs 应该被兜底路由接走（router 里有 `/:pathMatch(.*)*` → '/'），
 * 而不是白屏或 404 —— 老用户的书签、手机桌面图标都还会指向这个地址。
 */
{
  await page.goto(BASE + '/#/logs', { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  const wheelsVisible = await page.locator('.wheel-wrap').count()
  check('/#/logs 已被兜底路由接走（不白屏）', wheelsVisible > 0, `转盘 ${wheelsVisible} 个`)
  const leftoverNav = await page.locator('.nav__item', { hasText: '记录' }).count()
  check('底部导航没有「记录」', leftoverNav === 0, `导航项 ${leftoverNav} 个`)
}

/*
 * 底部导航从 4 项变 5 项（1.12.0 加「清单」）。
 *
 * 数字本身要断言：项数和 CSS 是两处独立的东西，对不上就会出现
 * 「5 个图标挤在左边、右边空一条」—— 看起来像少加载了一个。
 * 所以既数个数，也量每个 tab 的实际宽度是不是均分。
 */
{
  await page.goto(BASE + '/#/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const nav = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.nav__item')]
    const navEl = document.querySelector('.nav')
    return {
      count: items.length,
      widths: items.map((el) => Math.round(el.getBoundingClientRect().width)),
      navW: navEl ? Math.round(navEl.getBoundingClientRect().width) : 0,
      labels: items.map((el) => el.textContent.trim().replace(/\s+/g, '')),
    }
  })
  check('底部导航 5 项', nav.count === 5, nav.labels.join('/'))
  /*
   * 顺序也要断言：用户明确要求「tabbar 买菜移动到菜谱右边」。
   * 只数个数的话，把「买菜」放回菜谱左边这条断言照样绿 ——
   * 那这次改的就是个没人守着的约定。
   */
  check(
    '导航顺序是 转盘 → 食材 → 菜谱 → 买菜 → 我的（买菜在菜谱右边）',
    nav.labels.join('') === '🎯转盘🥕食材📖菜谱🧾买菜👤我的',
    nav.labels.join(' → '),
  )
  const navSpread = nav.navW ? Math.max(...nav.widths) - Math.min(...nav.widths) : 99
  check(
    '5 个导航项宽度均分（390px 下每项 ≥72px，不会挤）',
    navSpread <= 2 && nav.widths.reduce((a, b) => a + b, 0) > nav.navW * 0.9 && Math.min(...nav.widths) >= 72,
    `宽 ${nav.widths.join('/')} 差值 ${navSpread}px 导航 ${nav.navW}px`,
  )
}
await shot('03-nav-5')

// 5. 菜谱页
await page.goto(BASE + '/#/recipes', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const recipesText = await page.locator('body').innerText()
check('菜谱页空状态提示', /还没|暂无/.test(recipesText) || (await page.locator('.recipe').count()) > 0)
await shot('05-recipes')

// 6. 食材页 → 收藏菜谱
await page.goto(BASE + '/#/ingredients', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const ingredientsText = await page.locator('body').innerText()
// 分类要分准：食材页现在是三级导航 ——
//   顶部横排是大类（肉禽/水产/蔬菜/蛋奶/主食/水果），
//   左栏是这个大类下的小分类（猪牛羊、禽类、叶菜…），
//   右侧才是具体食材。
// 早先只有两级，「猪肝」「牛腩」这类词没地方放，只能笼统记成「猪肉」，
// 于是「菠菜猪肝汤」的食材只剩猪肉、分类也跟着错。
/*
 * 食材页顶部大类。
 *
 * 前 6 个是「一道菜的主料属于哪一类」，也是菜谱筛选轴；
 * 「调料」是 1.12.0 加的，**只在食材页存在** —— 用户的原话是
 * 「调料也是很关键的食材，食材页面需要补充所有菜谱里面提到的调料和配菜」。
 *
 * 它不进 `INGREDIENT_TAGS`，因为没有任何一道菜以调料为主料，
 * 放进去就是一个永远筛不出菜的筛选按钮（`check-data` 有一条断言专门盯着）。
 */
const catsText = await page.locator('.cats').innerText().catch(() => '')
check(
  '食材页顶部有 7 个大类（含调料）',
  ['肉禽', '水产', '蔬菜', '蛋奶', '主食', '水果', '调料'].every((g) => catsText.includes(g)),
  catsText.replace(/\s+/g, ' ').slice(0, 80),
)

/*
 * 四个 tab 页的页头必须长得一模一样（1.12.0）。
 *
 * 这条断言是这次改动的**护栏**。改之前四页各写一套：
 *   转盘 `.hero__title` 24px 渐变字 + logo + 版本徽章
 *   食材 `.page-head__title` 22px
 *   菜谱 `.page-head__title` 22px（从食材页复制的，CSS 重复了 16 行）
 *   我的 `.hero__greeting` 21px，还带一整块彩色渐变底卡
 * 用户的原话是「几个页面的都不统一啊」。合并成 `PageHead` 之后，
 * 只断言「组件存在」还不够 —— 谁都能在某个页面里覆盖掉字号。
 * 所以这里直接量四页的计算样式：字号、字重、行高、副标题字号必须全等。
 *
 * 比对 `lineHeight` 一并做，是因为它比 font-size 更容易被漏改：
 * 只改行高不会让文字变形，但会让四页的标题在纵向上的「重心」不一样。
 */
{
  const headSpecs = []
  for (const route of ['/', '/ingredients', '/recipes', '/list', '/my']) {
    await page.goto(BASE + '/#' + route, { waitUntil: 'networkidle' })
    await page.waitForTimeout(400)
    const spec = await page.evaluate(() => {
      const t = document.querySelector('.page-head__title')
      const s = document.querySelector('.page-head__sub')
      if (!t) return null
      const cs = getComputedStyle(t)
      const head = t.closest('.page-head')
      return {
        size: cs.fontSize,
        weight: cs.fontWeight,
        line: cs.lineHeight,
        sub: s ? getComputedStyle(s).fontSize : '',
        // 标题距页面顶部的距离，验证四页留白一致
        y: Math.round(t.getBoundingClientRect().top),
        /*
         * 整个页头的高度。这一项抓的是**副标题折行**。
         *
         * 只看标题的话，某页副标题写长了一行、把页头撑高 20px，
         * 上面那些断言全是绿的 —— 因为标题本身的字号、字重、行高、位置
         * 一个字都没变。而「我的」页当初就是这么比别的页高出一截的
         * （副标题 30 个字，390px 下折行，「上。」孤零零挂在第二行）。
         */
        head: head ? Math.round(head.getBoundingClientRect().height) : 0,
      }
    })
    headSpecs.push({ route, spec })
  }

  const missing = headSpecs.filter((h) => !h.spec).map((h) => h.route)
  check('五个 tab 页都用统一的 PageHead 页头', missing.length === 0, `缺失：${missing.join(',')}`)

  const specs = headSpecs.map((h) => h.spec).filter(Boolean)
  const uniq = (key) => [...new Set(specs.map((s) => s[key]))]
  check(
    '五个页面的标题字号/字重/行高一致',
    uniq('size').length === 1 && uniq('weight').length === 1 && uniq('line').length === 1,
    specs.map((s, i) => `${headSpecs[i].route}=${s.size}/${s.weight}/${s.line}`).join(' '),
  )
  check(
    '五个页面的副标题字号一致（都是 13px）',
    uniq('sub').length === 1 && uniq('sub')[0] === '13px',
    specs.map((s, i) => `${headSpecs[i].route}=${s.sub}`).join(' '),
  )
  check(
    '五个页面的标题距顶部一致',
    uniq('y').length === 1,
    specs.map((s, i) => `${headSpecs[i].route}=${s.y}px`).join(' '),
  )
  /*
   * 页头总高度也要一致 —— 这一条专门抓副标题折行。
   * 上面那些断言只管标题，副标题多写几个字把页头撑高，它们一条都不会红。
   */
  check(
    '五个页面的页头等高（副标题没有折行）',
    uniq('head').length === 1,
    specs.map((s, i) => `${headSpecs[i].route}=${s.head}px`).join(' '),
  )

  /*
   * 停回食材页 —— 紧接着的断言要在这一页点「调料」大类。
   * 这个块是插在 `.cats` 断言和「点开调料」之间的，中途换了四页，
   * 所以必须显式回来；否则后面会先在转盘页找 `.cats` 然后超时。
   */
  await page.goto(BASE + '/#/ingredients', { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
}

/*
 * 调料必须真的点得开，而且里面有东西。
 *
 * 只断言「大类里出现了调料两个字」是不够的 —— 大类按钮在、点进去空白，
 * 是这一类改动最容易留下的坑（分组标题写了、items 忘了填）。
 */
{
  await page.locator('.cats .cats__item', { hasText: '调料' }).click()
  await page.waitForTimeout(300)
  const spiceSubs = (await page.locator('.rail .rail__item').allInnerTexts()).map((t) =>
    t.replace(/\s+/g, ' ').trim(),
  )
  check(
    '调料大类能点开，且有油/盐糖/酱醋酒/香辛料等小分类',
    ['油', '盐糖', '酱醋酒', '香辛料'].every((s) => spiceSubs.some((x) => x.startsWith(s))),
    spiceSubs.join(' / '),
  )
  /*
   * 点进「盐糖」再找盐。
   *
   * 刚切到调料大类时左栏默认停在第一个小分类（油），
   * 直接找 `.pane .chip` 里的「盐」当然是 0 个 —— 这不是数据错，
   * 是断言少走了一步。（第一版就是这么红的。）
   */
  await page.locator('.rail .rail__item', { hasText: '盐糖' }).first().click()
  await page.waitForTimeout(300)
  const saltChip = await page.locator('.pane .chip', { hasText: /^盐$/ }).count()
  check('调料里能找到「盐」（最常用的那个）', saltChip > 0, `找到 ${saltChip} 个`)
  // 复位，后面的断言还指望默认状态
  await page.locator('.cats .cats__item').first().click()
  await page.waitForTimeout(200)
}

// 小分类左栏必须存在，且是「大类切过去之后才出现那个大类的小分类」
const railCount = await page.locator('.rail .rail__item').count()
check('食材页左栏有小分类', railCount > 0, `subs=${railCount}`)

// 食材页**不再有筛选项**。
// 早先这里有口味/分类两排筛选，排在食材分组之上，用户得先看完两排筛选项才见到食材 ——
// 而这一页的用途就一句话：挑一个食材，看它能做什么菜。筛选是菜谱页的事，
// 两页各摆一套筛选，勾了不生效或者勾了互相打架，都是混乱的来源。
// 这条断言锁住「不要再长回来」：一旦有人把 .filters 加回食材页，这里立刻红。
const ingHasFilters = await page.locator('.filters').count()
check('食材页没有筛选项', ingHasFilters === 0, `.filters 出现了 ${ingHasFilters} 个`)

// 食材页要直接给出「选食材 → 推荐菜品」这条主线：
// 分组占位、组内是可点的 chip、且分组本身就是页面主体（不是被筛选挤到下面）。
const ingLayout = await page.evaluate(() => {
  const g = document.querySelector('.groups')
  const f = document.querySelector('.filters')
  if (!g) return { ok: false, why: '缺少 .groups' }
  return { ok: !f, groupsTop: Math.round(g.getBoundingClientRect().top) }
})
check('食材分组是页面主体（无筛选占位）', ingLayout.ok, `groupsTop=${ingLayout.groupsTop}`)
// 选择器必须写对。早先这里写的是 .ingredient-chip（页面上根本没有这个类），
// count() 为 0 → 整个 if 块被跳过 → 检查项悄悄消失，当时号称 17 项其实缺了这一项。
// 所以先断言「找得到 chip」，再断言点击后的效果，任何一步找不到都算失败。
const groupChips = page.locator('.pane .chip')
const chipCount = await groupChips.count()
check('食材页有可勾选的食材 chip', chipCount > 0, `chips=${chipCount}`)

// 小分类要真的能切：点第二个小分类，右侧内容应该换掉。
// 只断言「有 chip」是不够的 —— 三级导航最容易坏的地方是点了小分类没反应。
if (railCount > 1) {
  const beforeChips = await page.locator('.pane .chip').allInnerTexts()
  await page.locator('.rail .rail__item').nth(1).click()
  await page.waitForTimeout(300)
  const afterChips = await page.locator('.pane .chip').allInnerTexts()
  check(
    '切小分类后右侧食材真的换了一组',
    beforeChips.join() !== afterChips.join(),
    `${beforeChips.slice(0, 3).join('/')} → ${afterChips.slice(0, 3).join('/')}`,
  )
}

// 左栏每个小分类的文字和数字都不能被裁。
//
// 用户截图指出过：「瓜果茄豆 14」「米面粉条 11」的数字溢出卡片。
// 根因是 `.body` 的左栏写死 `84px`，而那是照着**三个字**的小分类调出来的 ——
// 四个字的「常见水果」差 1px，五个字的直接越界 3px。
// 现在改成 `minmax(84px, max-content)` 按内容长，这条断言盯着它别退回去。
//
// 为什么逐个大类都量：溢出只在最长的小分类上出现，
// 只看首屏（肉禽的大多是三个字）会全部通过 —— 我第一次就是这么漏掉的。
{
  const overflow = []
  // 用 nth 下标点，不拿 allInnerTexts() 的文本去 hasText ——
  // 大类按钮里套了 `<span class="cats__num">`，innerText 是「肉禽\n25」，
  // 拿它回填 hasText 永远匹配不上（这里踩过一次，timeout 才报出来）。
  const groupCount2 = await page.locator('.cats .cats__item').count()
  for (let gi = 0; gi < groupCount2; gi++) {
    const g = page.locator('.cats .cats__item').nth(gi)
    const gName = (await g.innerText()).split('\n')[0].trim()
    await g.click()
    await page.waitForTimeout(200)
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll('.rail .rail__item')]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => `${el.textContent.trim()}(sw=${el.scrollWidth}/cw=${el.clientWidth})`),
    )
    if (bad.length) overflow.push(`${gName}: ${bad.join(',')}`)
  }
  check(
    '左栏小分类的名字和数字都没被裁（全部大类）',
    overflow.length === 0,
    overflow.length ? overflow.join(' | ') : `${groupCount2} 个大类全部通过`,
  )

  // 左栏宽度必须**固定**：切大类时不能因为小分类名字长短而变。
  // 用户的原话：「这框左右应该固定大小啊，不能字体长度不一样，就又大又小的」。
  const railWidths = []
  for (let gi = 0; gi < groupCount2; gi++) {
    const g = page.locator('.cats .cats__item').nth(gi)
    const gName = (await g.innerText()).split('\n')[0].trim()
    await g.click()
    await page.waitForTimeout(180)
    const w = await page.evaluate(() =>
      Math.round(document.querySelector('.rail').getBoundingClientRect().width),
    )
    railWidths.push(`${gName}=${w}`)
  }
  const uniqW = [...new Set(railWidths.map((s) => s.split('=')[1]))]
  check(
    '左栏宽度固定，不随大类的名字长短变化',
    uniqW.length === 1,
    uniqW.length === 1 ? `${uniqW[0]}px × ${groupCount2} 个大类` : railWidths.join(' '),
  )

  // 复位到第一个大类，后面的断言还指望默认状态
  await page.locator('.cats .cats__item').first().click()
  await page.waitForTimeout(200)
}

/*
 * 食材页排版：顶部大类 4 列、右区食材 3 列（1.9.5）。
 *
 * 用户的诉求是「顶部筛选改成 4 列；右区具体类目改成 3 列的；
 * 这样可以省卡片高度来显示推荐菜品」—— 一句话里既有做法（改列数）
 * 也有目的（省高度给推荐区）。所以这里两组断言都写：
 * 列数对了，而且实际省出高度了（右区高度必须比两列时低）。
 *
 * 两列时代的实测基线：猪肉小分类 9 个食材 → 5 行 × 40px + 4 × 8px = 232px。
 * 三列 + 36px 高之后是 3 行 × 36 + 2 × 6 = 120px，省 112px。
 * 断言写成「≤ 160px」而不是卡死 120px：字号或内边距微调 | 合理，但不能回到 200+。
 */
{
  const grid = await page.evaluate(() => {
    const cols = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return 0
      const tpl = getComputedStyle(el).gridTemplateColumns
      return tpl.trim().split(/\s+/).filter(Boolean).length
    }
    const pane = document.querySelector('.pane')
    return {
      catsCols: cols('.cats'),
      chipCols: cols('.pane .chips'),
      catsRows: [...document.querySelectorAll('.cats__item')].length,
      paneH: pane ? Math.round(pane.getBoundingClientRect().height) : 0,
    }
  })
  check('顶部大类是 4 列', grid.catsCols === 4, `实际 ${grid.catsCols} 列，7 个大类排成 2 行`)
  check('右区食材是 3 列', grid.chipCols === 3, `实际 ${grid.chipCols} 列`)

  // 三列之后右区确实矮了。量的是当前小分类（默认是肉禽·猪肉，9 个食材 ——
  // 全库食材最多的一组），那一组最能体现省下来的高度。
  check(
    '右区高度 ≤160px（三列省下的高度留给推荐菜品）',
    grid.paneH > 0 && grid.paneH <= 160,
    `当前 ${grid.paneH}px（两列时代基线 232px）`,
  )

  // 三列之后每格更窄，最长食材名不能溢出格子。
  // 全库最长是 4 个字的「千页豆腐」/「五花肉」，量到过 69px 装得下；
  // 这条防的是以后往 INGREDIENT_GROUPS 里加更长的名字。
  const chipOverflow = await page.evaluate(() =>
    [...document.querySelectorAll('.pane .chip')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => `${el.textContent.trim()}(sw=${el.scrollWidth}/cw=${el.clientWidth})`),
  )
  check(
    '三列下食材名不溢出格子',
    chipOverflow.length === 0,
    chipOverflow.length ? chipOverflow.join(',') : '最长 4 字仍单行',
  )
}

// 具体食材必须精确：水产里有「虾仁」「带鱼」，肉禽里有「猪肝」「牛腩」。
// 这几种是早先被笼统记成「虾」「鱼」「猪肉」「牛肉」的那批，
// 现在要能在分类里直接找到，不必翻整个大类。
{
  await page.locator('.cats .cats__item', { hasText: '肉禽' }).click()
  await page.waitForTimeout(250)
  const meatSubs = await page.locator('.rail .rail__item').allInnerTexts()
  await page.locator('.rail .rail__item', { hasText: /猪/ }).first().click()
  await page.waitForTimeout(250)
  const meatChips = await page.locator('.pane .chip').allInnerTexts()
  check(
    '肉禽下能直接找到「猪肝」这种精确食材',
    meatChips.includes('猪肝'),
    `小分类:${meatSubs.map((s) => s.trim()).slice(0, 4).join('/')}`,
  )
}
if (chipCount > 0) {
  await groupChips.nth(0).click()
  await groupChips.nth(1).click()
  await page.waitForTimeout(500)
  check('选中食材后有高亮态', (await page.locator('.chip--active').count()) >= 2)
  const hasRec = await page.locator('.recipe').count()
  check('选中食材后出现推荐', hasRec > 0, `cards=${hasRec}`)
  // 推荐结果必须真的引用了选中的食材，否则「有结果」是假阳性
  const recText = await page.locator('.results').innerText().catch(() => '')
  check('推荐结果按食材命中', /主要食材/.test(recText), recText.slice(0, 120))

  // 收藏必须真的写进 DB 的 isFavorite 字段。
  // 早先这里只断言「菜名出现在候选池」—— 而 323 道内置菜本来就在候选池，
  // 于是 DataCloneError 让收藏彻底失效时，这条断言照样是绿的（假阳性）。
  const recName = (await page.locator('.recipe .dishcard__name').first().innerText()).trim()
  await page.locator('.recipe .fav').first().click()
  await page.waitForTimeout(1200)
  const favState = await page.evaluate(async (name) => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('what-to-eat-db')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const all = await new Promise((res) => {
      const r = db.transaction('dishes', 'readonly').objectStore('dishes').getAll()
      r.onsuccess = () => res(r.result)
    })
    const hit = all.find((d) => d.name === name)
    return { found: Boolean(hit), isFavorite: hit?.isFavorite === true, total: all.length }
  }, recName)
  check(
    '收藏写入 DB 的 isFavorite',
    favState.found && favState.isFavorite,
    `「${recName}」found=${favState.found} isFavorite=${favState.isFavorite}`,
  )

  // 收藏的那个星要立刻变实心，说明 UI 读的是同一份状态。
  // 1.9.0 起星标是自绘 SVG（animate 前后同一条路径，只切 fill / stroke），
  // 不再是字符 ★/☆ —— 所以断言看的是 path 的 fill 和 .fstar--on。
  const favStar = page.locator('.recipe .fav').first()
  const favOnClass = await favStar.locator('.fstar').getAttribute('class')
  const favOnFill = await favStar.locator('.fstar path').getAttribute('fill')
  check(
    '收藏后按钮变实心',
    (favOnClass ?? '').includes('fstar--on') && favOnFill === 'currentColor',
    `class=${favOnClass} fill=${favOnFill}`,
  )

  // 菜谱页「只看收藏」必须能看到它。
  // 它是硕果仅存的那个筛选了（排序、最近添加、食材都删了），所以单独做成开关按钮，
  // 不再是 .chip —— 混在一排筛选里反而看不出它管的是「范围」不是「条件」。
  await page.goto(BASE + '/#/recipes', { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const favToggleBtn = page.locator('.favtoggle')
  check('只看收藏是独立开关', (await favToggleBtn.count()) === 1)
  await favToggleBtn.click()
  await page.waitForTimeout(800)
  const favOn = await favToggleBtn.getAttribute('aria-pressed')
  check('点开关后 aria-pressed 变成 true', favOn === 'true', `aria-pressed=${favOn}`)
  const favListText = await page.locator('body').innerText()
  check('只看收藏里能看到刚收藏的菜', favListText.includes(recName), recName)
  await favToggleBtn.click()
  await page.waitForTimeout(500)

  // 推荐卡片必须能点进详情。openRecipe 一度定义了却从没绑到模板上（死代码），
  // 用户点卡片毫无反应，所以这条要真点一次并核对 URL 与做法内容。
  await page.goto(BASE + '/#/ingredients', { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  // 「鸡蛋」在「蛋奶」大类下，得先切大类再点 —— 早先这里能直接点到，
  // 是因为页首那排「没想好？试试这些」场景 chip 里恰好也有「鸡蛋」，
  // 而它已经被删掉了（用户说没用）。现在按真实导航路径走。
  await page.locator('.cats .cats__item', { hasText: '蛋奶' }).click()
  await page.waitForTimeout(300)
  await page.locator('.pane .chip').filter({ hasText: '鸡蛋' }).first().click()
  await page.waitForTimeout(1200)
  // 区块标题写「推荐菜品」而不是「推荐做法」（1.9.5 用户要求改的）。
  // 下面列的是一道道**菜**，每张卡是一个菜名 + 标签，标题说「做法」
  // 会让人以为点进去是菜谱步骤列表。单位从「条」跟着改成「道」。
  const recTitle = (await page.locator('.results .section-title').innerText()).trim().replace(/\s+/g, ' ')
  check(
    '推荐区标题是「推荐菜品 N 道」',
    /^推荐菜品\s*\d+\s*道$/.test(recTitle),
    `读到「${recTitle}」`,
  )
  const cardName = (await page.locator('.recipe .dishcard__name').first().innerText()).trim()

  // 卡片上的做法必须**真的换行**，而且不能露出字面的 `\n`。
  // 这两个 bug 是同一处数据的两个方向，2026-12 一起被抓到：
  //   ① catalog.ts 有 200 行把分隔符写成了 `\\n`（源码三字符），
  //      渲染出来是看得见的反斜杠 + n；
  //   ② 剩下 342 行数据是对的，但 `.dishcard__steps` 是个 <p>，
  //      浏览器把换行折叠成空格，五步挤成一整坨字。
  // 只修一边都还看得见毛病，所以断言也拆成两条：
  // 「有换行」证明 CSS 那半对，「没有反斜杠」证明数据那半对。
  const stepsText = await page.locator('.dishcard__steps').first().innerText()
  const stepsLines = stepsText.split('\n').map((s) => s.trim()).filter(Boolean)
  check(
    '推荐卡的做法按步换行（不是挤成一整段）',
    stepsLines.length >= 2,
    `${stepsLines.length} 行`,
  )
  check(
    '做法里没有字面的 \\n',
    !stepsText.includes('\\n') && !stepsText.includes('\\'),
    stepsText.includes('\\') ? `读到「${stepsText.slice(0, 40)}」` : '干净',
  )
  // 而且只露前两步 —— 五步全铺开一张卡就 300px，和「省卡片高度」正相反。
  // 断言写成精确的 === 2 而不是 >= 2：后者恒真，等于没断言。
  // innerText 不会因为视觉折行插 \n（只有 pre-line 保留的源码换行才算），
  // 所以这个数字就是「渲染出来几段」。
  check(
    '推荐卡只露前两步做法',
    stepsLines.length === 2,
    `${stepsLines.length} 行`,
  )

  // 「查看完整做法」要和「主要食材」共用一行，且贴在卡片右下角。
  // 它原来独占一行，一张卡白吃 26px —— 而这一轮的目标正是省高度多露一道菜，
  // 它又不是主操作。断言两件事，缺一不可：
  //   ① 入口的顶边在食材那一行之内（同一行），而不是压在它底下；
  //   ② 入口的右边贴近卡片内容区的右边（真的靠右，而不是缩在左边）。
  //
  // 这个结构 1.14.1 从页面模板搬进了 DishCard（`.dishcard__foot`），
  // 因为「我的」页的推荐卡要用同一套底行。断言跟着搬到组件产出的类名上，
  // 量的是同一件事，不是放宽也不是删掉。
  const footGeom = await page.locator('.dishcard__foot').first().evaluate((el) => {
    const more = el.querySelector('.golink')
    const ings = el.querySelector('.dishcard__ings')
    const card = el.closest('.recipe')
    const r = more.getBoundingClientRect()
    const i = ings.getBoundingClientRect()
    const c = card.getBoundingClientRect()
    const style = getComputedStyle(card)
    return {
      sameRow: Math.abs(r.top - i.top) < i.height,
      gapToRight: c.right - parseInt(style.paddingRight, 10) - r.right,
      moreBottom: r.bottom,
      cardBottom: c.bottom,
    }
  })
  check(
    '「查看完整做法」和食材同一行',
    footGeom.sameRow,
    footGeom.sameRow ? '同一行' : '不在同一行（退回了独占一行）',
  )
  check(
    '「查看完整做法」贴在卡片右下角',
    footGeom.gapToRight >= 0 && footGeom.gapToRight <= 2,
    `距右内边 ${footGeom.gapToRight.toFixed(1)}px`,
  )

  /*
   * 记下这张参考卡的外观，供后面「我的」页比对（1.14.1）。
   *
   * 用户的要求是「今天吃这个的卡片也很丑，参考图 3 这个 ui」，图 3 就是这张深色卡。
   * 比对放在「我的」页那一段做，这里只负责把基准量出来。
   */
  REF_CARD = await page.locator('.recipe').first().evaluate((el) => {
    const cs = getComputedStyle(el)
    return {
      bg: cs.backgroundImage,
      radius: cs.borderRadius,
      h: Math.round(el.getBoundingClientRect().height),
    }
  })

  await page.locator('.recipe').first().click()
  await page.waitForTimeout(1500)
  const detailUrl = page.url()
  check('推荐卡片能点进详情页', /#\/recipes\/[^/]+$/.test(detailUrl), detailUrl.replace(BASE, ''))
  const detailText = await page.locator('body').innerText()
  check(
    '详情页是这道菜本身且有做法',
    detailText.includes(cardName) && !/还没写做法|暂无做法/.test(detailText),
    `${cardName} @ ${detailUrl.replace(BASE, '')}`,
  )
  await page.goBack({ waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await shot('06-ingredients')
}

// 7. 候选池页已删除；启用 / 停用开关搬到菜谱卡上（收藏按钮左边）
//
// 这一页原先列的就是那 518 道菜 —— 和菜谱页是同一份数据、同一批菜名，
// 两页重复到只差一个启用开关。用户的原话：「我的菜谱和候选池管理有点重复了，
// 把候选池管理删了吧，那个启用停用按钮改到我的菜谱，菜品页收藏按钮左边即可」。
//
// 所以这里断言的是「页没了 + 开关在菜谱页 + 开关真的能停用」，
// 而不是把旧断言删掉了事 —— 停用仍然要有效，否则转盘会抽到用户明确关掉的菜。
await page.goto(BASE + '/#/recipes', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)

const poolRoute = await page.evaluate(async () => {
  location.hash = '#/pool'
  await new Promise((r) => setTimeout(r, 600))
  return {
    hash: location.hash,
    // 候选池页的特征元素，一个都不该有
    poolGroup: document.querySelectorAll('.pool-group').length,
    jump: document.querySelectorAll('.jump__item').length,
  }
})
check(
  '候选池页已删除（/pool 不再渲染）',
  poolRoute.poolGroup === 0 && poolRoute.jump === 0,
  `pool-group=${poolRoute.poolGroup} jump=${poolRoute.jump} hash=${poolRoute.hash}`,
)

await page.goto(BASE + '/#/recipes', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)

/*
 * 开关四代演进，断言跟着改：
 *   1.9.3  40×24 圆角滑块，**不写字** → 用户「菜品的按钮没提示不知道作用」
 *   1.9.4  前半「启用 ｜ 停用」两段并排 → 用户「文字占位置太多，效果太差了」
 *   1.9.4末 单药丸按钮，只显示**当前**状态（两个字）→ 用户否掉加「已」
 *   1.9.5  和收藏星同尺寸的圆形，星在上、开关在下 →
 *          用户「启停按钮也做成和收藏按钮一样大小的圆形，统一一下，
 *          然后上下排列，菜谱页是一样的，复用，别又搞几套代码」
 *
 * 现在断言五件事，每件都对应一次真实返工：
 *   1. 选择器 .seg 还在（别再变回 .turn 那种无字滑块）；
 *   2. 文字只有**两个字**，且是「启用」或「停用」其一 ——
 *      「已启用」那种三个字也被用户否过（「加个已，按钮太长了」）；
 *   3. 状态从 role=switch + aria-checked 读，不靠猜颜色；
 *   4. **和收藏星等大**（34×34，圆角 50%）—— 用户要的「统一一下」；
 *   5. 在收藏星**下面**（1.9.5 从「左边」改过来）。
 *
 * 第 4、5 条是同一个设计的两面：横排两个圆会让这一组宽 76px，
 * 压掉菜名和「看做法」的宽度；竖排一列只有 34px。
 */
const switchCount = await page.locator('.recipe .seg').count()
check('菜谱卡上有启用开关', switchCount > 0, `开关数=${switchCount}`)

// 文字必须真的写出来，而且只能两个字；光有 aria-label 不算（用户看的是屏幕）
const words = await page.evaluate(() => {
  const seg = document.querySelector('.recipe .seg')
  if (!seg) return { text: '', len: 0, ok: false }
  const text = (seg.textContent || '').trim()
  return {
    text,
    len: text.length,
    ok: (text === '启用' || text === '停用') && text.length === 2,
  }
})
check(
  '启用开关写着「启用」或「停用」两个字',
  words.ok,
  `读到「${words.text}」长度 ${words.len}`,
)

/*
 * 开关不再是「细胶囊」，而是和收藏星一样大的圆（1.9.5）。
 *
 * 上一代的口径是「比两段式 84px 窄，≤60px」；现在是「和星**等大**」，
 * 所以从「宽度上限」改成「两个控件尺寸相等 + 圆角 50%」。
 * 只卡宽度不够：一个 34×26 的胶囊宽度也是 34，但肉眼一看就不是一类东西。
 */
{
  const size = await page.evaluate(() => {
    const card = document.querySelector('.recipe')
    const seg = card?.querySelector('.seg')
    const fav = card?.querySelector('.favbtn')
    if (!seg || !fav) return { ok: false, why: `.seg=${!!seg} .favbtn=${!!fav}` }
    const s = seg.getBoundingClientRect()
    const f = fav.getBoundingClientRect()
    return {
      ok:
        Math.abs(s.width - f.width) < 0.5 &&
        Math.abs(s.height - f.height) < 0.5 &&
        Math.round(s.width) === 34,
      segW: +s.width.toFixed(1),
      segH: +s.height.toFixed(1),
      favW: +f.width.toFixed(1),
      favH: +f.height.toFixed(1),
      radius: getComputedStyle(seg).borderRadius,
    }
  })
  check(
    '启用开关和收藏星等大（34×34 的圆）',
    size.ok && size.radius === '50%',
    size.why ?? `开关 ${size.segW}×${size.segH} 收藏 ${size.favW}×${size.favH} 圆角 ${size.radius}`,
  )
}

/*
 * 开关在收藏星**下面**（1.9.5）。
 *
 * 用户先说过「收藏按钮上移一部分，启用按钮做到收藏下面」，
 * 后来又说「启停按钮也做成……圆形，统一一下，然后上下排列」。
 * 两句话是同一件事：一列两个圆，星在上。
 *
 * 顺带守一条：这一列只有 34px 宽 —— 一旦有人把它们改回横排，
 * 宽度立刻变成 76px，菜名可用的宽度就少掉 42px。
 */
const orderOk = await page.evaluate(() => {
  const card = document.querySelector('.recipe')
  if (!card) return { ok: false, why: '没有 .recipe' }
  const sw = card.querySelector('.seg')
  const fav = card.querySelector('.favbtn')
  if (!sw || !fav) return { ok: false, why: `.seg=${!!sw} .favbtn=${!!fav}` }
  const acts = card.querySelector('.dish-actions')
  return {
    ok:
      sw.getBoundingClientRect().top > fav.getBoundingClientRect().top + 2 &&
      Math.round(acts.getBoundingClientRect().width) === 34,
    swTop: Math.round(sw.getBoundingClientRect().top),
    favTop: Math.round(fav.getBoundingClientRect().top),
    actsW: Math.round(acts.getBoundingClientRect().width),
  }
})
check(
  '启用开关在收藏星下面（整组只有 34px 宽）',
  orderOk.ok,
  orderOk.why ?? `开关 top=${orderOk.swTop} 收藏 top=${orderOk.favTop} 整组宽 ${orderOk.actsW}px`,
)

// 卡片不能被这一组撑破：宽了会折行，折行后整组竖排会跟文字挤在一起。
{
  const fit = await page.evaluate(() => {
    const card = document.querySelector('.recipe')
    const seg = card?.querySelector('.seg')
    if (!card || !seg) return { ok: false, why: '找不到卡片或开关' }
    const sr = seg.getBoundingClientRect()
    return {
      // 等高两行：34 + 7 + 34 = 75，允许 ±2 的舍入
      ok: card.scrollWidth <= card.clientWidth + 1 && sr.height <= 36,
      cardW: Math.round(card.getBoundingClientRect().width),
      scrollW: card.scrollWidth,
      clientW: card.clientWidth,
      segW: Math.round(sr.width),
      segH: Math.round(sr.height),
    }
  })
  check(
    '开关没有撑破卡片',
    fit.ok,
    fit.why ?? `卡 ${fit.cardW} 内容 ${fit.scrollW}/${fit.clientW} 开关 ${fit.segW}×${fit.segH}`,
  )
}

// 停用必须真的生效：aria-checked 翻成 false，文字跟着变成「停用」。
{
  const firstSeg = page.locator('.recipe .seg').first()
  const wasOn = await firstSeg.getAttribute('aria-checked')
  const beforeText = (await firstSeg.innerText()).trim()
  await firstSeg.click()
  await page.waitForTimeout(600)
  const nowOn = await firstSeg.getAttribute('aria-checked')
  const nowText = (await firstSeg.innerText()).trim()
  check(
    '启用开关能切换（点一下变停用）',
    wasOn === 'true' && nowOn === 'false' && nowText === '停用',
    `${beforeText}(${wasOn}) → ${nowText}(${nowOn})`,
  )
  // 切回来，别让后面的断言抽不到菜
  await firstSeg.click()
  await page.waitForTimeout(500)
  const restored = await firstSeg.getAttribute('aria-checked')
  const restoredText = (await firstSeg.innerText()).trim()
  check(
    '启用开关能切回启用',
    restored === 'true' && restoredText === '启用',
    `恢复=${restored} 文字=${restoredText}`,
  )
}
await shot('07-recipes-switch')

// 8. 我的页
await page.goto(BASE + '/#/my', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const myText = await page.locator('body').innerText()
// 候选池页已经整个删掉，所以哪里都不该再有 /pool 链接（菜单、统计卡、设置页都不会有）。
const poolLinks = await page.locator('a[href*="/pool"]').count()
check('全站不再有候选池入口', poolLinks === 0, `pool 链接数=${poolLinks}`)
// 安装入口从「页面顶部横幅」挪进了设置页（顶部横幅会把整页顶出屏幕，见 §3.1）。
// 所以这里断言的是「我的页能进设置」，安装本体在下一段单独验。
check('我的页有设置入口', myText.includes('设置'), myText.slice(0, 200))
check('我的页有数据本地声明', /本地/.test(myText))
// 版本号必须真的渲染出来。注入失效时会显示 vundefined，或者整行消失 ——
// 这是「知道手机上装的是哪一版」的唯一入口，坏了必须能被发现。
const versionText = await page.locator('.version').innerText().catch(() => '')
check('我的页显示版本号', /^v\d+\.\d+\.\d+$/.test(versionText.trim()), `实际：${versionText || '(无)'}`)

/*
 * 统计卡 1.9.5 从三格改成两格。
 *
 * 第一格原本是「饮食记录」，跳 /logs —— 记录功能下架后那一格既没有数据
 * 也没有去处。删掉之后如果 CSS 还按 `repeat(3, 1fr)` 排，两格只占 2/3 宽度、
 * 右边空一条，看起来像第三格没加载出来。所以既数个数，也量是否铺满。
 */
{
  const stats = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.stats .stat')]
    const wrap = document.querySelector('.stats')
    const wrapW = wrap ? Math.round(wrap.getBoundingClientRect().width) : 0
    return {
      count: cards.length,
      labels: cards.map((el) => el.getAttribute('href')),
      sumW: Math.round(cards.reduce((a, el) => a + el.getBoundingClientRect().width, 0)),
      wrapW,
      heights: cards.map((el) => Math.round(el.getBoundingClientRect().height)),
    }
  })
  check('我的页统计卡是两格', stats.count === 2, `实际 ${stats.count} 格`)
  check(
    '两格统计卡铺满整行（不是按 3 格留空）',
    stats.wrapW > 0 && stats.sumW >= stats.wrapW * 0.9,
    `卡宽和 ${stats.sumW}px / 容器 ${stats.wrapW}px`,
  )
  check(
    '两张统计卡等高',
    stats.heights.length === 2 && Math.abs(stats.heights[0] - stats.heights[1]) <= 2,
    `高 ${stats.heights.join('/')}`,
  )
  check(
    '统计卡不再指向记录页',
    !stats.labels.some((h) => (h || '').includes('/logs')),
    stats.labels.join(' '),
  )
}
check('我的页不再提饮食记录', !/饮食记录|今天记了|[0-9]+ 条记录/.test(myText), myText.slice(0, 200))

/*
 * GitHub 外链（1.14.0）。
 *
 * 这一条护的是一个**真出过的 bug**：给 ListRow 加 href 支持时，我一开始
 * 把 `:to` / `:href` / `:target` / `:rel` 四样全都绑上、用不上的给
 * `undefined`。结果站内那行（设置）渲染成 `<a>` 却没有 href ——
 * 显式的 href="undefined" 作为透传属性盖掉了 RouterLink 自己算的 href。
 *
 * 症状极隐蔽：鼠标点还能跳（RouterLink 绑了自己的 click 调 router.push），
 * 截图正常、点击测试全绿，只有键盘 Enter / 中键新窗口 / 右键「在新标签页
 * 打开」失效。所以这里断言的是**属性本身**，不是「点了能跳」。
 */
{
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.menu .listrow')].map((el) => ({
      text: el.innerText.replace(/\s+/g, ' ').trim(),
      href: el.getAttribute('href'),
      target: el.getAttribute('target'),
      rel: el.getAttribute('rel'),
      svg: !!el.querySelector('svg'),
    })),
  )
  const settingsRow = rows.find((r) => r.text.includes('设置'))
  const ghRow = rows.find((r) => r.text.includes('GitHub'))
  check(
    '设置行是站内链接且 href 没被 href=undefined 顶掉',
    !!settingsRow && settingsRow.href === '#/settings',
    `href=${settingsRow ? settingsRow.href : '(无设置行)'}`,
  )
  check(
    'GitHub 行指向本仓库并新窗口打开',
    !!ghRow &&
      ghRow.href === 'https://github.com/fanggafa/what-to-eat' &&
      ghRow.target === '_blank' &&
      /noopener/.test(ghRow.rel || ''),
    ghRow ? `href=${ghRow.href} target=${ghRow.target} rel=${ghRow.rel}` : '(无 GitHub 行)',
  )
  // 没有哪个 emoji 是 GitHub 标志，这一行必须是画出来的 SVG
  check('GitHub 行用 SVG 图标（不是 emoji）', !!ghRow && ghRow.svg, `svg=${ghRow ? ghRow.svg : '(无)'}`)

  /*
   * 行尾那个指向右侧的三角，1.14.1 起是画出来的 `ChevronIcon`，不是字符 `›`。
   *
   * 用户原话「看做法和查看完整做法的按钮或者是文字提示太丑了」——
   * `›`（U+203A）在中文字体里落到全角字形上，比旁边的 12px 正文更粗、基线更靠下，
   * 和菜名、hint 放在一行里怎么也对不齐。四处入口现在共用同一套画出来的箭头。
   */
  const rowArrow = await page.evaluate(() => {
    const a = document.querySelector('.listrow__arrow')
    if (!a) return null
    return {
      tag: a.tagName,
      path: a.querySelector('path')?.getAttribute('d') || '',
      // 向右 = 绕原点转 -90°
      rotated: getComputedStyle(a).transform !== 'none',
      literal: document.body.innerText.includes('›'),
    }
  })
  check(
    '列表行的右箭头是画出来的 SVG（不是字符 ›）',
    !!rowArrow && rowArrow.tag === 'svg' && rowArrow.path === 'M2.5 4.5 6 8l3.5-3.5',
    rowArrow ? `${rowArrow.tag} path=${rowArrow.path}` : '(没找到 .listrow__arrow)',
  )
  check('列表行箭头朝右（转了 -90°）', !!rowArrow && rowArrow.rotated, `rotated=${rowArrow ? rowArrow.rotated : '-'}`)
  check('整页没有字面的 › 字符', !!rowArrow && !rowArrow.literal, `literal=${rowArrow ? rowArrow.literal : '-'}`)
}

/*
 * 今日推荐（1.14.0）。
 *
 * 加这一步是为了填平「我的」页下半屏的空白：改前内容到 368px 就结束，
 * 视口 844px。所以既要断言它存在、能抽出一道**启用的**菜，
 * 也要断言「换一道」真的换了、「看做法」指向详情页。
 */
{
  const s = await page.evaluate(() => {
    const card = document.querySelector('.suggest__card')
    const name = document.querySelector('.suggest__card .dishcard__name')
    const go = document.querySelector('.suggest__card .golink')
    return {
      hasSection: !!document.querySelector('.suggest'),
      name: name ? name.innerText.trim() : '',
      goHref: go ? go.getAttribute('href') : '',
      // 推荐卡里有两个按钮（收藏星 / 启用开关），点它们不该跳页
      btnCount: card ? card.querySelectorAll('button').length : 0,
      // 推荐区必须让页面底部明显下移（这就是「不单调」的可测形式）
      bottom: Math.round(document.querySelector('.version').getBoundingClientRect().bottom),
    }
  })
  check('我的页有今日推荐区', s.hasSection, `hasSection=${s.hasSection}`)
  check('今日推荐抽出了一道菜', s.name.length > 0, `菜名=${s.name || '(空)'}`)
  check(
    '推荐的「看做法」指向菜谱详情页',
    /^#\/recipes\/[^/]+$/.test(s.goHref),
    `href=${s.goHref}`,
  )
  check('推荐卡上有收藏星和启用开关', s.btnCount === 2, `按钮数=${s.btnCount}`)
  /*
   * 页面高度下限。这不是「好看」的断言，是「下半屏不再是空白」的
   * 可测形式：改前内容只到 368px，现在要求至少 560px。
   * 数字取得保守（560 而不是实测 626），避免以后调字号就假红。
   */
  check('我的页内容明显变满（不再半屏空白）', s.bottom >= 560, `内容底部=${s.bottom}px`)

  // 「换一道」必须真的换。抽签有可能抽回同一道，所以最多试 3 次。
  const before = s.name
  let changed = false
  for (let i = 0; i < 3 && !changed; i++) {
    await page.locator('.suggest__reroll').click()
    await page.waitForTimeout(450)
    const now = await page.locator('.suggest__card .dishcard__name').innerText()
    changed = now.trim() !== before
  }
  check('「换一道」能换出一道不同的菜', changed, `起始=${before}`)

  /*
   * 点推荐卡里的收藏星**不能**把用户带进详情页。
   *
   * 这是我在实现时差点犯的错：一开始整张卡包了一层 router-link，
   * 星和启停两个 button 都在 <a> 里 —— 点星会冒泡到链接上，用户想收藏
   * 却被弹进详情页（而且 <a> 套 <button> 本身就是无效嵌套）。
   */
  const beforeClick = page.url()
  await page.locator('.suggest__card button').first().click()
  await page.waitForTimeout(600)
  check('点推荐卡上的星不会跳进详情页', page.url() === beforeClick, `URL=${page.url()}`)

  /*
   * 推荐卡必须和食材页「最佳匹配」是**同一套外观**（1.14.1）。
   *
   * 用户对本轮的原话是「今天吃这个的卡片也很丑，参考图 3 这个 ui」，
   * 图 3 就是食材页那张深色推荐卡 —— 他要的是照那张卡改，不是另画一张。
   *
   * 所以这里量的不是「好看」，是**两张卡一致**。只断底色不够：
   * 改前的 MyPage 卡是白底 + 42px 粉色整宽底栏，只把底色换成深色，
   * 「看起来像了」，但高度 266px（详情数据的每步是 60~90 字长段，
   * 而食材页是 22 字短句），比参考卡高出一半 —— 那条底栏省下来的高度
   * 又长回去了。所以底行入口、底色、圆角、高度差一起断。
   */
  const myCard = await page.locator('.suggest__card').evaluate((el) => {
    const cs = getComputedStyle(el)
    const foot = el.querySelector('.golink')
    const steps = el.querySelector('.dishcard__steps')
    return {
      bg: cs.backgroundImage,
      radius: cs.borderRadius,
      h: Math.round(el.getBoundingClientRect().height),
      footText: foot ? foot.innerText.trim() : '',
      // 底行入口的文字里不能再有字面的 › —— 箭头是画出来的 SVG
      hasChevron: !!(foot && foot.querySelector('svg')),
      stepsLines: steps
        ? steps.innerText.split('\n').map((s) => s.trim()).filter(Boolean).length
        : 0,
    }
  })
  check(
    '推荐卡和食材页「最佳匹配」同款深色底',
    !!REF_CARD && myCard.bg === REF_CARD.bg,
    `我的=${myCard.bg.slice(0, 46)} / 参考=${REF_CARD ? REF_CARD.bg.slice(0, 46) : '(未取到)'}`,
  )
  check(
    '推荐卡圆角与参考卡一致',
    !!REF_CARD && myCard.radius === REF_CARD.radius,
    `${myCard.radius} vs ${REF_CARD ? REF_CARD.radius : '(未取到)'}`,
  )
  /*
   * 高度差放 40px：两张卡的标签行数会差一行（推荐菜的口味标签多寡不定），
   * 那不是「两套 UI」，是内容本身不同。真正要挡的是「回退成长段落 / 整宽底栏」
   * —— 那种情况会差 60px 以上（实测 266 vs 173）。
   */
  check(
    '推荐卡高度没有比参考卡高太多（没退回长段落版）',
    !!REF_CARD && Math.abs(myCard.h - REF_CARD.h) <= 40,
    `我的=${myCard.h}px / 参考=${REF_CARD ? REF_CARD.h + 'px' : '(未取到)'}`,
  )
  check(
    '推荐卡只露前两步做法（和食材页同一条规则）',
    myCard.stepsLines >= 1 && myCard.stepsLines <= 2,
    `${myCard.stepsLines} 行`,
  )
  check(
    '推荐卡的「看做法」用画出来的箭头（不是字符 ›）',
    myCard.hasChevron && !myCard.footText.includes('›'),
    `svg=${myCard.hasChevron} text=${myCard.footText}`,
  )
}

await shot('08-my')

// 8b. 设置页：安装入口 + 候选池的唯一入口
await page.goto(BASE + '/#/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const settingsText = await page.locator('body').innerText()
check('设置页有安装入口', settingsText.includes('装成 App'), settingsText.slice(0, 160))
check('设置页有版本号', /v\d+\.\d+\.\d+/.test(settingsText))
// 候选池页已删除，所以设置页里那行「候选池管理」也一并没了 ——
// 那行指向的页面和菜谱页列同一份 518 道菜，只差一个启用开关，
// 开关现在搬到了菜谱卡和菜谱详情页上（收藏按钮左边）。
check('设置页不再有候选池入口', !settingsText.includes('候选池管理'), settingsText.slice(0, 160))
// 导出数据没用了：删掉它，免得留一个点了没反馈的按钮。
check('设置页不再有导出数据', !settingsText.includes('导出'))
// 「清空饮食记录」1.9.5 删掉了：记录功能整体下架，没有记录可清。
// 这个按钮留着比不显示更糟 —— 点下去弹确认、再弹「已清空记录」，
// 但实际什么都不会变，用户会以为清了什么东西。
check('设置页不再有清空记录', !settingsText.includes('清空饮食记录'), settingsText.slice(0, 200))
{
  const clearBtn = await page.locator('.row--danger').count()
  check('设置页没有残留的危险操作行', clearBtn === 0, `.row--danger = ${clearBtn}`)
}

// 安装指引：一整块手风琴，收起时只留一行标题，点开才铺开三端步骤
const guideHead = page.locator('.guides__head')
check('设置页有「装成 App」折叠区', (await guideHead.count()) === 1)
const guideHeadText = await guideHead.innerText()
check(
  '折叠区标题写清用途与覆盖端',
  guideHeadText.includes('装成 App') && guideHeadText.includes('各端的安装步骤'),
  guideHeadText.replace(/\n/g, ' | '),
)
const openBefore = await page.locator('.guides__body').count()
check('安装指引默认收起（不占屏）', openBefore === 0, `展开了 ${openBefore} 块`)
const pressedBefore = await guideHead.getAttribute('aria-expanded')
await guideHead.click()
await page.waitForTimeout(400)
const openAfter = await page.locator('.guides__body').count()
const pressedAfter = await guideHead.getAttribute('aria-expanded')
check(
  '点标题能展开安装指引',
  openAfter === 1 && pressedBefore !== pressedAfter,
  `展开=${openAfter} aria ${pressedBefore} → ${pressedAfter}`,
)

const guideSections = await page.locator('.guides__body .guide').count()
check('安装指引分 iPhone/安卓/电脑 三端', guideSections === 3, `段落 ${guideSections} 个`)
const guideText = await page.locator('.guides__body').innerText()
check(
  '安装指引含三端关键提示',
  ['Safari', '添加到主屏幕', '自带浏览器', '安装应用'].every((k) => guideText.includes(k)),
  guideText.slice(0, 220).replace(/\n/g, ' | '),
)
check('安装指引标出当前设备', guideText.includes('当前设备'))
await shot('08b-settings')

await guideHead.click()
await page.waitForTimeout(300)
check('再点一下能收起安装指引', (await page.locator('.guides__body').count()) === 0)

// 8c. 转盘页必须一屏放得下（图一的回归）
// 顶部安装横幅曾经把整页顶出可视区，只剩一条滚动缝，所以这条要守住：
// 无结果、有结果两种状态都不能溢出。
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForSelector('.wheel-wrap canvas', { timeout: 15000 })
await page.waitForTimeout(600)
const idleOverflow = await page.evaluate(
  () => document.documentElement.scrollHeight - window.innerHeight,
)
check('转盘页无结果时不溢出', idleOverflow <= 2, `溢出 ${idleOverflow}px`)
const idleNav = await page.evaluate(() => {
  const nav = document.querySelector('.nav').getBoundingClientRect()
  return Math.round(nav.bottom)
})
check('底部导航在视口内', idleNav <= 844 + 1, `nav.bottom=${idleNav}`)
const wheelCanvasBox = await page.locator('.wheel-wrap canvas').boundingBox()
if (wheelCanvasBox) {
  await page.mouse.click(
    wheelCanvasBox.x + wheelCanvasBox.width / 2,
    wheelCanvasBox.y + wheelCanvasBox.height / 2,
  )

  /*
   * 结果必须是「转盘停稳之后」才弹出来的浮层。
   *
   * 早先 spinNow 一开始就把 resultDish 赋值了，卡片在动效启动那一刻就挂出来，
   * 用户的观感是「还没停就出结果」。动画时长 2.8–3.3s，这里在 1.2s 处采样：
   * 那一刻必须还没有弹窗，3.6s 之后必须有。
   */
  await page.waitForTimeout(1200)
  const early = await page.locator('.result-mask').count()
  await page.waitForTimeout(2400)
  const late = await page.locator('.result-mask').count()
  check('结果等转盘停稳才弹出', early === 0 && late === 1, `1.2s=${early} 3.6s=${late}`)

  const resultOverflow = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  )
  check('转盘页有结果时不溢出', resultOverflow <= 2, `溢出 ${resultOverflow}px`)

  /*
   * 结果卡上的收藏只增不撤。
   *
   * 转盘是「今天吃哪道」的一次决定，抽到没收藏过的顺手收下很自然；
   * 但在这儿取消就成了「刚收下又反悔」，取消收藏归菜谱页。
   *
   * 断言写成「连点两次之后必定是实心，且最后一次提示含『已经收藏』」，
   * 不依赖这道菜进来时的初始状态 —— 抽到哪道是随机的，
   * 前面食材页那段也可能已经收藏过它：
   *   · 起初未收藏：第一次收下（提示「已收藏」），第二次「已经收藏过了」
   *   · 起初已收藏：两次都只提示「已经收藏过了」
   * 两种情况第二次点完都必须是实心。要是还留着 toggle 的语义，第二次就变空了。
   *
   * 顺带守住那个快照 bug：`wheelDishes` 存的是开转那一刻的对象，
   * 收藏后没按 id 回填的话星标会点了没反应 —— 下面「仍是实心」这条会直接挂。
   */
  const resultFav = page.locator('.result .dish-actions .favbtn')
  await resultFav.click()
  await page.waitForTimeout(400)
  await resultFav.click()
  await page.waitForTimeout(500)
  const favStillOn = await resultFav.evaluate((el) => el.classList.contains('favbtn--on'))
  const favToast = await page.evaluate(
    () => document.querySelector('.toast')?.textContent?.trim() ?? '',
  )
  check(
    '结果卡收藏后不能取消（只提示已收藏）',
    favStillOn && /已经收藏/.test(favToast),
    `连点两次后实心=${favStillOn} 提示=「${favToast}」`,
  )

  /*
   * 结果卡上也能启用 / 停用（1.9.4 新增，1.9.5 随开关改版一并调整）。
   *
   * 开关现在是**和收藏星同尺寸的圆**：只写当前状态的两个字（「启用」/「停用」），
   * 状态另由 role=switch + aria-checked + 实心/描边表达。
   * 上一代「启用 ｜ 停用」两段式在这个位置上量出 84px、
   * 吃掉动作行 42% 的宽度，把主按钮挤到折行 —— 用户的原话是
   * 「文字占位置太多，效果太差了」。
   *
   * 停用之后这道菜不会被再抽到，但**当前这张卡不能关** ——
   * 用户可能只是想让下次别再抽到它，这顿还是想吃。
   * 所以最后一条断言是「卡还开着」，不是「卡关了」。
   *
   * 布局这次一并改了口径（1.9.5）：早先量「动作行总高 ≤40」，
   * 因为那时主按钮和两个控件横排，谁把行撑高就说明谁在抢宽度。
   * 现在控件竖排一列（34+7+34=75），整行 75px 是**正常**的，
   * 再拿 40 去卡只会误报 —— 改守「主按钮自己的排版没被挤坏」。
   */
  const resultSeg = page.locator('.result .dish-actions .seg')
  check('结果卡上有启用开关', (await resultSeg.count()) === 1)
  const segText = (await resultSeg.innerText()).trim()
  check(
    '结果卡开关只写「启用」或「停用」两个字',
    segText === '启用' || segText === '停用',
    `读到「${segText}」（${segText.length} 字）`,
  )
  /*
   * 三件事一次量完，对应三句用户原话：
   *   「收藏按钮上移一部分，启用按钮做到收藏下面」→ 星在上、开关在下；
   *   「启停按钮也做成和收藏按钮一样大小的圆形，统一一下」→ 34×34 且同尺寸；
   *   「别又搞几套代码」→ 三处共用 DishActions，这里量到的就是同组件产物。
   *
   * 顺带守一条：这一列必须只有 34px 宽。它现在占的是卡头右上角，
   * 宽一点就会把菜名和标签挤窄。
   */
  const stackGeom = await page.evaluate(() => {
    const acts = document.querySelector('.result .dish-actions')
    const star = document.querySelector('.result .dish-actions .favbtn')
    const seg = document.querySelector('.result .dish-actions .seg')
    if (!acts || !star || !seg) return { ok: false, why: '缺控件' }
    const s = star.getBoundingClientRect()
    const g = seg.getBoundingClientRect()
    const ax = acts.getBoundingClientRect()
    const btn = document.querySelector('.result__actions .btn--primary')
    const br = btn ? btn.getBoundingClientRect() : null
    const card = document.querySelector('.result')
    const cr = card ? card.getBoundingClientRect() : null
    return {
      starW: +s.width.toFixed(1),
      starH: +s.height.toFixed(1),
      segW: +g.width.toFixed(1),
      segH: +g.height.toFixed(1),
      segTop: Math.round(g.top),
      starTop: Math.round(s.top),
      actsW: Math.round(ax.width),
      actsRight: Math.round(ax.right),
      actsTop: Math.round(ax.top),
      radius: getComputedStyle(seg).borderRadius,
      btnW: br ? Math.round(br.width) : 0,
      btnH: br ? Math.round(br.height) : 0,
      btnRight: br ? Math.round(br.right) : 0,
      btnTop: br ? Math.round(br.top) : 0,
      cardRight: cr ? Math.round(cr.right) : 0,
    }
  })
  check(
    '结果卡星在上、开关在下（一列 34px）',
    stackGeom.segTop > stackGeom.starTop + 2 && stackGeom.actsW === 34,
    `星 top=${stackGeom.starTop} 开关 top=${stackGeom.segTop} 整组宽 ${stackGeom.actsW}px`,
  )
  check(
    '结果卡启停按钮和收藏星等大（34×34 的圆）',
    stackGeom.starW === 34 &&
      stackGeom.segW === 34 &&
      stackGeom.segH === 34 &&
      stackGeom.radius === '50%',
    `星 ${stackGeom.starW}×${stackGeom.starH} 开关 ${stackGeom.segW}×${stackGeom.segH} 圆角 ${stackGeom.radius}`,
  )
  /*
   * 动作区在**卡头右上角**，不在底部按钮行里。
   *
   * 它原先和「看做法」挤在同一行：那列竖起来 75px 高，旁边的按钮 48px，
   * 于是右边探出 44px、上下各错一截 —— 用户截图说「这个排版好难看」。
   * 现在走 `DishCard` 的 `#action` 插槽，和菜谱页、详情页同一个位置。
   *
   * 两条几何不变量：
   *   actsTop < btnTop —— 它必须在主按钮上方（在卡头里，不在按钮行里）；
   *   actsRight === btnRight —— 右边界对齐卡内容边，别又探出去。
   */
  check(
    '结果卡动作区在卡头右上角、右边界和主按钮对齐',
    stackGeom.actsTop < stackGeom.btnTop && stackGeom.actsRight === stackGeom.btnRight,
    `动作区 right=${stackGeom.actsRight} top=${stackGeom.actsTop}；主按钮 right=${stackGeom.btnRight} top=${stackGeom.btnTop}`,
  )
  check(
    '主按钮独占一行（≥220px、48px 高，没折行）',
    stackGeom.btnW >= 220 && stackGeom.btnH === 48,
    `看做法 ${stackGeom.btnW}×${stackGeom.btnH}`,
  )
  // 结果卡整体放大过：卡宽要接近转盘宽度（358），不能再缩在 340 以内
  const resultCardW = await page.evaluate(() =>
    Math.round(document.querySelector('.result')?.getBoundingClientRect().width ?? 0),
  )
  check(
    '结果卡宽度放大到 ≥340px（和转盘同宽）',
    resultCardW >= 340,
    `卡宽 ${resultCardW}px（改版前上限 340，实测常为 340 以下）`,
  )

  // 点一下切到停用
  await resultSeg.click()
  await page.waitForTimeout(700)
  const afterDisable = await page.evaluate(() => ({
    checked: document.querySelector('.result .dish-actions .seg')?.getAttribute('aria-checked'),
    text: document.querySelector('.result .dish-actions .seg')?.textContent?.trim(),
    toast: document.querySelector('.toast')?.textContent?.trim() ?? '',
    stillOpen: !!document.querySelector('.result'),
  }))
  check(
    '结果卡能停用且说清后果',
    afterDisable.checked === 'false' &&
      afterDisable.text === '停用' &&
      /不会出现在转盘里/.test(afterDisable.toast),
    `aria-checked=${afterDisable.checked} 文字=「${afterDisable.text}」 提示=「${afterDisable.toast}」`,
  )
  check('停用后结果卡不关（这顿还想吃）', afterDisable.stillOpen)
  // 再点一下启用回来，免得影响后面的断言
  await resultSeg.click()
  await page.waitForTimeout(500)
  const reEnabled = await resultSeg.getAttribute('aria-checked')
  const reText = (await resultSeg.innerText()).trim()
  check(
    '结果卡能再启用回来',
    reEnabled === 'true' && reText === '启用',
    `aria-checked=${reEnabled} 文字=「${reText}」`,
  )

  // 点空白处收起弹窗，应当回到转盘，且「再转一次」还在（转盘已经停在某格上）
  await page.mouse.click(195, 40)
  await page.waitForTimeout(500)
  const closed = await page.locator('.result-mask').count()
  const againVisible = await page.locator('.spin-again').count()
  check('点空白处收起结果回到转盘', closed === 0 && againVisible === 1, `弹窗=${closed} 再转=${againVisible}`)

  // 「再转一次」必须水平居中。.btn 是 inline-flex，margin:auto 不生效，
  // 一旦有人改回 margin-left/right，按钮会贴在左边（实测过左 16 / 右 54）。
  const againCentered = await page.evaluate(() => {
    const el = document.querySelector('.spin-again')
    if (!el) return { ok: false, why: '没找到 .spin-again' }
    const r = el.getBoundingClientRect()
    const left = r.left
    const right = window.innerWidth - r.right
    return { ok: Math.abs(left - right) <= 2, left: Math.round(left), right: Math.round(right) }
  })
  check('再转一次水平居中', againCentered.ok, `左 ${againCentered.left} / 右 ${againCentered.right}`)
}
await shot('08c-wheel-fit')

// 采样 canvas 里指针正下方那一小条的颜色，就能知道转盘停在了哪个扇区。
// 只比 toDataURL 长度是不够的 —— 画布倒着转回去同样会让像素变化，
// 之前就是靠那种断言把「第三次没转起来」漏掉的。
async function pointerSector() {
  return page.evaluate(() => {
    const c = document.querySelector('.wheel-wrap canvas')
    if (!c) return null
    const ctx = c.getContext('2d')
    const dpr = c.width / c.getBoundingClientRect().width
    const cx = c.width / 2
    // 指针在顶部，取半径 0.6 处的一点
    const r = (c.height / 2) * 0.6
    const d = ctx.getImageData(Math.round(cx), Math.round(c.height / 2 - r), 1, 1).data
    return `${d[0]},${d[1]},${d[2]}`
  })
}

// 连转 3 次，每次都必须是「换了个扇区」且能停下来。
// 真正的方向数学由 scripts/check-wheel.mjs 断言；这里验端到端确实在动。
const settleSectors = [await pointerSector()]
for (let i = 0; i < 3; i++) {
  const again = page.locator('.spin-again')
  if (!(await again.count())) break
  await again.click()
  await page.waitForTimeout(3900)
  settleSectors.push(await pointerSector())
  // 结果弹窗会盖住「再转一次」，收起后才能点下一轮
  if (await page.locator('.result-mask').count()) {
    await page.mouse.click(195, 40)
    await page.waitForTimeout(500)
  }
}
const distinct = new Set(settleSectors.filter(Boolean)).size
check(
  '连续再转都能停下且落到扇区',
  settleSectors.every(Boolean) && distinct >= 2,
  `落点 ${settleSectors.join(' → ')}（${distinct} 种）`,
)

// 8d. 转盘页的筛选抽屉：分组顺序 + 选项齐全
// 用户报过两件事：分类排在口味后面（勾完四个口味才发现下面还有分类），
// 以及「这里面的筛选项应该是全的吧」。所以这两件都断言住。
// 注意必须放在「连续再转」之后：这一段会重载页面，把转盘结果状态清掉。
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForSelector('.filter-bar', { timeout: 15000 })
await page.locator('.filter-bar').click()
await page.waitForSelector('.drawer', { timeout: 5000 })
await page.waitForTimeout(400)

const drawerGroups = await page.locator('.drawer .group__title').allInnerTexts()
// 三组的顺序是「由宽到窄」：先定时段，再定哪类菜，最后定味道。
// 1.9.1 之前这里还有第四组「食材」，删掉后顺序断言也跟着收成三组。
check(
  '筛选抽屉分组顺序是 时段 → 菜品分类 → 口味',
  drawerGroups.map((s) => s.trim()).join('→') === '时段→菜品分类→口味',
  drawerGroups.join('→'),
)

// 选项必须齐全：面板上每个 chip 都要能在常量里对上，且不能缺项。
// 数值来自 src/types（口味 12 / 分类 10），check:data 另有一条
// 「每一项都真能筛出菜」的断言，两边合起来才算「全且能用」。
const drawerChips = await page.evaluate(() => {
  const out = {}
  for (const g of document.querySelectorAll('.drawer .group')) {
    const title = g.querySelector('.group__title')?.textContent?.trim() ?? ''
    out[title] = [...g.querySelectorAll('.chip')].map((c) => c.textContent.trim())
  }
  return out
})
check(
  '筛选抽屉口味齐全（12 项）',
  (drawerChips['口味'] ?? []).length === 12,
  `${(drawerChips['口味'] ?? []).length} 项：${(drawerChips['口味'] ?? []).join(',')}`,
)
check(
  '筛选抽屉分类齐全（10 项）',
  (drawerChips['菜品分类'] ?? []).length === 10,
  `${(drawerChips['菜品分类'] ?? []).length} 项：${(drawerChips['菜品分类'] ?? []).join(',')}`,
)
check(
  '分类里没有和时段打架的标签',
  !(drawerChips['菜品分类'] ?? []).some((t) => ['早餐', '儿童餐', '孕妇餐'].includes(t)),
  (drawerChips['菜品分类'] ?? []).join(','),
)
// 1.9.1 起筛选抽屉里没有「食材」这一组了：数据模型的 ingredients 维度一起删掉。
// 六个大类每个都命中一百多道菜，勾了几乎筛不掉什么；真要按食材挑，食材页能点到具体项。
check(
  '筛选抽屉不再有食材分组',
  (drawerChips['食材'] ?? []).length === 0,
  `分组：${Object.keys(drawerChips).join(',')}`,
)

// 剩下的每一个维度都必须真能筛出菜 —— 勾一项之后候选数要变小且不为 0。
// 早先「食材」这一维就栽在这里：面板给大类、数据存具体食材，includes 永远为假，
// 点下去候选数变 0，不报错、不崩，只是没反应，最难发现的那一类。
const totalBefore = await page.locator('.filter-bar__count').innerText()
const tasteChip = page
  .locator('.drawer .group')
  .filter({ has: page.locator('.group__title', { hasText: '口味' }) })
  .locator('.chip', { hasText: '清淡' })
  .first()
await tasteChip.click()
await page.waitForTimeout(200)
await page.locator('.drawer .btn--primary').click()
await page.waitForTimeout(600)
const totalAfter = await page.locator('.filter-bar__count').innerText()
const nBefore = Number((totalBefore.match(/\d+/) ?? [0])[0])
const nAfter = Number((totalAfter.match(/\d+/) ?? [0])[0])
check('勾口味能筛出菜（不是 0 道）', nAfter > 0 && nAfter < nBefore, `${totalBefore} → ${totalAfter}`)
await shot('08d-filter-drawer')

// 顶栏必须是圆角浮动卡片，不能是通栏方板。
// 早先 margin:0 -16px + 无圆角，详情/编辑/设置几个页面顶上都是方角横条。
// 测量对象原先用候选池页，那一页已经删掉，改用设置页（同样是带 TopBar 的子页）。
await page.goto(BASE + '/#/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const barGeo = await page.evaluate(() => {
  const el = document.querySelector('.topbar')
  if (!el) return { ok: false, why: '没有 .topbar' }
  const cs = getComputedStyle(el)
  const r = el.getBoundingClientRect()
  return {
    radius: parseFloat(cs.borderTopLeftRadius) || 0,
    inset: Math.round(r.left),
    width: Math.round(r.width),
    vw: window.innerWidth,
  }
})
check(
  '顶栏是有圆角的浮动卡片',
  barGeo.radius >= 8 && barGeo.inset > 0 && barGeo.width < barGeo.vw,
  `圆角 ${barGeo.radius} / 左 ${barGeo.inset} / 宽 ${barGeo.width} / 屏 ${barGeo.vw}`,
)

// 菜谱页：卡片自带收藏按钮；筛选只留口味/分类，常用项优先、其余收进「更多」
await page.goto(BASE + '/#/recipes', { waitUntil: 'networkidle' })
await page.waitForTimeout(1100)
/*
 * 1.9.4 起卡片上的操作区统一由 `DishActions.vue` 渲染（开关 + 星标），
 * 不再是各页手写一套 `<button class="recipe__fav">`。
 * 所以这里跟着改成组件里的真实类名 —— 选择器过时会让这条断言永远为 0，
 * 看着是 FAIL，其实是被重构甩掉了的探针（这轮就是这么挂了一次）。
 *
 * 顺带多查一件事：操作区里应当**同时**有开关和星标。
 * 只数星标的话，将来有人把开关删了这条照样绿。
 */
const favBtnCount = await page.locator('.recipe .dish-actions .favbtn').count()
check('菜谱卡片有收藏按钮', favBtnCount > 0, `按钮数 ${favBtnCount}`)
const segInCard = await page.locator('.recipe .dish-actions .seg').count()
check(
  '菜谱卡片的操作区=开关+星标（共用 DishActions）',
  segInCard === favBtnCount,
  `开关 ${segInCard} / 星标 ${favBtnCount}`,
)

// 排序和「最近添加」都删了：加菜入口没了之后，最近添加永远是空的死区；
// 「按菜名」用户也看不懂为什么需要它。只剩「只看收藏」，单独做成一个开关。
const sortBtns = await page.locator('.filters__sort-btns').count()
check('排序按钮已删除', sortBtns === 0, `残留 ${sortBtns} 个`)
const favToggle = page.locator('.favtoggle')
check('只看收藏做成了独立开关', (await favToggle.count()) === 1)

const filterRows = await page.locator('.filters__label').allInnerTexts()
check(
  '菜谱页筛选只剩口味/分类',
  ['口味', '分类'].every((t) => filterRows.some((r) => r.trim() === t)) &&
    !filterRows.some((r) => r.trim() === '食材'),
  filterRows.join('/'),
)

// 行的顺序固定为 分类 → 口味。
// 1.9.1 之前是口味在前，用户要求对调：先想「吃哪一类」比先想「什么味道」更常见，
// 而且分类只有 10 个、口味 12 个，把短的那行放上面，两行都还能各自排成一行。
//
// 1.13.3 起标签是「分类」不是「菜品分类」：标签从独占一行改成和 chips 并排，
// 四字标签（48px）会把 chips 挤出 12px 而折行，两字（24px）才排得下。
// 抽屉里仍叫「菜品分类」—— 那里竖着排，没有宽度压力。
check(
  '菜谱页筛选顺序是 分类 → 口味',
  filterRows.map((r) => r.trim()).join('→') === '分类→口味',
  filterRows.join('→'),
)

/*
 * 筛选区必须压得够矮。
 *
 * 用户原话「这红框一块占了好多高度」：改之前是统计条两行 (39px)
 * 加两行「标签独占一行 + chips」各 48px，整块 156px，首卡被顶到 y=316。
 * 现在统计压成一行、标签与 chips 并排，390px 宽下整块 114px。
 * （1.13.6 把 chip 从 28px 抬到 34px 换掉了拥挤感，整块从 102 → 114px，
 *  仍在 120px 以内；360px 宽下同样是 114px，没有因为加高而折行。）
 * 卡 120px 上限，防止以后谁往这块里加东西又把它顶回去。
 */
{
  const filtersH = await page.locator('.filters').evaluate((el) => el.getBoundingClientRect().height)
  check('筛选区高度不超过 120px', filtersH <= 120, `实测 ${Math.round(filtersH)}px`)
  const rowWraps = await page.locator('.filters__chips:first-child').evaluateAll((els) =>
    els.map((el) => {
      const tops = [...el.children].map((c) => Math.round(c.getBoundingClientRect().top))
      return new Set(tops).size > 1
    }),
  )
  check('两行 chips 各自排成一行（没折行）', rowWraps.every((w) => !w), rowWraps.join(','))
}

/*
 * 菜谱页筛选 chip 必须和食材页是同一套外观（白底 + 淡粉描边 + 选中粉底）。
 *
 * 用户原话「菜谱也的筛选好丑，食材那个好看」：两页本来各写一套 ——
 * 菜谱页是 `--chip-fill` 实心粉块连成一排、看不出边界，食材页是白底淡边。
 * 现在共用全局 `.chip--outline`。这里锁住那条共享类真的挂上去了：
 * 不锁的话谁把 class 拿掉，页面只是「看着变丑」，测试还是全绿。
 */
{
  const chipSkin = await page.evaluate(() => {
    const normal = document.querySelector('.filters__chips .chip--outline:not(.chip--active)')
    const active = document.querySelector('.filters__chips .chip--outline.chip--active')
    const more = document.querySelector('.chip--more')
    if (!normal || !active) return null
    const bg = (el) => getComputedStyle(el).backgroundColor
    return {
      hasClass: !!normal,
      normalBg: bg(normal),
      normalBorder: getComputedStyle(normal).borderTopColor,
      activeBg: bg(active),
      moreBg: more ? bg(more) : null,
    }
  })
  check('菜谱页筛选 chip 用白底（不是实心粉块）', chipSkin?.normalBg === 'rgb(255, 255, 255)', chipSkin?.normalBg)
  check(
    '筛选 chip 有淡粉描边',
    /rgba\(249, 185, 200/.test(chipSkin?.normalBorder || ''),
    chipSkin?.normalBorder,
  )
  check('筛选 chip 选中态是粉底', chipSkin?.activeBg === 'rgb(255, 232, 238)', chipSkin?.activeBg)
  // 「更多」是开关不是选项，必须留在浅粉底上，不能跟着变白
  check('「更多」按钮仍是浅粉底', chipSkin?.moreBg === 'rgb(255, 232, 238)', chipSkin?.moreBg)

  // 食材页用的是同一条共享类 —— 两页一套逻辑，不是各写一遍
  await page.goto(BASE + '/#/ingredients', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const ingUsesShared = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.pane .chip')]
    if (!chips.length) return { total: 0, shared: 0 }
    return {
      total: chips.length,
      shared: chips.filter((c) => c.classList.contains('chip--outline')).length,
      bg: getComputedStyle(chips[0]).backgroundColor,
    }
  })
  check(
    '食材页 chip 也走同一条 .chip--outline',
    ingUsesShared.total > 0 && ingUsesShared.shared === ingUsesShared.total,
    `${ingUsesShared.shared}/${ingUsesShared.total}`,
  )
  // 食材页选中态曾经被 `.pane .chip` 的白底盖掉，锁住它真有底色
  await page.locator('.pane .chip').first().click()
  await page.waitForTimeout(300)
  const ingActiveBg = await page.evaluate(() => {
    const el = document.querySelector('.pane .chip--active')
    return el ? getComputedStyle(el).backgroundColor : null
  })
  check('食材页选中食材有粉底（不是只剩字色）', ingActiveBg === 'rgb(255, 232, 238)', ingActiveBg)
  await page.locator('.pane .chip').first().click()
  await page.waitForTimeout(200)

  await page.goto(BASE + '/#/recipes', { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
}

/*
 * 6. 卡片必须带菜品分类，且顺序是 分类 → 口味 → 餐段。
 *
 * 早先卡片只渲染 口味 + 餐段，分类只在筛选栏里有 —— 用户能按「汤羹」筛，
 * 筛完却看不出卡片为什么在里面。这条锁住三件事：分类出现了、排在最前、
 * 且卡片是同一套组件（菜谱页和食材页用同一个 .dishcard）。
 */
{
  const firstCard = page.locator('.recipe').first()
  const cardTags = await firstCard.locator('.dishcard__tags .tag').allInnerTexts()
  // 分类白名单：1.9.4 去掉「疗养餐」「夜宵」（场景/目的，不是这道菜是什么），
  // 新增「面食」「粉食」（从主食里拆出来的两个形态类）。
  const cats = ['家常菜', '减脂餐', '汤羹', '面食', '粉食', '主食', '下饭菜', '凉菜', '放纵餐', '甜品']
  const firstIsCategory = cats.includes(cardTags[0]?.trim() ?? '')
  check('菜谱卡显示菜品分类', cardTags.some((t) => cats.includes(t.trim())), cardTags.join('/'))
  check('卡上分类排在最前（分类 → 口味 → 餐段）', firstIsCategory, cardTags.join('/'))

  // 三处卡片必须是同一个组件，否则「同步」就是句空话
  const hasDishCard = (await page.locator('.recipe.dishcard').count()) > 0
  check('菜谱卡用的是统一的 DishCard 组件', hasDishCard)
}

/*
 * 7. 不能有「其他」分组，也不能有「自建」字样。
 *
 * 「其他」是老库残留标签（孕妇餐/儿童餐/早餐/快手菜，现有分类体系里已经不存在）
 * 被「取最具体分类」规则选中、又找不到对应分桶之后堆出来的。
 * 数据本身干净，根因是 SEED_VERSION 没跟着分类体系走 —— 这里锁住结果：
 * 菜谱页的分类筛选里不许出现「其他」，全页不许出现「自建」。
 *
 * 原先这段跑在候选池页上，那一页已经删掉（和菜谱页重复），改在菜谱页验。
 */
{
  await page.goto(BASE + '/#/recipes', { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  // 展开「更多」才能看到全部分类 chip，否则只验了常用的那 3 个
  const moreBtn = page.locator('.filters__more').first()
  if (await moreBtn.count()) {
    await moreBtn.click().catch(() => {})
    await page.waitForTimeout(400)
  }
  const chipTexts = await page.locator('.filters .chip, .filter-bar .chip').allInnerTexts().catch(() => [])
  check('分类里没有「其他」', !chipTexts.some((t) => t.includes('其他')), chipTexts.join('/'))
  const bodyText = await page.locator('body').innerText()
  check('页面不再出现「自建」字样', !/自建/.test(bodyText))
  // 快手菜已删除，任何地方都不该再露出来
  check('页面不再出现「快手菜」', !/快手菜/.test(bodyText))

  await page.goto(BASE + '/#/recipes', { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
}

// 筛选不能超出屏幕。用户报的就是这个：一屏塞不下的筛选项被切在右边，
// 后面的选项根本看不见。改成「常用 5 项 + 更多」两段之后，
// 默认态下所有可见 chip 的右边缘都必须落在视口内。
const chipOverflow = await page.evaluate(() => {
  const vw = document.documentElement.clientWidth
  const bad = [...document.querySelectorAll('.filters .chip')]
    .filter((el) => el.getBoundingClientRect().width > 0)
    .map((el) => ({ text: el.textContent.trim(), right: Math.round(el.getBoundingClientRect().right) }))
    .filter((c) => c.right > vw + 1)
  return { vw, bad }
})
check(
  '菜谱页筛选不超出屏幕',
  chipOverflow.bad.length === 0,
  `屏宽 ${chipOverflow.vw}，越界 ${JSON.stringify(chipOverflow.bad.slice(0, 3))}`,
)

// 「更多」必须真能展开出被折叠的选项，否则常用之外的筛选等于不存在。
const moreBtn = page.locator('.chip--more').first()
check('筛选有「更多」展开入口', (await moreBtn.count()) > 0)
if (await moreBtn.count()) {
  const beforeRest = await page.locator('.filters__chips--rest .chip').count()
  await moreBtn.click()
  await page.waitForTimeout(400)
  const afterRest = await page.locator('.filters__chips--rest .chip').count()
  check('点更多会展开其余筛选', afterRest > beforeRest, `${beforeRest} → ${afterRest}`)
  await moreBtn.click()
  await page.waitForTimeout(300)
}
await shot('09-recipes-filters')

/*
 * 8d. 记一道菜 → 买菜页按「主料 / 配菜 / 调料」分组
 *
 * 这条链路以前没有任何断言，于是两个 bug 都溜过去了：
 *   1. `addPlan` 把 Vue 的响应式数组直接塞进 IndexedDB，结构化克隆遇到
 *      Proxy 抛 DataCloneError，而转盘页 catch 成一句「记录失败，请重试」，
 *      界面上看不出原因；
 *   2. 买菜页一直用平铺列表，详情页早就分组了，两页口径不一致。
 * 所以这里从转盘真点一次「记下来」，再去买菜页读真实 DOM。
 */
{
  await page.goto(BASE + '/#/', { waitUntil: 'networkidle' })
  await page.waitForSelector('.wheel-wrap canvas', { timeout: 15000 })
  await page.waitForTimeout(700)

  // 从干净的清单开始，避免上一次运行的残留干扰计数
  await page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const q = indexedDB.open('what-to-eat-db')
      q.onsuccess = () => res(q.result)
      q.onerror = () => rej(q.error)
    })
    const tx = db.transaction(['plans', 'checks'], 'readwrite')
    tx.objectStore('plans').clear()
    tx.objectStore('checks').clear()
    await new Promise((res) => { tx.oncomplete = res })
    db.close()
  })
  await page.goto(BASE + '/#/', { waitUntil: 'networkidle' })
  await page.waitForSelector('.wheel-wrap canvas', { timeout: 15000 })
  await page.waitForTimeout(700)

  const wb = await page.locator('.wheel-wrap canvas').boundingBox()
  await page.mouse.click(wb.x + wb.width / 2, wb.y + wb.height / 2)
  await page.waitForSelector('.result-mask', { timeout: 15000 })
  await page.waitForTimeout(900)

  const saveBtn = page.locator('.result button', { hasText: /记下/ }).first()
  check('转盘结果卡有「记下来」按钮', (await saveBtn.count()) > 0)
  if (await saveBtn.count()) {
    await saveBtn.click()
    await page.waitForTimeout(1500)
    const toast = await page.evaluate(
      () => document.querySelector('.toast')?.textContent?.trim() ?? '',
    )
    /*
     * 必须确认**没报错**。
     *
     * 这里刻意断言「不含失败字样」而不是「含已记下」：提示文案以后可能改，
     * 但「记录失败，请重试」这个词是失败态的唯一出口，它出现就是真没存进去。
     */
    check(
      '记下一道菜不报错（Proxy 能写进 IndexedDB）',
      !/失败/.test(toast),
      `toast=「${toast}」`,
    )

    /*
     * 记完必须把结果卡收掉。
     *
     * 这一条是补的缺口：上面只断言了「不报错」，所以卡片一动不动、
     * 按钮变灰「已记下」的那种「点了像没反应」的状态能一路绿着过去 ——
     * 用户就是这么发现的（「点击了已记下，但卡片没关闭，修一下」）。
     * 成功有两条明确证据，缺一不可：卡片消失 + toast 说清下一步。
     */
    const maskGone = await page.evaluate(() => !document.querySelector('.result-mask'))
    check('记完自动关掉结果卡', maskGone)
    check('记完的提示指向买菜页', /买菜/.test(toast), `toast=「${toast}」`)

    await page.goto(BASE + '/#/list', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1800)

    /*
     * 1.13.4 起「采购清单」并进了「这顿吃什么」：一条记录收起时只是一行，
     * 点开才展开它的食材。所以这里必须先点开再看分组 ——
     * 直接查 `.bucket__title` 会因为全部收起而查不到（这是有意的折叠）。
     */
    const collapsed = await page.evaluate(() => ({
      plans: document.querySelectorAll('.plan').length,
      openPlans: document.querySelectorAll('.plan--open').length,
      itemsVisible: document.querySelectorAll('.item').length,
      blockTitles: [...document.querySelectorAll('.block__title')].map((el) => el.textContent.trim()),
    }))
    check('买菜页记录即清单（一条记录一张卡）', collapsed.plans > 0, `${collapsed.plans} 条`)
    check(
      '采购清单不再单独成区（只剩「这顿吃什么」）',
      collapsed.blockTitles.length === 1 && collapsed.blockTitles[0] === '这顿吃什么',
      JSON.stringify(collapsed.blockTitles),
    )
    check('默认全部收起（食材行不显示）', collapsed.itemsVisible === 0, `${collapsed.itemsVisible} 行`)

    // 点开第一条，食材才出现
    await page.locator('.plan__toggle').first().click()
    await page.waitForTimeout(500)
    const shop = await page.evaluate(() => {
      const open = document.querySelector('.plan--open')
      return {
        openPlans: document.querySelectorAll('.plan--open').length,
        titles: [...new Set([...(open ? open.querySelectorAll('.bucket__title') : [])]
          .map((el) => el.textContent.replace(/[▸\s]|\d+\s*样/g, '').trim())
          .filter(Boolean))],
        items: open ? open.querySelectorAll('.item').length : 0,
      }
    })
    check('点一条记录会展开它的清单', shop.openPlans === 1, `${shop.openPlans} 条展开`)
    check('买菜页收到刚记下的菜', shop.items > 0, `${shop.items} 行食材`)
    check('展开后有主料分组', shop.titles.includes('主料'), JSON.stringify(shop.titles))
    /*
     * 只断言「主料」必在，「配菜 / 调料」可能真的没有
     * （番茄炒蛋就只有主料和调料）—— 强求三者齐全会在某些菜上误报。
     */
    check(
      '分组标题只出现已知的那几种',
      shop.titles.every((t) => ['主料', '配菜', '调料', '其他'].includes(t)),
      JSON.stringify(shop.titles),
    )
    check('分组后仍有食材行', shop.items > 0, `${shop.items} 行`)

    // 点页面空白处收起
    await page.mouse.click(195, 92)
    await page.waitForTimeout(400)
    const afterBlank = await page.evaluate(() => document.querySelectorAll('.plan--open').length)
    check('点空白处收起清单', afterBlank === 0, `仍展开 ${afterBlank} 条`)

    // 点名称跳菜谱要有可见提示（用户原话「点名称跳转菜谱没提示」）
    const linkText = await page.locator('.plan__link').first().innerText()
    const linkHref = await page.locator('.plan__link').first().getAttribute('href')
    check('菜名旁有可见的「看做法」入口', /看做法/.test(linkText), `「${linkText}」`)
    check('「看做法」指向菜谱详情页', /#\/recipes\//.test(linkHref ?? ''), linkHref ?? 'null')

    /*
     * 这个入口的箭头必须是画出来的 SVG，不能是字符 `›`（1.14.1）。
     *
     * 用户原话「看做法和查看完整做法的按钮或者是文字提示太丑了」——
     * `›`（U+203A）在中文字体里落到全角字形上，比旁边的 12px 正文更粗、
     * 基线更靠下。四处入口（买菜清单 / 食材页推荐卡 / 我的页推荐 / 列表行）
     * 现在共用 `GoLink.vue`，箭头是 `ChevronIcon` 描出来的。
     */
    const chev = await page.locator('.plan__link').first().evaluate((el) => ({
      svg: !!el.querySelector('svg'),
      text: el.innerText.trim(),
      // 文字和箭头之间不能靠空格凑：`justify-content` / gap 之外的空格
      // 在半角下只有 3px，全角下能到 12px，两边看起来不是一个距离
      endsWithSpace: /\s$/.test(el.innerText),
    }))
    check(
      '「看做法」的箭头是 SVG 而不是字符 ›',
      chev.svg && !chev.text.includes('›'),
      `svg=${chev.svg} text=「${chev.text}」`,
    )
    check('「看做法」文字里没有用来凑间距的空格', !chev.endsWithSpace, JSON.stringify(chev.text))
  }
}

// 9. 直接打开子页，返回不退出应用
// 测量对象原先是 /#/pool，该页已删；改用 /#/settings（同样 nav:false + fallback:'/my'）
const sub = await context.newPage()
await sub.goto(BASE + '/#/settings', { waitUntil: 'networkidle' })
await sub.waitForTimeout(700)
const backBtn = sub.locator('.topbar__back')
if (await backBtn.count()) {
  await backBtn.click()
  await sub.waitForTimeout(500)
  check('直接打开子页点返回回到 /my', sub.url().endsWith('/#/my'), sub.url())
} else {
  check('子页有返回按钮', false)
}
await sub.close()

check('无控制台错误', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '))
// 全程不该触发任何原生 confirm/alert：PWA standalone 下它们会被静默拦掉。
check('全程没用到原生 confirm', nativeDialogs === 0, `触发 ${nativeDialogs} 次`)

console.log(results.join('\n'))
console.log(`\n${results.length - failed}/${results.length} passed`)
if (consoleErrors.length) console.log('console errors:', consoleErrors.slice(0, 10))

await browser.close()
process.exit(failed ? 1 : 0)
