/*
 * 通用工具。
 *
 * 1.9.5 删掉了一批函数：uid / dateKey / formatTime / formatDateLabel /
 * formatDayLabel / formatMonthLabel / currentMealTime / parseMealTimes。
 * 它们全部只服务于「饮食记录」—— 生成记录 id、按日期分组标题、判断
 * 「今天该记到哪一餐」。记录功能整体下架后没有一个调用点了。
 *
 * 留着它们不是「以防万一」而是负债：这些函数看起来是通用的，
 * 下一个想加时间功能的人会直接拿去用，于是又长出一套日期格式化，
 * 而它们本来是照着记录页的需求长的（比如 formatDayLabel 的
 * 「今天 · 12月16日 周三」格式，是为了那个列表的标题行）。
 */

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function pickRandom<T>(arr: T[]): T | undefined {
  if (!arr.length) return undefined
  return arr[Math.floor(Math.random() * arr.length)]
}

/** 六色马卡龙 class 名，供风味标签使用（与 style.css 里的 --candy-* 对应） */
const CANDY_PREFIX = 'tag--'

const CANDY_CLASSES = [
  'tag--berry',
  'tag--peach',
  'tag--lemon',
  'tag--mint',
  'tag--sky',
  'tag--taro',
]

/**
 * 同一个标签永远拿到同一个颜色：按标签文字哈希取模。
 * 这样「辣」在一百张卡片上都是同一个颜色，用户扫一眼就能认出。
 */
export function candyClass(tag: string): string {
  let hash = 0
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0
  }
  return CANDY_CLASSES[hash % CANDY_CLASSES.length]
}

/**
 * 只要色名（`berry` / `peach` / …），不要带 `tag--` 前缀。
 *
 * 给「自己拼类名」的地方用，比如菜谱卡片的图标底托 `recipe__emoji--${tone}`。
 * 不要再写 `candyClass(x).slice(5)` —— 那个 5 是前缀长度，多切一位就静默失效：
 * 六种底色全部匹配不上，看起来只是「颜色没生效」，查起来要翻半天。
 * 这个函数的存在就是为了让调用方不需要知道前缀有几个字符。
 */
export function candyTone(tag: string): string {
  return candyClass(tag).slice(CANDY_PREFIX.length)
}
