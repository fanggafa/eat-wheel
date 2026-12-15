import { CATALOG, type CatalogEntry } from '@/db/catalog'
import { INGREDIENT_GROUPS } from '@/db/knowledge'

/**
 * 食材 → 推荐菜。
 *
 * 全部基于 catalog.ts 的本地数据，不联网、不调用任何大模型。
 * 按「命中食材数量」排序，命中越多越靠前；同分按菜名排，保证结果稳定。
 */
export function recommendByIngredients(selected: string[]): CatalogEntry[] {
  if (!selected.length) return []
  const wanted = new Set(selected)
  const scored = CATALOG.map((entry) => {
    const ings = entry.ingredients.split('/').filter(Boolean)
    const hit = ings.filter((i) => wanted.has(i)).length
    return { entry, hit }
  })
  return scored
    .filter((s) => s.hit > 0)
    .sort((a, b) => b.hit - a.hit || a.entry.name.localeCompare(b.entry.name, 'zh'))
    .slice(0, 8)
    .map((s) => s.entry)
}

/** 某样食材对应哪些分组（食材页左栏高亮用） */
export function groupsOf(ingredient: string): string[] {
  return INGREDIENT_GROUPS.filter((g) => g.items.includes(ingredient)).map((g) => g.title)
}

export const CUISINES = ['川菜', '粤菜', '西式轻食', '家常菜'] as const
export const DISH_TYPES = ['炒菜', '汤羹', '凉拌', '主食', '沙拉', '蒸菜', '饮品', '甜点'] as const

/** 按菜名关键词猜菜系与菜种，食材页的筛选标签用得上 */
export function classifyRecipe(name: string): { cuisine: string; dishType: string } {
  let cuisine = '家常菜'
  if (/麻婆|鱼香|宫保|水煮|回锅|辣子|小炒黄牛肉|酸菜鱼|香辣|酸辣|虎皮/.test(name)) cuisine = '川菜'
  else if (/白灼|清蒸|蒜蓉|蒸蛋|白切|老火|蒜香/.test(name)) cuisine = '粤菜'
  else if (/沙拉|奶昔|土豆泥|三明治|吐司|意面|浓汤|派|燕麦杯|酸奶碗/.test(name)) cuisine = '西式轻食'

  let dishType = '炒菜'
  if (/汤$|羹|粥|炖|老鸭汤/.test(name)) dishType = '汤羹'
  else if (/凉拌|拍黄瓜/.test(name)) dishType = '凉拌'
  else if (/沙拉|酸奶碗|酸奶杯/.test(name)) dishType = '沙拉'
  else if (/奶昔|汁$|豆浆|饮$/.test(name)) dishType = '饮品'
  else if (/双皮奶|派$|甜点|蛋糕|烙/.test(name)) dishType = '甜点'
  else if (/面$|饭$|炒饭|拌面|饼|吐司|燕麦杯|包$|糯米饭|红薯$/.test(name)) dishType = '主食'
  else if (/蒸/.test(name)) dishType = '蒸菜'
  return { cuisine, dishType }
}
