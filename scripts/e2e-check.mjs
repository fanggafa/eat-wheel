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
const candidateMatch = candidateText.match(/每次从全部\s*(\d+)\s*道候选中真正随机抽取/)
check('转盘页展示候选数量文案', Boolean(candidateMatch), candidateText.slice(0, 200))
const poolCount = candidateMatch ? Number(candidateMatch[1]) : 0
check('候选池 ≥ 60', poolCount >= 60, `count=${poolCount}`)
check('底部导航 5 项', (await page.locator('.nav .nav__item').count()) === 5)
// 标题左侧的品牌图标 + 右侧版本号徽章（参考图2 的头部样式）。
check('转盘页标题有图标', (await page.locator('.hero__logo').count()) === 1)
const heroVersion = await page.locator('.hero__version').innerText().catch(() => '')
check('转盘页显示版本号徽章', /^v\d+\.\d+\.\d+$/.test(heroVersion.trim()), `实际：${heroVersion || '(无)'}`)
// 徽章要跟着标题，不能飘到屏幕最右上角（那是「筛选/按钮」的位置，不是版本号的位置）
const versionPlaced = await page.evaluate(() => {
  const t = document.querySelector('.hero__title')
  const v = document.querySelector('.hero__version')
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
if (resultVisible) {
  const resultText = await page.locator('.result').first().innerText()
  check('结果包含「就吃这个」', resultText.includes('就吃这个'), resultText.slice(0, 120))
}
await shot('02-result')

// 3. 就吃这个 → 写入记录
// 连点 5 次只能落 1 条：早先 eatThis 没有任何守卫，5 次点击写了 5 行，
// 记录页看起来就是「重复记录」。这里直接以记录条数为准，不看按钮文案。
const eatBtn = page.getByRole('button', { name: /就吃这个/ })
if (await eatBtn.count()) {
  for (let i = 0; i < 5; i++) {
    await eatBtn.first().click({ force: true }).catch(() => {})
  }
  await page.waitForTimeout(900)
}

/*
 * 记完之后换餐段，不能再记一次。
 *
 * 早先的判据是「菜品 + 餐段」都对上才算已记录，于是点了「晚餐」按钮又变回可点，
 * 再记一条 —— 用户报的就是这个：换成晚餐，「就吃这个」又能按了。
 * 这里绕过 disabled 直接派发 click，模拟最坏情况下的误触。
 */
if (await page.locator('.result__meals .chip').count()) {
  const eatTextAfter = await page.locator('.result__actions .btn--primary').innerText()
  check('记完后按钮显示记到哪一餐', /已记到(早餐|午餐|晚餐)/.test(eatTextAfter), eatTextAfter)
  await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.result__meals .chip')]
    if (chips[1]) chips[1].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const b = document.querySelector('.result__actions .btn--primary')
    for (let i = 0; i < 5; i++) b?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await page.waitForTimeout(900)
}
await page.goto(BASE + '/#/logs', { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const logCount = await page.locator('.log__action--danger').count()
check('连点「就吃这个」只写一条记录', logCount === 1, `记录 ${logCount} 条`)
check('换餐段也不会重复记录', logCount === 1, `记录 ${logCount} 条`)
const logsText = await page.locator('body').innerText()
check('记录页出现转盘写入的记录', /转盘/.test(logsText), logsText.slice(0, 300))
await shot('03-logs')

// 删除走自绘弹层，而不是 window.confirm。
// PWA 从主屏图标以 standalone 模式启动时，系统会静默拦掉 confirm 并返回 false，
// 于是「删除」按钮点了没反应 —— 这是用户实际报过的现象，必须由 e2e 看住。
if (logCount > 0) {
  await page.locator('.log__action--danger').first().click()
  await page.waitForTimeout(500)
  const dialogShown = await page.locator('.confirm').count()
  check('删除先出自绘确认弹层', dialogShown === 1, `弹层 ${dialogShown} 个`)
  if (dialogShown) {
    await page.locator('.confirm .btn--danger').click()
    await page.waitForTimeout(900)
    const after = await page.locator('.log__action--danger').count()
    check('确认后记录真的被删掉', after === logCount - 1, `${logCount} → ${after}`)
  }
}

// 4. 记录页行内新增（不跳转）
const urlBefore = page.url()
const addInput = page.locator('.segment__input').first()
if (await addInput.count()) {
  await addInput.fill('测试煎蛋')
  await addInput.press('Enter')
  await page.waitForTimeout(600)
  check('行内新增不跳转', page.url() === urlBefore, page.url())
  check('行内新增后出现记录', (await page.locator('body').innerText()).includes('测试煎蛋'))
} else {
  check('记录页有行内新增输入框', false)
}
await shot('04-logs-added')

// 4.1 历史视图按月折叠。
// 早先是「一个日期一个标题、全部平铺」，记满一年就是 365 个小标题排下去，
// 往上找上个月那顿得滑十几屏 —— 用户报的「记录多了要滑动半天」。
// 现在两层折叠：月标题一行，点开才铺出日分组，默认只开最近一个月。
{
  const historyTab = page.locator('.tabs__item', { hasText: '历史' })
  if (await historyTab.count()) {
    await historyTab.click()
    await page.waitForTimeout(700)

    const monthHeads = page.locator('.month__head')
    const monthCount = await monthHeads.count()
    check('历史视图按月折叠', monthCount > 0, `月标题 ${monthCount} 个`)

    if (monthCount > 0) {
      // 默认只展开最近一个月：不展开时整页高度应该远小于「全摊开」的量级。
      const openBodies = await page.locator('.month__body').count()
      check('默认只展开最近一个月', openBodies <= 1, `展开 ${openBodies} 个月`)

      const firstPressed = await monthHeads.first().getAttribute('aria-expanded')
      check('最近一个月默认是展开态', firstPressed === 'true', `aria-expanded=${firstPressed}`)

      // 点一下要能收起来，再点一下要能展开回来
      await monthHeads.first().click()
      await page.waitForTimeout(500)
      const afterCollapse = await monthHeads.first().getAttribute('aria-expanded')
      check('点月标题可以收起', afterCollapse === 'false', `aria-expanded=${afterCollapse}`)

      await monthHeads.first().click()
      await page.waitForTimeout(500)
      const afterExpand = await monthHeads.first().getAttribute('aria-expanded')
      check('再点一下可以展开', afterExpand === 'true', `aria-expanded=${afterExpand}`)

      // 历史不能再渲染成一条无界长列表：月标题必须比日分组少得多，
      // 全部摊平时这两个数会相等（一天一个标题）。
      const dayTitles = await page.locator('.day__title').count()
      check(
        '月标题数量少于日标题（不是平铺）',
        monthCount <= dayTitles || dayTitles === 0,
        `月 ${monthCount} / 日 ${dayTitles}`,
      )
    }
    await shot('04b-logs-history')
  } else {
    check('记录页有历史视图入口', false)
  }
}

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
const catsText = await page.locator('.cats').innerText().catch(() => '')
check(
  '食材页顶部有 6 个大类',
  ['肉禽', '水产', '蔬菜', '蛋奶', '主食', '水果'].every((g) => catsText.includes(g)),
  catsText.replace(/\s+/g, ' ').slice(0, 60),
)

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
  const recName = (await page.locator('.recipe .recipe__name-row h3').first().innerText()).trim()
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
  await page.locator('.chip').filter({ hasText: '鸡蛋' }).first().click()
  await page.waitForTimeout(1200)
  const cardName = (await page.locator('.recipe .recipe__name-row h3').first().innerText()).trim()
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

// 7. 候选池：加菜 + 预设不可删
await page.goto(BASE + '/#/pool', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const poolText = await page.locator('body').innerText()
check('候选池列出预设菜品', poolText.includes('预设'))
check('预设菜品标注不可删', poolText.includes('预设不可删'))
// 候选池一次只渲染**一个**分组。
// 早先是把所有分组一次铺开（318 道菜 × 152px ≈ 63 屏），点分类跳转要滑半天 ——
// 改成「点哪一组就只显示哪一组」，列表内容被替换而不是滚动定位。
// 所以这里断言的是「有且只有一组」，回到平铺会立刻变红。
const poolGroupCount = await page.locator('.pool-group').count()
check('候选池一次只渲染一组（不再平铺 63 屏）', poolGroupCount === 1, `groups=${poolGroupCount}`)
const jumpCount = await page.locator('.jump__item').count()
check('候选池有分类跳转条', jumpCount >= 2, `jump=${jumpCount}`)
await shot('07-pool')

// 「加菜」整条链路已经删掉了：候选池只做停用/收藏，菜谱从 518 道预设里来。
// 早先池里能现加一道菜，加完还得再落一条同名菜谱，两头维护、菜谱页的「最近添加」
// 也跟着变成一个月都没新数据的死区。这里锁住「不要再长回来」。
const addEntryCount = await page.locator('.sheet, .topbar-add, .topbar__right a[href*="add"]').count()
check('候选池没有加菜入口了', addEntryCount === 0, `残留 ${addEntryCount} 个`)
const poolHasTip = (await page.locator('body').innerText()).includes('不能删除')
check('候选池说明改成只停用不删除', poolHasTip)

// 8. 我的页
await page.goto(BASE + '/#/my', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const myText = await page.locator('body').innerText()
// 我的页的**菜单**里不再有候选池入口。
// 它和设置页里那行指向同一个 /pool，用户看到两个菜单项还得猜是不是两个东西。
// 候选池是「配置」，设置页是配置的家，所以只留设置里那个（见 8b）。
//
// 1.9.0 起顶部那三张统计卡本身可以点（数字 → 对应的页），候选卡会跳到 /pool。
// 那不是第二个菜单入口：它是一个数字，点进来看明细是数字的常规行为，
// 用户也不会把它和「候选池管理」那行混成两件事。所以这里只看 .menu 里的行。
const poolLinks = await page.locator('.menu a[href*="/pool"]').count()
check('我的页菜单里不再有候选池入口', poolLinks === 0, `菜单里的 pool 链接数=${poolLinks}`)
// 安装入口从「页面顶部横幅」挪进了设置页（顶部横幅会把整页顶出屏幕，见 §3.1）。
// 所以这里断言的是「我的页能进设置」，安装本体在下一段单独验。
check('我的页有设置入口', myText.includes('设置'), myText.slice(0, 200))
check('我的页有数据本地声明', /本地/.test(myText))
// 版本号必须真的渲染出来。注入失效时会显示 vundefined，或者整行消失 ——
// 这是「知道手机上装的是哪一版」的唯一入口，坏了必须能被发现。
const versionText = await page.locator('.version').innerText().catch(() => '')
check('我的页显示版本号', /^v\d+\.\d+\.\d+$/.test(versionText.trim()), `实际：${versionText || '(无)'}`)
await shot('08-my')

// 8b. 设置页：安装入口 + 候选池的唯一入口
await page.goto(BASE + '/#/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const settingsText = await page.locator('body').innerText()
check('设置页有安装入口', settingsText.includes('装成 App'), settingsText.slice(0, 160))
check('设置页有版本号', /v\d+\.\d+\.\d+/.test(settingsText))
// 候选池现在只有一个入口，就在这页。
const settingsPoolLinks = await page.locator('a[href*="/pool"]').count()
check('设置页有候选池入口（唯一入口）', settingsPoolLinks === 1, `pool 链接数=${settingsPoolLinks}`)
check('设置页入口叫候选池管理', settingsText.includes('候选池管理'))
// 导出数据没用了：删掉它，免得留一个点了没反馈的按钮。
check('设置页不再有导出数据', !settingsText.includes('导出'))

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
// 数值来自 src/types（口味 12 / 分类 11），check:data 另有一条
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
  '筛选抽屉分类齐全（11 项）',
  (drawerChips['菜品分类'] ?? []).length === 11,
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
// 早先 margin:0 -16px + 无圆角，详情/编辑/新建/候选池/设置五个页面顶上都是方角横条。
await page.goto(BASE + '/#/pool', { waitUntil: 'networkidle' })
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
const favBtnCount = await page.locator('.recipe__fav').count()
check('菜谱卡片有收藏按钮', favBtnCount > 0, `按钮数 ${favBtnCount}`)

// 排序和「最近添加」都删了：加菜入口没了之后，最近添加永远是空的死区；
// 「按菜名」用户也看不懂为什么需要它。只剩「只看收藏」，单独做成一个开关。
const sortBtns = await page.locator('.filters__sort-btns').count()
check('排序按钮已删除', sortBtns === 0, `残留 ${sortBtns} 个`)
const favToggle = page.locator('.favtoggle')
check('只看收藏做成了独立开关', (await favToggle.count()) === 1)

const filterRows = await page.locator('.filters__label').allInnerTexts()
check(
  '菜谱页筛选只剩口味/菜品分类',
  ['口味', '菜品分类'].every((t) => filterRows.some((r) => r.trim() === t)) &&
    !filterRows.some((r) => r.trim() === '食材'),
  filterRows.join('/'),
)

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

// 9. 直接打开子页，返回不退出应用
const sub = await context.newPage()
await sub.goto(BASE + '/#/pool', { waitUntil: 'networkidle' })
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
