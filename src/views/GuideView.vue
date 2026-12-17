<template>
  <div class="guide" v-if="flow">
    <div class="topbar">
      <button class="back" @click="goHome">← 返回</button>
      <span class="flow-name">{{ flow.title }}</span>
    </div>

    <div class="toast" v-show="toastMsg" role="status" aria-live="polite">{{ toastMsg }}</div>

    <div class="guidance-pop" v-if="guidanceOpen && guidanceText" role="alert" aria-live="assertive">
      <div class="guidance-pop-head">📣 子女给你发来一条提示</div>
      <p class="guidance-pop-text">{{ guidanceText }}</p>
      <div class="guidance-pop-actions">
        <button class="g-play" @click="speakGuidanceNow">🔊 再听一遍</button>
        <button class="g-ok" @click="dismissGuidance">知道了</button>
      </div>
      <p class="guidance-voice-hint" v-if="voiceHint">{{ voiceHint }}</p>
    </div>

    <div class="progress-wrap">
      <div class="progress-text">
        第 {{ currentStep + 1 }} 步 / 共 {{ flow.steps.length }} 步 · 已完成 {{ doneCount }} 步
      </div>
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
    </div>

    <div class="sync-banner" v-if="flow">
      <div class="sync-info">
        <span class="sync-dot" :class="syncMode"></span>
        <span class="sync-label">{{ syncModeText }}</span>
      </div>
      <button class="invite-btn" :aria-expanded="syncOpen" @click="syncOpen = !syncOpen">
        📡 子女同步 {{ syncOpen ? '▲' : '▼' }}
      </button>
    </div>

    <div class="sync-panel" v-if="flow && syncOpen">
      <button class="invite-btn wide" @click="inviteChildren">
        {{ invited ? '已复制邀请链接' : '📡 邀请子女同步查看' }}
      </button>
      <button class="room-chip" @click="copyRoomCode">
        <span class="room-main">
          <span class="room-label">你们的房间号</span>
          <span class="room-code">{{ roomCode }}</span>
        </span>
        <span class="room-copy">{{ roomCopied ? '已复制' : '点我复制' }}</span>
      </button>
      <div class="sync-actions">
        <button class="qr-btn" @click="openQr">📱 二维码</button>
        <button class="qr-btn" @click="shareLink">{{ shared ? '已复制链接' : '🔗 复制分享链接' }}</button>
        <button class="qr-btn" @click="previewWatch">在新窗口预览 ↗</button>
      </div>
      <button class="rotate-btn" @click="rotateOpen = true">🔁 更换房间号（重新生成链接）</button>
    </div>

    <div class="container">
      <div class="step-card" v-if="step">
        <div class="step-index">{{ currentStep + 1 }}</div>
        <h2 class="step-title">{{ step.title }}</h2>
        <p class="step-detail">{{ step.detail }}</p>

        <button class="voice-btn" :class="{ speaking }" v-if="voiceSupported" @click="toggleVoice">
          {{ speaking ? '⏹ 停止朗读' : '🔊 朗读这一步' }}
        </button>
        <p class="voice-hint" v-if="voiceHint">{{ voiceHint }}</p>

        <button class="search-copy-btn" v-if="searchTerm" @click="copySearchTerm">
          📋 {{ searchCopied ? '已复制，去微信顶部搜索框粘贴' : `复制“${searchTerm}”（去微信粘贴搜索）` }}
        </button>

        <div class="image-box" v-if="!step.image || imageError">
          <span>示意图暂时加载不出来，<br />按上面的文字步骤操作就可以</span>
        </div>
        <img v-else :src="step.image" :alt="step.title" class="step-img" @error="imageError = true" />

        <div class="script-box">
          <div class="script-head">
            <span>📞 照着念给爸妈听</span>
            <button class="copy-btn" @click="copyScript">{{ copied ? '已复制' : '复制话术' }}</button>
          </div>
          <p class="script-text">{{ step.script }}</p>
        </div>

        <button class="done-btn" :class="{ done: isDone }" @click="toggleDone">
          {{ isDone ? '✓ 已做完' : '我做完了' }}
        </button>

        <button class="photo-btn" @click="openPhoto">
          📷 {{ hasPhoto ? '查看 / 重拍给子女看' : '拍给我看看' }}
        </button>
        <img v-if="hasPhoto" :src="photo" class="photo-thumb" alt="发给子女核对的照片" />
        <p class="photo-state ok" v-if="hasPhoto && photoStatus === 'approved'">✅ 子女已确认这张照片</p>
        <p class="photo-state retake" v-else-if="hasPhoto && photoStatus === 'retake'">
          🙏 子女没看清，请重拍一张
        </p>
        <p class="photo-state waiting" v-else-if="hasPhoto && photoStatus === 'waiting'">
          ⏳ 已发给子女，等 TA 看一眼…
        </p>
        <button class="photo-del" v-if="hasPhoto" @click="deletePhoto">删除这张照片</button>

        <button class="help-btn" :class="{ sent: !!helpAt }" @click="askHelp">
          {{ helpAt ? '🙋 已经告诉子女你卡住了' : '🙋 我卡住了，叫子女帮帮我' }}
        </button>
        <a class="hotline-btn" href="tel:12333">📞 一键拨打 12333 人社热线</a>
      </div>

      <div class="nav-buttons">
        <button class="nav prev" :disabled="currentStep === 0" @click="prev">上一步</button>
        <button class="nav next" v-if="currentStep < flow.steps.length - 1" @click="next">下一步</button>
        <button class="nav finish" v-else @click="finish">完成 ✓</button>
      </div>

      <button class="reset-btn" @click="resetOpen = true">🔄 重来一次（清空进度和照片）</button>
    </div>

    <footer class="foot">
      <p>
        来源：{{ flow.source }}
        <template v-if="flow.sourceUrl">
          · <a :href="flow.sourceUrl" target="_blank" rel="noopener">官方入口</a>
        </template>
      </p>
      <p class="foot-meta" v-if="flow.region">适用范围：{{ flow.region }}</p>
      <p class="foot-meta" v-if="flow.verifiedAt">
        最后核对：{{ flow.verifiedAt }}
        <template v-if="flow.policyVersion"> · {{ flow.policyVersion }}</template>
      </p>
      <p class="disclaimer">{{ disclaimer }}</p>
      <p class="privacy">{{ privacyNote }}</p>
      <p class="privacy"><router-link to="/privacy">查看隐私说明与数据清理方式</router-link></p>
    </footer>

    <div class="photo-mask" v-if="photoOpen" @click.self="photoOpen = false">
      <div
        ref="photoModal"
        class="photo-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="photo-title"
        tabindex="-1"
      >
        <h3 id="photo-title">拍给子女看看</h3>
        <p class="photo-privacy">
          照片只用于这次核对：在你的手机上压缩后，存进你们的专属房间（房间号 {{ roomCode }}），子女能看到，你也可以随时删除。请尽量只拍办事页面，避免拍到完整身份证号。
        </p>
        <p class="fraud-warn">⚠️ 凡是索要验证码、密码，或者让你转账的，都是诈骗，别信。</p>
        <input
          ref="fileInput"
          type="file"
          accept="image/*"
          class="file-input"
          @change="onPickPhoto"
        />
        <p class="photo-replace" v-if="photo && !hasPhoto">
          你之前在第 {{ photoStepNo }} 步发过一张，发送新照片会替换它
        </p>
        <img v-if="pendingPhoto" :src="pendingPhoto" class="photo-preview" alt="待发送的照片" />
        <button v-if="!pendingPhoto" class="big-btn" @click="triggerPick">拍照或从相册选择</button>
        <button v-else class="big-btn ghost" @click="triggerPick">重新选一张</button>
        <label class="confirm-line" v-if="pendingPhoto">
          <input type="checkbox" v-model="photoConfirmed" />
          我确认照片清晰、没有反光，可以发给子女
        </label>
        <div class="modal-actions">
          <button class="cancel" @click="photoOpen = false">取消</button>
          <button class="send" :disabled="!pendingPhoto || !photoConfirmed" @click="sendPhoto">
            发送给子女核对
          </button>
        </div>
        <p class="privacy-link">
          <router-link to="/privacy" @click="photoOpen = false">查看隐私说明</router-link>
        </p>
      </div>
    </div>

    <div class="photo-mask" v-if="resetOpen" @click.self="resetOpen = false">
      <div
        ref="resetModal"
        class="photo-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-title"
        tabindex="-1"
      >
        <h3 id="reset-title">要重新开始吗？</h3>
        <p class="photo-privacy">
          会把这件事的所有「已做完」勾选、已经发给子女的照片一起清空，子女那边也会同步清零。清空后不能恢复。
        </p>
        <div class="modal-actions">
          <button class="cancel" @click="resetOpen = false">先不清空</button>
          <button class="send danger" @click="resetAll">确认清空</button>
        </div>
      </div>
    </div>

    <div class="photo-mask" v-if="rotateOpen" @click.self="rotateOpen = false">
      <div
        ref="rotateModal"
        class="photo-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rotate-title"
        tabindex="-1"
      >
        <h3 id="rotate-title">更换房间号？</h3>
        <p class="photo-privacy">
          换号后，本机不再绑定旧房间，并会尝试删除云端旧房间的进度和照片；删除成功时旧链接就打不开了，失败时会提示你。
          本机进度会从第 1 步重新开始，子女需要重新扫新二维码才能看到新进度。
        </p>
        <div class="modal-actions">
          <button class="cancel" @click="rotateOpen = false">先不换</button>
          <button class="send danger" @click="rotateRoom">确认更换</button>
        </div>
      </div>
    </div>

    <div class="photo-mask" v-if="qrOpen" @click.self="qrOpen = false">
      <div
        ref="qrModal"
        class="photo-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-title"
        tabindex="-1"
      >
        <h3 id="qr-title">让子女扫码看进度</h3>
        <p class="photo-privacy">
          让子女用手机相机扫下面的码，就能看到你的办理进度。也可以把屏幕上的房间号念给 TA：<strong>{{ roomCode }}</strong>
        </p>
        <div class="qr-box">
          <QrcodeVue :value="watchUrl" :size="220" level="M" render-as="svg" />
        </div>
        <p class="qr-tip">扫码后打开的就是子女查看页，进度会自动刷新</p>
        <button class="big-btn" @click="qrOpen = false">关闭</button>
      </div>
    </div>

    <div class="finish-mask" v-if="finished">
      <div
        ref="finishModal"
        class="finish-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="finish-title"
        tabindex="-1"
      >
        <div class="finish-emoji">🎉</div>
        <h2 id="finish-title">办完啦！</h2>
        <p class="finish-flow">{{ flow.title }} · {{ flow.steps.length }} 步全部完成</p>
        <p class="finish-note">已经同步给子女，TA 那边也能看到「已全部完成」。</p>
        <button class="finish-home" @click="finishHome">回到首页</button>
        <button class="finish-back" @click="finished = false">再看看步骤</button>
      </div>
    </div>
  </div>

  <div class="guide not-found" v-else>
    <p>没找到这个办事流程。</p>
    <button class="back-btn" @click="goHome">返回首页</button>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import flowsData from '@/data/flows.json'
