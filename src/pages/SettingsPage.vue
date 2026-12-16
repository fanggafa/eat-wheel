<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TopBar from '@/components/TopBar.vue'
import { useInstall } from '@/composables/useInstall'
import { useDishStore, useLogStore, useUiStore } from '@/stores'

const dishStore = useDishStore()
const logStore = useLogStore()
const ui = useUiStore()
const { canInstall, installed, standalone, isIOS, isAndroid, install } = useInstall()

const version = __APP_VERSION__

/**
 * 这页现在要自己把数据读起来。
 *
 * 它显示「候选池 N 道」「本地数据 N 道菜 / N 条记录」。早先每次都是从我的页点进来，
 * 而我的页在 onMounted 里已经把两个 store 灌过了，所以这页什么都不用做。
 * 但候选池的唯一入口挪到这里之后，`/#/settings` 会被直接打开（书签、刷新、
 * 从安装引导里返回），那时 store 还是空的，页面上就是「0 道」「0 条」——
 * 数据没丢，但看起来像丢了。load() 自带 loaded 幂等，重复调用不查库。
 */
onMounted(() => {
  void dishStore.load()
  void logStore.loadAll()
})

/** 装上了就不再显示「怎么装」，整块换成一句状态。 */
const alreadyInstalled = computed(() => installed.value || standalone.value)

/**
 * 只有 Safari 之外的浏览器、且拿到了 `beforeinstallprompt`，才给「现在就装」按钮。
 * 其它情况（iOS、Firefox、已装）都不显示 —— 一个点了没反应的按钮比没有按钮更糟，
 * 这些用户看下面的分端步骤就行。
 */
const canInstallNow = computed(
  () => !alreadyInstalled.value && !isIOS.value && !!canInstall.value,
)

async function handleInstall(): Promise<void> {
  if (!canInstallNow.value) return
  const result = await install()
  if (result === 'accepted') ui.showToast('安装成功')
  else if (result === 'dismissed') ui.showToast('已取消安装')
  else ui.showToast('当前浏览器不支持一键安装，请按下面的步骤手动添加')
}

/**
 * 每一档怎么装。
 *
 * 这些提示不是通用废话，每条都对应一个真实会卡住人的点：
 * - iPhone 只能用 Safari。微信、Chrome 里根本没有「添加到主屏幕」，照着找找不到。
 * - 安卓 Chrome 在国内大概率装成「网页快捷方式」，图标是个白底书签，点开还是个浏览器窗口。
 *   用户以为装好了，其实没有离线能力。
 * - 电脑上 Chrome/Edge 有地址栏的安装图标，Safari 只能走菜单栏。
 */
const GUIDES = [
  {
    key: 'ios',
    icon: '📱',
    title: 'iPhone / iPad',
    match: () => isIOS.value,
    steps: [
      '必须用 Safari 打开本页面，微信或 Chrome 里无法添加',
      '点底部分享按钮（方框向上箭头）',
      '下滑找到「添加到主屏幕」',
      '改好名字后点「添加」',
    ],
    warn: null as string | null,
    note: '添加后是全屏应用，可离线刷。',
  },
  {
    key: 'android',
    icon: '🤖',
    title: '安卓手机',
    match: () => isAndroid.value,
    steps: [
      '打开本页面后，点浏览器右下角或顶部的菜单按钮',
      '选「添加到屏幕」或「添加到桌面」',
      '确认后，桌面会出现应用图标',
    ],
    warn: '推荐用手机自带浏览器。Chrome 在国内可能失败（点了安装却毫无反应）。',
    note:
      '若 Chrome 点击安装后弹出「保存网页」或生成 .mht 文件，说明该路径不可用，改用自带浏览器或 Firefox。' +
      'Chrome 里若出现「安装 / 创建快捷方式」二选一，请选「创建快捷方式」。',
  },
  {
    key: 'desktop',
    icon: '💻',
    title: '电脑（Chrome / Edge / Safari）',
    match: () => !isIOS.value && !isAndroid.value,
    steps: [
      'Chrome / Edge：地址栏右侧出现安装图标，或菜单里选「安装应用」',
      'Safari（macOS）：菜单「文件 → 添加到 Dock」',
    ],
    warn: null,
    note: '装好后可像普通应用一样从桌面启动，且支持离线。',
  },
]

