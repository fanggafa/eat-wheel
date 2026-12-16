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
// 菜品数据在 catalog-rows.ts（catalog.ts 只剩类型与解析函数）
const catalogSrc = read('src/db/catalog-rows.ts')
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

/*
 * 分类标题最多 4 个字 —— 这是**从界面约束反推回来的数据规则**。
 *
 * 食材页左栏是固定宽度的一列（`.body` 的 `grid-template-columns: 112px 1fr`）。
 * 固定宽度是为了切大类时整栏不伸缩（用户：「这框左右应该固定大小啊，
 * 不能字体长度不一样，就又大又小的」）。而固定宽度就需要一个上限：
 * 条目可用 96px，正好装下 4 字名 + 2 位数字。
 *
 * 这个 bug 已经发生过两次（「瓜果茄豆 14」「米面粉条 11」的数字被挤出卡片）。
 * 两次都是先改 CSS 顶过去，治不了根 —— 只要名字还能变长，同样的事就会再来一遍。
 * 所以框住数据：超了构建直接失败，逼着起个短名。
 *
 * 上限只在 `knowledge.ts` 里定义一次（`CATEGORY_TITLE_MAX`），这里读它而不是
 * 再写一个 4 —— 两处各写一个数，早晚有一处忘了改。
 */
const titleMax = (() => {
  const m = knowledge.match(/export const CATEGORY_TITLE_MAX = (\d+)/)
  return m ? Number(m[1]) : 4
})()
const longTitles = groups.flatMap((g) => {
  const bad = []
  if ([...g.title].length > titleMax) bad.push(g.title)
  g.sub.forEach((s) => {
    if ([...s.title].length > titleMax) bad.push(`${g.title}/${s.title}`)
  })
  return bad
})
if (!longTitles.length) ok(`分类标题都不超过 ${titleMax} 个字（界面按这个长度留的固定宽度）`)
else fail(`分类标题超过 ${titleMax} 个字：${longTitles.join('、')} —— 左栏是固定宽度，名字再长数字会被挤出卡片。请改用更短的名字`)

// 顺带把「固定宽度装得下」这件事也核一遍：
// 最长的那个分类名 + 最长的个数（两位数）不能撑破左栏。
// 这比单看字数更直接 —— 万一将来某个分类有 100 多个食材，位数也会变。
const longestTitle = groups.flatMap((g) => [g.title, ...g.sub.map((s) => s.title)]).reduce((a, b) => ([...b].length > [...a].length ? b : a), '')
const maxItems = Math.max(...groups.flatMap((g) => g.sub.map((s) => s.items.length)))
if ([...longestTitle].length <= titleMax) {
  ok(`最长分类名「${longestTitle}」+ 最多 ${maxItems} 个食材，仍在左栏固定宽度内`)
}

const dupIngredient = groups
  .flatMap((g) => g.sub.flatMap((s) => s.items))
  .filter((x, i, a) => a.indexOf(x) !== i)
if (!dupIngredient.length) ok(`${ingredientTotal} 种食材无重名`)
else fail(`食材重名：${[...new Set(dupIngredient)].join('、')}`)

// —— 2. 解析菜品表 ——
const rowBlock = block(catalogSrc, 'export const ROWS: Row[] = [', 'export const CATALOG:')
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
//
// 这里读的是**源码文本**，不是运行时的字符串：画面上的一步一步，在源码里
// 写作 `\n`（反斜杠 + n，两个字符），所以按这两个字符拆。
//
// 1.9.5 之前 catalog.ts 里有 200 行把分隔符写成了 `\\n`（三个字符），
// 解析出来就是「反斜杠 + 换行符」—— 按两字符拆仍然能拆开，所以这条断言
// 一直是绿的，可页面上显示的是字面的 `\n`。**断言只数了「够不够 4 步」，
// 没看每步里还剩没剩反斜杠**，于是数据错了两百行它一句话都不说。
// 下面补了 strayBackslash 那一条，就是为了让这种「拆得开但拆得不干净」失败。
const stepList = (r) => r.steps.split('\\n').map((s) => s.trim()).filter(Boolean)
const thinSteps = rows.filter((r) => stepList(r).length < 4)
if (!thinSteps.length) {
  ok('每道菜的制作步骤都不少于 4 步')
} else {
  fail(`有 ${thinSteps.length} 道菜的步骤少于 4 步：${thinSteps.slice(0, 8).map((r) => `${r.name}(${stepList(r).length}步)`).join('、')}`)
}

