/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * 构建期由 vite.config.ts 的 define 注入，值来自 package.json 的 version。
 * 声明成 const 而不是 window 上的属性：它会被静态替换成字符串字面量。
 */
declare const __APP_VERSION__: string
