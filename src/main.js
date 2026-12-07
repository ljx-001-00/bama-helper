import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './style.css'

// 长者「大字」模式：沿用上次选择
try {
  if (localStorage.getItem('bama_font_large') === '1') {
    document.documentElement.classList.add('text-large')
  }
} catch {
  /* ignore */
}

createApp(App).use(router).mount('#app')

// PWA：生产环境注册 Service Worker，支持「添加到主屏幕」与离线打开
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}