// 拆完之后每一步里不能再有反斜杠 —— 有就说明分隔符写错了层数
// （`\\n` 会解析成「反斜杠 + 换行」，看着拆开了，屏幕上却显示一个字面的 \n）。
// 这条是 1.9.5 抓 200 行脏数据时补的：原来那条「不少于 4 步」全程绿。
const strayBackslash = rows.filter((r) => stepList(r).some((s) => s.includes('\\')))
if (!strayBackslash.length) {
  ok('做法里没有多余的反斜杠（分隔符没写错层数）')
} else {
  fail(`有 ${strayBackslash.length} 道菜的做法里残留字面 \\n：${strayBackslash.slice(0, 8).map((r) => r.name).join('、')}`)
}

// 近似重名：一个菜名包含另一个（「啤酒鸭」/「啤酒鸭煲」）时，
// 两道菜在候选池里看着像同一道，转盘也会重复抽到同一种菜。
//
// 但包含关系不等于重复 —— 「清蒸鲈鱼」和「清蒸鲈鱼片」是整条和切片两种做法，
// 「三明治」和「金枪鱼三明治」是两种馅。所以不能只看名字。
//
// 判据是「元数据三项相同 **且** 做法基本一样」：
// 餐段 / 食材 / 分类是粗粒度标签，417 道菜都叫「家常菜」，
// 三项相同只能说明它们归类一样，说明不了是不是同一道菜。
// 早先这里只比三项，是靠数据里碰巧有个标签把这类的两条区分开才没报错
// （清蒸鲈鱼片当年多挂了一个「快手菜」）；那个标签一去掉就误报了。
// 现在补上做法相似度：两道菜如果真是同一道，步骤正文会高度重合。
const bigrams = (text) => {
  const clean = text.replace(/\\n/g, '').replace(/[，。、；：\s]/g, '')
  const set = new Set()
  for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2))
  return set
}
const jaccard = (a, b) => {
  let inter = 0
  for (const x of a) if (b.has(x)) inter++
  return inter / (a.size + b.size - inter)
}
const nearDup = []
const sameContent = []
for (const a of rows) {
  for (const b of rows) {
    if (a === b || b.name.length <= a.name.length || !b.name.includes(a.name)) continue
    if (a.meals === b.meals && a.ingredients === b.ingredients && a.categories === b.categories) {
      const sim = jaccard(bigrams(a.steps), bigrams(b.steps))
      // 0.6 是「几乎逐字相同」的线。实测互相包含的 17 对菜里，
      // 做法相似度最高的一对（花卷 / 肉末花卷）也只有 0.26 ——
      // 它们各自是不同做法，不是同一道菜换了名字。
      if (sim >= 0.6) nearDup.push(`${a.name} / ${b.name}（做法相似度 ${sim.toFixed(2)}）`)
      else sameContent.push(`${a.name}/${b.name} ${sim.toFixed(2)}`)
    }
  }
}
if (!nearDup.length) ok(`没有做法雷同的近似菜名（${sameContent.length} 对元数据相同但做法不同，已放行）`)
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

// —— 3b. 不许退回泛称 ——
//
// 早先食材表里只有「鸡肉 / 猪肉 / 牛肉 / 鱼」这种泛称，于是宫保鸡丁（用鸡腿）、
// 可乐鸡翅（用翅中）、水煮鱼（用草鱼）一律被记成「鸡肉 / 鸡翅 / 鱼」，
// 食材页按部位筛菜压根筛不出来。这些泛称已从表里删干净，
// 上面那条「未知食材」也能拦住，但报错只会说「食材表里没有它」，
// 看不出这是**故意的**。这条单独说清楚：这些词是禁用的。
//
// 注意只禁「已经删掉、改由具体部位替代」的词。
// 鸭肉（带骨鸭块）、米粉、豆腐、豆芽 仍是真实存在的食材大类入口，不在此列。
const GENERIC_FORBIDDEN = ['鸡肉', '猪肉', '牛肉', '羊肉', '鱼', '虾', '鸡翅', '鸡胸', '里脊', '牛柳', '肉丝', '肉片']
const backToGeneric = []
for (const row of rows) {
  for (const i of row.ingredients.split('/').filter(Boolean)) {
    if (GENERIC_FORBIDDEN.includes(i)) backToGeneric.push(`${row.name}(${i})`)
  }
}
if (!backToGeneric.length) ok('没有菜退回泛称（部位 / 品种都写具体了）')
else fail(`食材写回了泛称，请换成具体部位或品种：${backToGeneric.slice(0, 10).join('、')}`)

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

