<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useDishStore, useLogStore, useRecipeStore, useUiStore } from '@/stores'
import { useInstall } from '@/composables/useInstall'

const dishStore = useDishStore()
const logStore = useLogStore()
const recipeStore = useRecipeStore()
const ui = useUiStore()
const { isIOS, standalone, installed, canInstall, install } = useInstall()

// 构建期常量，见 vite.config.ts 的 define 与 src/env.d.ts 的声明。
const version = __APP_VERSION__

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

    <!--
      版本号只在这里出现一次，用小字灰字放在页脚。
      不放在显眼位置：这是生活工具，用户不需要「查版本」；
      但装到手机上之后要能回答「我装的哪一版」，所以必须有。
      值由 vite.config.ts 的 define 从 package.json 注入，源码不硬编码。
    -->
    <p class="version">v{{ version }}</p>
  </div>
</template>

<style scoped>
.hero {
  /* 三色马卡龙斜切：树莓 → 蜜桃 → 奶油。
     这里承担「打开就馋一下」的第一印象，所以是整页色彩最重的一块。 */
  background: linear-gradient(130deg, #f9b9c8 0%, #ffd3b6 48%, #fff3e6 100%);
  border-radius: 20px;
  padding: 24px 18px;
  margin-bottom: 14px;
  box-shadow: 0 10px 26px rgba(201, 62, 96, 0.16);
}

.hero__greeting {
  font-size: 21px;
  font-weight: 800;
  color: var(--candy-berry-ink);
}

.hero__desc {
  font-size: 13px;
  color: #6d4a3a;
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

/* 三张统计卡各取一种糖果色，一眼分得开，又不会像三张彩色海报 */
.stat:nth-child(1) {
  background: linear-gradient(150deg, #fff5f7 0%, #ffffff 70%);
}

.stat:nth-child(2) {
  background: linear-gradient(150deg, #fff8ee 0%, #ffffff 70%);
}

.stat:nth-child(3) {
  background: linear-gradient(150deg, #f2fbf6 0%, #ffffff 70%);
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
  border: 1.5px dashed rgba(201, 62, 96, 0.32);
  background: linear-gradient(120deg, #fff6f8 0%, #fffdf8 100%);
}

.add-card:active {
  transform: scale(0.985);
}

.add-card__emoji {
  font-size: 26px;
  width: 46px;
  height: 46px;
  border-radius: 14px;
  background: linear-gradient(135deg, var(--candy-berry) 0%, var(--candy-lemon) 100%);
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
  color: #d9c3c9;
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

.version {
  text-align: center;
  font-size: 11px;
  color: var(--muted);
  opacity: 0.72;
  padding: 6px 0 2px;
  letter-spacing: 0.4px;
}
</style>
