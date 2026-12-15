import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { initDB } from './db'
import { initInstall } from './composables/useInstall'
import './style.css'

async function bootstrap(): Promise<void> {
  initInstall()
  await initDB()
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  app.mount('#app')
}

bootstrap()