import { createSync, getRoomCode, buildWatchUrl, buildGuideUrl, bindRoom, forgetRoom, removeRoom } from '@/sync'
import QrcodeVue from 'qrcode.vue'

const props = defineProps({ id: String })
const router = useRouter()
const route = useRoute()

const flow = computed(() => flowsData.flows.find((f) => f.id === props.id) || null)
const disclaimer = flowsData.meta.disclaimer
const privacyNote = flowsData.meta.privacyNote

const currentStep = ref(0)
const copied = ref(false)
const searchCopied = ref(false)
const speaking = ref(false)
const voiceHint = ref('')
const voiceSupported = ref(typeof window !== 'undefined' && 'speechSynthesis' in window)
const shared = ref(false)
const toastMsg = ref('')
let toastTimer = null
let voiceFallbackTimer = null
let speechToken = 0
const VOICE_FALLBACK_HINT =
  '听不到声音？可以换手机自带浏览器打开，或点「子女同步」让子女电话念给你听。'

// 房间号优先用链接带过来的 ?room=，否则本设备为该流程生成一个（持久化）
const roomNonce = ref(0)
const roomCode = computed(() => {
  roomNonce.value // 读一次建立依赖：换号后必须强制重新计算，否则 computed 会继续返回旧房间号
  return route.query.room ? String(route.query.room) : getRoomCode(props.id)
})
const watchUrl = computed(() => buildWatchUrl(roomCode.value, props.id))
// 进度按「流程 + 房间」隔离：同一台设备打开不同房间时不会互相串进度
const storageKey = computed(() => `bama_progress_${props.id}_${roomCode.value}`)

