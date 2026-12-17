import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'

// 非首屏页面按需加载，减小首页 JS 体积
const GuideView = () => import('@/views/GuideView.vue')
const WatchView = () => import('@/views/WatchView.vue')
const DemoView = () => import('@/views/DemoView.vue')
const PrivacyView = () => import('@/views/PrivacyView.vue')

// 使用 hash 模式：静态托管（腾讯云 CloudBase 等）无需配置服务端路由回退，刷新不 404
const routes = [
  { path: '/', name: 'home', component: HomeView },
  { path: '/guide/:id', name: 'guide', component: GuideView, props: true },
  // 子女远程查看：roomCode 标识房间，?flow=xxx 指定办事流程
  { path: '/watch/:roomCode', name: 'watch', component: WatchView },
  // 双端同屏演示（桌面宽屏左右两个 iframe，同一浏览器内联动）
  { path: '/demo', name: 'demo', component: DemoView },
  // 隐私说明与数据清理方式
  { path: '/privacy', name: 'privacy', component: PrivacyView }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 }
  }
})

export default router
