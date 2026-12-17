<script setup lang="ts">
/**
 * 折线箭头（chevron），默认朝下。
 *
 * ## 为什么是一个共享组件
 *
 * 这段 SVG 原本在五个地方各内联了一遍，五份的 `<path d>` 一模一样：
 * 设置页的行尾、菜谱页的两处展开指示、买菜页每条便签的展开箭头、
 * 转盘页筛选条的箭头。差异只有尺寸和描边粗细 —— 而这正是「同一个图标」
 * 的典型症状：五份拷贝里只要有一份忘了改，两个箭头看起来就不一样粗细。
 *
 * 更要紧的是**为什么不用字符 `▾`**：这个字在部分中文字体里会落到全角字形上，
 * 视觉上比旁边的文字粗一圈、还会把行高顶起来。这条道理原本写在三个文件
 * 的注释里各一遍 —— 说明它本该只写一遍。
 *
 * ## 用 currentColor
 *
 * 颜色不设默认值，跟随父元素的 `color`：同一个箭头在设置页是灰的、
 * 在买菜页展开时是主题色，那是宿主的事，不是图标的事。
 *
 * ## 旋转交给调用方
 *
 * `open` 为真时在这里转 180°，但如果调用方需要别的动画时长或方向，
 * 直接给外层 class 加 `transform` 也行 —— 这个组件不锁死这件事。
 */
withDefaults(
  defineProps<{
    /** 边长，单位 px */
    size?: number
    /** 是否朝上（展开态） */
    open?: boolean
    /** 描边粗细 */
    weight?: number
    /**
     * 朝向。`down` 是折叠指示，`right` 是「往这边走」的链接指示。
     *
     * 加这个 prop 是因为「看做法 ›」那类入口原先直接写字符 `›` ——
     * 那个字符在中文字体里会落到全角字形上，比旁边 12px 的字重一圈、
     * 位置还偏下，和这里这个箭头并排放在一屏里就是两种粗细。
     * 与其在三处各写一个字符，不如让同一个图标转个方向。
     */
    dir?: 'down' | 'right'
  }>(),
  { size: 12, open: false, weight: 1.8, dir: 'down' },
)
</script>

<template>
  <svg
    class="chevron"
    :class="{ 'chevron--open': open, 'chevron--right': dir === 'right' }"
    :viewBox="`0 0 12 12`"
    :width="size"
    :height="size"
    aria-hidden="true"
  >
    <path
      d="M2.5 4.5 6 8l3.5-3.5"
      fill="none"
      stroke="currentColor"
      :stroke-width="weight"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>

<style scoped>
.chevron {
  display: block;
  flex: none;
  transition: transform 0.18s ease;
}

.chevron--open {
  transform: rotate(180deg);
}

/*
 * 朝右：把朝下那张图逆时针转 90°。
 * 转的是整个 svg，不是改 path —— 两条路径各写一遍就会出现
 * 「折叠箭头改了粗细、链接箭头没跟上」这类只改一半的问题。
 */
.chevron--right {
  transform: rotate(-90deg);
}

/* 万一将来出现「既 open 又 right」，open 的 180° 优先，别叠成随机角度 */
.chevron--right.chevron--open {
  transform: rotate(90deg);
}
</style>