// 只保留当前流程里真实存在的步骤，避免旧数据让进度超过 100%
const validStepIds = computed(() => new Set((flow.value?.steps || []).map((s) => s.id)))
function sanitizeDone(ids) {
  if (!Array.isArray(ids)) return []
  return [...new Set(ids.filter((id) => validStepIds.value.has(id)))]
}
const doneIds = ref(loadDone())

// 拍照核对状态（同一房间只保留一张待核对照片）
const photo = ref(null)
const photoStatus = ref(null) // waiting | approved | retake
const photoReply = ref(null) // 子女选的快捷回复原文，如「字太小，拿远一点」
const photoStepId = ref(null)
const photoOpen = ref(false)
const pendingPhoto = ref(null)
const photoConfirmed = ref(false)
const fileInput = ref(null)
const photoModal = ref(null)
const resetModal = ref(null)
const rotateModal = ref(null)
const qrModal = ref(null)
const finishModal = ref(null)
const imageError = ref(false)
const resetOpen = ref(false)
const qrOpen = ref(false)
const roomCopied = ref(false)
const syncOpen = ref(false)
const rotateOpen = ref(false)
const helpAt = ref(null)
const guidanceText = ref(null)
const guidanceAt = ref(null)
const guidanceOpen = ref(false)
const finished = ref(false)
let lastGuidanceAt = 0
// 清空时记录重置时间：此后收到的、重置标记更旧的房间快照一律丢弃，
// 比固定 3 秒时间窗可靠（云端延迟超过 3 秒也不会把旧进度合并回来）
let lastResetAt = 0

// 同步层状态
const syncMode = ref('local')
const invited = ref(false)
let sync = null
let syncUnsub = null
let syncModeStop = null

function loadDone() {
  try {
    return sanitizeDone(JSON.parse(localStorage.getItem(storageKey.value) || '[]'))
  } catch {
    return []
  }
}
function saveDone() {
  try {
    localStorage.setItem(storageKey.value, JSON.stringify(doneIds.value))
  } catch {
    /* 忽略存储失败 */
  }
}
// 本机已知的云端重置标记：云端 resetAt 更新时说明别的设备点了「重来一次」，
// 这时要以云端为准清空，不能再用并集把旧进度合并回来
const resetKey = computed(() => `bama_reset_${roomCode.value}`)
function loadResetMark() {
  try {
    return Number(localStorage.getItem(resetKey.value)) || 0
  } catch {
    return 0
  }
}
function saveResetMark(v) {
  try {
    localStorage.setItem(resetKey.value, String(v))
  } catch {
    /* 忽略存储失败 */
  }
}
function adoptResetIfNewer(room) {
  const cloudReset = (room && room.resetAt) || 0
  if (cloudReset <= lastResetAt) return null
  lastResetAt = cloudReset
  saveResetMark(cloudReset)
  return sanitizeDone(room.doneIds || [])
}

const step = computed(() => flow.value?.steps[currentStep.value])
// 去微信/支付宝里搜索用的关键词（复制给老人，省得切换输入法打字）
const searchTerm = computed(() => flow.value?.searchTerm || '')
// 照片只属于拍摄它的那一步，切到别的步骤不显示，避免把上一步的照片带过来
const hasPhoto = computed(() => !!photo.value && !!step.value && photoStepId.value === step.value.id)
const photoStepNo = computed(() => {
  if (!flow.value || !photoStepId.value) return 0
  return flow.value.steps.findIndex((s) => s.id === photoStepId.value) + 1
})
const isDone = computed(() => (step.value ? doneIds.value.includes(step.value.id) : false))
const doneCount = computed(() => new Set(sanitizeDone(doneIds.value)).size)
const progressPct = computed(() =>
  flow.value ? Math.round((doneCount.value / flow.value.steps.length) * 100) : 0
)

function toggleDone() {
  if (!step.value) return
  const i = doneIds.value.indexOf(step.value.id)
  if (i >= 0) doneIds.value.splice(i, 1)
  else doneIds.value.push(step.value.id)
  saveDone()
  publishProgress()
}
function publishProgress() {
  if (sync) sync.setProgress([...doneIds.value])
}

