import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { initDB } from './db'
import { initInstall } from './composables/useInstall'
import './style.css'

/**
 * 启动失败时的兜底界面。
 *
 * 为什么需要它：整个应用挂在 IndexedDB 上，而 `initDB()` 是会失败的 ——
 * Safari 无痕模式直接不给 IndexedDB、用户关掉了站点数据、存储配额满、
 * 里程碑版本升级时 upgrade 事务抛错，都会让它 reject。
 *
 * 早先这里是 `await initDB()` 之后无条件 `app.mount()`，一旦 reject，
 * `mount` 永远不执行，用户看到的是**纯白屏**，连「打不开」三个字都没有。
 * 实测（把 indexedDB 换成抛错的 getter）复现：`#app` 内容长度 0、页面文字为空。
 *
 * 所以现在分两层：
 * 1. 数据库起不来 → 仍然把应用挂上去，但首页换成一段人能看懂的话。
 *    不挂载是不行的，「白屏」和「有话说」对用户是两种完全不同的体验。
 * 2. 其它未捕获的启动异常 → 打日志，不吞掉。
 */
function showFatal(message: string, detail: string): void {
  const mount = document.querySelector('#app')
  if (!mount) return
  mount.innerHTML = `
    <div style="max-width:420px;margin:0 auto;padding:64px 24px;text-align:center;
                font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;
                color:#3a2f33;line-height:1.7">
      <div style="font-size:44px;line-height:1.2">🥲</div>
      <h1 style="font-size:18px;margin:18px 0 10px;font-weight:700">${message}</h1>
      <p style="font-size:14px;color:#8a7a7e;margin:0 0 22px">${detail}</p>
      <button type="button" onclick="location.reload()"
              style="border:0;border-radius:999px;padding:11px 26px;font-size:14px;
                     font-weight:600;color:#fff;background:#c93e60;cursor:pointer">
        重试
      </button>
    </div>
  `
}

async function bootstrap(): Promise<void> {
  initInstall()

  let dbReady = true
  try {
    await initDB()
  } catch (error) {
    dbReady = false
    console.error('[启动] 本地数据库初始化失败：', error)
  }

  const app = createApp(App)
  app.use(createPinia())
  app.use(router)

  if (!dbReady) {
    /*
     * 数据库不可用时不要挂载应用：各页面都假定 `initDB` 已完成，
     * 硬挂上去只会得到一堆「加载失败」的局部报错。
     * 给一个明确的说明页，比让用户对着白屏强。
     */
    showFatal(
      '打不开本地数据库',
      '可能是浏览器无痕模式、禁用了站点数据，或存储空间已满。换成普通窗口再试，或在设置里允许本站保存数据。',
    )
    return
  }

  app.mount('#app')
}

bootstrap().catch((error: unknown) => {
  // 兜住最后一道：路由 / 挂载阶段抛错也别让页面停在白屏
  console.error('[启动] 应用挂载失败：', error)
  showFatal('应用没能启动', '刷新一下试试；如果一直这样，清除本站数据后重新打开。')
})
