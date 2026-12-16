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
    await event.prompt()
    const choice = await event.userChoice
    deferredPrompt.value = null
    if (choice.outcome === 'accepted') installed.value = true
    return choice.outcome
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