// ---------- 拍照核对 ----------
function openPhoto() {
  pendingPhoto.value = null
  photoConfirmed.value = false
  photoOpen.value = true
}
function triggerPick() {
  if (fileInput.value) fileInput.value.click()
}
// 本地压缩：最长边 720px、JPEG 0.6，约 50~90KB，避免大图占用房间文档
// room 云函数限制照片 ≤ 400000 字符：超过就逐档降尺寸/质量，避免上传被拒
const PHOTO_MAX_CHARS = 380000
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const tries = [
        { max: 720, quality: 0.6 },
        { max: 600, quality: 0.45 },
        { max: 480, quality: 0.35 }
      ]
      let out = ''
      for (const t of tries) {
        const scale = Math.min(1, t.max / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        out = canvas.toDataURL('image/jpeg', t.quality)
        if (out.length <= PHOTO_MAX_CHARS) break
      }
      URL.revokeObjectURL(url)
      if (out.length > PHOTO_MAX_CHARS) reject(new Error('photo too large'))
      else resolve(out)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image load failed'))
    }
    img.src = url
  })
}
async function onPickPhoto(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  try {
    pendingPhoto.value = await compressImage(f)
  } catch (err) {
    showToast(
      err && err.message === 'photo too large'
        ? '这张照片太大了，请换一张简单点的再拍'
        : '照片读取失败，请再试一次'
    )
  }
  e.target.value = ''
}
function sendPhoto() {
  if (!pendingPhoto.value || !step.value) return
  sync?.setPhoto(pendingPhoto.value, step.value.id)
  photoOpen.value = false
  showToast('照片已发给子女，等 TA 确认')
}
function deletePhoto() {
  sync?.clearPhoto()
  pendingPhoto.value = null
  showToast('照片已删除')
}
function applyRoom(room) {
  if (!room) return
  photo.value = room.photo || null
  photoStatus.value = room.photoStatus || null
  photoReply.value = room.photoReply || null
  photoStepId.value = room.photoStepId || null
  guidanceText.value = room.guidanceText || null
  guidanceAt.value = room.guidanceAt || null
  helpAt.value = room.helpAt || null
}
// 子女发来的提示只提示一次：按房间记住“已看过的 guidanceAt”
function guidanceSeenKey() {
  return `bama_guidance_seen_${roomCode.value}`
}
function loadGuidanceSeen() {
  try {
    return Number(localStorage.getItem(guidanceSeenKey())) || 0
  } catch {
    return 0
  }
}
function saveGuidanceSeen(v) {
  try {
    localStorage.setItem(guidanceSeenKey(), String(v))
  } catch {
    /* 忽略存储失败 */
  }
}
function dismissGuidance() {
  if (guidanceAt.value) {
    lastGuidanceAt = guidanceAt.value
    saveGuidanceSeen(guidanceAt.value)
  }
  guidanceOpen.value = false
  stopVoice()
}
function speakGuidanceNow() {
  if (!guidanceText.value) return
  speakText(guidanceText.value)
}
// 重来一次：清空本房间的进度与照片（本地 + 云端一起清零）
function resetAll() {
  lastResetAt = Date.now()
  saveResetMark(lastResetAt)
  doneIds.value = []
  saveDone()
  photo.value = null
  photoStatus.value = null
  photoReply.value = null
  photoStepId.value = null
  helpAt.value = null
  guidanceText.value = null
  guidanceAt.value = null
  guidanceOpen.value = false
  finished.value = false
  pendingPhoto.value = null
  photoConfirmed.value = false
  currentStep.value = 0
  stopVoice()
  if (sync) {
    sync.markReset()
    sync.setCurrentStep(flow.value?.steps[0]?.id || null)
  }
  resetOpen.value = false
  showToast('已清空，可以重新开始了')
}
// 更换房间号：本机换绑新房间，并删除云端旧房间（删除失败要如实提示，不能承诺旧链接已失效）
async function rotateRoom() {
  rotateOpen.value = false
  const oldCode = roomCode.value
  // 先停同步并等最后一次写入落地，否则删完旧房间可能又被延迟写回
  await teardownSync()
  forgetRoom(props.id)
  // roomCode 是 computed：删掉本地房间号后不主动失效，computed 会继续返回旧房间号
  roomNonce.value++
  const removed = await removeRoom(oldCode)
  const query = { ...route.query }
  delete query.room
  await router.replace({ name: 'guide', params: { id: props.id }, query })
  // 房间号变化后由 watch 统一重新加载进度并重建同步
  syncOpen.value = true
  showToast(
    removed
      ? '已更换房间号，旧房间数据已删除，请把新链接发给子女'
      : '已在本机换号，但旧房间删除失败，旧链接仍可能看到旧数据，请先删除照片'
  )
}
function next() {
  if (flow.value && currentStep.value < flow.value.steps.length - 1) {
    currentStep.value++
    scrollToTop()
  }
}
function prev() {
  if (currentStep.value > 0) {
    currentStep.value--
    scrollToTop()
  }
}
// 切步骤后回到页面顶部，让进度和步骤标题一眼可见，避免"不知道已经翻页了"
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
function goHome() {
  router.push({ name: 'home' })
}
// 全部做完才弹完成页，没做完就提醒一下（留在当前页，避免提示被跳转吞掉）
function finish() {
  if (!flow.value) return
  if (doneCount.value >= flow.value.steps.length) {
    stopVoice()
    finished.value = true
  } else {
    showToast(`还有 ${flow.value.steps.length - doneCount.value} 步没做完，再检查一下哦`)
  }
}
function finishHome() {
  finished.value = false
  goHome()
}
// 「我卡住了」：让子女端立刻看到醒目求助
function askHelp() {
  sync?.requestHelp()
  showToast('已经告诉子女了，等 TA 联系你')
}
async function copyRoomCode() {
  sync?.ensureCloud()
  const ok = await copyText(roomCode.value)
  if (ok) {
    roomCopied.value = true
    showToast('房间号已复制，可以发给子女')
    setTimeout(() => {
      roomCopied.value = false
    }, 1500)
  } else {
    showToast('请把屏幕上的房间号念给子女')
  }
}
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 降级到旧方案 */
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}
async function copyScript() {
  if (!step.value) return
  const ok = await copyText(step.value.script)
  if (ok) {
    copied.value = true
    setTimeout(() => (copied.value = false), 1500)
  } else {
    showToast('复制失败，请长按文字手动复制')
  }
}
async function copySearchTerm() {
  if (!searchTerm.value) return
  const ok = await copyText(searchTerm.value)
  if (ok) {
    searchCopied.value = true
    showToast(`已复制“${searchTerm.value}”，去微信顶部搜索框粘贴`)
    setTimeout(() => (searchCopied.value = false), 1800)
  } else {
    showToast('复制失败，请长按文字手动复制')
  }
}

