<script setup lang="ts">
import { useRouter } from 'vue-router'

const props = withDefaults(defineProps<{ title: string; fallback?: string }>(), {
  fallback: '/',
})

const router = useRouter()

function goBack(): void {
  const state = window.history.state as { back?: string | null } | null
  if (state?.back) {
    router.back()
  } else {
    router.replace(props.fallback)
  }
}
</script>

<template>
  <header class="topbar">
    <button class="topbar__back" type="button" aria-label="返回" @click="goBack">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      <span>返回</span>
    </button>
    <h1 class="topbar__title">{{ title }}</h1>
    <div class="topbar__right">
      <slot name="right" />
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: grid;
  grid-template-columns: 72px 1fr 72px;
  align-items: center;
  height: 52px;
  margin: 0 -16px 8px;
  padding: 0 8px;
  /* 半透明 + 模糊：滚动时底下的糖霜渐变透上来，不会在顶部切出一条硬边 */
  background: rgba(255, 249, 245, 0.88);
  backdrop-filter: blur(10px) saturate(1.3);
  position: sticky;
  top: 0;
  z-index: 30;
}

.topbar__back {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 1px;
  min-height: 44px;
  padding-left: 4px;
  color: var(--text);
  font-size: 14px;
}

.topbar__title {
  text-align: center;
  font-size: 17px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.topbar__right {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
  min-height: 44px;
}
</style>
