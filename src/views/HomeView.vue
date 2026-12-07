<template>
  <div class="home">
    <header class="hero">
      <h1>爸妈办事指南</h1>
      <p class="subtitle">选一个要办的事，跟着大字步骤一步步做</p>
    </header>

    <div class="font-switch" role="group" aria-label="文字大小">
      <span class="fs-label">文字大小</span>
      <button class="fs-btn" :class="{ on: !largeFont }" :aria-pressed="!largeFont" @click="setFont(false)">标准</button>
      <button class="fs-btn fs-big" :class="{ on: largeFont }" :aria-pressed="largeFont" @click="setFont(true)">大字</button>
    </div>

    <div class="notice" v-if="disclaimer">{{ disclaimer }}</div>

    <div class="container home-container">
      <ul class="flow-list">
        <li v-for="flow in flows" :key="flow.id" class="flow-card">
          <div class="flow-icon">{{ flow.icon }}</div>
          <div class="flow-body">
            <h2 class="flow-title">{{ flow.title }}</h2>
            <p class="flow-sub">{{ flow.subtitle }}</p>
            <span class="verify-badge" v-if="flow.needsVerify">需刷脸认证</span>
          </div>
          <button class="start-btn" @click="go(flow.id)">开始办理</button>
        </li>
      </ul>

      <section class="watch-entry">
        <div class="we-head">
          <span class="we-icon">👨‍👩‍👧</span>
          <div>
            <h2>我是子女，想看看爸妈办到哪了</h2>
            <p>选好事项，输入爸妈告诉你的 10 位房间号</p>
          </div>
        </div>
        <select v-model="pickFlow" class="we-select" aria-label="选择办事事项">
          <option v-for="f in flows" :key="f.id" :value="f.id">{{ f.title }}</option>
        </select>
        <input
          v-model="roomInput"
          class="we-input"
          maxlength="10"
          placeholder="房间号，例如 AB3K9M7Q2X"
          aria-label="房间号"
          @input="cleanRoom"
        />
        <button class="we-btn" :disabled="roomInput.length !== 10" @click="openWatch">查看进度</button>
      </section>
    </div>

    <footer class="foot">
      <p>{{ privacyNote }}</p>
    </footer>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import flowsData from '@/data/flows.json'

const router = useRouter()
const flows = flowsData.flows
const disclaimer = flowsData.meta.disclaimer
const privacyNote = flowsData.meta.privacyNote

const go = (id) => router.push({ name: 'guide', params: { id } })

// 子女手动输入房间号查看进度（与房间号字符集保持一致，去掉易混淆的 0/O/1/I）
const pickFlow = ref(flows.length ? flows[0].id : '')
const roomInput = ref('')
function cleanRoom() {
  roomInput.value = roomInput.value
    .toUpperCase()
    .replace(/[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g, '')
    .slice(0, 10)
}
function openWatch() {
  if (roomInput.value.length !== 10) return
  router.push({
    name: 'watch',
    params: { roomCode: roomInput.value },
    query: { flow: pickFlow.value }
  })
}

// 长者字号切换：标准 / 大字，全局生效并记住选择
const largeFont = ref(
  typeof document !== 'undefined' && document.documentElement.classList.contains('text-large')
)
function setFont(large) {
  largeFont.value = large
  document.documentElement.classList.toggle('text-large', large)
  try {
    localStorage.setItem('bama_font_large', large ? '1' : '0')
  } catch {
    /* ignore */
  }
}
</script>

<style scoped>
.hero {
  padding: 40px 20px 20px;
  text-align: center;
}
.hero h1 {
  font-size: 32px;
  font-weight: 700;
}
.subtitle {
  margin-top: 8px;
  color: var(--color-text-muted);
  font-size: 18px;
}
.font-switch {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 0 20px 16px;
}
.fs-label {
  font-size: 15px;
  color: var(--color-text-muted);
}
.fs-btn {
  min-height: 40px;
  padding: 0 18px;
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text-muted);
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 999px;
}
.fs-btn.fs-big {
  font-size: 18px;
}
.fs-btn.on {
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border-color: var(--color-primary);
  font-weight: 700;
}
.notice {
  background: #FFF7E6;
  color: #92400E;
  font-size: 15px;
  padding: 10px 20px;
  text-align: center;
  line-height: 1.5;
}
.flow-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  padding: 20px 0;
}
/* 桌面端两列展示，手机/平板保持单列 */
@media (min-width: 900px) {
  .home-container {
    max-width: 1040px;
  }
  .flow-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.flow-card {
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 20px;
  box-shadow: var(--shadow);
}
.flow-icon {
  flex-shrink: 0;
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32px;
  background: var(--color-primary-soft);
  border-radius: 16px;
}
.flow-body {
  flex: 1;
  min-width: 0;
}
.flow-title {
  font-size: 22px;
  font-weight: 700;
}
.flow-sub {
  color: var(--color-text-muted);
  font-size: 16px;
  margin-top: 2px;
}
.verify-badge {
  display: inline-block;
  margin-top: 8px;
  padding: 2px 10px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.6;
  color: #92400e;
  background: #fff7e6;
  border: 1px solid #f0b46b;
  border-radius: 999px;
}
.start-btn {
  flex-shrink: 0;
  background: var(--color-primary);
  color: #fff;
  font-size: 18px;
  font-weight: 600;
  padding: 12px 20px;
  border-radius: 999px;
  min-height: 48px;
}
.start-btn:active {
  background: var(--color-primary-dark);
}
.watch-entry {
  margin: 4px 0 36px;
  background: var(--color-card);
  border: 1px dashed var(--color-primary);
  border-radius: var(--radius-lg);
  padding: 18px;
}
.we-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.we-icon {
  font-size: 28px;
  line-height: 1.2;
}
.we-head h2 {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.5;
}
.we-head p {
  font-size: 14px;
  color: var(--color-text-muted);
  margin-top: 2px;
}
.we-select,
.we-input {
  width: 100%;
  min-height: 48px;
  font-size: 17px;
  font-family: inherit;
  color: var(--color-text);
  background: #fff;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 0 12px;
  margin-top: 12px;
}
.we-input {
  letter-spacing: 2px;
}
.we-btn {
  width: 100%;
  min-height: 50px;
  margin-top: 12px;
  font-size: 18px;
  font-weight: 700;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: #fff;
}
.we-btn:disabled {
  opacity: 0.45;
}
.foot {
  padding: 0 20px 32px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 14px;
  line-height: 1.6;
}
</style>
