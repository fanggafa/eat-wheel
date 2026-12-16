<script setup lang="ts">
/*
 * 收藏星标（矢量）。
 *
 * 早先用的是字符 `★` / `☆`：它们由系统正文字体提供，各家字号、字重、
 * 笔画粗细差得远，收进 34px 圆里常常只是一颗偏小偏细的五角星 ——
 * 于是「没收藏」和「已收藏」的差别几乎只剩颜色深浅，改配色也救不回来，
 * 因为骨架本身太弱。这里自己画一颗，形状由我们定。
 *
 * - 未收藏：描边星，`fill="none"`，描边走按钮的 currentColor；
 * - 已收藏：实心星，铺满按钮内部，配合按钮的糖果渐变。
 *
 * 两种情况用的是**同一条路径**，只差 fill / stroke，切换时不会有位移或跳动。
 */
withDefaults(defineProps<{ on?: boolean; size?: number }>(), {
  on: false,
  size: 18,
})

// 五角星：外接半径 9.4、内接半径 3.95，中心 (12, 12)，顶点朝上。
const STAR =
  'M12 2.6 14.32 8.8 20.94 9.1 15.76 13.22 17.53 19.6 12 15.95 6.47 19.6 8.24 13.22 3.06 9.1 9.68 8.8Z'
</script>

<template>
  <svg
    class="fstar"
    :class="{ 'fstar--on': on }"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <path
      :d="STAR"
      :fill="on ? 'currentColor' : 'none'"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linejoin="round"
    />
  </svg>
</template>

<style scoped>
.fstar {
  display: block;
  flex-shrink: 0;
  /* 已收藏时星点落在渐变底上，加一点投影把它从底上托起来 */
  transition: transform 0.14s ease;
}

.fstar--on {
  filter: drop-shadow(0 1px 1px rgba(160, 44, 72, 0.35));
}
</style>
