/**
 * 转盘旋转的数学部分。
 *
 * 单独拎出来是因为这里踩过一个很隐蔽的坑：delta 一旦相对 `rotation % 2π` 算，
 * 取模会把已经转过的圈数抹掉，finalRotation 可能反而小于 rotation，
 * 画布就倒着转回去 —— 用户看到的是「没转起来」，而代码看起来完全正常。
 * 现在有 `scripts/check-wheel.mjs` 直接断言「每次位移都必须是正的、且大于一圈」。
 */

const TAU = Math.PI * 2

/**
 * 计算下一次停下的累计角度。
 *
 * @param current 当前累计角度（不做取模，必须原样传入）
 * @param index   目标扇区下标
 * @param count   扇区总数
 * @param turns   额外整圈数
 */
export function nextRotation(current: number, index: number, count: number, turns: number): number {
  const angle = TAU / count
  // 让第 index 个扇区中心对准顶部指针（-π/2）
  const target = -(index + 0.5) * angle
  let delta = target - current
  while (delta < 0) delta += TAU
  return current + turns * TAU + delta
}
