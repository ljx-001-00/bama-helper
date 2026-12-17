<template>
  <div class="watch" v-if="flow">
    <div class="topbar">
      <button class="back" @click="goHome">← 返回</button>
      <span class="title">子女远程查看</span>
      <span class="mode-badge" :class="mode">{{ modeText }}</span>
    </div>

    <div class="hero">
      <h1>{{ flow.title }}</h1>
      <p class="live" :class="{ on: mode === 'cloud' }">
        <span class="dot"></span>{{ liveText }}
      </p>
    </div>

    <div class="container">
      <div class="help-card" v-if="helpAt" role="alert">
        <div class="help-head">🙋 爸妈说卡住了</div>
        <p class="help-line" v-if="currentStep">
          停在第 {{ currentStepIndex + 1 }} 步：{{ currentStep.title }}
        </p>
        <p class="help-line" v-else>爸妈在操作端点了「我卡住了」，快打个电话问问</p>
        <button class="help-ack" @click="ackHelp">知道了，我马上打电话</button>
      </div>

      <div class="done-all" v-if="allDone" role="status">✅ 爸妈已经把 {{ flow.steps.length }} 步全部办完了</div>

      <div class="empty-card" v-if="emptyReady && !hasData" role="status">
        <p class="empty-title">还没收到爸妈的进度</p>
        <p class="empty-text">
          可能是爸妈还没开始，或者房间号不对。请核对房间号
          <strong>{{ roomCode }}</strong>，再让爸妈重新点一次「邀请子女同步查看」。
        </p>
      </div>

      <div class="summary">已完成 {{ doneCount }} / {{ flow.steps.length }} 步</div>
      <div
        class="progress-bar"
        role="progressbar"
        :aria-valuenow="doneCount"
        aria-valuemin="0"
        :aria-valuemax="flow.steps.length"
        :aria-label="`已完成 ${doneCount} 步，共 ${flow.steps.length} 步`"
      >
        <div class="progress-fill" :style="{ width: progressPct + '%' }"></div>
      </div>

      <ul class="step-list">
        <li v-for="(s, i) in flow.steps" :key="s.id" class="step-row" :class="{ done: isDone(s.id) }">
          <div class="idx">{{ i + 1 }}</div>
          <div class="body">
            <div class="name">{{ s.title }}</div>
            <div class="sub" v-if="isDone(s.id)">已完成 ✓</div>
          </div>
          <div class="check">✓</div>
        </li>
      </ul>

      <div class="now-card" v-if="currentStep && !allDone">
        <div class="now-label">爸妈现在停在第 {{ currentStepIndex + 1 }} 步</div>
        <div class="now-title">{{ currentStep.title }}</div>
        <p class="now-detail">{{ currentStep.detail }}</p>
        <div class="now-script">
          <div class="now-script-head">📞 打电话时你可以照着念</div>
          <p class="now-script-text">{{ currentStep.script }}</p>
        </div>
      </div>

      <div class="photo-card" v-if="photo">
        <div class="photo-head">
          <span class="photo-title">📷 爸妈发来的照片</span>
          <span class="photo-step" v-if="photoStepIndex >= 0">第 {{ photoStepIndex + 1 }} 步</span>
        </div>
        <img
          ref="photoImg"
          :src="photo"
          class="photo-img"
          alt="爸妈发来的核对照片"
          role="button"
          tabindex="0"
          aria-label="放大查看照片"
          @click="zoom = true"
          @keydown.enter.prevent="zoom = true"
          @keydown.space.prevent="zoom = true"
        />
        <p class="photo-hint">帮 TA 看一眼：文字清楚吗？有没有反光或拍歪？（点图片可放大）</p>
        <button class="ai-btn" :disabled="aiLoading" @click="askAi">
          {{ aiLoading ? '🤖 正在识别…' : '🤖 让 AI 帮我看看' }}
        </button>
        <p class="ai-result" v-if="aiText">{{ aiText }}</p>
        <p class="ai-forward" v-if="aiText">已填到下面「给爸妈发一句提示」，可以改一改再发给爸妈</p>
        <p class="ai-result muted" v-else-if="aiTried && !aiLoading">
          AI 暂时没连上<template v-if="aiError">（{{ aiError }}）</template>，上面的提示也可以照着看，或者直接点「重拍一张」
        </p>
        <p class="ai-privacy">
          点上面这个按钮，这张照片会发给智谱 AI 做识别，只用于这次的看图提示
        </p>
        <div class="photo-actions" v-if="photoStatus === 'waiting'">
          <button class="approve" @click="act('approved')">👍 看得清</button>
          <button class="retake" @click="act('retake')">🙏 重拍一张</button>
        </div>
        <div class="quick-replies" v-if="photoStatus === 'waiting'">
          <span class="qr-label">顺便说一句：</span>
          <button v-for="q in quickReplies" :key="q.text" @click="act('retake', q.text)">
            {{ q.icon }} {{ q.text }}
          </button>
        </div>
        <p class="photo-done" v-else-if="photoStatus === 'approved'">✅ 你已确认可以</p>
        <p class="photo-done retake" v-else-if="photoStatus === 'retake'">
          已请他重拍<span v-if="photoReply"> · 你说了「{{ photoReply }}」</span>
        </p>
      </div>

      <div class="guidance-card" v-if="!allDone">
        <div class="guidance-head">📣 给爸妈发一句提示</div>
        <p class="guidance-desc">
          发出去后，爸妈的操作端会弹出大字卡片并自动朗读。可以先用上面的 AI 看图，也可以自己写一句。
        </p>
        <textarea
          v-model="guidanceDraft"
          class="guidance-input"
          rows="2"
          maxlength="120"
          placeholder="比如：点右上角绿色按钮"
          aria-label="给爸妈发一句提示"
        ></textarea>
        <button class="guidance-send" :disabled="!guidanceDraft.trim()" @click="sendGuidance">
          📣 发给爸妈屏幕并朗读
        </button>
        <p class="guidance-status" v-if="guidanceAt">
          已发到爸妈屏幕：{{ guidanceText }}
        </p>
      </div>

      <div
        ref="zoomMask"
        class="zoom-mask"
        v-if="zoom"
        role="dialog"
        aria-modal="true"
        aria-label="放大的照片"
        tabindex="-1"
        @click="zoom = false"
      >
        <img :src="photo" alt="放大的照片" />
      </div>

      <div class="tip">
        爸妈在「操作端」每勾完一步，这里会立刻变绿。<br />
        想自己上手操作？<button class="open-guide" @click="openGuide">打开操作端 →</button>
      </div>
    </div>
  </div>

  <div class="watch not-found" v-else>
    <p>链接不完整，没找到对应的办事流程。</p>
    <button class="back-btn" @click="goHome">返回首页</button>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import flowsData from '@/data/flows.json'
