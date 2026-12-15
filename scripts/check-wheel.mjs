/**
 * 转盘旋转方向断言。
 *
 * 起因：连转三次，「第三次看起来没转」。原因是 delta 相对 `rotation % 2π`
 * 计算，取模抹掉了已转圈数，终点小于起点，画布倒着转回去。
 *
 * 这个脚本直接对纯函数跑 200 轮随机，断言：
 *   1. 每次位移都为正（永远正着转）
 *   2. 位移至少一整圈（转起来要有量）
 *   3. 停下时目标扇区中心确实对着顶部指针
 */
import { readFileSync } from 'node:fs'

const TAU = Math.PI * 2

const src = readFileSync(new URL('../src/utils/wheel.ts', import.meta.url), 'utf8')
  .replace(/^export /gm, '')
  .replace(/: number/g, '')
  .replace(/\n\s*\/\*\*[\s\S]*?\*\//g, '\n')

// eslint-disable-next-line no-new-func
const mod = new Function(`${src}; return { nextRotation }`)()
const { nextRotation } = mod

const failures = []
let rotation = 0
const COUNTS = [12, 6, 3, 8]

for (let step = 1; step <= 200; step++) {
  const count = COUNTS[step % COUNTS.length]
  const index = Math.floor(Math.random() * count)
  const turns = 5 + Math.floor(Math.random() * 3)
  const next = nextRotation(rotation, index, count, turns)
  const travel = next - rotation

  if (!(travel > 0)) {
    failures.push(`第 ${step} 转位移 ${travel.toFixed(3)} ≤ 0（倒转）`)
  }
  if (travel < TAU) {
    failures.push(`第 ${step} 转只转了 ${(travel / TAU).toFixed(2)} 圈，不足一整圈`)
  }

  // 停下后第 index 个扇区中心应指向 -π/2
  const angle = TAU / count
  const center = -Math.PI / 2 + (index + 0.5) * angle + next
  const normalized = Math.atan2(Math.sin(center + Math.PI / 2), Math.cos(center + Math.PI / 2))
  if (Math.abs(normalized) > 1e-9) {
    failures.push(`第 ${step} 转没对准指针，偏差 ${normalized.toFixed(6)}`)
  }
  rotation = next
}

// 额外复现旧实现，确认断言真的能抓到它
let legacy = 0
const legacyFailures = []
for (let step = 1; step <= 20; step++) {
  const count = 12
  const index = (step * 3) % count
  const angle = TAU / count
  const target = -(index + 0.5) * angle
  const current = legacy % TAU
  let delta = target - current
  while (delta < 0) delta += TAU
  const next = current + 6 * TAU + delta
  if (next <= legacy) legacyFailures.push(step)
  legacy = next
}

if (!legacyFailures.length) {
  failures.push('断言无效：旧实现在 20 转内没被检出倒转')
}

if (failures.length) {
  console.error('转盘旋转检查未通过：')
  for (const f of failures.slice(0, 10)) console.error('  ✗ ' + f)
  process.exit(1)
}

console.log(`转盘旋转 200 转全部正向 · 旧实现第 ${legacyFailures[0]} 转即倒转（断言有效）`)
