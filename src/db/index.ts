import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Dish, PlanCheck, PlanEntry } from '@/types'
import { buildPresetDishes, SEED_VERSION } from './seed'

/**
 * 库结构 v4：dishes + plans + checks。
 *
 * v3 只有 dishes 一张表。v4 加的是「清单」功能的两张表：
 *   - `plans`  「这顿吃什么」便签（记下要做的菜）
 *   - `checks` 每个食材的买入勾选状态
 *
 * 为什么不用 localStorage 存这两个：便签里的 prep 一条就几百字节，
 * 十几条就接近 localStorage 的软上限，而且 localStorage 是同步写、
 * 写满会抛异常。IndexedDB 本来就在这儿，多两张表不增加任何成本。
 *
 * 两张表都**不做级联删除**：删便签时由 store 一并清掉它的 checks
 * （见 `stores/list.ts` 的 `removePlan`）。索引在下面按 planId 建，
 * 这样清一条便签的勾选是一次范围查询，不用全表扫。
 */
interface EatWheelDB extends DBSchema {
  dishes: {
    key: string
    value: Dish
  }
  plans: {
    key: string
    value: PlanEntry
  }
  checks: {
    key: string
    value: PlanCheck
    indexes: { 'by-plan': string }
  }
}

const DB_NAME = 'what-to-eat-db'
const DB_VERSION = 4
const SEED_KEY = 'what-to-eat-seed-version'

let dbPromise: Promise<IDBPDatabase<EatWheelDB>> | null = null

/**
 * 打开数据库时的升级配置。
 *
 * 抽成常量是因为它要用两遍：一次正常打开，一次在「缺表」时抬版本号重开
 * （见 `openWithRequiredStores`）。两份复制粘贴的话，将来加一张新表
 * 很容易只改了一处 —— 而那一处正好是很少走到的那条自愈路径。
 */
