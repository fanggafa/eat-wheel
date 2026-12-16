import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Dish } from '@/types'
import { buildPresetDishes, SEED_VERSION } from './seed'

/**
 * 库结构 v3：只剩 dishes 一张表。
 *
 * v2 里还有一张 mealLogs（饮食记录）。1.9.5 把整条「记录」链路删了 ——
 * 记录页、记一笔、结果卡上的「就吃这个」、设置页的清空记录，全都去掉了。
 * 表留着没有读者，只会在每次升级时白跑一遍，所以 v3 直接丢弃。
 *
 * v1 的 recipes 表在 v2 就删过了，理由同理：做法并入 Dish 之后，
 * 同一道菜不该有两份记录、两个 id。
 */
interface EatWheelDB extends DBSchema {
  dishes: {
    key: string
    value: Dish
  }
}

const DB_NAME = 'what-to-eat-db'
const DB_VERSION = 3
const SEED_KEY = 'what-to-eat-seed-version'

let dbPromise: Promise<IDBPDatabase<EatWheelDB>> | null = null

export function getDB(): Promise<IDBPDatabase<EatWheelDB>> {
  if (!dbPromise) {
    dbPromise = openDB<EatWheelDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // v1 → v2：菜谱并入菜品，旧的 recipes 表不再需要
        if (oldVersion < 2) {
          const stale = db as unknown as {
            objectStoreNames: DOMStringList
            deleteObjectStore: (n: string) => void
          }
          if (stale.objectStoreNames.contains('recipes')) {
            stale.deleteObjectStore('recipes')
          }
        }
        /*
         * v2 → v3：饮食记录功能整体删除，mealLogs 表一起丢掉。
         *
         * 注意这里必须真的 `deleteObjectStore`，不能只是「不再读写」：
         * 留着这张表，老用户设备上的记录数据会一直躺在 IndexedDB 里占空间、
         * 且永远不会被清理 —— 用户以为删掉的东西其实还在盘上。
         * `deleteObjectStore` 在 upgrade 事务里是同步的，不用 await。
         */
        if (oldVersion < 3) {
          const stale = db as unknown as {
            objectStoreNames: DOMStringList
            deleteObjectStore: (n: string) => void
          }
          if (stale.objectStoreNames.contains('mealLogs')) {
            stale.deleteObjectStore('mealLogs')
          }
        }
        if (!db.objectStoreNames.contains('dishes')) {
          db.createObjectStore('dishes', { keyPath: 'id' })
        }
      },
      /*
       * 被别的标签页挡住升级 / 连接意外断开时，把缓存清掉。
       *
       * 不清的话 `dbPromise` 会一直握着一个已失效的连接：
       * 之后每次读写都抛 `InvalidStateError`，而所有调用方都以为库还好好的。
       */
      terminated() {
        dbPromise = null
      },
      blocked() {
        dbPromise = null
      },
    })
    /*
     * 失败不要缓存。
     *
     * 早先这里直接返回 openDB 的 promise：一旦首次打开失败（无痕模式、
     * 配额满、升级事务抛错），`dbPromise` 就永久变成一个 rejected promise。
     * 之后**所有**调用都在同一个错误上立刻失败，即使用户已经关掉无痕模式、
     * 腾出了空间 —— 只能刷新整页才能恢复。
     * 现在失败即清空缓存，下一次调用会重新尝试打开。
     */
    dbPromise.catch(() => {
      dbPromise = null
    })
  }
  return dbPromise
}

/**
 * 种子刷新：只动预设菜品，保留用户改过的开关与收藏，不碰自建菜品。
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

  // 菜谱表（~480 KB）与详细做法（~645 KB）都是大 chunk，只有真要重灌种子
  // 时才取；首屏读 IndexedDB 里的成品即可，不必背这两个包。
  const [{ CATALOG }, { DETAILS }] = await Promise.all([
    import('./catalog-rows'),
    import('./details'),
  ])
  const presets = buildPresetDishes(CATALOG, DETAILS)
  const prev = new Map(existing.map((d) => [d.id, d]))

  const tx = db.transaction('dishes', 'readwrite')
  const presetIds = new Set(presets.map((p) => p.id))
  for (const dish of presets) {
    const old = prev.get(dish.id)
    /*
     * 用户改过内容的预设菜：保住他改的那些字段。
     *
     * 早先这里只保 `isEnabled` / `isFavorite`，其余字段一律来自 catalog。
     * 结果是编辑页变成一个「假编辑」：改完马上就对，但下一次种子升级
     * （每次加菜 / 调标签都会 +SEED_VERSION）就全部回滚成出厂值。
     * 实测把 preset-001 的菜名改成「★我改过的名字★」再触发重灌，
     * 名字、分类、餐段三样全部变回原样，用户没有任何提示。
     *
     * 现在 `isEdited` 为 true 时保留内容字段。注意 `steps` / `prep` / `tips`
     * 仍然沿用种子的新值 —— 那是内置做法在更新，不是用户的编辑，
     * 让老用户一直看旧版做法反而是另一个 bug。
     */
    const keepUserEdit = old?.isEdited === true
    await tx.store.put({
      ...dish,
      // 用户改过的状态优先，没改过就用新种子里的默认值
      isEnabled: old ? old.isEnabled : dish.isEnabled,
      isFavorite: old ? old.isFavorite : dish.isFavorite,
      // 改过内容的，菜名 / 标签 / 餐段都以用户那份为准
      name: keepUserEdit ? old!.name : dish.name,
      ingredientTags: keepUserEdit ? old!.ingredientTags : dish.ingredientTags,
      flavorTags: keepUserEdit ? old!.flavorTags : dish.flavorTags,
      categoryTags: keepUserEdit ? old!.categoryTags : dish.categoryTags,
      mealTimes: keepUserEdit ? old!.mealTimes : dish.mealTimes,
      isEdited: keepUserEdit ? true : old?.isEdited === true,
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
