/**
 * 菜品 / 食材数据的结构校验（`npm run check:data`）。
 *
 * 为什么需要它：数据是「紧凑元组 + 中文标签」，TypeScript 只能保证是 string，
 * 保证不了：
 *   1. 菜品引用的食材名是否真的在食材表里（写错就永远推荐不出来）
 *   2. 标签是否都是常量里的值（写错就筛选不到）
 *   3. 餐段码拼错（'1' / 'x'）会被静默过滤成空数组
 *   4. 有没有菜缺做法（菜谱页会显得像没关联）
 * 这些错误不会报错、不会崩溃，只会让功能悄悄失效 —— 所以必须断言。
 *
 * 现在只有一张表（catalog.ts），因此这里也只校验这一份数据。
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(root, p), 'utf8')

const knowledge = read('src/db/knowledge.ts')
const catalogSrc = read('src/db/catalog.ts')
const seed = read('src/db/seed.ts')
const types = read('src/types/index.ts')

let failed = 0
const fail = (msg) => {
  failed++
  console.log(`FAIL  ${msg}`)
}
const ok = (msg) => console.log(`PASS  ${msg}`)

/** 取 `export const X ... = [` 到配对的 `]` 之间的文本 */
function block(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker)
  if (s < 0) return ''
  const e = endMarker ? src.indexOf(endMarker, s) : src.length
  return src.slice(s, e < 0 ? src.length : e)
}

// —— 1. 食材表（三级：大类 → 小分类 → 具体食材）——
//
// 断言的重点是「每样具体食材有且只有一个位置」：早先两级时「猪肝」「牛腩」
// 这类词没地方放，只能笼统写成「猪肉」「牛肉」，分类页就只剩一个「猪肉」——
// 数据里的名字不精确，界面怎么排都不对。
const groupBlock = block(knowledge, 'INGREDIENT_GROUPS', 'export const INGREDIENTS')
const groups = []
{
  // 先按「大类标题」切开，再在各段里收小分类 —— 大类的花括号里套着小分类的
  // 花括号，用一个大正则跨层匹配会把两层搅在一起（小分类会被吞成 0 个）。
  const marks = [...groupBlock.matchAll(/^    title: '([^']+)',$/gm)]
  for (let i = 0; i < marks.length; i++) {
    const from = marks[i].index
    const to = i + 1 < marks.length ? marks[i + 1].index : groupBlock.length
    const seg = groupBlock.slice(from, to)
    const sub = [...seg.matchAll(/^ {8}title: '([^']+)',$([\s\S]*?)^ {6}\},$/gm)].map((sm) => ({
      title: sm[1],
      items: [...sm[2].matchAll(/'([^']+)'/g)].map((x) => x[1]),
    }))
    groups.push({ title: marks[i][1], sub })
  }
}
const knownIngredients = new Set(groups.flatMap((g) => g.sub.flatMap((s) => s.items)))
const ingredientTotal = knownIngredients.size
const subTotal = groups.reduce((n, g) => n + g.sub.length, 0)

if (groups.length >= 4) ok(`食材分为 ${groups.length} 个大类 / ${subTotal} 个小分类`)
else fail(`食材大类应不少于 4 个，实际 ${groups.length} 个`)

// 大类标题必须与 INGREDIENT_TAGS 完全一致：候选池、筛选抽屉都拿它当 key
const bigTitles = groups.map((g) => g.title)
const tagList = (() => {
  const m = types.match(/export const INGREDIENT_TAGS = \[([^\]]*)\]/)
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : []
})()
if (!bigTitles.length || !tagList.length) {
  fail('没能解析出食材大类或 INGREDIENT_TAGS')
} else {
  const missingTag = bigTitles.filter((t) => !tagList.includes(t))
  const missingGroup = tagList.filter((t) => !bigTitles.includes(t))
  if (!missingTag.length && !missingGroup.length) ok('食材大类与 INGREDIENT_TAGS 一一对应')
  else {
    if (missingTag.length) fail(`大类不在 INGREDIENT_TAGS 里：${missingTag.join('、')}`)
    if (missingGroup.length) fail(`INGREDIENT_TAGS 里的大类没有对应分组：${missingGroup.join('、')}`)
  }
}

// 小分类标题不能在同一大类里重复（左栏会出现两个一样的按钮）
const dupSub = groups.flatMap((g) => {
  const t = g.sub.map((s) => s.title)
  return t.filter((x, i) => t.indexOf(x) !== i).map((x) => `${g.title}/${x}`)
})
if (!dupSub.length) ok('小分类标题无重复')
else fail(`小分类重名：${[...new Set(dupSub)].join('、')}`)