function pickVoice() {
  const voices = window.speechSynthesis.getVoices()
  return voices.find((v) => v.lang === 'zh-CN' || v.lang.startsWith('zh')) || null
}
// 朗读统一入口：带微信 WebView / iOS 静音下的兜底提示，避免老人点了没反应以为坏了
function speakText(text) {
  if (!text) return false
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    voiceHint.value = VOICE_FALLBACK_HINT
    return false
  }
  clearTimeout(voiceFallbackTimer)
  window.speechSynthesis.cancel()
  voiceHint.value = ''
  const token = ++speechToken
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'zh-CN'
  u.rate = 0.95
  const v = pickVoice()
  if (v) u.voice = v
  let started = false
  u.onstart = () => {
    started = true
    if (token === speechToken) {
      clearTimeout(voiceFallbackTimer)
      voiceHint.value = ''
    }
  }
  u.onend = () => {
    if (token === speechToken) speaking.value = false
  }
  u.onerror = () => {
    if (token === speechToken) {
      speaking.value = false
      voiceHint.value = VOICE_FALLBACK_HINT
    }
  }
  speaking.value = true
  try {
    window.speechSynthesis.speak(u)
  } catch {
    speaking.value = false
    voiceHint.value = VOICE_FALLBACK_HINT
    return false
  }
  // 有些微信内置浏览器 / iOS 静音状态下 speak 不报错也不触发 onstart
  voiceFallbackTimer = setTimeout(() => {
    if (token === speechToken && !started) {
      speaking.value = false
      voiceHint.value = VOICE_FALLBACK_HINT
    }
  }, 1500)
  return true
}
function toggleVoice() {
  if (!step.value) return
  if (speaking.value) {
    stopVoice()
    return
  }
  speakText(`${step.value.title}。${step.value.detail}。${step.value.script}`)
}
function stopVoice() {
  speechToken++
  clearTimeout(voiceFallbackTimer)
  if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel()
  speaking.value = false
}
function showToast(msg) {
  toastMsg.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMsg.value = ''
  }, 2200)
}
async function shareLink() {
  sync?.ensureCloud()
  // 分享要带上房间号，否则对方打开的是另一个空房间
  const ok = await copyText(buildGuideUrl(props.id, roomCode.value))
  if (ok) {
    shared.value = true
    showToast('链接已复制，去微信粘贴发给爸妈')
    setTimeout(() => {
      shared.value = false
    }, 1500)
  } else {
    showToast('复制失败，请长按地址栏手动复制')
  }
}

// ---------- 同步：子女远程查看进度 ----------
function union(a, b) {
  return [...new Set([...(a || []), ...(b || [])])]
}
function setupSync() {
  teardownSync()
  if (!flow.value) return
  lastResetAt = loadResetMark()
  lastGuidanceAt = loadGuidanceSeen()
  // 双端同屏演示页用 local=1：同一浏览器内联动，不绑定本机房间也不写云端
  const localDemo = route.query.local === '1'
  // 从分享链接带进来的房间号要落在本设备上，回首页再进才不会换成新房间
  if (route.query.room && !localDemo) bindRoom(props.id, String(route.query.room))
  sync = createSync({
    flowId: props.id,
    roomCode: roomCode.value,
    // 分享链接进来的房间立即连云端；从首页进入时等首屏渲染完再连，避免阻塞
    autoConnect: localDemo ? false : route.query.room ? true : 'idle'
  })
  syncMode.value = sync.mode.value
  // 拉取房间已有进度，与本地合并（不丢掉任一端已完成的步骤），再把合并结果发布上去
  const room0 = sync.getCurrent()
  const resetDone = adoptResetIfNewer(room0)
  if (resetDone) {
    // 云端有更新的重置记录：直接采用云端结果，不能并集本地旧勾选
    doneIds.value = resetDone
    saveDone()
  } else {
    const merged = sanitizeDone(union(doneIds.value, room0.doneIds))
    if (merged.length !== doneIds.value.length) doneIds.value = merged
  }
  applyRoom(room0)
  // 刷新后恢复到上次停留的步骤，避免跳回第 1 步误导子女端
  const idx = flow.value.steps.findIndex((s) => s.id === room0.currentStepId)
  if (idx >= 0) currentStep.value = idx
  sync.setCurrentStep(step.value ? step.value.id : null)
  publishProgress()
  syncUnsub = sync.subscribe((room) => {
    // 收到比重置标记更旧的快照（云端延迟回写）直接丢弃
    if (!room || (room.resetAt || 0) < lastResetAt) return
    const resetDone = adoptResetIfNewer(room)
    if (resetDone) {
      // 采用云端重置结果时同步落盘，否则刷新后会从本地读回旧进度再并集回去
      doneIds.value = resetDone
      saveDone()
    } else {
      doneIds.value = sanitizeDone(union(doneIds.value, room.doneIds || []))
    }
    applyRoom(room)
  })
  syncModeStop = watch(sync.mode, (v) => {
    syncMode.value = v
  })
}
function teardownSync() {
  if (syncUnsub) {
    syncUnsub()
    syncUnsub = null
  }
  if (syncModeStop) {
    syncModeStop()
    syncModeStop = null
  }
  if (sync) {
    // destroy() 返回最后一次云端写入的 Promise，换号时需要等它结束再删旧房间
    const flushed = sync.destroy()
    sync = null
    return flushed
  }
  return Promise.resolve()
}
async function inviteChildren() {
  sync?.ensureCloud()
  const url = buildWatchUrl(roomCode.value, props.id)
  const ok = await copyText(url)
  if (ok) {
    invited.value = true
    showToast('子女视图链接已复制，发给子女，TA 能实时看到你的进度')
    setTimeout(() => {
      invited.value = false
    }, 1600)
  } else {
    showToast('复制失败，请长按地址栏手动复制')
  }
}
function openQr() {
  sync?.ensureCloud()
  qrOpen.value = true
}
function previewWatch() {
  sync?.ensureCloud()
  const url = buildWatchUrl(roomCode.value, props.id)
  window.open(url, '_blank', 'noopener')
}
const syncModeText = computed(() => {
  if (route.query.local === '1') return '💻 演示模式（同屏联动）'
  return syncMode.value === 'cloud' ? '🌐 云端同步' : '💻 本机记录中，连上子女后同步'
})

