import { ALL_RECIPES, lookupKnowledge } from '@/db/knowledge'
import type { SuggestedRecipe } from '@/types'

/**
 * 本地「智能」推荐：完全基于内置知识库，不联网、不调用任何大模型。
 * 输入食材 → 按命中数量排序返回最多 8 条做法。
 */
export function recommendByIngredients(selected: string[]): SuggestedRecipe[] {
  try {
    return lookupKnowledge(selected)
  } catch {
    return []
  }
}

export function allKnowledgeRecipes(): SuggestedRecipe[] {
  return ALL_RECIPES
}