// 空分组会让左栏点进去是一片空白
const emptySub = groups.flatMap((g) => g.sub.filter((s) => !s.items.length).map((s) => `${g.title}/${s.title}`))
if (!emptySub.length) ok('没有空的小分类')
else fail(`小分类没有食材：${emptySub.join('、')}`)

const dupIngredient = groups
  .flatMap((g) => g.sub.flatMap((s) => s.items))
  .filter((x, i, a) => a.indexOf(x) !== i)
if (!dupIngredient.length) ok(`${ingredientTotal} 种食材无重名`)
else fail(`食材重名：${[...new Set(dupIngredient)].join('、')}`)

// —— 2. 解析菜品表 ——
const rowBlock = block(catalogSrc, 'const ROWS: Row[] = [', 'const split =')
const rowRe = /^\s*\['((?:[^'\\]|\\.)*)', '([^']*)', '([^']*)', '([^']*)', '([^']*)', '((?:[^'\\]|\\.)*)'\],$/gm
const rows = [...rowBlock.matchAll(rowRe)].map((m) => ({
  name: m[1],
  meals: m[2],
  flavors: m[3],
  ingredients: m[4],
  categories: m[5],
  steps: m[6],
}))

if (rows.length > 0) ok(`解析到 ${rows.length} 道菜`)
else fail('没能解析出菜品，检查 catalog.ts 的 ROWS 写法是否仍是一行一条')

// 菜名不能重复：重复会让「按名字找菜」拿到错的那条
const dupName = rows.map((r) => r.name).filter((x, i, a) => a.indexOf(x) !== i)
if (!dupName.length) ok('菜名无重复')
else fail(`菜名重复：${[...new Set(dupName)].join('、')}`)

// 每道菜都要有做法，否则菜谱页看着像没关联
const noSteps = rows.filter((r) => !r.steps.trim())
if (!noSteps.length) ok('每道菜都有做法')
else fail(`有 ${noSteps.length} 道菜缺做法：${noSteps.slice(0, 8).map((r) => r.name).join('、')}`)

// 做法必须是「分步」的：详情页按换行拆成有序列表，
// 只有一句话的菜在详情页就是孤零零一行，等于没写怎么做。
const stepList = (r) => r.steps.split('\\n').map((s) => s.trim()).filter(Boolean)
const thinSteps = rows.filter((r) => stepList(r).length < 4)
if (!thinSteps.length) {
  ok('每道菜的制作步骤都不少于 4 步')
} else {
  fail(`有 ${thinSteps.length} 道菜的步骤少于 4 步：${thinSteps.slice(0, 8).map((r) => `${r.name}(${stepList(r).length}步)`).join('、')}`)
}

// 近似重名：一个菜名包含另一个（「啤酒鸭」/「啤酒鸭煲」）时，
// 两道菜在候选池里看着像同一道，转盘也会重复抽到同一种菜。
//
// 但包含关系不等于重复 —— 「清蒸鲈鱼」和「清蒸鲈鱼片」是整条和切片两种做法，
// 「三明治」和「金枪鱼三明治」是两种馅。这两个字段都相同才算真重复。
const nearDup = []
for (const a of rows) {
  for (const b of rows) {
    if (a === b || b.name.length <= a.name.length || !b.name.includes(a.name)) continue
    if (a.meals === b.meals && a.ingredients === b.ingredients && a.categories === b.categories) {
      nearDup.push(`${a.name} / ${b.name}`)
    }
  }
}
if (!nearDup.length) ok('没有互相包含的近似菜名')
else fail(`近似重名（该合并成一道）：${nearDup.slice(0, 8).join('、')}`)

// —— 3. 食材名必须在食材表里 ——
const unknown = new Set()
for (const row of rows) {
  for (const i of row.ingredients.split('/').filter(Boolean)) {
    if (!knownIngredients.has(i)) unknown.add(`${row.name}(${i})`)
  }
}
if (!unknown.size) ok('所有菜引用的食材都在食材表里')
else fail(`引用未知食材（永远推荐不出来）：${[...unknown].slice(0, 10).join('、')}`)

// —— 4. 标签合法性 ——
const pick = (name) => {
  const m = types.match(new RegExp(`export const ${name} = \\[([^\\]]*)\\]`))
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : []
}
const FLAVOR = pick('FLAVOR_TAGS')
const INGREDIENT = pick('INGREDIENT_TAGS')
const CATEGORY = pick('CATEGORY_TAGS')
if (FLAVOR.length && INGREDIENT.length && CATEGORY.length) {
  ok(`标签常量：口味 ${FLAVOR.length} / 食材 ${INGREDIENT.length} / 分类 ${CATEGORY.length}`)
} else {
  fail('未能从 types/index.ts 解析出三个标签常量')
}

const badTag = { flavor: new Set(), category: new Set(), meal: new Set() }
for (const row of rows) {
  const codes = row.meals.split('/').filter(Boolean)
  if (!codes.length) badTag.meal.add(`${row.name}(空)`)
  for (const c of codes) {
    if (!['b', 'l', 'd'].includes(c)) badTag.meal.add(`${row.name}(${row.meals})`)
  }
  for (const f of row.flavors.split('/').filter(Boolean)) {
    if (!FLAVOR.includes(f)) badTag.flavor.add(`${row.name}(${f})`)
  }
  for (const c of row.categories.split('/').filter(Boolean)) {
    if (!CATEGORY.includes(c)) badTag.category.add(`${row.name}(${c})`)
  }
}
const tagFailures = Object.entries(badTag).filter(([, v]) => v.size)
if (!tagFailures.length) {
  ok('餐段码与口味 / 分类标签全部合法')
} else {
  for (const [dim, set] of tagFailures) {
    fail(`${dim} 有不合法取值（筛选里勾不到）：${[...set].slice(0, 8).join('、')}`)
  }
}

// —— 5. 详细做法（details.ts）——
//
// 这一份是按菜名挂到 catalog 上的：菜名写错就挂不上，那道菜会静悄悄退回简版，
// 界面上看不出任何异常 —— 所以名字匹配必须断言。
const detailsSrc = read('src/db/details.ts')
const detailKeys = [...detailsSrc.matchAll(/^  "([^"]+)": \{$/gm)].map((m) => m[1])
const rowNames = new Set(rows.map((r) => r.name))
const orphanDetail = detailKeys.filter((n) => !rowNames.has(n))
if (!orphanDetail.length) ok(`详细做法 ${detailKeys.length} 道，菜名全部能对上`)
else fail(`详细做法里有 catalog 中不存在的菜名：${orphanDetail.slice(0, 8).join('、')}`)

// 详细版的每一步要写成「小标题：正文」：详情页靠冒号切出加粗的小标题，
// 没有冒号的步骤会退化成普通一行，整篇看起来就是没排版的大段文字。
{
  const blocks = [...detailsSrc.matchAll(/^  "([^"]+)": \{$([\s\S]*?)^  \},$/gm)]
  const badStep = []
  const badPrep = []
  const thin = []
  for (const b of blocks) {
    const name = b[1]
    const body = b[2]
    const steps = [...(body.match(/\n    steps: \[([\s\S]*?)\n    \],/) ?? [])][1] ?? ''
    const stepLines = [...steps.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`))
    const preps = [...(body.match(/\n    prep: \[([^\]]*)\],/) ?? [])][1] ?? ''
    const prepLines = [...preps.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`))
    if (stepLines.length < 5) thin.push(`${name}(${stepLines.length}步)`)
    if (prepLines.length < 2) thin.push(`${name}(食材${prepLines.length}项)`)
    for (const s of stepLines) {
      const i = s.search(/[：:]/)
      // 小标题限 12 字以内：超过这个长度多半是把正文里的冒号当成了标题
      if (i <= 0 || i > 12) badStep.push(`${name}(${s.slice(0, 12)})`)
    }
    for (const p of prepLines) {
      if (!/[：:]/.test(p)) badPrep.push(`${name}(${p.slice(0, 10)})`)
    }
  }
  if (blocks.length !== detailKeys.length) {
    fail(`详细做法的分块数(${blocks.length})与条目数(${detailKeys.length})不一致`)
  }
  if (!badStep.length) ok('详细步骤都带小标题')
  else fail(`步骤缺小标题或标题过长：${[...new Set(badStep)].slice(0, 8).join('、')}`)
  if (!badPrep.length) ok('食材准备都写成「食材：用量」')
  else fail(`食材准备缺用量：${[...new Set(badPrep)].slice(0, 8).join('、')}`)
  if (!thin.length) ok('详细做法每道不少于 5 步 / 2 项食材')
  else fail(`详细做法内容过薄：${thin.slice(0, 8).join('、')}`)
}

// —— 6. 单一数据源：不允许再出现第二份菜品表 ——
if (!/SEED_TUPLES/.test(seed)) ok('seed.ts 不再维护独立的菜品清单')
else fail('seed.ts 里又出现了 SEED_TUPLES，数据又分叉成两份')

// —— 7. 每道菜都要有自己的图标 ——
// 图标是菜名算出来的（keyword → emoji），不是存库的字段，所以新增菜品不会自动带图标：
// 关键词没命中就会落到 🍽️ 兜底，一屏菜谱里十几张一样的灰盘子。
// 这里逐道跑一遍真实函数，任何一道掉到兜底就报出来是哪个词漏了。
//
// 为什么要在内存里转译而不是直接 `import('../src/utils/dish-icon.ts')`：
// Node 22.6+ 才有原生 TS 加载（且要 flag），Node 20 直接报 ERR_UNKNOWN_FILE_EXTENSION。
// CI 矩阵跑 20.x 与 22.x，直接 import 会在 20.x 上挂掉，而本地 Node 24 看不出问题。
// 用 typescript 的 transpileModule 转一遍最稳 —— 不手写正则剥类型（那样遇到泛型、
// 字符串里的 `//` 就会错），转完走 data: URL 加载。
let loadTs = null
const tsLib = await import('typescript')
const { ModuleKind, ScriptTarget, transpileModule } = tsLib
loadTs = async (file) => {
  const js = transpileModule(read(file), {
    compilerOptions: { module: ModuleKind.ESNext, target: ScriptTarget.ES2020 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js, 'utf8').toString('base64')}`)
}

{
  const { FALLBACK_ICON, dishIcon } = await loadTs('src/utils/dish-icon.ts')

  const iconOf = (r) => dishIcon(r.name, r.ingredients.split('/').map((s) => s.trim()))
  const fallback = rows.filter((r) => iconOf(r) === FALLBACK_ICON)
  if (!fallback.length) {
    ok(`每道菜都有专属图标（${rows.length} 道 / ${new Set(rows.map(iconOf)).size} 种）`)
  } else {
    fail(`这些菜落到兜底图标 ${FALLBACK_ICON}：${fallback.slice(0, 10).map((r) => r.name).join('、')}`)
  }
}

// —— 8. 筛选面板里每一项都必须真能筛出菜 ——
// 这一条是补一个真实踩过的坑：食材那一维，面板给的是大类（蔬菜 / 蛋奶），
// 而 dish.ingredientTags 存的是具体食材（番茄 / 鸡蛋），直接 includes 比永远为假。
// 表现是「勾了食材，候选数变 0」—— 不报错、不崩，只是没反应，最难发现的那一类。
// 所以在这里按「面板选项 → 能筛出几道」实测一遍，任何一维掉到 0 就红。
{
  const types = await loadTs('src/types/index.ts')
  const { ingredientGroupOf } = await loadTs('src/db/knowledge.ts')

  const options = {
    口味: types.FLAVOR_TAGS,
    分类: types.CATEGORY_TAGS,
    食材: types.INGREDIENT_TAGS,
  }
  const empty = []
  const counts = {}

  for (const [label, tags] of Object.entries(options)) {
    counts[label] = []
    for (const tag of tags) {
      const n = rows.filter((r) => {
        if (label === '口味') return r.flavors.split('/').includes(tag)
        if (label === '分类') return r.categories.split('/').includes(tag)
        // 食材：先把具体食材归到大类，再看有没有命中
        return r.ingredients
          .split('/')
          .map((i) => ingredientGroupOf(i.trim()))
          .includes(tag)
      }).length
      counts[label].push(n)
      if (n === 0) empty.push(`${label}「${tag}」`)
    }
  }

  if (!empty.length) {
    const brief = Object.entries(counts)
      .map(([k, v]) => `${k} ${Math.min(...v)}~${Math.max(...v)} 道`)
      .join(' · ')
    ok(`筛选面板每一项都能筛出菜（${brief}）`)
  } else {
    fail(`这些筛选项筛不出任何菜：${empty.join('、')}`)
  }
}

const seedVersion = seed.match(/export const SEED_VERSION = (\d+)/)?.[1] ?? '?'
const dbVersion = read('src/db/index.ts').match(/const DB_VERSION = (\d+)/)?.[1] ?? '?'

console.log('')
console.log(`菜品 ${rows.length} 道 · 食材 ${ingredientTotal} 种 · SEED_VERSION ${seedVersion} · DB_VERSION ${dbVersion}`)

if (failed) {
  console.error(`\n${failed} 项数据校验未通过`)
  process.exitCode = 1
} else {
  console.log('\n全部数据校验通过')
}
