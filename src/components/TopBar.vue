<script setup lang="ts">
import { useRouter } from 'vue-router'

const props = withDefaults(defineProps<{ title: string; fallback?: string }>(), {
  fallback: '/',
})

const router = useRouter()

function goBack(): void {
  /*
   * 只有在「确实有上一页、而且上一页不是同一个地址」时才 back()。
   *
   * 为什么第二个条件也要判：历史里可能出现两条一模一样的当前页。
   * 最典型的是保存后 `router.replace` 到自己 —— 原本
   * [列表, 详情, 编辑] 被替换成 [列表, 详情, 详情]，此时 back() 从第 3 条
   * 退到第 2 条，**地址一点没变**，页面看着完全没动（history.length 也不变），
   * 用户以为返回按钮坏了，要连点两次才回得到列表。
   *
   * 现在遇到这种「上一条和当前同址」的情况，直接跳到 fallback，
   * 一步到位，而不是让用户对着一个不动的页面再点一次。
   */
  const state = window.history.state as { back?: string | null } | null
  const prev = state?.back ?? null
  const current = window.location.hash.replace(/^#/, '') || '/'

  if (prev && prev !== current) {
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
  /*
   * 顶栏做成一张「浮动圆角卡片」，而不是一条通栏方板。
   *
   * 早先是 margin:0 -16px 铺满整行、没有圆角，于是详情/编辑/新建/候选池/设置
   * 这五个页面顶上都是一块方角横条，压在一堆 16px 圆角卡片上非常突兀。
   * 现在和下面的 card 用同一档圆角、同一档底色，并在滚动时浮在内容之上。
   */
  margin: 0 0 10px;
  padding: 0 6px;
  border-radius: var(--radius);
  border: 1px solid rgba(249, 185, 200, 0.35);
  background: rgba(255, 253, 251, 0.92);
  backdrop-filter: blur(10px) saturate(1.3);
  box-shadow: var(--shadow);
  position: sticky;
  /* 吸顶位置贴住视口顶边（只有页面初始的 8px 内边距，滚动后无缝） */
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