import { createSync, aiInspect } from '@/sync'

const route = useRoute()
const router = useRouter()
// 路由参数用 computed：同一组件被复用（换房间/换流程）时界面要跟着切
const roomCode = computed(() => String(route.params.roomCode || ''))
const flowId = computed(() => String(route.query.flow || ''))
const flow = computed(() => flowsData.flows.find((f) => f.id === flowId.value) || null)

const doneIds = ref([])
const photo = ref(null)
const photoStatus = ref(null)
const photoReply = ref(null)
const photoStepId = ref(null)
const guidanceText = ref(null)
const guidanceAt = ref(null)
const guidanceDraft = ref('')
const helpAt = ref(null)
const currentStepId = ref(null)
const zoom = ref(false)
const zoomMask = ref(null)
const photoImg = ref(null)
const mode = ref('local')
// 首次同步需要一点时间，先别急着提示「没收到」，避免云端口径切换时闪一下
const emptyReady = ref(false)
let emptyTimer = null
let sync = null
let unsub = null
let stopModeWatch = null

function disconnectSync() {
  if (unsub) unsub()
  if (stopModeWatch) stopModeWatch()
  if (sync) sync.destroy()
  unsub = null
  stopModeWatch = null
  sync = null
}
function connectSync() {
  if (!flow.value) return
  sync = createSync({
    flowId: flowId.value,
    roomCode: roomCode.value,
    // 双端同屏演示页用 local=1：同一浏览器内联动，不往云端写测试数据
    autoConnect: route.query.local === '1' ? false : true
  })
  mode.value = sync.mode.value
  // WatchView 以房间真值为准（直接替换显示）
  unsub = sync.subscribe((room) => {
    doneIds.value = Array.isArray(room.doneIds) ? room.doneIds : []
    photo.value = room.photo || null
    photoStatus.value = room.photoStatus || null
    photoReply.value = room.photoReply || null
    photoStepId.value = room.photoStepId || null
    guidanceText.value = room.guidanceText || null
    guidanceAt.value = room.guidanceAt || null
    helpAt.value = room.helpAt || null
    currentStepId.value = room.currentStepId || null
  })
  stopModeWatch = watch(sync.mode, (v) => {
    mode.value = v
  })
}

onMounted(() => {
  connectSync()
  emptyTimer = setTimeout(() => {
    emptyReady.value = true
  }, 2000)
  window.addEventListener('keydown', onKeydown)
})

