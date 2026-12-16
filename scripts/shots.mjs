/**
 * 一次性截图脚本：用于人工核对视觉改版效果。
 *
 * 不是验收脚本 —— 断言在 scripts/e2e-check.mjs 里，这里只负责出图。
 * 跑法：
 *   $env:PLAYWRIGHT_MODULE='<playwright 所在目录>'
 *   node scripts/shots.mjs
 * 输出到 shots/（已在 .gitignore 中）。
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)

/** 允许用环境变量指向任意已安装的 playwright（本项目不把它放进依赖） */
async function resolvePlaywright() {
  const candidates = []
  if (process.env.PLAYWRIGHT_MODULE) {
    const p = resolve(process.env.PLAYWRIGHT_MODULE)
    candidates.push(p, join(p, 'index.mjs'), join(p, 'index.js'))
  }
  try {
    candidates.push(require.resolve('playwright'))
  } catch {
    /* 没装就靠环境变量 */
  }
  for (const c of candidates) {
    try {
      // 目录形式必须补到 index.mjs（index.js 是 CJS，具名导出 chromium 为 undefined）
      const mod = await import(pathToFileURL(c).href)
      if (mod.chromium) return mod
    } catch {
      /* 试下一个 */
    }
  }
  throw new Error('找不到 playwright，请设置 PLAYWRIGHT_MODULE 环境变量')
}

const { chromium } = await resolvePlaywright()
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5180'
const outDir = join(root, 'shots')
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
})
const page = await context.newPage()

async function shot(name, url, selector, after) {
  await page.goto(BASE + url, { waitUntil: 'networkidle' })
  if (selector) await page.waitForSelector(selector, { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(700)
  if (after) await after()
  await page.screenshot({ path: join(outDir, `${name}.png`), fullPage: false })
  console.log('shot', name)
}

await shot('01-wheel', '/#/', '.wheel-wrap canvas')

// 转一次，看结果卡与左侧标注是否正立
await shot('02-result', '/#/', '.wheel-wrap canvas', async () => {
  const box = await page.locator('.wheel-wrap canvas').boundingBox()
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(3800)
})

/*
 * 页面清单跟着信息架构走。
 *
 * 1.9.3 删了 /pool，1.9.5 删了 /logs 和 /logs/add —— 这里原本还在给它们截图，
 * 结果是三张白页混在 shots/ 里，而截图脚本本身不报错（兜底路由会把
 * /#/logs 接到转盘页，所以「能截出东西」，只是截的不是想截的）。
 */
await shot('05-recipes', '/#/recipes', '.page')
await shot('07-settings', '/#/settings', '.page')
await shot('08-my', '/#/my', '.page')
async function pickIngredients() {
  // 注意：两次 shot 都 goto 同一个 hash URL 时浏览器不会重新加载，
  // selected 状态会被保留下来，再点同一批 chip 就变成「取消选中」。
  // 所以进来先清空一次，保证每次都是干净起点。
  const clearBtn = page.locator('.selected__clear')
  if (await clearBtn.count()) {
    await clearBtn.click()
    await page.waitForTimeout(300)
  }

  // 选两种食材。注意选择器要跟着信息架构走：
  // 早先是 .ingredient-chip（从来没存在过），后来是 .group .chip（三级导航改版后也没了），
  // 现在是 .pane .chips .chip —— 右区那一格。
  const chips = page.locator('.pane .chips .chip')
  const n = await chips.count()
  if (!n) throw new Error('食材页找不到 .pane .chips .chip')
  await chips.nth(0).click()
  await chips.nth(1).click()
  await page.waitForTimeout(600)
  const active = await page.locator('.chip--active').count()
  if (active < 2) throw new Error(`选中态没生效，active=${active}`)
}

await shot('10-ingredients', '/#/ingredients', '.page', pickIngredients)
await shot('11-ingredients-result', '/#/ingredients', '.page', async () => {
  await pickIngredients()
  // 滚到推荐结果区，截一张「有结果」的图
  const results = page.locator('.results').first()
  if (await results.count()) {
    await results.scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
  }
})
await shot('12-recipe-detail', '/#/recipes', '.page', async () => {
  await page.locator('.recipe').first().click()
  await page.waitForTimeout(900)
})

await browser.close()
console.log(`\n截图已输出到 ${outDir}`)
