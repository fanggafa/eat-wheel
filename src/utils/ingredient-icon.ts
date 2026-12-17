/**
 * 食材大类图标。
 *
 * 用户的要求是「加个图标吧，好看点」，指的是食材页顶部那排大类按钮
 * （肉禽 43 / 水产 36 / 蔬菜 94 / 调料 112 / 蛋奶 17 / 主食 55 / 水果 41）。
 * 现在那排全是纯文字药丸，一眼扫过去七个形状一样的白块，只能靠读字找。
 *
 * 用的是 emoji，不是 SVG 图标库 —— 项目里已经有这套了：底部导航
 * （🎯 转盘 / 🥕 食材 / 📖 菜谱 / 🧾 买菜 / 👤 我的）和菜品图标
 * `dish-icon.ts` 都是 emoji。这里再引一套线性图标，同一个屏幕上会
 * 出现两种图标语言，反而更乱。
 *
 * 和 `dish-icon.ts` 一样是**查表**而不是「取第一个字哈希」：
 * 哈希会让「调料」拿到 🍇 这种事随版本变，查表至少是确定的。
 *
 * 表里必须有 `INGREDIENT_GROUPS` 的每一个大类，缺一个就退回 🍽。
 * `scripts/check-data.mjs` 会断言七个大类都有专属图标 —— 加了新大类
 * 忘了配图标，构建时就会报出来，不会悄悄变成一排 🍽。
 */

/**
 * 大类名 → emoji。
 *
 * 挑的都是「这个东西最典型的形态」，不是最漂亮的：
 *   - 肉禽 🥩 牛排块。我一度换成 🍗 和 🍖，理由是「🥩 在部分字体里
 *     渲染得偏小」；用户直接指定 **「肉禽就用🥩」**，改回来了。
 *   - 水产 🐟 一条鱼，比 🦐 覆盖面广。
 *   - 蔬菜 🥬 一棵绿叶菜；🥕 已经在底部导航里代表整个「食材」页，
 *     这里再用会分不清层级。
 *   - 调料 🫙 调料罐，比 🧂 更清楚 —— 🧂 的盐罐是浅灰半透明的，
 *     13px 下几乎和粉色底融为一体，看起来像个空格子。
 *   - 蛋奶 🥚 鸡蛋。
 *   - 主食 🍚 米饭。同样是我换成过 🍜、用户指定 **「主食用🍚」** 改回来的。
 */
const GROUP_ICONS: Readonly<Record<string, string>> = {
  肉禽: '🥩',
  水产: '🐟',
  蔬菜: '🥬',
  调料: '🫙',
  蛋奶: '🥚',
  主食: '🍚',
  水果: '🍎',
}

/** 没有配图标的大类退回这个，至少不是空白。 */
export const FALLBACK_GROUP_ICON = '🍽'

/** 取食材大类的图标。传大类标题（「肉禽」），不是整个 group 对象。 */
export function ingredientGroupIcon(title: string): string {
  return GROUP_ICONS[title] ?? FALLBACK_GROUP_ICON
}

/** 真正配了专属图标的大类名，给 `check:data` 断言用，避免两边各写一份。 */
export const GROUP_ICON_TITLES: readonly string[] = Object.keys(GROUP_ICONS)

/** 判据：这个大类有没有专属图标（而不是退回保底）。 */
export const hasGroupIcon = (title: string): boolean =>
  Object.prototype.hasOwnProperty.call(GROUP_ICONS, title)