/** 整块「怎么装」的手风琴：收起时只留一行标题，展开才铺开三端步骤。 */
const guideOpen = ref(false)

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
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar title="设置" fallback="/my" />

    <section class="group">
      <h2 class="group__title">安装到桌面</h2>
      <!--
        一块卡片装两件事：左边这行是「现在就装」（浏览器支持时才有动作），
        下面那块是「怎么装」（三端步骤）。早先拆成了两张卡，两张上面都写着
        「装成 App，离线也能刷」，看上去像两个功能。
      -->
      <div class="guides card">
        <div class="guides__top">
          <button
            type="button"
            class="guides__head"
            :aria-expanded="guideOpen"
            @click="guideOpen = !guideOpen"
          >
            <span class="guides__icon">📲</span>
            <span class="guides__titles">
              <span class="guides__title">装成 App，离线也能刷</span>
              <span class="guides__sub">
                {{ alreadyInstalled ? '已经装好了，可以离线打开' : 'iPhone / 安卓 / 电脑，各端的安装步骤' }}
              </span>
            </span>
            <svg
            class="guides__arrow"
            :class="{ 'guides__arrow--up': guideOpen }"
            viewBox="0 0 12 12"
            width="12"
            height="12"
            aria-hidden="true"
          >
            <path
              d="M2.5 4.5 6 8l3.5-3.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          </button>
          <button
            v-if="canInstallNow"
            type="button"
            class="guides__cta"
            @click="handleInstall"
          >
            立即安装
          </button>
        </div>

        <div v-if="guideOpen && !alreadyInstalled" class="guides__body">
          <section v-for="g in GUIDES" :key="g.key" class="guide">
            <h3 class="guide__title">
              <span class="guide__icon">{{ g.icon }}</span>
              {{ g.title }}
              <span v-if="g.match()" class="guide__now">当前设备</span>
            </h3>
            <p v-if="g.warn" class="guide__warn">⚠️ {{ g.warn }}</p>
            <ol class="guide__steps">
              <li v-for="(s, i) in g.steps" :key="i">{{ s }}</li>
            </ol>
            <p v-if="g.note" class="guide__note">{{ g.note }}</p>
          </section>
        </div>
      </div>
    </section>

    <section class="group">
      <h2 class="group__title">菜品</h2>
      <div class="card group__body">
        <router-link to="/pool" class="row">
          <span class="row__icon">🗂️</span>
          <span class="row__label">候选池管理</span>
          <span class="row__hint">{{ dishStore.dishes.length }} 道</span>
          <span class="row__arrow">›</span>
        </router-link>
      </div>
      <p class="group__note">候选池里停用的菜不会出现在转盘和菜谱页。</p>
    </section>

    <section class="group">
      <h2 class="group__title">数据</h2>
      <div class="card group__body">
        <div class="row row--static">
          <span class="row__icon">💾</span>
          <span class="row__label">本地数据</span>
          <span class="row__hint">{{ storageHint }}</span>
        </div>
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

/* —— 安装指引 ——
   整块手风琴：收起时只占一行「装成 App，离线也能刷 / 各端步骤」，
   点开才铺开三个平台。

   为什么不做成「三张卡片各自折叠」：那样默认会在屏上堆三行标题，
   而用户十有八九只关心自己手上这一台，剩下两行纯属噪音。
   一整块收起时，安装说明连一个字都不占，设置页该有的样子。 */
.guides {
  margin-top: 0;
  padding: 0;
  overflow: hidden;
}

.guides__top {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-right: 14px;
}

.guides__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
  padding: 14px;
  text-align: left;
}

/* 「现在就装」的小按钮：只在浏览器真的支持一键安装时出现，
   否则右侧什么都不放 —— 一个点了没反应的按钮比没有按钮更糟。 */
.guides__cta {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--primary-dark);
  background: var(--primary-soft);
  border-radius: 999px;
  padding: 7px 12px;
  white-space: nowrap;
}

.guides__cta:active {
  background: #ffd9e3;
}

.guides__icon {
  font-size: 17px;
  line-height: 1;
}

.guides__titles {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.guides__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.guides__sub {
  font-size: 12px;
  color: var(--muted);
}

/* 折线箭头而不是字符 `▾`：字符的粗细/基线随正文字体变，和其他页的箭头对不齐。 */
.guides__arrow {
  flex-shrink: 0;
  display: block;
  color: var(--muted);
  transition: transform 0.18s ease;
}

.guides__arrow--up {
  transform: rotate(180deg);
}

.guides__body {
  padding: 0 14px 8px;
  border-top: 1px solid var(--border);
}

/* 展开后的各端段落：靠一条留白和顶部细线分开，不再各自套卡片 */
.guide {
  padding: 12px 0;
}

.guide + .guide {
  border-top: 1px dashed var(--border);
}

.guide__title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
}

.guide__icon {
  font-size: 14px;
  line-height: 1;
}

.guide__now {
  font-size: 11px;
  font-weight: 600;
  color: var(--primary-dark);
  background: var(--primary-soft);
  border-radius: 999px;
  padding: 2px 8px;
}

/* 硬警告：这些是「照着做会卡住」的点，用暖红底压住，不能只是普通注释 */
.guide__warn {
  font-size: 12px;
  font-weight: 600;
  color: #a3243f;
  background: #ffecef;
  border-radius: 10px;
  padding: 8px 10px;
  margin-top: 9px;
  line-height: 1.65;
}

.guide__steps {
  margin: 9px 0 0;
  padding-left: 20px;
  font-size: 13px;
  color: var(--ink-soft);
  line-height: 1.8;
}

.guide__steps li::marker {
  color: var(--primary);
  font-weight: 700;
}

.guide__note {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.65;
  margin-top: 9px;
}

.group__note {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.6;
  padding: 8px 4px 0;
}
</style>