watch(currentStep, () => {
  stopVoice()
  imageError.value = false
  sync?.setCurrentStep(step.value ? step.value.id : null)
})

// 子女对照片的核对结果，用提示条告诉爸妈
watch(photoStatus, (v, old) => {
  if (v === 'approved' && old !== 'approved') showToast('子女已确认照片 ✓')
  if (v === 'retake' && old !== 'retake') {
    showToast(photoReply.value ? `子女说：${photoReply.value}` : '子女请看不太清，麻烦重拍一张')
  }
})

// 子女点了「知道了」清除求助后，回告爸妈
watch(helpAt, (v, old) => {
  if (!v && old) showToast('子女已经看到求助，马上联系你')
})

// 子女发来新提示：弹大字卡片并自动朗读（同一条看过就不再重复弹）
watch(guidanceAt, (v) => {
  if (!v || v <= lastGuidanceAt || !guidanceText.value) return
  lastGuidanceAt = v
  guidanceOpen.value = true
  speakText(guidanceText.value)
})

watch([() => props.id, roomCode], ([id], [prevId]) => {
  if (id !== prevId) {
    currentStep.value = 0
    imageError.value = false
  }
  stopVoice()
  voiceHint.value = ''
  guidanceOpen.value = false
  guidanceText.value = null
  guidanceAt.value = null
  // 流程或房间变了：进度按新房间重新读，再重建同步
  doneIds.value = loadDone()
  setupSync()
})

// 弹窗无障碍：Esc 关闭、焦点进入弹窗、Tab 在弹窗内循环
let lastFocused = null
function activeDialog() {
  if (photoOpen.value) return photoModal.value
  if (resetOpen.value) return resetModal.value
  if (rotateOpen.value) return rotateModal.value
  if (qrOpen.value) return qrModal.value
  if (finished.value) return finishModal.value
  return null
}
function closeTopDialog() {
  if (photoOpen.value) photoOpen.value = false
  else if (resetOpen.value) resetOpen.value = false
  else if (rotateOpen.value) rotateOpen.value = false
  else if (qrOpen.value) qrOpen.value = false
}
function onKeydown(e) {
  const root = activeDialog()
  if (!root) return
  if (e.key === 'Escape') {
    if (finished.value) return
    e.preventDefault()
    closeTopDialog()
    return
  }
  if (e.key !== 'Tab') return
  const items = Array.from(
    root.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !el.disabled && el.offsetParent !== null)
  if (!items.length) {
    e.preventDefault()
    root.focus()
    return
  }
  const first = items[0]
  const last = items[items.length - 1]
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}
watch([photoOpen, resetOpen, rotateOpen, qrOpen, finished], ([p, r, ro, q, f], [pp, pr, pro, pq, pf]) => {
  const isOpen = p || r || ro || q || f
  const wasOpen = pp || pr || pro || pq || pf
  if (isOpen && !wasOpen) lastFocused = document.activeElement
  if (isOpen) {
    nextTick(() => activeDialog()?.focus())
  } else if (wasOpen && lastFocused && lastFocused.focus) {
    lastFocused.focus()
    lastFocused = null
  }
})

