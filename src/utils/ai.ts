import type { CatalogEntry } from '@/db/catalog'
import { ingredientGroupOf } from '@/db/knowledge'

/**
 * 食材 → 推荐菜。
 *
 * 全部基于本地菜谱表，不联网、不调用任何大模型。
 * 按「命中食材数量」排序，命中越多越靠前；同分按菜名排，保证结果稳定。
 *
 * 菜谱表用动态 import：它约 480 KB，而食材页本身是懒加载路由，
 * 静态引入会让这张表跟着首屏一起下（实测把首屏推到 477.8 KB）。
 */
export async function recommendByIngredients(selected: string[]): Promise<CatalogEntry[]> {
  if (!selected.length) return []
  const { CATALOG } = await import('@/db/catalog-rows')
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

/** 某样食材属于哪个大类（查不到就是没有归类） */
export function groupsOf(ingredient: string): string[] {
  const g = ingredientGroupOf(ingredient)
  return g ? [g] : []
}
