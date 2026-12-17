/**
 * 采购清单的解析工具。
 *
 * ## 数据从哪来
 *
 * 一道菜的食材在 `Dish.prep` 里，一行一项，写成「食材：用量」，例如
 * `番茄：3个（约450克，选熟透的沙瓤番茄）`。它不是结构化字段，
 * 因为编辑页那个输入框就是个多行文本框，存成数组每次进出都要序列化一遍。
 *
 * 于是采购清单要做的第一件事是**把这一行拆成「名字」和「用量」**。
 *
 * ## 「是不是调料」由食材表说了算
 *
 * 早先这里有一张手写的 `PANTRY` 白名单，列了约 149 个词。那张表是错的：
 * 它跟 `knowledge.ts` 各记各的，食材表里根本没有「盐」「生抽」这些词，
 * 于是「调料」这个概念在两边都是悬空的 —— 食材页查不到生抽，
 * 采购清单却知道它是调料。用户的原话是「调料也是很关键的食材，
 * 食材页面需要补充所有菜谱里面提到的调料和配菜」。
 *
 * 现在只有**一个**权威来源：
 *   - `knowledge.ts` 的 `INGREDIENT_GROUPS` 负责「这是什么食材、属于哪类」；
 *   - `pantry.ts` 负责「prep 里的口语说法收敛到哪个标准名」。
 *
 * 判定调料就是问一句 `ingredientGroupOf(name) === '调料'`。
 * 加一种调料只需要往食材表里加一行，两边同时生效，不会再各说各话。
 *
 * ## 为什么要先做名字归一
 *
 * `prep` 里同一样东西有很多写法：生姜 / 姜片 / 姜末 / 老姜。不归一的话
 * 采购清单上会并排出现四行「姜」，用户以为要买四样。归一之后它们是同一行。
 * 归一表在 `pantry.ts`，按「买回来是不是同一样东西」判定 ——
 * 所以「香油 / 食用油 / 辣椒油」是三样（分开），「干香菇 / 鲜香菇」是一样（合并）。
 */

import { ingredientGroupOf } from '@/db/knowledge'
import { isNotShoppingItem, resolveIngredient } from '@/db/pantry'

/**
 * 「家里肯定有」的调料 —— 只有它们默认打勾。
 *
 * 用户原话：**「不是所有调料都默认勾选，我只说了盐油生抽是默认勾选」**。
 *
 * 这里刻意是**手写白名单**，不再拿「调料大类」当判据。这两件事本来就不是
 * 一回事，之前混成一个 `isPantry()` 是错的：
 *   · **归类**：盐、蚝油、冬阴功酱都归「调料」，这是货架分类，看的是
 *     「它在超市哪个区」—— 由食材表决定，388 种调料一个都不能漏。
 *   · **默认勾选**：只有盐 / 油 / 生抽这种「谁家厨房都躺着」的东西才算。
 *     火锅底料、沙茶酱、冬阴功酱、黑椒汁显然不在此列 —— 做冬阴功汤
 *     当然得去买冬阴功酱，默认打勾等于让用户空手回家。
 *
 * 白名单只收三样，且只收**最笼统的那种写法**：
 *   · 油 → 只认 `食用油`（也叫「油」）。香油 / 橄榄油 / 辣椒油 / 猪油
 *     各自是独立的瓶，家里没有很正常，一律要买。
 *   · 盐 → 只认 `盐`。椒盐是另一个东西（蘸料），不算。
 *   · 生抽 → 只认 `生抽`。老抽 / 蒸鱼豉油 / 蚝油都是另外的瓶。
 *
 * 名字到此为止都是**归一后**的标准名（`resolveIngredient` 已把「酱油」
 * 「味极鲜」收敛到 `生抽`，把「油」收敛到 `食用油`），所以这张表不用再考虑别名。
 */
const STAPLE = new Set(['盐', '食用油', '生抽'])

