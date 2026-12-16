import { ref } from 'vue'

const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null)
const installed = ref(false)
const standalone = ref(false)
const isIOS = ref(false)
const isAndroid = ref(false)
let initialized = false

export function initInstall(): void {
  if (initialized || typeof window === 'undefined') return
  initialized = true

  const ua = navigator.userAgent
  isIOS.value =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  // 安卓判定要在 iOS 之后，且排除 iPadOS —— 后者 UA 里带「Macintosh」而不是 Android。
  isAndroid.value = !isIOS.value && /android/i.test(ua)

  const media = window.matchMedia('(display-mode: standalone)')
  standalone.value =
    media.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt.value = event as BeforeInstallPromptEvent
  })

  window.addEventListener('appinstalled', () => {
    installed.value = true
    deferredPrompt.value = null
  })

  media.addEventListener?.('change', (e) => {
    standalone.value = e.matches
  })
}

export function useInstall() {
  initInstall()

  async function install(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    const event = deferredPrompt.value
    if (!event) return 'unavailable'
    /*
     * `prompt()` 是会抛的，必须兜住。
     *
     * 实测：同一个事件上第二次调用 `prompt()` 会抛 `InvalidStateError:
     * already called`。而 `deferredPrompt` 是在 `beforeinstallprompt` 里
     * 存下来的**同一个事件对象**，Chromium 允许重复派发这个事件 ——
     * 用户点了「现在就装」、取消、再点一次，就走到了第二次 prompt()。
     *
     * 不兜的话异常会冒到 `SettingsPage.handleInstall()`，那里只写了
     * `if (result === 'accepted' / 'dismissed' / else)`，异常会直接跳过
     * 全部三个分支，用户点完按钮**什么反应都没有**。
     * 现在统一折成 'unavailable'，页面会提示「请按下面的步骤手动添加」。
     */
    try {
      await event.prompt()
      const choice = await event.userChoice
      deferredPrompt.value = null
      if (choice.outcome === 'accepted') installed.value = true
      return choice.outcome
    } catch {
      // 这个 prompt 已经用不上了，清掉，让下次重新等一个可用事件
      deferredPrompt.value = null
      return 'unavailable'
    }
  }

  return {
    deferredPrompt,
    installed,
    standalone,
    isIOS,
    isAndroid,
    canInstall: deferredPrompt,
    install,
  }
}
