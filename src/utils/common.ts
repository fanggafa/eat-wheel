export function uid(prefix = ''): string {
  const random = Math.random().toString(36).slice(2, 10)
  return `${prefix}${Date.now().toString(36)}${random}`
}

/** 本地日期 YYYY-MM-DD（不是 UTC） */
export function dateKey(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function formatTime(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function formatDateLabel(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, d || 1)
  const today = dateKey()
  const yesterday = dateKey(new Date(Date.now() - 86400000))
  const base = `${m}月${d}日 ${WEEKDAYS[date.getDay()]}`
  if (key === today) return `今天 · ${base}`
  if (key === yesterday) return `昨天 · ${base}`
  return `${y}年${base}`
}

/** 当前时段：<10 早餐，<15 午餐，否则晚餐 */
export function currentMealTime(now: Date = new Date()): 'breakfast' | 'lunch' | 'dinner' {
  const h = now.getHours()
  if (h < 10) return 'breakfast'
  if (h < 15) return 'lunch'
  return 'dinner'
}

/** 对菜名做字符哈希，从食物 emoji 数组中取模，保证同一道菜图标稳定 */
const FOOD_EMOJIS = [
  '🍚', '🍜', '🍲', '🥘', '🍛', '🍝', '🍤', '🍗', '🍖', '🥩', '🐟', '🦐', '🥗', '🍳', '🥚',
  '🍅', '🥦', '🥬', '🥕', '🌽', '🍆', '🍄', '🥔', '🍠', '🍞', '🥐', '🥟', '🥠', '🍰', '🧁',
  '🍮', '🥛', '🍵', '🥤', '🍹', '🍎', '🍊', '🍇', '🍉', '🍓', '🥭', '🍌', '🍍', '🥝', '🥥',
]

export function dishEmoji(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  }
  return FOOD_EMOJIS[hash % FOOD_EMOJIS.length]
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 六色马卡龙 class 名，供风味标签使用（与 style.css 里的 --candy-* 对应） */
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

export function pickRandom<T>(arr: T[]): T | undefined {
  if (!arr.length) return undefined
  return arr[Math.floor(Math.random() * arr.length)]
}

export function normalizeUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

/** 中文斜杠串 → MealTime[]，无法识别回退午/晚餐 */
export function parseMealTimes(text: string): Array<'breakfast' | 'lunch' | 'dinner'> {
  const result: Array<'breakfast' | 'lunch' | 'dinner'> = []
  if (text.includes('早')) result.push('breakfast')
  if (text.includes('午') || text.includes('中')) result.push('lunch')
  if (text.includes('晚')) result.push('dinner')
  if (!result.length) return ['lunch', 'dinner']
  return result
}
