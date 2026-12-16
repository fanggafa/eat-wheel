/**
 * 马卡龙配色的对比度校验（`npm run check:palette`）。
 *
 * 为什么需要它：马卡龙配色天生「浅」，浅底 + 浅字很容易掉到 WCAG AA 以下。
 * Mac 的视网膜屏上看不出问题，千元安卓机上直接糊成一片。
 * 所以把「哪一对颜色必须达到多少对比度」写成断言，改色时跑一遍就知道有没有踩线。
 *
 * 改配色时的正确流程：先在这里加/改断言 → 跑脚本 → 红了就调色 → 全绿才写进 style.css。
 */
const pairs = [
  // 正文 / 次要文字
  ['--text', '#3a2f33', '--bg', '#fff9f5', 7, '正文在奶油底上'],
  ['--text', '#3a2f33', '--card', '#ffffff', 7, '正文在卡片上'],
  ['--muted', '#7a6b72', '--card', '#ffffff', 4.5, '次要文字在卡片上'],
  ['--muted', '#7a6b72', '--bg', '#fff9f5', 4.5, '次要文字在页面底上'],
  ['--muted', '#7a6b72', '--fill', '#fdf1f4', 4.5, '次要文字在浅粉填充上'],
  ['--ink-soft', '#5c4b52', '--fill', '#fdf1f4', 7, 'chip / tag 文字在浅粉填充上'],
  ['--ink-soft', '#5c4b52', '--chip-fill', '#fadbe4', 4.5, 'chip 文字在加深后的 chip 底上'],
  // 主色（树莓粉）
  ['--primary', '#c93e60', '--card', '#ffffff', 4.5, '主色作为文字'],
  ['--primary-dark', '#a02c48', '--card', '#ffffff', 6, '深主色文字'],
  ['--primary-dark', '#a02c48', '--primary-soft', '#ffe8ee', 4.5, '深主色在浅主色底上'],
  ['#fff', '#ffffff', '--primary', '#c93e60', 4.5, '主按钮白字'],
  ['#fff', '#ffffff', '--primary-dark', '#a02c48', 6, '主按钮按下态白字'],
  ['--primary', '#c93e60', '--nav', '#fffdfb', 4.5, '导航选中态'],
  ['#fff', '#ffffff', '--text', '#3a2f33', 7, '深底提示条白字'],
  // 转盘扇区：浅糖果底 + 深墨字，六色马卡龙
  ['--candy-berry-ink', '#8e2f46', '--candy-berry', '#f9b9c8', 4.5, '转盘·树莓'],
  ['--candy-peach-ink', '#8f411b', '--candy-peach', '#ffd3b6', 4.5, '转盘·蜜桃'],
  ['--candy-lemon-ink', '#82600f', '--candy-lemon', '#ffeaa7', 4.5, '转盘·柠檬'],
  ['--candy-mint-ink', '#276341', '--candy-mint', '#b8e6ce', 4.5, '转盘·薄荷'],
  ['--candy-sky-ink', '#2a5f8f', '--candy-sky', '#c3e0f7', 4.5, '转盘·海盐'],
  ['--candy-taro-ink', '#5f4b93', '--candy-taro', '#dcd0f5', 4.5, '转盘·香芋'],
  // 状态色
  ['--danger', '#c0392f', '--card', '#ffffff', 4.5, '删除/危险文字'],
  // 启用 ｜ 停用 两段式开关（1.9.4）
  //
  // 这两条是返工换来的。第一版选中段用 --candy-berry (#f9b9c8) + 白字，
  // 看着「干净」，实际只有 1.64:1 —— 浅底白字方向反了，用户说「颜色太淡了」。
  // 未选中段用 --muted 压在 #ede1e5 上也才 3.95:1。
  // 现在：选中 = --primary 实心，未选中 = --ink-soft，两条都过线。
  ['#fff', '#ffffff', '--primary', '#c93e60', 4.5, '启用段白字在实心主色上'],
  ['--ink-soft', '#5c4b52', '--seg-fill', '#ede1e5', 4.5, '停用段灰字在开关底上'],
  // —— 统一「选中」填充（1.9.7）
  //
  // 这四条是「颜色好丑」量出来的账。原先「已选中」在 5 个文件里是 5 个不同的粉，
  // 而且渐变浅端压白字只有 1.96:1：白星落在 #ff9db4 一侧几乎看不见，
  // 同一颗星从左上到右下明暗差一倍多。
  // 现在收成 --accent-hi / --accent-lo 两个 token：两端各自过 AA，
  // 且倍差限制在 1.55 以内 —— 小圆钮上不会出现「一半清楚一半糊掉」。
  ['#fff', '#ffffff', '--accent-hi', '#c33c5d', 4.5, '选中态渐变浅端白字'],
  ['#fff', '#ffffff', '--accent-lo', '#a02c48', 4.5, '选中态渐变深端白字'],
  // 未选中态：中性底上的主色描边星（图标门槛 3:1）
  ['--primary', '#c93e60', '--neutral-fill', '#fdf1f4', 3, '未选中描边星在中性底上'],
  ['--ink-soft', '#5c4b52', '--neutral-fill', '#fdf1f4', 4.5, '未启用文字在中性底上'],
  // 「只看收藏」筛选上的小星。原先是 rgba(201,62,96,0.32)，压白底只有 1.60:1，
  // 淡到看不见 —— 而它是这个筛选唯一的图标提示。装饰性图标也按 3:1 要求。
  ['#d0607c', '#d0607c', '--card', '#ffffff', 3, '筛选小星（未激活）'],
]

function luminance(hex) {
  const v = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
}

function ratio(a, b) {
  const l1 = luminance(a)
  const l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

let failed = 0
for (const [fname, fg, bname, bg, min, note] of pairs) {
  const r = ratio(fg, bg)
  const ok = r >= min
  if (!ok) failed++
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2)} : 1  (需要 ≥ ${min})  ${note}  [${fname} on ${bname}]`,
  )
}

if (failed) {
  console.error(`\n${failed} 组配色未达对比度要求`)
  process.exitCode = 1
} else {
  console.log('\n全部配色达到对比度要求')
}