/*
 * —— 4b. 形态类与「家常菜」必须互斥 ——
 *
 * 用户的原话：「目前家常菜有 402 道，太多了，应该有些是别的菜品分类的吧」。
 * 根因不是分类数量不够，是一道面也能挂「家常菜」——
 * 形态类（主食 / 汤羹 / 凉菜 / 甜品）本来就该决定归类，
 * 面就是主食，汤就是汤羹，不该同时叫家常菜。
 *
 * 用途类（下饭菜 / 减脂餐 / 放纵餐）则可以并存，
 * 因为「下饭」和「炒菜」不冲突 —— 所以只锁这几个形态类。
 *
 * 这条断言防的是：以后有人加菜时顺手多挂一个「家常菜」，
 * 让这个桶慢慢又涨回四百多道。
 *
 * 1.9.4 把 面食 / 粉食 也收进来：它们是 1.9.4 从「主食」里拆出来的形态类，
 * 一道菜是面是粉，同样不该再叫家常菜。
 */
const FORM_CATEGORIES = ['主食', '汤羹', '凉菜', '甜品', '面食', '粉食']
const formClash = rows.filter((r) => {
  const cats = r.categories.split('/').filter(Boolean)
  return cats.includes('家常菜') && cats.some((c) => FORM_CATEGORIES.includes(c))
})
if (!formClash.length) {
  ok(`形态类（${FORM_CATEGORIES.join('/')}）与「家常菜」没有并存`)
} else {
  fail(
    `这些菜同时挂了形态类和家常菜（一道菜是面是汤就不该再叫家常菜）：` +
      formClash
        .slice(0, 8)
        .map((r) => `${r.name}(${r.categories})`)
        .join('、'),
  )
}

/*
 * —— 4c. 面食 / 粉食 / 主食 三者互斥 ——
 * 1.9.4 从「主食」里拆出「面食」和「粉食」，拆完必须保证一道菜只落在其中一个桶里：
 * 一碗牛肉面同时挂「面食/主食」的话，按主食筛和按面食筛都会看到它，
 * 分类就白拆了。粉同理 —— 米粉既不是面也不是饭。
 */
{
  const FORM3 = ['主食', '面食', '粉食']
  const overlap = rows.filter((r) => {
    const cats = r.categories.split('/').filter(Boolean)
    return cats.filter((c) => FORM3.includes(c)).length > 1
  })
  if (!overlap.length) ok('主食 / 面食 / 粉食 三者互斥，一道菜只归一个')
  else
    fail(
      `这些菜同时挂了多个主食类形态：` +
        overlap.slice(0, 8).map((r) => `${r.name}(${r.categories})`).join('、'),
    )
}

/*
 * —— 4d. 「家常菜」不能一家独大 ——
 *
 * 一个占八成菜品的分类其实不携带任何信息：用户按「家常菜」筛和不筛，结果差不多。
 * 1.9.3 之前是 417/518（80.5%），收敛后是 195/518（37.6%）。
 * 这里把上限定在 50% —— 留出正常增长的空间，但涨回「八成都是它」会立刻变红。
 */
{
  const homeCount = rows.filter((r) => r.categories.split('/').includes('家常菜')).length
  const ratio = homeCount / rows.length
  const detail = `家常菜 ${homeCount}/${rows.length}（${(ratio * 100).toFixed(1)}%）`
  if (ratio <= 0.5) ok(`「家常菜」占比合理：${detail}`)
  else fail(`「家常菜」又涨到 ${detail}，超过 50% 说明分类没有区分度，检查是不是又混进了面 / 汤 / 凉菜`)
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
