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

    <div class="role-switch" role="group" aria-label="选择身份">
      <button
        class="role-btn"
        :class="{ on: role === 'parent' }"
        :aria-pressed="role === 'parent'"
        @click="setRole('parent')"
      >
        🧓 我是爸妈，要办事
      </button>
      <button
        class="role-btn"
        :class="{ on: role === 'child' }"
        :aria-pressed="role === 'child'"
        @click="setRole('child')"
      >
        👨‍👩‍👧 我是子女，看进度
      </button>
    </div>

    <div class="demo-entry">
      <button class="demo-btn" @click="openDemo">🖥️ 双端同屏演示（左边爸妈 · 右边子女）</button>
    </div>

    <div class="notice" v-if="disclaimer">{{ disclaimer }}</div>

    <div class="container home-container">
      <template v-if="role === 'parent'">
        <div class="ask-box">
          <label class="ask-label" for="ask-input">不知道办哪个？打字问问</label>
          <div class="ask-row">
            <input
              id="ask-input"
              v-model="askText"
              class="ask-input"
              placeholder="比如：每年领养老金刷脸"
              aria-label="不知道办哪个？打字问问"
              @keyup.enter="askMatch"
            />
            <button class="ask-btn" @click="askMatch">帮我找</button>
            <button
              v-if="voiceAskSupported"
              class="ask-mic"
              type="button"
              aria-label="语音说出要办的事"
              @click="startVoiceAsk"
            >
              🎤
            </button>
          </div>
          <p class="ask-hint" v-if="askHint">{{ askHint }}</p>
          <div class="ask-matches" v-if="matches.length">
            <button
              v-for="m in matches"
              :key="m.flow.id"
              class="ask-match"
              @click="go(m.flow.id)"
            >
              {{ m.flow.icon }} {{ m.flow.title }} · 去办 →
            </button>
          </div>
          <p class="ask-empty" v-else-if="asked">
            没听明白。可以换个说法，或直接看下面的清单，也可以打 12333 问。
          </p>
        </div>

        <ul class="flow-list">
          <li
            v-for="flow in flows"
            :id="'flow-' + flow.id"
            :key="flow.id"
            class="flow-card"
            :class="{ hit: highlightId === flow.id }"
          >
            <div class="flow-icon">{{ flow.icon }}</div>
            <div class="flow-body">
              <h2 class="flow-title">{{ flow.title }}</h2>
              <p class="flow-sub">{{ flow.subtitle }}</p>
              <span class="verify-badge" v-if="flow.needsVerify">可能需要刷脸</span>
            </div>
            <button class="start-btn" @click="go(flow.id)">开始办理</button>
          </li>
        </ul>
      </template>

      <section class="watch-entry" v-else>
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
          ref="roomField"
          v-model="roomInput"
          class="we-input"
          maxlength="10"
          placeholder="房间号，例如 AB3K9M7Q2X"
          aria-label="房间号"
          @input="cleanRoom"
          @paste="onPaste"
        />
        <p class="we-hint">直接把爸妈发来的整条链接粘贴到上面，会自动填好事项和房间号</p>
        <button class="we-btn" :disabled="roomInput.length !== 10" @click="openWatch">查看进度</button>
        <div class="we-demo">
          <button class="we-demo-btn" @click="openDemoRoom">👀 体验示例房间（示例数据）</button>
          <p class="we-demo-note">
            示例数据，非真实办理记录：预置了社保待遇资格认证的进度；照片按隐私设计 72 小时后会自动清理
          </p>
        </div>
      </section>
    </div>

    <footer class="foot">
      <p>{{ privacyNote }}</p>
    </footer>
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import flowsData from '@/data/flows.json'
import { matchFlows } from '@/intent'

const router = useRouter()
const flows = flowsData.flows
const disclaimer = flowsData.meta.disclaimer
const privacyNote = flowsData.meta.privacyNote

const go = (id) => router.push({ name: 'guide', params: { id } })
const openDemo = () => router.push({ name: 'demo' })
// 演示房间：预置进度 + 示例截图，供评委/访客一键体验子女端
const DEMO_ROOM = 'DEMK7Q2X9R'
const DEMO_FLOW = 'pension-certification'
function openDemoRoom() {
  router.push({ name: 'watch', params: { roomCode: DEMO_ROOM }, query: { flow: DEMO_FLOW } })
}

