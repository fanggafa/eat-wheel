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