/**
 * 是不是默认勾选的常备调料。
 *
 * 判据是 `STAPLE` 白名单，**不是** `usage === 'pantry'` —— 见上面的注释。
 * 泛称肉（猪肉 / 牛肉 / 鱼）不在白名单里，自然算要买，这是想要的。
 */
export function isStaple(name: string): boolean {
  return STAPLE.has(name.trim())
}

/** 拆开的一行食材。 */
export interface ShoppingItem {
  /** 食材名（已归一成食材表里的标准名），如「番茄」 */
  name: string
  /**
   * 原文里写的名字，如「葱花」。
   *
   * 归一后的 `name` 是给**买菜页**用的（同一食材合并成一行，葱花和小葱算一样），
   * 但**详情页要显示原文** —— 菜谱写的是「葱花：少许」，把它改成
   * 「小葱：少许」等于替作者改了菜谱。有 `rawName` 就优先显示它。
   */
  rawName: string
  /** 用量，如「3个（约450克，选熟透的沙瓤番茄）」；没写用量就是空串 */
  amount: string
  /** 家里常备、默认打勾的调料（只有盐 / 油 / 生抽）。不是「是不是调料」 */
  staple: boolean
}

/**
 * 把 `prep` 的一行拆成「名字」和「用量」，名字归一后可能拆成多项。
 *
 * 用 `indexOf` 找第一个冒号而不是 `split('：')`：用量里常常还有冒号
 * （`生抽：2勺（喜欢颜色深可用老抽：1勺代替）`），split 会把尾巴切掉。
 *
 * 半角冒号也认 —— 老数据里混着 `盐:半小勺` 这种写法。
 *
 * 返回数组：`八角、桂皮：各2个` 这一行是两样东西，各自要买。
 * 返回空数组表示这一行不用买（水、牙签、高汤）。
 */
export function parsePrepLine(line: string): ShoppingItem[] {
  const text = line.trim()
  if (!text) return []

  const idx = text.search(/[：:]/)
  const rawName = idx < 0 ? text : text.slice(0, idx).trim()
  const amount = idx < 0 ? '' : text.slice(idx + 1).trim()
  if (!rawName) return []

  return resolveIngredient(rawName)
    .filter((n) => !isNotShoppingItem(n))
    .map((n) => ({ name: n, rawName, amount, staple: isStaple(n) }))
}

/**
 * 把整段 `prep` 文本解析成清单项。
 *
 * `prep` 是「一行一项」的字符串，空行和重复项都跳过 ——
 * 同一道菜里写两遍「盐」（一次腌一次炒）不该在清单上出现两行。
 *
 * 归一之后才去重：`生姜` 和 `姜末` 归到同一个「姜」，只留第一次出现的用量
 * （先出现的通常是主料表里的那一行，用量更准）。
 */
export function parsePrep(prep: string): ShoppingItem[] {
  const seen = new Map<string, ShoppingItem>()
  for (const line of prep.split(/\r?\n/)) {
    for (const item of parsePrepLine(line)) {
      if (!seen.has(item.name)) seen.set(item.name, item)
    }
  }
  return [...seen.values()]
}

