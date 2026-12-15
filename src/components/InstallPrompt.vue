<script setup lang="ts">
import { ref } from 'vue'
import { useInstall } from '@/composables/useInstall'

const { canInstall, installed, standalone, isIOS, install } = useInstall()
const closed = ref(localStorage.getItem('what-to-eat-install-closed') === '1')

async function handleInstall(): Promise<void> {
  await install()
}

function close(): void {
  closed.value = true
  localStorage.setItem('what-to-eat-install-closed', '1')
}
</script>

<template>
  <div v-if="!closed && !installed && !standalone" class="install">
    <div class="install__text">
      <strong>把「今天吃什么」装到桌面</strong>
      <span v-if="isIOS" class="small muted">点底部分享按钮 → 添加到主屏幕</span>
      <span v-else-if="canInstall" class="small muted">一键安装，像 App 一样打开</span>
      <span v-else class="small muted">用浏览器菜单里的「安装应用 / 添加到主屏幕」</span>
    </div>
    <div class="install__actions">
      <button
        v-if="canInstall"
        type="button"
        class="btn btn--primary btn--sm"
        @click="handleInstall"
      >
        安装
      </button>
      <button type="button" class="install__close" aria-label="关闭提示" @click="close">✕</button>
    </div>
  </div>
</template>

<style scoped>
.install {
  margin: 10px 12px 0;
  /* 安装条是「欢迎来玩」的语气，用最浅的一层糖果渐变，比纯白卡更有食欲 */
  background: linear-gradient(120deg, #fff2f5 0%, #fff8ee 100%);
  border: 1px solid rgba(249, 185, 200, 0.6);
  border-radius: 16px;
  box-shadow: var(--shadow);
  padding: 12px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  animation: slideUp 0.25s ease;
}

.install__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 14px;
}

.install__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.install__close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.75);
  color: var(--muted);
  font-size: 12px;
}
</style>
