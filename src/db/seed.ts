import type { Dish } from '@/types'
import { categoryList, flavorList, ingredientList, mealsOf, type CatalogEntry } from './catalog'

/**
 * 预设菜品 = catalog 里的全部条目。
 *
 * 这里不再自己维护一份菜名清单 —— 早先它与 knowledge.ts 的做法表各存一份，
 * 改了一边忘了另一边就分叉。现在唯一数据源是 catalog.ts，本文件只负责
 * 把条目转成 Dish 记录并分配稳定的 preset id。
 */

/**
 * 种子版本号。**改动 catalog 的标签体系时必须 +1**，否则老用户的 IndexedDB
 * 会一直留着上一套标签。
 *
 * v9：菜品分类从 14 个收敛到 11 个（去掉早餐 / 儿童餐 / 孕妇餐，它们描述的是
 * 吃饭的人或时段，不是这道菜是什么）。version 8 的老库里这几类还挂在菜品上，
 * 于是候选池按「取最具体分类」分组时优先选中了这些**新体系里不存在**的窄标签，
 * buckets 里没有对应桶，34 道菜全落进「其他」。数据本身是干净的，
 * 加这个版本号让老库重灌一次就恢复。
 *
 * v10：再去掉「快手菜」（129 道里 87 道同时挂家常菜，读起来是同一件事）。
 * 原本只挂快手菜的 42 道统一并入家常菜。老库的分类字段还是旧的两标签，
 * 不重灌的话菜谱卡上会一直显示一个已经删掉的分类。
 *
 * v11：把「家常菜」从 417 道收敛到 195 道。形态类（主食 / 汤羹 / 凉菜 / 甜品）
 * 与家常菜是互斥的 —— 一道菜是面是汤是凉拌，就不该同时叫家常菜。
 * 之前 417 道里混着 128 道面/饭/汤/羹/粥/沙拉，用户的原话是「家常菜有 402 道，
 * 太多了，应该有些是别的菜品分类的吧」。用途类（下饭菜 / 减脂餐 / 疗养餐 /
 * 放纵餐 / 夜宵）可以与家常菜并存，因为「下饭」和「炒菜」不冲突。
 *
 * v12：主食拆成三个桶 + 去掉两个「场景类」分类 + 净增 24 道菜。
 *
 *   1. 「主食拆分一个面食出来，将所有面换到这个面食」—— 25 道面从主食挪进面食。
 *      原来按「主食」筛出来一屏是米饭包子馒头面条粥混在一起，想看面还得自己挑。
 *   2. 「新增一个粉食，加几十个粉类的菜进去」—— 粉从 8 道扩到 32 道
 *      （原有 8 道从主食/凉菜挪过来，新增 24 道：桂林米粉、老友粉、干炒牛河、
 *      重庆酸辣粉、肠粉、粿条……）。粉和面是两种东西，不该同桶。
 *   3. 「去掉疗养餐和夜宵分类」—— 疗养餐 64 道拆回汤羹/家常菜/主食/甜品，
 *      夜宵 24 道拆回家常菜/凉菜/主食/甜品/放纵餐。这两个都在描述场景或目的，
 *      而不是这道菜是什么；「夜宵」更是和筛选抽屉里的「时段 → 夜宵」重复。
 *   4. 顺带：青酱意面 / 芝士焗意面 的「减脂餐」、担担面的「下饭菜」在分类
 *      调整时不能丢 —— 形态和用途是两维，改了形态不等于用途消失。
 *
 * 老库不重灌的话，分类字段里还会留着「疗养餐」「夜宵」这两个已经不存在的值，
 * 菜谱卡上会显示一个删不掉的分类；面也还挂在主食里。
 *
 * v18：修 7 道菜填错的 `ingredientTags`（这些标签是详情页判断「主料」的依据，
 * 填错了主料就会分错）。用户的原话是「12条tag你不是已经改了吗」，所以先核对
 * 再改 —— 那 12 条里只有 7 条是真错，另外 5 条（青酱意面 / 油泼面 的「面条」、
 * 椒盐蘑菇 / 蚝油蘑菇 的「蘑菇」）本来就是对的，报错了等于白改一遍数据。
 *
 *   手撕包菜   白菜 → 包菜
 *   凉拌莴笋丝 芹菜 → 莴笋
 *   油焖茭白   莲藕 → 茭白
 *   干煸杏鲍菇 香菇 → 杏鲍菇
 *   红豆沙     豆干 → 红豆
 *   红枣银耳羹 木耳 → 银耳/红枣   （用户指定：红枣和银耳两样都算主料）
 *   羊肉萝卜汤 羊腿肉/白菜 → 羊腿肉/白萝卜（这道菜用的是白萝卜，见 v19）
 *
 * 注意「红枣」在食材表里属于**调料**大类（干货归调料，用户确认过），
 * 但它确实是这道羹的主料 —— `groupPrep` 先按 tags 认主料、再按食材表，
 * 所以它会出现在「主料」下，不会被调料抢走。
 *
 * v19（**本次未升版本，仍是 18**）：把「红萝卜」并进「胡萝卜」。
 * 用户原话「红萝卜就是胡萝卜，这两个合并」。
 * 上一版我曾把「萝卜」拆成「白萝卜」和「红萝卜」两种独立食材，拆错了一半：
 *   白萝卜 —— 是独立食材，白萝卜是白萝卜，胡萝卜是胡萝卜，两者不能合并；
 *   红萝卜 —— **就是胡萝卜**，只是口语里的另一个叫法。
 * 所以 `红萝卜` 从蔬菜/根茎移除，改在 `pantry.ts` 的别名表里指向 `胡萝卜`：
 * 用户输入「红萝卜」会自动归一成「胡萝卜」，买菜时不会列成两行。
 *
 * 888 道菜的 `ingredientTags` 和 `prep` 里**没有任何一处**写过「红萝卜」
 * （11 道用萝卜的菜写的都是「白萝卜」或「酸萝卜」），所以只是表和图变了，
 * 菜谱数据零改动。**这也是不 +SEED_VERSION 的原因**：食材表 `knowledge.ts`
 * 是不进 IndexedDB 的静态数据，改它不需要重灌；而 +1 会让所有用户的
 * 888 道内置菜被种子数据重写一遍，把人家编辑过的菜又覆盖回出厂值。
 * `SEED_VERSION` 只在**菜谱本身**（`catalog-rows.ts` / `seed.ts`）变了时才该动。
 */