/*
 * ============================================================================
 * 用途分组（1.13.0）
 * ============================================================================
 *
 * 详情页的「食材准备」以前是一整条平铺的列表，用户看不出哪样是主料、
 * 哪样只是撒一把的葱花。用户的原话是「食材准备没分类，能不能分为主菜，
 * 配菜，调料，其他等等几项，然后买菜那边关联就可以按分类来确定需要购买的菜品」。
 *
 * ## 为什么不按 `prep` 的行序猜
 *
 * `prep` 是手写的，看起来主料总在头几行，实测**靠不住**：
 * 888 道菜里「所有非调料项都落在前 6 行内」的只有 78.3%。
 * 红烧排骨这类前面先写腌料、或先写冰糖八角桂皮的菜，主料会掉到第 8~12 行。
 * 按位置切会把五花肉分进「配菜」，比不分类更让人困惑。
 *
 * ## 主料从哪来
 *
 * 每道菜的 `ingredientTags` 是作者手写的 1~2 个主料标签，888 道全有。
 * 拿它跟 `prep` 的名字**归一后**比对，命中率 98.6%；剩下 12 道菜的标签
 * 本身填错了（`手撕包菜` 标成「白菜」、`红豆沙` 标成「豆干」），
 * 用「第一个有食材表归属且不是调料的行」兜底，覆盖到 100%。
 *
 * ## 调料看食材表，不看这张文件里的白名单
 *
 * 判定**归不归「调料」**就是 `ingredientGroupOf(name) === '调料'`。
 * 加一样调料只需要改 `knowledge.ts`，详情页和买菜页同时生效。
 *
 * 注意这跟「默认勾选」是两件事 —— 默认勾选走下面的 `STAPLE` 白名单，
 * 只有盐 / 食用油 / 生抽三样。前者是货架分类（388 种调料一个不能漏），
 * 后者是「谁家厨房都有」（只有三样），混成一个函数就会把冬阴功酱也勾上。
 *
 * 2026-12 用户逐项确认过一遍分类：姜 / 蒜 / 酸笋 / 酸豆角 / 酸萝卜 从「调料」
 * 挪进了「蔬菜」（所以它们是**配菜**），泡椒 / 剁椒 / 酸菜 / 咸菜 / 榨菜 /
 * 芽菜 / 雪菜 从「蔬菜」挪进了「调料」（袋装腌菜）。
 */

/** 一样食材在这道菜里的用途。 */
export type PrepUsage = 'main' | 'side' | 'pantry' | 'other'

/** 分组后的食材准备。组内保持 `prep` 原始顺序。 */
export interface PrepGroups {
  main: ShoppingItem[]
  side: ShoppingItem[]
  pantry: ShoppingItem[]
  other: ShoppingItem[]
}

/**
 * 泛称肉：`猪肉` / `牛肉` / `虾` 这种没写部位的叫法。
 *
 * 它们在食材表里查不到（表里只有「猪里脊」「牛腩」「虾仁」），
 * 所以 `ingredientGroupOf` 返回空。但一道菜写「猪肉：250克」，
 * 猪肉显然就是主料 —— 归进「其他」会让 `鱼香肉丝` 看起来没有主料。
 */
const GENERIC_MEAT = new Set(['猪肉', '牛肉', '鸡肉', '羊肉', '鸭', '鱼', '虾', '鸭肉', '鹅'])

/**
 * 名字是否命中主料标签。
 *
 * 分三层，从准到松，命中即返回：
 *   1. 归一后完全相等 —— `番茄` / `番茄`
 *   2. 子串包含 —— `猪肉` 命中 `猪里脊`、`中筋面粉` 命中 `面粉`
 *   3. 归一后有一边是另一边的子串 —— `猪肉糜` 与 `猪肉`
 *
 * 不做编辑距离之类的模糊匹配：宁可漏判走兜底，也不要判错。
 */
function matchesTag(name: string, tags: readonly string[]): boolean {
  const names = resolveIngredient(name)
  if (!names.length) return false
  for (const tag of tags) {
    const tagNames = resolveIngredient(tag)
    if (names.some((n) => tagNames.includes(n))) return true
    if (names.some((n) => n.includes(tag) || tag.includes(n))) return true
    if (tagNames.some((t) => names.some((n) => n.includes(t) || t.includes(n)))) return true
  }
  return false
}

/** 带用途的清单项。 */
export interface GroupedItem extends ShoppingItem {
  usage: PrepUsage
}

