<script setup lang="ts">
/**
 * 空状态：一个图标、一段说明、一个可选的操作。
 *
 * ## 为什么抽出来
 *
 * 六处空状态原本各写一遍同样的骨架：`div.empty` > `div.empty__icon` >
 * 说明文字 > `<a|button class="btn btn--soft btn--sm">`。样式本体在全局
 * `style.css`（`.empty` / `.empty__icon`），所以这不是「样式重复」，
 * 而是**结构重复**：每处都要自己记得加 `card`、自己给按钮加个
 * `style="margin-top: 14px"` —— 实测六处里有三处 14px、一处 12px，
 * 剩下两处干脆没有按钮。这就是没有组件的下场。
 *
 * ## 图标用 slot 而不是 prop
 *
 * 每处用的是不同 emoji（🔍 / 🥲 / 🍽️ / 📖），那是内容不是样式。
 * 做成 `icon` 字符串 prop 也能用，但调用方就少了一次类型检查 ——
 * 拼错一个 emoji 不会报错，只会静默渲染成空。
 */
withDefaults(
  defineProps<{
    /** 是否作为独立卡片浮在页面上（默认否：跟在已有卡片里当内嵌空态） */
    card?: boolean
  }>(),
  { card: false },
)
</script>

<!--
  图标槽是**可选**的：给了才渲染那行 emoji。

  买菜页的空态是一句话（「还没有记下要做的菜」+ 两个行内链接），
  塞一个大 emoji 会把一条紧凑提示撑成半屏 —— 所以那里不传 icon 槽。
  不给默认 emoji 也是同一个理由：默认值会让人忘了「这里其实不该有图标」。
-->
<template>
  <div class="empty" :class="{ card }">
    <div v-if="$slots.icon" class="empty__icon"><slot name="icon" /></div>
    <slot />
    <div v-if="$slots.action" class="empty__action">
      <slot name="action" />
    </div>
  </div>
</template>

<style scoped>
/*
 * 操作按钮和说明文字之间固定 14px。
 *
 * 这个数原本是四处内联 `style="margin-top: 14px"`（转盘页是 12px，
 * 因为它的说明是两段、按钮本身又小一号）。统一到一处之后，
 * 「所有空状态的按钮离文字多远」有了一个答案。
 */
.empty__action {
  margin-top: 14px;
}
</style>
