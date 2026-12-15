import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'wheel',
    component: () => import('@/pages/WheelPage.vue'),
    meta: { nav: true, title: '转盘' },
  },
  {
    path: '/ingredients',
    name: 'ingredients',
    component: () => import('@/pages/IngredientsPage.vue'),
    meta: { nav: true, title: '食材选做法' },
  },
  {
    path: '/recipes',
    name: 'recipes',
    component: () => import('@/pages/RecipesPage.vue'),
    meta: { nav: true, title: '菜谱' },
  },
  {
    path: '/recipes/new',
    name: 'recipe-new',
    component: () => import('@/pages/RecipeEditPage.vue'),
    meta: { nav: false, title: '新建菜谱' },
  },
  {
    path: '/recipes/:id/edit',
    name: 'recipe-edit',
    component: () => import('@/pages/RecipeEditPage.vue'),
    meta: { nav: false, title: '编辑菜谱' },
  },
  {
    path: '/recipes/:id',
    name: 'recipe-detail',
    component: () => import('@/pages/RecipeDetailPage.vue'),
    meta: { nav: false, title: '菜谱详情' },
  },
  {
    path: '/logs',
    name: 'logs',
    component: () => import('@/pages/LogsPage.vue'),
    meta: { nav: true, title: '饮食记录' },
  },
  {
    path: '/logs/add',
    name: 'log-add',
    component: () => import('@/pages/LogAddPage.vue'),
    meta: { nav: false, title: '记一笔' },
  },
  {
    path: '/logs/:id/edit',
    name: 'log-edit',
    component: () => import('@/pages/LogAddPage.vue'),
    meta: { nav: false, title: '编辑记录' },
  },
  {
    path: '/my',
    name: 'my',
    component: () => import('@/pages/MyPage.vue'),
    meta: { nav: true, title: '我的' },
  },
  {
    path: '/pool',
    name: 'pool',
    component: () => import('@/pages/PoolPage.vue'),
    meta: { nav: false, title: '候选池管理', fallback: '/my' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/pages/SettingsPage.vue'),
    meta: { nav: false, title: '设置', fallback: '/my' },
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 }
  },
})

router.afterEach((to) => {
  const title = (to.meta.title as string) || '今天吃什么'
  document.title = title === '转盘' ? '今天吃什么' : `${title} · 今天吃什么`
})

export default router
