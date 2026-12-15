<script setup lang="ts">
const tabs = [
  { to: '/', label: '转盘', icon: '🎯' },
  { to: '/ingredients', label: '食材', icon: '🥕' },
  { to: '/recipes', label: '菜谱', icon: '📖' },
  { to: '/logs', label: '记录', icon: '📝' },
  { to: '/my', label: '我的', icon: '👤' },
]
</script>

<template>
  <nav class="nav">
    <router-link
      v-for="tab in tabs"
      :key="tab.to"
      :to="tab.to"
      class="nav__item"
      :class="{ 'nav__item--active': $route.path === tab.to }"
    >
      <span class="nav__icon">{{ tab.icon }}</span>
      <span class="nav__label">{{ tab.label }}</span>
    </router-link>
  </nav>
</template>

<style scoped>
.nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  max-width: 520px;
  margin: 0 auto;
  height: calc(var(--nav-height) + var(--safe-bottom));
  padding-bottom: var(--safe-bottom);
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(10px);
  border-top: 1px solid var(--border);
  display: flex;
  z-index: 40;
}

.nav__item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: var(--muted);
  font-size: 11px;
  transition: color 0.15s;
}

.nav__item--active {
  color: var(--primary);
  font-weight: 700;
}

.nav__icon {
  font-size: 19px;
  line-height: 1;
  filter: grayscale(0.35);
  transition: filter 0.15s, transform 0.15s;
}

.nav__item--active .nav__icon {
  filter: none;
  transform: translateY(-1px);
}

.nav__label {
  line-height: 1.2;
}
</style>
