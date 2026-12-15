<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useDishStore, useLogStore, useRecipeStore } from '@/stores'

const dishStore = useDishStore()
const logStore = useLogStore()
const recipeStore = useRecipeStore()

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

    <!--
      早先这里单独放了一张「添加菜品」大卡片，指向 /pool?add=1，
      下面又有一行「候选池管理」指向 /pool —— 两个入口通向同一个页面，
      用户看到的是「两个候选池」，还得猜区别在哪。
      添加菜品本来就是候选池里的操作，所以只留候选池这一行，
      加菜按钮由候选池页自己的「＋ 添加」承担。
    -->
    <section class="menu card">
      <router-link to="/pool" class="menu__row">
        <span class="menu__icon">🗂️</span>
        <span class="menu__label">候选池管理</span>
        <span class="menu__hint">{{ dishStore.dishes.length }} 道</span>
        <span class="menu__arrow">›</span>
      </router-link>
      <router-link to="/settings" class="menu__row">
        <span class="menu__icon">⚙️</span>
        <span class="menu__label">设置</span>
        <span class="menu__hint">安装 · 数据</span>
        <span class="menu__arrow">›</span>
      </router-link>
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