// 从 /watch/AAA 直接跳到 /watch/BBB 时组件不会卸载，需要手动切到新房间
watch([roomCode, flowId], () => {
  disconnectSync()
  doneIds.value = []
  photo.value = null
  photoStatus.value = null
  photoReply.value = null
  photoStepId.value = null
  guidanceText.value = null
  guidanceAt.value = null
  guidanceDraft.value = ''
  helpAt.value = null
  currentStepId.value = null
  aiText.value = ''
  aiError.value = ''
  aiTried.value = false
  // 新房间拉取完成前不显示「还没收到进度」，否则会先闪一下黄框
  emptyReady.value = false
  if (emptyTimer) clearTimeout(emptyTimer)
  emptyTimer = setTimeout(() => {
    emptyReady.value = true
  }, 2000)
  connectSync()
})

function onKeydown(e) {
  if (e.key === 'Escape' && zoom.value) zoom.value = false
}

// 放大照片时焦点进入遮罩，关闭后回到图片，方便键盘操作
watch(zoom, (v) => {
  nextTick(() => {
    if (v) zoomMask.value?.focus()
    else photoImg.value?.focus()
  })
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  if (emptyTimer) clearTimeout(emptyTimer)
  disconnectSync()
})

const isDone = (id) => doneIds.value.includes(id)
// 过滤掉旧版本遗留的步骤 ID，避免进度虚高
const validStepIds = computed(() => new Set((flow.value?.steps || []).map((s) => s.id)))
const doneCount = computed(
  () => new Set(doneIds.value.filter((id) => validStepIds.value.has(id))).size
)
const hasData = computed(
  () => doneCount.value > 0 || !!photo.value || !!currentStepId.value || !!helpAt.value
)
const allDone = computed(() => !!flow.value && doneCount.value >= flow.value.steps.length)
const currentStepIndex = computed(() => {
  if (!flow.value || !currentStepId.value) return -1
  return flow.value.steps.findIndex((s) => s.id === currentStepId.value)
})
const currentStep = computed(() =>
  currentStepIndex.value >= 0 ? flow.value.steps[currentStepIndex.value] : null
)
const photoStepIndex = computed(() => {
  if (!flow.value || !photoStepId.value) return -1
  return flow.value.steps.findIndex((s) => s.id === photoStepId.value)
})
// 照片属于拍摄它的那一步：AI 提示要按这一步解释，不能跟着爸妈当前翻到的步骤走
const photoStep = computed(() =>
  photoStepIndex.value >= 0 ? flow.value.steps[photoStepIndex.value] : null
)
// 快捷回复比只说「重拍」更有用：告诉爸妈具体怎么改
const quickReplies = [
  { icon: '🔍', text: '字太小，手机拿远一点' },
  { icon: '💡', text: '有反光，换个亮的地方' },
  { icon: '✋', text: '手别抖，等对焦清楚再拍' }
]
function act(status, reply = null) {
  sync?.setPhotoStatus(status, reply)
}

// 「让 AI 看看」：把照片和当前步骤发给云函数，失败时退回人工判断
const aiLoading = ref(false)
const aiTried = ref(false)
const aiText = ref('')
const aiError = ref('')
async function askAi() {
  if (!photo.value || aiLoading.value) return
  aiLoading.value = true
  aiTried.value = true
  aiText.value = ''
  aiError.value = ''
  const stepForAi = photoStep.value || currentStep.value
  const r = await aiInspect({
    image: photo.value,
    flowTitle: flow.value ? flow.value.title : '',
    stepTitle: stepForAi ? stepForAi.title : '',
    stepDetail: stepForAi ? stepForAi.detail : ''
  })
  if (r.ok) {
    aiText.value = r.text
  } else {
    aiError.value = r.message
  }
  aiLoading.value = false
}
function ackHelp() {
  sync?.clearHelp()
}

// 子女给爸妈的一句话提示：AI 建议自动填进输入框，也可以自己改
function sendGuidance() {
  const text = guidanceDraft.value.trim()
  if (!text) return
  sync?.setGuidance(text)
}
watch(aiText, (v) => {
  if (v) guidanceDraft.value = v
})
const progressPct = computed(() =>
  flow.value ? Math.round((doneCount.value / flow.value.steps.length) * 100) : 0
)
const modeText = computed(() => (mode.value === 'cloud' ? '🌐 云端同步' : '💻 本地演示'))
const liveText = computed(() => {
  if (route.query.local === '1') return '同屏联动中'
  return mode.value === 'cloud' ? '约 2 秒同步一次' : '同设备演示中'
})

