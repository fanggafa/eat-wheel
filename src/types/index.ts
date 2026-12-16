export type MealTime = 'breakfast' | 'lunch' | 'dinner' | 'snack'

/**
 * 一道菜。候选池、转盘、菜谱、食材推荐、收藏全都读它，一个 id 走遍全场。
 *
 * 早先做法单独存在 recipes 表里，两表靠「菜名相同」隐式关联：改个菜名关联就断，
 * 于是候选池有的菜在菜谱页搜不到、食材页推荐的做法收藏了才出现。
 * 现在做法就是菜品自己的字段，不存在「关联」这回事。
 */
export interface Dish {
  id: string
  name: string
  /**
   * 制作步骤：一行一步。
   *
   * 一行可以写成「小标题：正文」的形式（如 `准备鸡蛋：将鸡蛋打入碗中，加少许盐搅匀`），
   * 详情页会把冒号前的小标题加粗、正文跟在后面；不写小标题就整行都是正文。
   * 用文本而不是结构化数组，是因为这一列在编辑页、候选池里就是一个多行输入框，
   * 存成数组每次进出都要序列化一遍，反而多一层容易出错的转换。
   */
  steps: string
  /** 食材准备：一行一项，写成「食材：用量」，如 `番茄：3个（选熟透的，口感更佳）` */
  prep: string
  /** 小贴士：一行一条 */
  tips: string
  /**
   * @deprecated 界面上已经没有视频链接了（编辑页不显示、详情页不显示）。
   *
   * 字段留着是因为它已经躺在 IndexedDB 的旧记录里，删类型等于让老数据多一个未知字段。
   * 现在它只是一个安静的空字符串：没有入口写它，也没有地方读它。
   */
  videoUrl: string
  mealTimes: MealTime[]
  flavorTags: string[]
  ingredientTags: string[]
  categoryTags: string[]
  isPreset: boolean
  isEnabled: boolean
  /** 收藏 = 这道菜进了「我的收藏」。全站唯一来源，不再另算。 */
  isFavorite: boolean
  createdAt: number
}

export interface MealLog {
  id: string
  dishName: string
  mealTime: MealTime
  imageBlob: null
  source: 'wheel' | 'manual'
  loggedAt: number
  dateKey: string
}

/*
 * 转盘筛选条件。
 *
 * 1.9.1 去掉了「食材」这一维：食材页本来就能按三级分类（大类 → 小分类 →
 * 具体食材）挑到某一样，再在筛选面板里按大类勾一次是重复入口；
 * 而且 6 个大类每个都覆盖一百多道菜，勾完几乎筛不掉什么。
 * 现在只剩「什么时候吃（时段）」「想吃什么味道（口味）」「想吃哪类菜（分类）」，
 * 三个维度各自回答一个不同的问题，互不重复。
 */
export interface WheelFilters {
  mealTime: '' | 'breakfast' | 'lunch' | 'dinner'
  flavors: string[]
  categories: string[]
}

export interface DishFilterParams extends WheelFilters {}

/**
 * 筛选与编辑页用的标签常量。
 *
 * **这三个数组必须覆盖 catalog.ts 里实际出现的所有取值**，
 * 否则那些菜在筛选里勾不到 —— 写对了数据却筛不出来，等于数据没用。
 * `npm run check:data` 会断言这一点，加了新标签忘了往这里补就会红。
 *
 * 早先是 6 / 7 / 6 个，补齐菜谱后实际用到 12 种口味、14 种分类，
 * 于是按真实频次重排并补全（家常菜 402 道排最前，方便优先勾到）。
 */
export const FLAVOR_TAGS = [
  '香',
  '咸香',
  '清淡',
  '鲜',
  '酸甜',
  '辣',
  '酱香',
  '蒜香',
  '奶香',
  '孜然',
  '果香',
  '麻',
] as const
/**
 * 食材大类。
 *
 * 必须与 `db/knowledge.ts` 的 `INGREDIENT_GROUPS[].title` 逐字一致：
 * 候选池按它分桶、食材页顶部按它横排，两边对不上就会冒出空分组。
 * `check:data` 会断言这件事。
 *
 * 没有「饮料」：食材表里没有任何一道菜以饮料为主料
 * （豆浆算主食、果汁类在 catalog 里归水果），留着就是一个永远空的桶。
 */
export const INGREDIENT_TAGS = ['水果', '水产', '肉禽', '蔬菜', '蛋奶', '主食'] as const
/*
 * 菜品分类。
 *
 * 12.0 去掉了三个和「时段」抢活的标签：
 *
 * - 早餐：和筛选抽屉里的「时段 → 早餐」是同一个词，勾完时段再勾分类
 *   等于把同一件事说两遍；真正想表达的是「适合早上吃的」，那本来就是时段。
 * - 儿童餐 / 孕妇餐：描述的是**吃的人**，不是这道菜是什么。
 *   一道番茄炖牛腩对谁都能吃，硬挂一个「孕妇餐」反而让分类失去区分度
 *   （全库只有 5 道孕妇餐、8 道儿童餐，落在候选池里就是两个几乎空的组）。
 *
 * 剩下 11 个都是「这道菜是什么」：做法（家常菜 / 快手菜 / 汤羹 / 凉菜）、
 * 用途（下饭菜 / 放纵餐 / 甜品 / 夜宵）、目标（减脂餐 / 疗养餐）、主食。
 */
export const CATEGORY_TAGS = [
  '家常菜',
  '快手菜',
  '减脂餐',
  '疗养餐',
  '汤羹',
  '主食',
  '下饭菜',
  '凉菜',
  '放纵餐',
  '甜品',
  '夜宵',
] as const

export const MEAL_LABELS: Record<MealTime, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '夜宵',
}

export const MEAL_ORDER: MealTime[] = ['breakfast', 'lunch', 'dinner', 'snack']

export const DISH_MEAL_TIMES: MealTime[] = ['breakfast', 'lunch', 'dinner']
