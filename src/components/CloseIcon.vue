<script setup lang="ts">
/**
 * 关闭叉号，**画出来的**，不是字符 `✕`。
 *
 * ## 为什么不用字符
 *
 * 这个字符原本以文本形式散在四个地方：转盘结果卡、筛选抽屉、食材页的已选
 * 食材 chip、买菜页的删除按钮。用户指着结果卡上那一个说**「这个退出的 x
 * 还是不好看，改」** —— 难看的不是位置，是这个字形本身：
 *
 * 1. **粗细不受控。** `✕`（U+2715）走的是系统字体，笔画粗细由字体设计者
 *    定，和字号没有线性关系。13px 的正文旁边放一个 14px 的 `✕`，它看起来
 *    比周围所有线条都粗 —— 而周围唯一该和它对齐的线条，是 `ChevronIcon`
 *    那个 1.8px 描边的箭头。
 * 2. **居中不受控。** 文本是坐在基线上的，字形在 em 框里的光学中心普遍偏上，
 *    塞进圆形按钮后每次都往上飘一点。`display: grid; place-items: center`
 *    居中的是**行盒**，不是字形描边，所以怎么调都差那 1px。
 * 3. **跨平台不受控。** 部分中文字体里没有 U+2715，会回退到 `×`（乘号）、
 *    `✗` 甚至是豆腐块 —— 三台手机三个样子。
 *
 * 画出来的路径没有这三个问题：描边粗细是参数，`viewBox` 里的中心就是
 * 视觉中心，路径本身也不依赖任何字体。
 *
 * ## 只画图形，不做按钮
 *
 * 和 `ChevronIcon` 同一个取舍：容器尺寸和底色是宿主的事 —— 结果卡上是深色
 * 卡上的 30px 圆、抽屉里是 36px 浅底圆、买菜页是 28px、chip 里是行内小图标，
 * 四种容器各有各的道理。这里只保证**叉号本身**在四个地方长得一样。
 */
withDefaults(
  defineProps<{
    /** 边长，单位 px */
    size?: number
    /** 描边粗细 */
    weight?: number
  }>(),
  { size: 13, weight: 1.9 },
)
</script>

<template>
  <svg
    class="closeicon"
    viewBox="0 0 16 16"
    :width="size"
    :height="size"
    aria-hidden="true"
  >
    <!--
      两条对角线从 4.4 画到 11.6，而不是 4 到 12：
      16px 的框里留 4.4 的边距，圆头描边末端（半径 0.95）正好落在 3.45 处，
      四周留白均匀 —— 画满到边上的话圆头会被自己的 viewBox 切掉一点。
    -->
    <path
      d="M4.4 4.4 11.6 11.6M11.6 4.4 4.4 11.6"
      fill="none"
      stroke="currentColor"
      :stroke-width="weight"
      stroke-linecap="round"
    />
  </svg>
</template>

<style scoped>
.closeicon {
  display: block;
  flex: none;
}
</style>
