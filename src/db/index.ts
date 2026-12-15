import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Dish, MealLog } from '@/types'
import { buildPresetDishes, SEED_VERSION } from './seed'

/**
 * 库结构 v2：只剩 dishes / mealLogs 两张表。
 *
 * v1 里 dishes（候选池）与 recipes（菜谱）是两张表，靠菜名隐式配对，
 * 于是同一道菜有两份记录、两个 id，改个菜名就断链 —— 用户看到的就是
 * 「候选池的菜没有菜谱」「收藏了才对得上」。做法并入 Dish 之后，
 * recipes 表没有存在的必要，v2 升级时直接丢弃。
 */
interface EatWheelDB extends DBSchema {
  dishes: {
    key: string
    value: Dish
  }
  mealLogs: {
    key: string
    value: MealLog
    indexes: { 'by-dateKey': string; 'by-loggedAt': number }
  }
}

const DB_NAME = 'what-to-eat-db'
const DB_VERSION = 2
const SEED_KEY = 'what-to-eat-seed-version'

let dbPromise: Promise<IDBPDatabase<EatWheelDB>> | null = null

export function getDB(): Promise<IDBPDatabase<EatWheelDB>> {
  if (!dbPromise) {
    dbPromise = openDB<EatWheelDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // v1 → v2：菜谱并入菜品，旧的 recipes 表不再需要
        if (oldVersion < 2) {
          const stale = db as unknown as { objectStoreNames: DOMStringList; deleteObjectStore: (n: string) => void }
          if (stale.objectStoreNames.contains('recipes')) {
            stale.deleteObjectStore('recipes')
          }
        }
        if (!db.objectStoreNames.contains('dishes')) {
          db.createObjectStore('dishes', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('mealLogs')) {
          const logs = db.createObjectStore('mealLogs', { keyPath: 'id' })
          logs.createIndex('by-dateKey', 'dateKey')
          logs.createIndex('by-loggedAt', 'loggedAt')
        }
      },
    })
  }
  return dbPromise
}

/**
 * 种子刷新：只动预设菜品，保留用户改过的开关与收藏，不碰自建菜品与日志。
 *
 * 用户自己收藏过的预设菜（isFavorite 为 true）要保住 —— 重新灌种子
 * 不能把「我收藏的白灼虾」变回没收藏。
 *
 * 详细做法（食材用量、小标题步骤、小贴士）在 details.ts，是个独立 chunk，
 * 这里动态 import 一次。放在灌种子这个本来就异步、只跑一次的地方，
 * 首屏完全不用等它；离线时 Service Worker 已经预缓存过，照样能取到。
 */
async function seedPresets(): Promise<void> {
  const stored = Number(localStorage.getItem(SEED_KEY) || '0')
  const db = await getDB()
  const existing = (await db.getAll('dishes')).filter((d) => d.isPreset)

  const needSeed = !existing.length || stored < SEED_VERSION
  if (!needSeed) return

  const { DETAILS } = await import('./details')
  const presets = buildPresetDishes(DETAILS)
  const prev = new Map(existing.map((d) => [d.id, d]))

  const tx = db.transaction('dishes', 'readwrite')
  const presetIds = new Set(presets.map((p) => p.id))
  for (const dish of presets) {
    const old = prev.get(dish.id)
    await tx.store.put({
      ...dish,
      // 用户改过的状态优先，没改过就用新种子里的默认值
      isEnabled: old ? old.isEnabled : dish.isEnabled,
      isFavorite: old ? old.isFavorite : dish.isFavorite,
      // 详细做法是内置内容，跟着种子走；这里不用 old 覆盖，
      // 否则老用户永远看不到新补的详细步骤
      steps: dish.steps || old?.steps || '',
      prep: dish.prep || old?.prep || '',
      tips: dish.tips || old?.tips || '',
      videoUrl: old?.videoUrl || '',
    })
  }
  // 新版种子里已不存在的旧预设删掉；自建菜品不在 presets 里，不受影响
  for (const old of existing) {
    if (!presetIds.has(old.id)) await tx.store.delete(old.id)
  }
  await tx.done
  localStorage.setItem(SEED_KEY, String(SEED_VERSION))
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
  if (dish.isPreset) throw new Error('预设菜品不可删除')
  await db.delete('dishes', id)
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

/** 清空全部饮食记录。只动 mealLogs，菜品不受影响。 */
export async function clearLogs(): Promise<void> {
  const db = await getDB()
  await db.clear('mealLogs')
}