// ---------- 首页「不知道办哪个？」：本地意图匹配，不需要联网 ----------
const askText = ref('')
const matches = ref([])
const asked = ref(false)
const highlightId = ref('')
const askHint = ref('')
const voiceAskSupported = ref(false)
onMounted(() => {
  if (typeof window !== 'undefined') {
    voiceAskSupported.value = !!(window.SpeechRecognition || window.webkitSpeechRecognition)
  }
})
function askMatch() {
  const text = askText.value.trim()
  askHint.value = ''
  if (!text) {
    matches.value = []
    highlightId.value = ''
    asked.value = false
    return
  }
  asked.value = true
  matches.value = matchFlows(text, flows, 3)
  highlightId.value = matches.value.length ? matches.value[0].flow.id : ''
  if (highlightId.value && typeof document !== 'undefined') {
    nextTick(() => {
      document
        .getElementById(`flow-${highlightId.value}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }
}
function startVoiceAsk() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SR) {
    askHint.value = '这台手机暂时不支持语音，请直接打字'
    return
  }
  try {
    const recog = new SR()
    recog.lang = 'zh-CN'
    recog.interimResults = false
    recog.maxAlternatives = 1
    recog.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript || ''
      if (text) {
        askText.value = text
        askMatch()
      }
    }
    recog.onerror = () => {
      askHint.value = '语音没听清，请直接打字'
    }
    askHint.value = '请说出你要办的事，比如：领养老金刷脸'
    recog.start()
  } catch {
    askHint.value = '语音暂时用不了，请直接打字'
  }
}

// 角色入口：爸妈默认看办事清单，子女只看进度查询，避免往下翻很久
const role = ref('parent')
const roomField = ref(null)
function setRole(next) {
  role.value = next
  if (next === 'child') nextTick(() => roomField.value?.focus())
}

// 子女手动输入房间号查看进度（与房间号字符集保持一致，去掉易混淆的 0/O/1/I）
const pickFlow = ref(flows.length ? flows[0].id : '')
const roomInput = ref('')
const ROOM_LINK_RE = /(?:watch\/|room=)([ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10})/i
const FLOW_LINK_RE = /[?&]flow=([a-z0-9-]+)/i
const GUIDE_LINK_RE = /#\/guide\/([a-z0-9-]+)/i

// 从任意文本里解析出房间号和事项：整条分享链接、拖拽、自动填充等非粘贴路径也能命中。
// 单一入口，onPaste 和 cleanRoom 共用，避免两套正则各改各的。
function parsePastedLink(text) {
  if (!text || (!text.includes('/') && !text.includes('room='))) return null
  const room = text.match(ROOM_LINK_RE)
  const flowId = text.match(FLOW_LINK_RE) || text.match(GUIDE_LINK_RE)
  if (!room && !flowId) return null
  return { room: room ? room[1].toUpperCase() : null, flowId: flowId ? flowId[1] : null }
}
function applyLink(parsed) {
  if (parsed?.room) roomInput.value = parsed.room
  if (parsed?.flowId && flows.some((f) => f.id === parsed.flowId)) pickFlow.value = parsed.flowId
}

// 输入清洗：如果框里出现链接形态，就提取出房间号（兜底 onPaste 没拦住的路径，
// 比如拖拽、自动填充）；否则只保留合法字符并截到 10 位。
function cleanRoom() {
  const parsed = parsePastedLink(roomInput.value)
  if (parsed?.room) {
    applyLink(parsed)
    return
  }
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

// 粘贴整条分享链接时，直接解析并拦住默认插入，避免整条链接先落进输入框
function onPaste(e) {
  const parsed = parsePastedLink(e.clipboardData?.getData('text') || '')
  if (!parsed) return
  e.preventDefault()
  applyLink(parsed)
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
.role-switch {
  display: flex;
  gap: 10px;
  padding: 0 20px 16px;
  max-width: 560px;
  margin: 0 auto;
}
.role-btn {
  flex: 1;
  min-height: 52px;
  padding: 0 12px;
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text-muted);
  background: var(--color-card);
  border: 2px solid var(--color-border);
  border-radius: var(--radius);
}
.role-btn.on {
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border-color: var(--color-primary);
  font-weight: 700;
}
.we-hint {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--color-text-muted);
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
.demo-entry {
  padding: 0 20px 12px;
  max-width: 560px;
  margin: 0 auto;
}
.demo-btn {
  width: 100%;
  min-height: 46px;
  font-size: 15px;
  font-weight: 700;
  color: var(--color-primary-dark);
  background: var(--color-card);
  border: 1px dashed var(--color-primary);
  border-radius: var(--radius);
}
.ask-box {
  margin: 16px 0 4px;
  padding: 16px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}
.ask-label {
  display: block;
  font-size: 18px;
  font-weight: 700;
}
.ask-row {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.ask-input {
  flex: 1;
  min-width: 0;
  min-height: 50px;
  padding: 0 12px;
  font-size: 17px;
  font-family: inherit;
  color: var(--color-text);
  background: #fff;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}
.ask-btn {
  flex-shrink: 0;
  min-height: 50px;
  padding: 0 16px;
  font-size: 17px;
  font-weight: 700;
  color: #fff;
  background: var(--color-primary);
  border-radius: var(--radius);
}
.ask-mic {
  flex-shrink: 0;
  width: 50px;
  min-height: 50px;
  font-size: 20px;
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary);
  border-radius: var(--radius);
}
.ask-hint {
  margin-top: 8px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--color-text-muted);
}
.ask-matches {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}
.ask-match {
  min-height: 46px;
  padding: 8px 12px;
  font-size: 16px;
  font-weight: 700;
  text-align: left;
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary);
  border-radius: var(--radius);
}
.ask-empty {
  margin-top: 10px;
  font-size: 15px;
  line-height: 1.6;
  color: #92400e;
}
.flow-card.hit {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-primary-soft);
}
.we-demo {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed var(--color-border);
}
.we-demo-btn {
  width: 100%;
  min-height: 48px;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary);
  border-radius: var(--radius);
}
.we-demo-note {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--color-text-muted);
}
.foot {
  padding: 0 20px 32px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 14px;
  line-height: 1.6;
}
</style>
