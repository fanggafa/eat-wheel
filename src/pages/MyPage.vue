<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useDishStore, useLogStore, useRecipeStore, useUiStore } from '@/stores'
import { useInstall } from '@/composables/useInstall'

const dishStore = useDishStore()
const logStore = useLogStore()
const recipeStore = useRecipeStore()
const ui = useUiStore()
const { isIOS, standalone, installed, canInstall, install } = useInstall()

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了，想吃点什么？'
  if (h < 11) return '早上好，今天吃点什么？'
  if (h < 14) return '中午好，今天吃点什么？'
  if (h < 18) return '下午好，今天吃点什么？'
  return '晚上好，今天吃点什么？'
})

const installHint = computed(() => {
  if (installed.value || standalone.value) return '已安装到桌面'
  if (isIOS.value) return '分享 → 添加到主屏幕'
  if (canInstall.value) return '一键安装到桌面'
  return '通过浏览器菜单安装到桌面'
})

async function handleInstall(): Promise<void> {
  if (installed.value || standalone.value) {
    ui.showToast('已经在桌面上了')
    return
  }
  if (isIOS.value) {
    ui.showToast('分享 → 添加到主屏幕')
    return
  }
  const result = await install()
  if (result === 'accepted') {
    ui.showToast('安装成功')
  } else if (result === 'dismissed') {
    ui.showToast('已取消安装')
  } else {
    ui.showToast('当前浏览器暂不支持一键安装，请用浏览器菜单安装')
  }
}

onMounted(async () => {
  await Promise.all([
    dishStore.load(),
    recipeStore.load(),
    logStore.loadAll(),
  ])
})
</script>

<template>
  <div class="page">
    <header class="hero">
      <p class="hero__greeting">{{ greeting }}</p>
      <p class="hero__desc">吃这件事，交给运气，也交给你自己。数据只存在这台设备上。</p>
    </header>

    <section class="stats">
      <div class="stat card">
        <span class="stat__num">{{ logStore.allLogs.length }}</span>
        <span class="stat__label">饮食记录</span>
      </div>
      <div class="stat card">
        <span class="stat__num">{{ recipeStore.recipes.length }}</span>
        <span class="stat__label">收藏菜谱</span>
      </div>
      <div class="stat card">
        <span class="stat__num">{{ dishStore.enabledDishes.length }}</span>
        <span class="stat__label">候选菜品</span>
      </div>
    </section>

    <router-link to="/pool?add=1" class="card add-card">
      <span class="add-card__emoji">➕</span>
      <span class="add-card__main">
        <strong>加一道自己的菜</strong>
        <small>想吃的没在候选池里？自己加一道，马上能转到</small>
      </span>
      <span class="add-card__arrow">›</span>
    </router-link>

    <section class="menu card">
      <router-link to="/pool" class="menu__row">
        <span class="menu__icon">🗂️</span>
        <span class="menu__label">候选池管理</span>
        <span class="menu__hint">{{ dishStore.dishes.length }} 道</span>
        <span class="menu__arrow">›</span>
      </router-link>
      <button type="button" class="menu__row" @click="handleInstall">
        <span class="menu__icon">📲</span>
        <span class="menu__label">安装到桌面</span>
        <span class="menu__hint">{{ installHint }}</span>
        <span class="menu__arrow">›</span>
      </button>
    </section>

    <p class="foot">所有数据只保存在这台设备本地，不上传、不同步、不联网推荐。</p>
  </div>
</template>

<style scoped>
.hero {
  background: linear-gradient(160deg, #ffe3cf 0%, #fff6ee 70%, #fff8f0 100%);
  border-radius: var(--radius);
  padding: 22px 18px;
  margin-bottom: 14px;
}

.hero__greeting {
  font-size: 21px;
  font-weight: 800;
  color: #7a3b12;
}

.hero__desc {
  font-size: 13px;
  color: #a3724f;
  margin-top: 6px;
  line-height: 1.6;
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 14px;
}

.stat {
  padding: 14px 8px;
  text-align: center;
}

.stat__num {
  display: block;
  font-size: 22px;
  font-weight: 800;
  color: var(--primary-dark);
}

.stat__label {
  display: block;
  font-size: 12px;
  color: var(--muted);
  margin-top: 2px;
}

.add-card {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
  transition: transform 0.12s ease;
}

.add-card:active {
  transform: scale(0.985);
}

.add-card__emoji {
  font-size: 26px;
  width: 46px;
  height: 46px;
  border-radius: 14px;
  background: var(--primary-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.add-card__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.add-card__main strong {
  font-size: 15px;
  font-weight: 700;
}

.add-card__main small {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
}

.add-card__arrow,
.menu__arrow {
  color: #c9bdb3;
  font-size: 20px;
  line-height: 1;
}

.menu {
  padding: 4px 16px;
  margin-bottom: 14px;
}

.menu__row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  padding: 8px 0;
  text-align: left;
}

.menu__row + .menu__row {
  border-top: 1px solid var(--border);
}

.menu__icon {
  font-size: 18px;
  width: 26px;
  text-align: center;
}

.menu__label {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
}

.menu__hint {
  font-size: 12px;
  color: var(--muted);
}

.foot {
  text-align: center;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.7;
  padding: 8px 16px 0;
}
</style>