export const SEED_VERSION = 18

/**
 * 把详细菜谱并进条目。
 *
 * 详细的食材用量、带小标题的步骤、小贴士存在 details.ts（独立 chunk），
 * 这里只做「按菜名对齐」：对齐上就用详细版，对不上就退回 catalog 里的简版。
 * 用菜名当键而不是给每一行再加一个 id —— 菜名本来就是这张表的唯一标识，
 * check:data 已经在断言没有重名，多一个 id 只是多一处能对不上的地方。
 */
function mergeEntry(entry: CatalogEntry, detail: { prep: string[]; steps: string[]; tips: string[] } | undefined): Dish {
  const has = Boolean(detail && (detail.steps.length || detail.prep.length || detail.tips.length))
  return {
    id: '',
    name: entry.name,
    // 有详细步骤就用详细的；否则用 catalog 里的简版
    steps: has ? detail!.steps.join('\n') : entry.steps,
    prep: has ? detail!.prep.join('\n') : '',
    tips: has ? detail!.tips.join('\n') : '',
    videoUrl: '',
    mealTimes: mealsOf(entry),
    flavorTags: flavorList(entry),
    ingredientTags: ingredientList(entry),
    categoryTags: categoryList(entry),
    isPreset: true,
    isEnabled: true,
    isFavorite: false,
    createdAt: 0,
  }
}

/**
 * 生成全部预设菜品。
 *
 * `catalog` 与 `details` 都由调用方传入 —— 两者都是体积大的独立 chunk
 * （菜谱表约 480 KB、详细做法约 645 KB）。不在本文件里直接 import，是为了让
 * 首屏不背这两个包：首屏读 IndexedDB 里的成品就能画出转盘和候选池，
 * 只有真正需要重灌种子时才异步取。
 */
export function buildPresetDishes(
  catalog: CatalogEntry[],
  details?: Record<string, { prep: string[]; steps: string[]; tips: string[] }>,
): Dish[] {
  const now = Date.now()
  return catalog.map((entry, index): Dish => {
    const dish = mergeEntry(entry, details?.[entry.name])
    return {
      ...dish,
      id: `preset-${String(index + 1).padStart(3, '0')}`,
      createdAt: now + index,
    }
  })
}

/** 有多少道菜带详细做法。报告用。 */
export function detailCountOf(details: Record<string, unknown>): number {
  return Object.keys(details).length
}
