<template>
  <div class="demo">
    <header class="demo-head">
      <div>
        <h1>双端同屏演示</h1>
        <p class="demo-sub">
          左边是爸妈的操作端，右边是子女查看端，同一间房。左边点「我做完了 / 我卡住了 / 拍给我看看」，右边马上能看到。
        </p>
      </div>
      <div class="demo-actions">
        <button class="demo-new" @click="newRoom">换一组新房间</button>
        <button class="demo-home" @click="goHome">返回首页</button>
      </div>
    </header>

    <p class="demo-note">
      演示模式在同一个浏览器里联动（BroadcastChannel + localStorage），不走云端；正式使用时通过房间号 / 二维码跨设备云端同步（约 2 秒轮询）。
    </p>

    <main class="demo-stage">
      <section class="phone-col">
        <div class="phone-label">🧓 爸妈操作端</div>
        <div class="phone-frame">
          <iframe :src="guideUrl" title="爸妈操作端演示" />
        </div>
      </section>
      <section class="phone-col">
        <div class="phone-label">👨‍👩‍👧 子女查看端</div>
        <div class="phone-frame">
          <iframe :src="watchUrl" title="子女查看端演示" />
        </div>
      </section>
    </main>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { genRoomCode } from '@/sync'

const router = useRouter()
const FLOW = 'pension-certification'
const room = ref(genRoomCode())

function base() {
  if (typeof window === 'undefined') return ''
  return window.location.origin + window.location.pathname
}
// local=1：同一浏览器内联动，两个 iframe 不连云端，也不覆盖本机真实房间绑定
const guideUrl = computed(
  () => `${base()}#/guide/${FLOW}?room=${room.value}&local=1`
)
const watchUrl = computed(
  () => `${base()}#/watch/${room.value}?flow=${FLOW}&local=1`
)

function newRoom() {
  room.value = genRoomCode()
}
function goHome() {
  router.push({ name: 'home' })
}
</script>

<style scoped>
.demo {
  padding: 20px 16px 40px;
}
.demo-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  max-width: 1080px;
  margin: 0 auto;
}
.demo-head h1 {
  font-size: 26px;
  font-weight: 800;
}
.demo-sub {
  margin-top: 6px;
  max-width: 640px;
  font-size: 15px;
  line-height: 1.7;
  color: var(--color-text-muted);
}
.demo-actions {
  display: flex;
  gap: 8px;
}
.demo-new,
.demo-home {
  min-height: 42px;
  padding: 0 14px;
  font-size: 15px;
  font-weight: 700;
  border-radius: var(--radius);
}
.demo-new {
  color: #fff;
  background: var(--color-primary);
}
.demo-home {
  color: var(--color-primary-dark);
  background: var(--color-card);
  border: 1px solid var(--color-border);
}
.demo-note {
  max-width: 1080px;
  margin: 14px auto 0;
  padding: 10px 14px;
  font-size: 14px;
  line-height: 1.7;
  color: #7c4a03;
  background: #fff7e6;
  border: 1px solid #f0b46b;
  border-radius: var(--radius);
}
.demo-stage {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  max-width: 1080px;
  margin: 18px auto 0;
}
.phone-col {
  min-width: 0;
}
.phone-label {
  margin-bottom: 8px;
  text-align: center;
  font-size: 17px;
  font-weight: 700;
}
.phone-frame {
  padding: 8px;
  background: #1f2937;
  border-radius: 32px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.18);
}
.phone-frame iframe {
  display: block;
  width: 100%;
  height: 720px;
  border: 0;
  border-radius: 24px;
  background: #fbfaf6;
}
@media (max-width: 820px) {
  .demo-stage {
    grid-template-columns: 1fr;
  }
  .phone-frame iframe {
    height: 620px;
  }
}
</style>