onMounted(() => {
  setupSync()
  window.addEventListener('keydown', onKeydown)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  stopVoice()
  teardownSync()
})
</script>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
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
}
.flow-name {
  font-size: 20px;
  font-weight: 700;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.share-btn {
  flex-shrink: 0;
  font-size: 16px;
  color: var(--color-primary);
  border: 1px solid var(--color-primary);
  border-radius: 999px;
  padding: 6px 16px;
  font-weight: 600;
}
.progress-wrap {
  padding: 16px 20px 0;
}
.progress-text {
  font-size: 16px;
  color: var(--color-text-muted);
  margin-bottom: 8px;
}
.progress-bar {
  height: 10px;
  background: var(--color-border);
  border-radius: 999px;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: var(--color-primary);
  border-radius: 999px;
  transition: width 0.3s;
}
.step-card {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 24px;
  margin: 20px 0;
  box-shadow: var(--shadow);
}
.step-index {
  display: inline-block;
  width: 40px;
  height: 40px;
  line-height: 40px;
  text-align: center;
  background: var(--color-primary);
  color: #fff;
  font-size: 20px;
  font-weight: 700;
  border-radius: 50%;
  margin-bottom: 12px;
}
.step-title {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.4;
  margin-bottom: 12px;
}
.step-detail {
  font-size: 20px;
  line-height: 1.8;
  color: #2a2a2a;
}
.image-box {
  margin: 20px 0;
  border: 2px dashed var(--color-border);
  border-radius: var(--radius);
  padding: 32px 16px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 15px;
  line-height: 1.6;
  background: #fdfcfa;
}
.step-img {
  width: 100%;
  border-radius: var(--radius);
  margin: 20px 0;
}
.script-box {
  margin: 20px 0;
  background: var(--color-primary-soft);
  border-radius: var(--radius);
  padding: 16px;
}
.script-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  font-size: 16px;
  font-weight: 600;
  color: var(--color-primary-dark);
}
.copy-btn {
  font-size: 14px;
  color: var(--color-primary-dark);
  border: 1px solid var(--color-primary);
  border-radius: 999px;
  padding: 4px 12px;
}
.script-text {
  font-size: 18px;
  line-height: 1.8;
  color: #1f3d2f;
}
.voice-btn {
  display: block;
  margin: 16px 0 0;
  padding: 12px 18px;
  font-size: 18px;
  font-weight: 600;
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary);
  border-radius: 999px;
}
.voice-btn.speaking {
  background: var(--color-primary);
  color: #fff;
}
.toast {
  position: fixed;
  bottom: 32px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(22, 22, 22, 0.9);
  color: #fff;
  padding: 12px 20px;
  border-radius: 999px;
  font-size: 16px;
  z-index: 100;
  max-width: 86vw;
  text-align: center;
}
.done-btn {
  width: 100%;
  min-height: 56px;
  font-size: 20px;
  font-weight: 700;
  border-radius: var(--radius);
  border: 2px solid var(--color-primary);
  color: var(--color-primary);
  background: #fff;
}
.done-btn.done {
  background: var(--color-primary);
  color: #fff;
}
.nav-buttons {
  display: flex;
  gap: 12px;
  margin-bottom: 28px;
}
.nav {
  flex: 1;
  min-height: 56px;
  font-size: 20px;
  font-weight: 700;
  border-radius: var(--radius);
}
.nav.prev {
  background: #fff;
  border: 2px solid var(--color-border);
  color: var(--color-text);
}
.nav.prev:disabled {
  opacity: 0.4;
}
.nav.next,
.nav.finish {
  background: var(--color-primary);
  color: #fff;
}
.nav.next:active,
.nav.finish:active {
  background: var(--color-primary-dark);
}
.foot {
  padding: 0 20px 36px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 14px;
  line-height: 1.7;
}
.foot a {
  color: var(--color-primary);
  text-decoration: underline;
}
.foot-meta {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.6;
}
.disclaimer {
  margin-top: 8px;
}
.privacy {
  margin-top: 4px;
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
.room-bar {
  display: flex;
  align-items: stretch;
  gap: 10px;
  margin: 10px 20px 0;
}
.room-chip {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: #fff;
  border: 2px dashed var(--color-primary);
  border-radius: var(--radius);
  text-align: left;
}
.room-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.room-label {
  font-size: 13px;
  line-height: 1.4;
  color: var(--color-text-muted);
}
.room-code {
  font-size: clamp(16px, 4.8vw, 22px);
  line-height: 1.3;
  font-weight: 800;
  letter-spacing: 1px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--color-primary-dark);
  white-space: nowrap;
}
.room-copy {
  flex-shrink: 0;
  align-self: center;
  padding: 4px 10px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border-radius: 999px;
  white-space: nowrap;
}
.qr-btn {
  flex-shrink: 0;
  min-height: 54px;
  padding: 0 16px;
  background: var(--color-primary-soft);
  color: var(--color-primary-dark);
  border-radius: var(--radius);
  font-size: 16px;
  font-weight: 700;
}
.sync-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 14px 20px 0;
  padding: 12px 16px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}
.sync-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.sync-dot {
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #c0c0c0;
}
.sync-dot.cloud {
  background: var(--color-primary);
}
.sync-label {
  font-size: 14px;
  color: var(--color-text-muted);
  font-weight: 600;
}
.invite-btn {
  flex-shrink: 0;
  background: var(--color-primary);
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  padding: 10px 16px;
  border-radius: 999px;
  min-height: 44px;
}
.invite-btn:active {
  background: var(--color-primary-dark);
}
/* 子女同步抽屉：把邀请、房间号、二维码、分享链接、预览收进一个面板 */
.sync-panel {
  margin: 0 20px 8px;
  padding: 14px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}
