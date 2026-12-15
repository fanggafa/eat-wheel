<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TopBar from '@/components/TopBar.vue'
import { useInstall } from '@/composables/useInstall'
import { useDishStore, useLogStore, useUiStore } from '@/stores'

const dishStore = useDishStore()
const logStore = useLogStore()
const ui = useUiStore()
const { canInstall, installed, standalone, isIOS, install } = useInstall()

const version = __APP_VERSION__

const installState = computed(() => {
  if (installed.value || standalone.value) return '已安装'
  if (isIOS.value) return '分享 → 添加到主屏幕'
  if (canInstall.value) return '可一键安装'
  return '用浏览器菜单安装'
})

const canInstallNow = computed(() => !installed.value && !standalone.value && !isIOS.value)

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
  if (result === 'accepted') ui.showToast('安装成功')
  else if (result === 'dismissed') ui.showToast('已取消安装')
  else ui.showToast('当前浏览器不支持一键安装，请用菜单安装')
}

const storageHint = computed(
  () =>
    `${dishStore.dishes.length} 道菜（其中 ${dishStore.favorites.length} 道已收藏） · ${logStore.allLogs.length} 条记录`,
)

/**
 * 清空记录。
 *
 * 二次确认走自绘弹层而不是 window.confirm：PWA 以 standalone 模式启动时
 * 系统会静默拦掉 confirm 并返回 false，点了看起来没反应。
 */
const confirmingClear = ref(false)

function askClearAll(): void {
  confirmingClear.value = true
}

async function confirmClearAll(): Promise<void> {
  confirmingClear.value = false
  try {
    await logStore.clearAll()
    ui.showToast('已清空记录')
  } catch {
    ui.showToast('清空失败，请重试')
  }
}

function exportData(): void {
  // 只导出到本地剪贴板/文件，不上传。这是「数据属于你自己」的具体兑现。
  const payload = {
    exportedAt: new Date().toISOString(),
    version,
    dishes: dishStore.dishes,
    logs: logStore.allLogs,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `what-to-eat-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  ui.showToast('已导出到本地')
}
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar title="设置" fallback="/my" />

    <section class="group">
      <h2 class="group__title">应用</h2>
      <div class="card group__body">
        <button
          type="button"
          class="row"
          :disabled="!canInstallNow"
          @click="handleInstall"
        >
          <span class="row__icon">📲</span>
          <span class="row__label">安装到桌面</span>
          <span class="row__hint">{{ installState }}</span>
          <span class="row__arrow">›</span>
        </button>
        <router-link to="/pool" class="row">
          <span class="row__icon">🗂️</span>
          <span class="row__label">候选池管理</span>
          <span class="row__hint">{{ dishStore.dishes.length }} 道</span>
          <span class="row__arrow">›</span>
        </router-link>
      </div>
    </section>

    <section class="group">
      <h2 class="group__title">数据</h2>
      <div class="card group__body">
        <div class="row row--static">
          <span class="row__icon">💾</span>
          <span class="row__label">本地数据</span>
          <span class="row__hint">{{ storageHint }}</span>
        </div>
        <button type="button" class="row" @click="exportData">
          <span class="row__icon">📤</span>
          <span class="row__label">导出数据</span>
          <span class="row__hint">JSON</span>
          <span class="row__arrow">›</span>
        </button>
        <button type="button" class="row row--danger" @click="askClearAll">
          <span class="row__icon">🧹</span>
          <span class="row__label">清空饮食记录</span>
          <span class="row__arrow">›</span>
        </button>
      </div>
      <p class="group__note">数据只存在这台设备上，不上传、不同步、不联网。</p>
    </section>

    <section class="group">
      <h2 class="group__title">关于</h2>
      <div class="card group__body">
        <div class="row row--static">
          <span class="row__icon">🎯</span>
          <span class="row__label">今天吃什么</span>
          <span class="row__hint">v{{ version }}</span>
        </div>
      </div>
      <p class="group__note">转一下，交给运气决定。</p>
    </section>

    <ConfirmDialog
      :open="confirmingClear"
      title="清空所有记录？"
      message="菜谱和候选池里的菜不会动，只清掉饮食记录，不可恢复。"
      confirm-text="清空"
      danger
      @confirm="confirmClearAll"
      @cancel="confirmingClear = false"
    />
  </div>
</template>

<style scoped>
.group {
  margin-bottom: 18px;
}

.group__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
  padding: 0 4px 8px;
}

.group__body {
  padding: 4px 16px;
}

.row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  padding: 8px 0;
  text-align: left;
}

.row + .row {
  border-top: 1px solid var(--border);
}

.row:disabled {
  cursor: default;
}

.row--static {
  cursor: default;
}

.row__icon {
  font-size: 18px;
  width: 26px;
  text-align: center;
}

.row__label {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
}

.row__hint {
  font-size: 12px;
  color: var(--muted);
  max-width: 52%;
  text-align: right;
}

.row__arrow {
  color: #d9c3c9;
  font-size: 20px;
  line-height: 1;
}

.row--danger .row__label {
  color: var(--danger);
}

.group__note {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.6;
  padding: 8px 4px 0;
}
</style>