/**
 * 给每一样食材标上用途。**这是唯一的分类实现**，两个页面都从这里取。
 *
 * 详情页和买菜页要的东西不一样，但「哪样是主料」的判定必须只有一个来源 ——
 * 否则详情页说「番茄是主料」、买菜页把它排在配菜里，用户当场就能发现，
 * 而这种不一致最难查（都"对"，只是口径不同）。
 *
 * ## 为什么不返回 `PrepGroups`
 *
 * 详情页按 `rawName` 去重显示（`香菜和葱花` 不能打两遍），买菜页却**必须**
 * 两样都在 —— 去重了就会少买一样葱。所以这里只负责分类，去重交给调用方：
 * `groupPrep()` 去重后分桶给详情页，`classifyPrep()` 原样给买菜页。
 */
export function classifyPrep(prep: string, tags: readonly string[] = []): GroupedItem[] {
  const items = parsePrep(prep)
  if (!items.length) return []

  // 先定主料。没有任何一行命中标签时，把第一个「有归属且不是调料」的行当主料。
  const isMain = items.map((item) => tags.length > 0 && matchesTag(item.name, tags))
  if (!isMain.some(Boolean)) {
    const fallback = items.findIndex((item) => {
      const group = ingredientGroupOf(item.name)
      return Boolean(group) && group !== '调料'
    })
    if (fallback >= 0) isMain[fallback] = true
  }

  return items.map((item, i): GroupedItem => {
    if (isMain[i]) return { ...item, usage: 'main' }
    /*
     * 归「调料」看的是食材表大类（货架分类），**不是**「默认勾选」。
     * 这两件事之前被 `isPantry()` 一个函数混在一起，导致冬阴功酱、
     * 火锅底料也被默认打勾。现在归类走大类，勾选走 `STAPLE` 白名单。
     */
    if (ingredientGroupOf(item.name) === '调料') return { ...item, usage: 'pantry' }
    // 泛称肉（猪肉 / 牛肉 / 虾）当主料：一道菜写「猪肉 250 克」，它就是主料。
    if (GENERIC_MEAT.has(item.name)) return { ...item, usage: 'main' }
    // 食材表认得（蔬菜 / 肉禽 / 主食 / 蛋奶 / 水果）就是配菜。
    if (ingredientGroupOf(item.name)) return { ...item, usage: 'side' }
    // 食材表里查不到、也不是泛称肉 —— 单独一栏，不硬塞进配菜。
    return { ...item, usage: 'other' }
  })
}

/**
 * 把一道菜的食材准备按用途分组（详情页用）。
 *
 * `tags` 传入这道菜的 `Dish.ingredientTags`；不传或为空时全部走兜底规则。
 */
export function groupPrep(prep: string, tags: readonly string[] = []): PrepGroups {
  const groups: PrepGroups = { main: [], side: [], pantry: [], other: [] }

  /** 已经显示过的 prep 原文行，防止复合拆分的一行出现两次。 */
  const emittedRaw = new Set<string>()

  for (const item of classifyPrep(prep, tags)) {
    /*
     * 一行原文只显示一次。
     *
     * `香菜和葱花：各少许` 会被拆成 `香菜` + `小葱` 两项（买菜清单需要这样，
     * 两样都得买），但两项共用同一个 `rawName`。详情页是按 `rawName` 渲染的，
     * 不在这儿拦一下就会把「香菜和葱花」原样打两遍 —— 实测羊肉萝卜汤就是。
     *
     * 只跳过显示，不动清单：买菜页走 `classifyPrep`，两项都还在。
     */
    if (emittedRaw.has(item.rawName)) continue
    emittedRaw.add(item.rawName)
    groups[item.usage].push(item)
  }
  return groups
}

/** 分组标题与顺序。详情页照着渲染，顺序即数组顺序。 */
export const PREP_GROUP_LABELS: ReadonlyArray<{ key: PrepUsage; label: string }> = [
  { key: 'main', label: '主料' },
  { key: 'side', label: '配菜' },
  { key: 'pantry', label: '调料' },
  { key: 'other', label: '其他' },
]