const upgradeOptions: Parameters<typeof openDB<EatWheelDB>>[2] = {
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
        /*
         * v3 → v4：清单功能的两张表。
         *
         * 用 `contains` 判断而不是只看 oldVersion，是为了兼容「表已经存在
         * 但版本号没变」的异常状态（比如升级事务中途被打断，IndexedDB
         * 会回滚版本号但个别浏览器的行为不完全一致）。多做一次判断没有成本。
         */
        if (!db.objectStoreNames.contains('plans')) {
          db.createObjectStore('plans', { keyPath: 'id' })
        }
      if (!db.objectStoreNames.contains('checks')) {
        const store = db.createObjectStore('checks', { keyPath: 'id' })
        // 删便签时按 planId 一次清掉它的勾选，不扫全表
        store.createIndex('by-plan', 'planId')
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
}

/**
 * 预设菜品不可删除时抛出的错误文案。
 *
 * 这句话是**给用户看的**，会原样进 toast。它原本在三个地方各写了一遍
 * （`db.removeDish`、store 的 `remove`、详情页的删除失败分支），
 * 改一处措辞就漏两处 —— 而用户看到的是同一句提示的三个版本。
 */
export const ERR_PRESET_LOCKED = '预设菜品不可删除'

export function getDB(): Promise<IDBPDatabase<EatWheelDB>> {
  if (!dbPromise) {
    dbPromise = openWithRequiredStores()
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
 * 必须存在的三张表。少任何一张，对应的功能就会整块失效。
 *
 * 这三张表现在都由 `upgrade` 里的 `if (!contains)` 创建，而 `upgrade`
 * **只在版本号变化时才会执行**。所以一旦出现「版本号已经推到 4、表却没建出来」
 * 的库，就再也不会被修好 —— 表现就是「买菜」页永远显示
 * 「买菜清单读取失败，请刷新页面重试」，刷新一百次也没用
 * （`getAll('plans')` 每次都抛 `NotFoundError`，而版本号根本没变，
 * upgrade 没有理由再跑一次）。
 *
 * 这种库怎么来的：升级事务在别的标签页被 `blocked`、或开发中途改过
 * `DB_VERSION` 又回退过，都可能留下「版本号涨了、表没跟上」的中间态。
 * 用户侧看到的就是一个修不好的坏页面。
 */
const REQUIRED_STORES = ['dishes', 'plans', 'checks'] as const

/**
 * 打开数据库，并保证三张表都在。
 *
 * 缺表时**先把版本号再抬一格**，逼 `upgrade` 重跑一次 —— 这是 IndexedDB
 * 里唯一能补建表的办法（不能在已有连接上直接 `createObjectStore`，
 * 那会抛 `InvalidStateError`）。`upgrade` 里全是 `if (!contains)` 判断，
 * 所以多跑一次是幂等的，已有的表和数据都不受影响。
 *
 * 只在真的缺表时才多开一次库；正常情况下和以前完全一样，只有一次 open。
 */
async function openWithRequiredStores(): Promise<IDBPDatabase<EatWheelDB>> {
  /*
   * 先问一句「盘上那个库现在是多少版」，再决定用什么版本号打开。
   *
   * 不能无脑 `openDB(DB_NAME, DB_VERSION)`：如果用户设备上的库版本**比代码里的
   * `DB_VERSION` 还高**（装过更新版本又回退、或在两个分支间来回切过），
   * 用低版本号打开会直接抛 `VersionError` —— 连 open 都失败，
   * 下面「缺表就抬版本号自愈」的逻辑根本没机会执行（那份注释写着它能处理
   * 这种情况，但实际执行不到，是个假承诺）。
   *
   * 拿库的真实版本要用一次「不带版本号的 open」：它不会触发任何升级，
   * 只是把现有连接打开读一下 `version`，读完立刻关掉。
   * 库不存在时这个 open 会建一个空库（版本 1、没有任何表），
   * 随后正常流程会把它升到 `DB_VERSION` 并建齐所有表 —— 结果一样。
   */
  const current = await probeDbVersion()
  const target = Math.max(DB_VERSION, current)

  const db = await openDB<EatWheelDB>(DB_NAME, target, upgradeOptions)
  const missing = REQUIRED_STORES.filter((s) => !db.objectStoreNames.contains(s))
  if (!missing.length) return db

  /*
   * 缺表：关掉当前连接，用「库当前版本 + 1」重新打开，强制触发 upgrade。
   *
   * 以库自己的版本为基准（而不是 `target`），是为了不管上面那次 open
   * 是「正常升级」还是「版本已经够高、什么都没做」，抬一格都必定大于现有版本。
   * `upgrade` 里全是 `if (!contains)` 判断，所以多跑一次是幂等的，
   * 已有的表和数据都不受影响。
   */
  const nextVersion = db.version + 1
  db.close()
  return openDB<EatWheelDB>(DB_NAME, nextVersion, upgradeOptions)
}

/**
 * 读一下盘上那个库的真实版本；库不存在就返回 0。
 *
 * 不带版本号的 `open` 不会触发 upgrade，所以这一步对用户数据是纯只读的。
 * 读完必须 `close()` —— 不关的话它会一直占着一个连接，后面带版本号的
 * `open` 升级时会被自己挡住（`blocked`），表现是买菜页卡在加载中。
 */
function probeDbVersion(): Promise<number> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(0)
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME)
    req.onsuccess = () => {
      const v = req.result.version
      req.result.close()
      resolve(v)
    }
    // 无痕模式、配额满、被别的标签页卡住 —— 都当「不知道」，交给正常流程去试
    req.onerror = () => resolve(0)
    req.onblocked = () => resolve(0)
  })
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
  if (dish.isPreset) throw new Error(ERR_PRESET_LOCKED)
  await db.delete('dishes', id)
}

// —— plans（这顿吃什么便签）——
export async function getAllPlans(): Promise<PlanEntry[]> {
  const db = await getDB()
  return db.getAll('plans')
}

export async function putPlan(plan: PlanEntry): Promise<void> {
  const db = await getDB()
  await db.put('plans', plan)
}

/**
 * 删一条便签，连同它的所有勾选状态。
 *
 * 两件事必须在**同一个事务**里：分两次写的话，中间崩了就会留下一批
 * 找不到归属的 checks 记录 —— 它们不会被任何界面读到，却一直占着空间，
 * 而且 planId 是随机串，永远不会被复用，所以谁也不会来清理它们。
 */
export async function deletePlan(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['plans', 'checks'], 'readwrite')
  await tx.objectStore('plans').delete(id)
  const keys = await tx.objectStore('checks').index('by-plan').getAllKeys(id)
  for (const key of keys) await tx.objectStore('checks').delete(key)
  await tx.done
}

// —— checks（采购勾选）——
export async function getAllChecks(): Promise<PlanCheck[]> {
  const db = await getDB()
  return db.getAll('checks')
}

export async function putCheck(check: PlanCheck): Promise<void> {
  const db = await getDB()
  await db.put('checks', check)
}

/** 清空一条便签的全部勾选（清单页的「全部重来」）。 */
export async function clearChecksOfPlan(planId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('checks', 'readwrite')
  const keys = await tx.store.index('by-plan').getAllKeys(planId)
  for (const key of keys) await tx.store.delete(key)
  await tx.done
}