function goHome() {
  router.push({ name: 'home' })
}
function openGuide() {
  // 跳到操作端并带上同一个房间号，两端共享进度
  router.push({ name: 'guide', params: { id: flowId.value }, query: { room: roomCode.value } })
}
</script>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 20px;
  background: var(--color-card);
  border-bottom: 1px solid var(--color-border);
  position: sticky;
  top: 0;
  z-index: 10;
}
.back {
  font-size: 18px;
  color: var(--color-primary);
  font-weight: 600;
  flex-shrink: 0;
}
.title {
  font-size: 20px;
  font-weight: 700;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mode-badge {
  flex-shrink: 0;
  font-size: 13px;
  padding: 4px 10px;
  border-radius: 999px;
  font-weight: 600;
}
.mode-badge.local {
  background: #fff4e0;
  color: #92400e;
}
.mode-badge.cloud {
  background: var(--color-primary-soft);
  color: var(--color-primary-dark);
}
.hero {
  padding: 28px 20px 12px;
  text-align: center;
}
.hero h1 {
  font-size: 28px;
  font-weight: 700;
}
.live {
  margin-top: 10px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  color: var(--color-text-muted);
}
.live .dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #c0c0c0;
}
.live.on .dot {
  background: var(--color-primary);
  box-shadow: 0 0 0 0 rgba(16, 135, 101, 0.6);
  animation: pulse 1.6s infinite;
}
@keyframes pulse {
  0% { box-shadow: 0 0 0 0 rgba(16, 135, 101, 0.5); }
  70% { box-shadow: 0 0 0 10px rgba(16, 135, 101, 0); }
  100% { box-shadow: 0 0 0 0 rgba(16, 135, 101, 0); }
}
.help-card {
  margin-top: 18px;
  padding: 16px 18px;
  background: #fef2f2;
  border: 2px solid #ef4444;
  border-radius: var(--radius-lg);
}
.help-head {
  font-size: 20px;
  font-weight: 800;
  color: #b91c1c;
}
.help-line {
  margin-top: 8px;
  font-size: 16px;
  line-height: 1.6;
  color: #7f1d1d;
}
.help-ack {
  width: 100%;
  min-height: 54px;
  margin-top: 14px;
  font-size: 18px;
  font-weight: 700;
  color: #fff;
  background: #dc2626;
  border-radius: var(--radius);
}
.done-all {
  margin-top: 18px;
  padding: 14px 16px;
  background: var(--color-primary-soft);
  border: 2px solid var(--color-primary);
  border-radius: var(--radius);
  font-size: 17px;
  font-weight: 700;
  color: var(--color-primary-dark);
  text-align: center;
}
.empty-card {
  margin-top: 18px;
  padding: 16px 18px;
  background: #fff7e6;
  border: 1px solid #f0b46b;
  border-radius: var(--radius-lg);
}
.empty-title {
  font-size: 18px;
  font-weight: 700;
  color: #92400e;
}
.empty-text {
  margin-top: 6px;
  font-size: 15px;
  line-height: 1.7;
  color: #7c4a03;
  overflow-wrap: anywhere;
}
.now-card {
  margin: 20px 0 8px;
  padding: 16px;
  background: #f2f8ff;
  border: 1px solid #bcd9f5;
  border-radius: var(--radius-lg);
}
.now-label {
  font-size: 13px;
  font-weight: 700;
  color: #1d4ed8;
}
.now-title {
  margin-top: 6px;
  font-size: 20px;
  font-weight: 700;
}
.now-detail {
  margin-top: 6px;
  font-size: 15px;
  line-height: 1.7;
  color: var(--color-text-muted);
}
.now-script {
  margin-top: 12px;
  padding: 12px 14px;
  background: #fff;
  border-radius: var(--radius);
}
.now-script-head {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-primary-dark);
}
.now-script-text {
  margin-top: 6px;
  font-size: 15px;
  line-height: 1.8;
}
.summary {
  margin-top: 18px;
  font-size: 18px;
  font-weight: 600;
}
.progress-bar {
  height: 10px;
  background: var(--color-border);
  border-radius: 999px;
  overflow: hidden;
  margin: 10px 0 20px;
}
.progress-fill {
  height: 100%;
  background: var(--color-primary);
  border-radius: 999px;
  transition: width 0.4s;
}
.step-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}
.step-row {
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 16px 18px;
  transition: all 0.3s;
}
.step-row.done {
  background: var(--color-primary-soft);
  border-color: var(--color-primary);
}
.idx {
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  line-height: 36px;
  text-align: center;
  background: var(--color-border);
  color: var(--color-text-muted);
  font-size: 18px;
  font-weight: 700;
  border-radius: 50%;
}
.step-row.done .idx {
  background: var(--color-primary);
  color: #fff;
}
.body {
  flex: 1;
  min-width: 0;
}
.name {
  font-size: 19px;
  font-weight: 600;
  line-height: 1.4;
}
.sub {
  font-size: 14px;
  color: var(--color-primary-dark);
  margin-top: 2px;
}
.check {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  line-height: 30px;
  text-align: center;
  border-radius: 50%;
  border: 2px solid var(--color-border);
  color: transparent;
  font-size: 18px;
  font-weight: 700;
}
.step-row.done .check {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: #fff;
}
.photo-card {
  margin: 20px 0 8px;
  background: var(--color-card);
  border: 2px solid var(--color-primary);
  border-radius: var(--radius-lg);
  padding: 16px;
}
.photo-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.photo-title {
  font-size: 17px;
  font-weight: 700;
  color: var(--color-primary-dark);
}
.photo-step {
  font-size: 13px;
  color: var(--color-text-muted);
}
.photo-img {
  width: 100%;
  border-radius: var(--radius);
  cursor: zoom-in;
}
.photo-hint {
  margin-top: 10px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-text-muted);
}
.ai-btn {
  width: 100%;
  min-height: 48px;
  margin-top: 12px;
  font-size: 17px;
  font-weight: 700;
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border: 2px dashed var(--color-primary);
  border-radius: var(--radius);
}
.ai-btn:disabled {
  opacity: 0.7;
}
.ai-result {
  margin-top: 10px;
  padding: 12px;
  font-size: 16px;
  line-height: 1.7;
  color: var(--color-text);
  background: var(--color-card);
  border-left: 4px solid var(--color-primary);
  border-radius: 8px;
}
.ai-result.muted {
  color: var(--color-text-muted);
  border-left-color: var(--color-border);
}
.ai-forward {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--color-primary-dark);
  font-weight: 600;
}
.guidance-card {
  margin: 20px 0 8px;
  padding: 16px;
  background: #fff8e6;
  border: 2px solid #f0b46b;
  border-radius: var(--radius-lg);
}
.guidance-head {
  font-size: 18px;
  font-weight: 800;
  color: #92400e;
}
.guidance-desc {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.7;
  color: #7c4a03;
}
.guidance-input {
  width: 100%;
  margin-top: 10px;
  padding: 10px 12px;
  font-size: 16px;
  font-family: inherit;
  line-height: 1.6;
  color: var(--color-text);
  background: #fff;
  border: 1px solid #f0b46b;
  border-radius: var(--radius);
  resize: vertical;
}
.guidance-send {
  width: 100%;
  min-height: 52px;
  margin-top: 10px;
  font-size: 17px;
  font-weight: 700;
  color: #fff;
  background: #b45309;
  border-radius: var(--radius);
}
.guidance-send:disabled {
  opacity: 0.45;
}
.guidance-status {
  margin-top: 10px;
  font-size: 14px;
  line-height: 1.6;
  color: #92400e;
  overflow-wrap: anywhere;
}
.ai-privacy {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-muted);
}
.photo-actions {
  display: flex;
  gap: 12px;
  margin-top: 14px;
}
.photo-actions button {
  flex: 1;
  min-height: 54px;
  font-size: 18px;
  font-weight: 700;
  border-radius: var(--radius);
}
.photo-actions .approve {
  background: var(--color-primary);
  color: #fff;
}
.photo-actions .retake {
  background: #fff;
  border: 2px solid var(--color-primary);
  color: var(--color-primary);
}
.photo-done {
  margin-top: 12px;
  font-size: 16px;
  font-weight: 600;
  color: var(--color-primary-dark);
}
.quick-replies {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.qr-label {
  font-size: 14px;
  color: var(--color-text-muted);
}
.quick-replies button {
  min-height: 40px;
  padding: 0 12px;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary);
  border-radius: 999px;
}
.photo-done.retake {
  color: #b45309;
}
.zoom-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 200;
}
.zoom-mask img {
  max-width: 100%;
  max-height: 100%;
}
.tip {
  margin: 24px 0 32px;
  text-align: center;
  font-size: 15px;
  color: var(--color-text-muted);
  line-height: 1.7;
}
.open-guide {
  color: var(--color-primary);
  font-weight: 700;
  font-size: 16px;
  text-decoration: underline;
}
.not-found {
  padding: 60px 20px;
  text-align: center;
  font-size: 18px;
}
.back-btn {
  margin-top: 20px;
  background: var(--color-primary);
  color: #fff;
  font-size: 18px;
  padding: 12px 24px;
  border-radius: 999px;
}
</style>