.invite-btn.wide {
  display: block;
  width: 100%;
}
.sync-panel .room-chip {
  margin-top: 10px;
}
.sync-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.sync-actions .qr-btn {
  flex: 1;
  margin: 0;
}
.rotate-btn {
  display: block;
  width: 100%;
  margin-top: 10px;
  padding: 8px 0;
  font-size: 14px;
  color: var(--color-text-muted);
  text-decoration: underline;
}
.preview-link {
  display: block;
  width: 100%;
  text-align: center;
  color: var(--color-primary);
  font-size: 15px;
  font-weight: 600;
  padding: 8px 0 4px;
  text-decoration: underline;
}
.reset-btn {
  display: block;
  width: 100%;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 14px;
  padding: 10px 0 24px;
  text-decoration: underline;
}
.finish-mask {
  position: fixed;
  inset: 0;
  z-index: 300;
  background: #fbfaf6;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.finish-card {
  width: 100%;
  max-width: 420px;
  text-align: center;
}
.finish-emoji {
  font-size: 64px;
}
.finish-card h2 {
  font-size: 34px;
  margin: 12px 0 8px;
}
.finish-flow {
  font-size: 17px;
  color: var(--color-text-muted);
}
.finish-note {
  margin: 18px 0 26px;
  font-size: 16px;
  line-height: 1.7;
  color: var(--color-text-muted);
}
.finish-home {
  width: 100%;
  min-height: 56px;
  font-size: 19px;
  font-weight: 700;
  color: #fff;
  background: var(--color-primary);
  border-radius: var(--radius);
}
.finish-back {
  margin-top: 12px;
  padding: 8px;
  font-size: 15px;
  color: var(--color-text-muted);
  text-decoration: underline;
}
.qr-box {
  display: flex;
  justify-content: center;
  padding: 16px;
  background: #fff;
  border-radius: var(--radius);
}
.qr-tip {
  margin: 12px 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--color-text-muted);
  text-align: center;
}
.help-btn {
  width: 100%;
  min-height: 52px;
  margin-top: 14px;
  font-size: 17px;
  font-weight: 700;
  color: #b45309;
  background: #fff7ed;
  border: 2px solid #f0b46b;
  border-radius: var(--radius);
}
.help-btn.sent {
  color: var(--color-primary-dark);
  background: var(--color-primary-soft);
  border-color: var(--color-primary);
}
.photo-btn {
  width: 100%;
  min-height: 54px;
  margin-top: 12px;
  font-size: 18px;
  font-weight: 700;
  border-radius: var(--radius);
  border: 2px dashed var(--color-primary);
  color: var(--color-primary);
  background: #fff;
}
.photo-thumb {
  width: 100%;
  border-radius: var(--radius);
  margin-top: 14px;
}
.photo-state {
  margin-top: 10px;
  font-size: 16px;
  font-weight: 600;
}
.photo-state.ok {
  color: var(--color-primary-dark);
}
.photo-state.retake {
  color: #b45309;
}
.photo-state.waiting {
  color: var(--color-text-muted);
}
.photo-del {
  margin-top: 10px;
  font-size: 14px;
  color: #b91c1c;
  text-decoration: underline;
}
.photo-replace {
  margin-top: 10px;
  font-size: 14px;
  line-height: 1.6;
  color: #b45309;
}
.photo-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 200;
}
.photo-modal {
  width: 100%;
  max-width: 560px;
  background: var(--color-card);
  border-radius: 20px 20px 0 0;
  padding: 22px 20px 28px;
  max-height: 88vh;
  overflow: auto;
}
.photo-modal:focus,
.finish-card:focus {
  outline: none;
}
.photo-modal h3 {
  font-size: 22px;
  margin-bottom: 10px;
}
.photo-privacy {
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-text-muted);
  margin-bottom: 14px;
}
.file-input {
  display: none;
}
.photo-preview {
  width: 100%;
  border-radius: var(--radius);
  margin: 12px 0;
}
.big-btn {
  width: 100%;
  min-height: 56px;
  font-size: 19px;
  font-weight: 700;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: #fff;
}
.big-btn.ghost {
  background: #fff;
  color: var(--color-primary);
  border: 2px solid var(--color-primary);
  margin-top: 10px;
}
.confirm-line {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  font-size: 16px;
  line-height: 1.6;
  margin: 14px 0;
}
.confirm-line input {
  width: 22px;
  height: 22px;
  margin-top: 2px;
  flex-shrink: 0;
}
.modal-actions {
  display: flex;
  gap: 12px;
  margin-top: 8px;
}
.modal-actions button {
  flex: 1;
  min-height: 52px;
  font-size: 18px;
  font-weight: 700;
  border-radius: var(--radius);
}
.modal-actions .cancel {
  background: #fff;
  border: 2px solid var(--color-border);
  color: var(--color-text);
}
.modal-actions .send {
  background: var(--color-primary);
  color: #fff;
}
.modal-actions .send:disabled {
  opacity: 0.45;
}
.modal-actions .send.danger {
  background: #b91c1c;
}
.privacy-link {
  text-align: center;
  margin-top: 14px;
  font-size: 14px;
}
.privacy-link a {
  color: var(--color-primary);
  text-decoration: underline;
}
.fraud-warn {
  margin: -6px 0 14px;
  padding: 10px 12px;
  font-size: 15px;
  line-height: 1.6;
  font-weight: 600;
  color: #b91c1c;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: var(--radius);
}
.guidance-pop {
  position: fixed;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  width: calc(100% - 24px);
  max-width: 540px;
  z-index: 150;
  padding: 18px 18px 16px;
  background: #fff8e6;
  border: 3px solid #f0b46b;
  border-radius: var(--radius-lg);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.22);
}
.guidance-pop-head {
  font-size: 16px;
  font-weight: 700;
  color: #92400e;
}
.guidance-pop-text {
  margin-top: 8px;
  font-size: 24px;
  line-height: 1.6;
  font-weight: 800;
  color: #3b2a10;
  overflow-wrap: anywhere;
}
.guidance-pop-actions {
  display: flex;
  gap: 10px;
  margin-top: 14px;
}
.guidance-pop-actions button {
  flex: 1;
  min-height: 52px;
  font-size: 18px;
  font-weight: 700;
  border-radius: var(--radius);
}
.guidance-pop-actions .g-play {
  background: #fff;
  border: 2px solid #b45309;
  color: #b45309;
}
.guidance-pop-actions .g-ok {
  background: #b45309;
  color: #fff;
}
.guidance-voice-hint,
.voice-hint {
  margin-top: 8px;
  font-size: 14px;
  line-height: 1.6;
  color: #92400e;
}
.search-copy-btn {
  display: block;
  width: 100%;
  min-height: 54px;
  margin-top: 12px;
  padding: 10px 16px;
  font-size: 18px;
  font-weight: 700;
  color: #0f5f4a;
  background: #eafaf4;
  border: 2px solid var(--color-primary);
  border-radius: var(--radius);
}
.hotline-btn {
  display: block;
  width: 100%;
  min-height: 50px;
  line-height: 46px;
  margin-top: 12px;
  text-align: center;
  font-size: 17px;
  font-weight: 700;
  color: var(--color-primary);
  background: #fff;
  border: 2px solid var(--color-primary);
  border-radius: var(--radius);
  text-decoration: none;
}
</style>
