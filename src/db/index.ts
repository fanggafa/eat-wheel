import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Dish, MealLog, Recipe } from '@/types'
import { buildPresetDishes, SEED_VERSION } from './seed'

interface EatWheelDB extends DBSchema {
  dishes: {
    key: string
    value: Dish
  }
  recipes: {
    key: string
    value: Recipe
    indexes: { 'by-createdAt': number }
  }
  mealLogs: {
    key: string
    value: MealLog
    indexes: { 'by-dateKey': string; 'by-loggedAt': number }
  }
  ingredientRecipes: {
    key: string
    value: { ingredientKey: string; data: unknown }
  }
}

const DB_NAME = 'what-to-eat-db'
const SEED_KEY = 'what-to-eat-seed-version'

let dbPromise: Promise<IDBPDatabase<EatWheelDB>> | null = null

export function getDB(): Promise<IDBPDatabase<EatWheelDB>> {
  if (!dbPromise) {
    dbPromise = openDB<EatWheelDB>(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore('dishes', { keyPath: 'id' })
        const recipes = db.createObjectStore('recipes', { keyPath: 'id' })
        recipes.createIndex('by-createdAt', 'createdAt')
        const logs = db.createObjectStore('mealLogs', { keyPath: 'id' })
        logs.createIndex('by-dateKey', 'dateKey')
        logs.createIndex('by-loggedAt', 'loggedAt')
        db.createObjectStore('ingredientRecipes', { keyPath: 'ingredientKey' })
      },
    })
  }
  return dbPromise
}

/** seed 刷新：覆盖预设字段，保留用户设置的 isEnabled，不触碰自建菜品与用户数据 */
async function seedPresets(): Promise<void> {
  const stored = Number(localStorage.getItem(SEED_KEY) || '0')
  const db = await getDB()
  const presets = buildPresetDishes()
  const existing = (await db.getAll('dishes')).filter((d) => d.isPreset)
  const enabledMap = new Map(existing.map((d) => [d.id, d.isEnabled]))

  if (!existing.length) {
    const tx = db.transaction('dishes', 'readwrite')
    for (const dish of presets) await tx.store.put(dish)
    await tx.done
    localStorage.setItem(SEED_KEY, String(SEED_VERSION))
    return
  }

  if (stored < SEED_VERSION) {
    const tx = db.transaction('dishes', 'readwrite')
    const presetIds = new Set(presets.map((p) => p.id))
    for (const dish of presets) {
      const isEnabled = enabledMap.has(dish.id) ? enabledMap.get(dish.id)! : dish.isEnabled
      await tx.store.put({ ...dish, isEnabled })
    }
    // 旧预设中已不存在的条目移除（自建菜品不在 presets 内，不受影响）
    for (const old of existing) {
      if (!presetIds.has(old.id)) await tx.store.delete(old.id)
    }
    await tx.done
    localStorage.setItem(SEED_KEY, String(SEED_VERSION))
  }
}

export async function initDB(): Promise<void> {
  await getDB()
  await seedPresets()
}

// —— dishes ——
export async function getAllDishes(): Promise<Dish[]> {
  const db = await getDB()
  return db.getAll('dishes')
}

export async function putDish(dish: Dish): Promise<void> {
  const db = await getDB()
  await db.put('dishes', dish)
}

export async function deleteDish(id: string): Promise<void> {
  const db = await getDB()
  const dish = await db.get('dishes', id)
  if (!dish) return
  // 二次校验：预设不可删除
  if (dish.isPreset) throw new Error('预设菜品不可删除')
  await db.delete('dishes', id)
}

// —— recipes ——
export async function getAllRecipes(): Promise<Recipe[]> {
  const db = await getDB()
  return db.getAll('recipes')
}

export async function putRecipe(recipe: Recipe): Promise<void> {
  const db = await getDB()
  await db.put('recipes', recipe)
}

export async function deleteRecipe(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('recipes', id)
}

// —— mealLogs ——
export async function getAllLogs(): Promise<MealLog[]> {
  const db = await getDB()
  return db.getAll('mealLogs')
}

export async function getLogsByDate(key: string): Promise<MealLog[]> {
  const db = await getDB()
  return db.getAllFromIndex('mealLogs', 'by-dateKey', key)
}

export async function putLog(log: MealLog): Promise<void> {
  const db = await getDB()
  await db.put('mealLogs', log)
}

export async function deleteLog(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('mealLogs', id)
}

/** 清空全部饮食记录。只动 mealLogs，菜谱与候选菜品不受影响。 */
export async function clearLogs(): Promise<void> {
  const db = await getDB()
  await db.clear('mealLogs')
}
