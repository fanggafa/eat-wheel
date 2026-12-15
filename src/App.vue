<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useRegisterSW } from 'virtual:pwa-register/vue'
import BottomNav from '@/components/BottomNav.vue'
import InstallPrompt from '@/components/InstallPrompt.vue'
import { useUiStore } from '@/stores'

const route = useRoute()
const ui = useUiStore()

const showNav = computed(() => route.meta.nav === true)
const updateDismissed = ref(false)
const { needRefresh, updateServiceWorker } = useRegisterSW()

watch(
  () => route.fullPath,
  () => {
    window.scrollTo({ top: 0 })
  },
)

function refreshApp(): void {
  updateServiceWorker(true)
}
</script>

<template>
  <div class="app-shell">
    <InstallPrompt v-if="showNav" />

    <router-view v-slot="{ Component }">
      <component :is="Component" :key="route.fullPath" />
    </router-view>

    <BottomNav v-if="showNav" />

    <transition name="toast">
      <div v-if="ui.toast" class="toast" role="status">{{ ui.toast }}</div>
    </transition>

    <div v-if="needRefresh && !updateDismissed" class="update-banner">
      <span>发现新版本</span>
      <div class="update-banner__actions">
        <button type="button" class="btn btn--primary btn--sm" @click="refreshApp">立即刷新</button>
        <button type="button" class="update-banner__later" @click="updateDismissed = true">稍后</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
}

.toast {
  position: fixed;
  left: 50%;
  bottom: calc(var(--nav-height) + var(--safe-bottom) + 78px);
  transform: translateX(-50%);
  background: rgba(44, 38, 34, 0.9);
  color: #fff;
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 13px;
  z-index: 80;
  max-width: 80vw;
  text-align: center;
  pointer-events: none;
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}

.update-banner {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  max-width: 520px;
  margin: 0 auto;
  background: #2c2622;
  color: #fff;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  z-index: 90;
  font-size: 14px;
  border-radius: 0 0 14px 14px;
}

.update-banner__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.update-banner__later {
  color: #d8cfc8;
  font-size: 13px;
  padding: 6px;
}
</style>
