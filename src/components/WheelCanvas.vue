<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { dishEmoji } from '@/utils/common'

const props = withDefaults(defineProps<{ items: string[]; size?: number }>(), {
  size: 300,
})

const emit = defineEmits<{
  (e: 'spin-end', item: string, index: number): void
  (e: 'center-click'): void
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const spinning = ref(false)
let rotation = 0
let rafId = 0

const COLORS = ['#ff6b35', '#ffb56b', '#ff8f4d', '#ffd3a8']
const TEXT_COLORS = ['#ffffff', '#7a3b12', '#ffffff', '#7a3b12']

function draw(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  const dpr = Math.min(window.devicePixelRatio || 1, 3)
  const size = props.size
  canvas.width = Math.round(size * dpr)
  canvas.height = Math.round(size * dpr)
  canvas.style.width = `${size}px`
  canvas.style.height = `${size}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, size, size)

  const cx = size / 2
  const cy = size / 2
  const radius = size * 0.43
  const items = props.items
  const n = items.length || 1

  // 外圈光晕
  ctx.beginPath()
  ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,107,53,0.12)'
  ctx.fill()

  if (!items.length) {
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = '#f7f1ec'
    ctx.fill()
  } else {
    const angle = (Math.PI * 2) / n
    for (let i = 0; i < n; i++) {
      const start = -Math.PI / 2 + i * angle + rotation
      const end = start + angle
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.arc(cx, cy, radius, start, end)
      ctx.closePath()
      ctx.fillStyle = COLORS[i % COLORS.length]
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      ctx.lineWidth = 1.5
      ctx.stroke()

      // 文字沿半径方向排布
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(start + angle / 2)
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      const fontSize = n <= 6 ? 15 : n <= 10 ? 13 : 11
      ctx.font = `600 ${fontSize}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`
      ctx.fillStyle = TEXT_COLORS[i % TEXT_COLORS.length]
      let label = items[i]
      const maxWidth = radius * 0.68
      while (ctx.measureText(label).width > maxWidth && label.length > 1) {
        label = label.slice(0, -1)
      }
      if (label !== items[i]) label = `${label}…`
      ctx.fillText(label, radius - 14, 0)
      ctx.restore()
    }
  }

  // 中心 GO 按钮
  const btnRadius = radius * 0.2
  ctx.beginPath()
  ctx.arc(cx, cy, btnRadius, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = '#ff6b35'
  ctx.stroke()
  ctx.fillStyle = '#ff6b35'
  ctx.font = `800 ${Math.max(12, Math.round(btnRadius * 0.62))}px -apple-system, "PingFang SC", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(spinning.value ? '…' : 'GO', cx, cy + 1)

  // 顶部指针
  ctx.beginPath()
  ctx.moveTo(cx, cy - radius - 2)
  ctx.lineTo(cx - 10, cy - radius - 20)
  ctx.lineTo(cx + 10, cy - radius - 20)
  ctx.closePath()
  ctx.fillStyle = '#e8551f'
  ctx.fill()
}

function spin(targetIndex?: number): void {
  if (spinning.value || !props.items.length) return
  const n = props.items.length
  const index = typeof targetIndex === 'number' ? targetIndex : Math.floor(Math.random() * n)
  const angle = (Math.PI * 2) / n
  // 让第 index 个扇区中心对准顶部指针（-π/2）
  const targetRotation = -(index + 0.5) * angle
  const current = rotation % (Math.PI * 2)
  const turns = 5 + Math.floor(Math.random() * 3)
  let delta = targetRotation - current
  while (delta < 0) delta += Math.PI * 2
  const finalRotation = current + turns * Math.PI * 2 + delta
  const duration = 2800 + Math.random() * 500
  const startRotation = rotation
  const startTime = performance.now()
  spinning.value = true

  const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

  const tick = (now: number) => {
    const t = Math.min((now - startTime) / duration, 1)
    rotation = startRotation + (finalRotation - startRotation) * easeOutCubic(t)
    draw()
    if (t < 1) {
      rafId = requestAnimationFrame(tick)
    } else {
      rotation = finalRotation
      draw()
      spinning.value = false
      emit('spin-end', props.items[index], index)
    }
  }
  rafId = requestAnimationFrame(tick)
}

function handleClick(): void {
  if (spinning.value) return
  emit('center-click')
}

onMounted(() => {
  draw()
  window.addEventListener('resize', draw)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', draw)
  cancelAnimationFrame(rafId)
})

watch(
  () => [props.items.join('|'), props.size],
  () => {
    if (!spinning.value) draw()
  },
)

defineExpose({ spin, spinning })
</script>

<template>
  <div class="wheel" :style="{ width: `${size}px`, height: `${size}px` }">
    <canvas ref="canvasRef" class="wheel__canvas" @click="handleClick" />
  </div>
</template>

<style scoped>
.wheel {
  position: relative;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
}

.wheel__canvas {
  display: block;
  cursor: pointer;
  touch-action: manipulation;
}
</style>
