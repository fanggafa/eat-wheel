<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useDishStore, useLogStore } from '@/stores'

const dishStore = useDishStore()
const logStore = useLogStore()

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
  // loadToday 单独要一份：统计格下面的「今天 N 笔」读的是 todayLogs，
  // 而 loadAll 只填 allLogs —— 少调一个，那句话就永远是「今天还没记」。
  await Promise.all([dishStore.load(), logStore.loadAll(), logStore.loadToday()])
})

/* 今天记了几笔：统计格下面那句「今天 2 笔」用的是这个。 */
const todayLogCount = computed(() => logStore.todayLogs.length)

/* 最近收藏的那道菜；一个都没收时说一句怎么办，而不是留一片空白。 */
const latestFavorite = computed(() => {
  const list = dishStore.favorites
  if (!list.length) return '点卡片上的星收藏'
  return list.length === 1 ? list[0].name : `最近：${list[0].name}`
})

/* 候选池里被停用的数量：它解释了「518 道」和「能转的 518 道」为什么会不一样。 */
const disabledCount = computed(() => dishStore.dishes.length - dishStore.enabledDishes.length)
</script>

<template>
  <div class="page">
    <header class="hero">
      <p class="hero__greeting">{{ greeting }}</p>
      <p class="hero__desc">吃这件事，交给运气，也交给你自己。数据只存在这台设备上。</p>
    </header>

    <!--
      三格数字往上数的是「我用这个 App 干了多少事」：记了几笔、收了几个菜谱、
      池子里还有多少道能转。早先它们只是三个静态数字，看完没有任何下一步 ——
      用户的原话是「作用是啥，要么多显示点，要么去掉，能跳转也行」。
      所以每格都变成通往对应页面的入口，并在数字下面补一句当前状态：
      记录格说「今天记了几笔」，收藏格说「最近收了哪道」，候选格说「停用了多少」。
    -->
    <section class="stats">
      <router-link to="/logs" class="stat card">
        <span class="stat__num">{{ logStore.allLogs.length }}</span>
        <span class="stat__label">饮食记录</span>
        <span class="stat__hint">{{ todayLogCount ? `今天 ${todayLogCount} 笔` : '今天还没记' }}</span>
      </router-link>
      <router-link to="/recipes" class="stat card">
        <span class="stat__num">{{ dishStore.favorites.length }}</span>
        <span class="stat__label">收藏菜谱</span>
        <span class="stat__hint">{{ latestFavorite }}</span>
      </router-link>
      <router-link to="/pool" class="stat card">
        <span class="stat__num">{{ dishStore.enabledDishes.length }}</span>
        <span class="stat__label">候选菜品</span>
        <span class="stat__hint">{{ disabledCount ? `停用 ${disabledCount} 道` : '全部启用中' }}</span>
      </router-link>
    </section>

    <!--
      候选池入口只保留「设置」里那一个。
      这里曾经也有一行「候选池管理」，和设置页里那行指向同一个 /pool ——
      用户看到两个入口，还得猜是不是两个东西。既然功能完全一样，就只留一处。
      设置页是「所有开关和配置」的家，候选池是配置，归它。
    -->
    <section class="menu card">
      <router-link to="/settings" class="menu__row">
        <span class="menu__icon">⚙️</span>
        <span class="menu__label">设置</span>
        <span class="menu__hint">安装 · 候选池 · 数据</span>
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
  display: block;
  padding: 14px 8px 12px;
  text-align: center;
  color: inherit;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}

.stat:active {
  transform: scale(0.97);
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

/*
 * 每格第三行：当前状态。
 * 11px 的行高很矮，所以只放结论（「今天 2 笔」「最近：番茄炒蛋」），
 * 长句会挤成两行把三张卡撑得不齐 —— overflow 时省略号收尾。
 */
.stat__hint {
  display: block;
  font-size: 10px;
  color: var(--primary);
  margin-top: 5px;
  padding-top: 5px;
  border-top: 1px dashed rgba(201, 62, 96, 0.16);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
