import { ref } from 'vue'

// 腾讯云 CloudBase 环境 ID（用户的小程序云开发环境，已开通文档型数据库）
const CLOUDBASE_ENV = 'decade-d9gavnjjjeede7c27'
const COLLECTION = 'progress'
const CHANNEL_NAME = 'bama-sync'
// 房间号长度：32 个字符里取 10 位，避免被枚举后批量读取他人房间
const ROOM_CODE_LENGTH = 10
// 房间进度数据保留 90 天，照片保留 72 小时（证件照等敏感内容自动清除）
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000
const PHOTO_RETENTION_MS = 72 * 60 * 60 * 1000
// 云端写入节流间隔：连续勾选步骤时只提交最后一次快照
const WRITE_THROTTLE_MS = 400
const LS_ROOM_PREFIX = 'bama_room_' // 房间数据在 localStorage 的键前缀
const LS_ROOMMAP_PREFIX = 'bama_room_for_' // 某流程在本设备的房间号映射

function safeParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

// 房间数据结构：进度步骤 + 一张待核对照片（照片以压缩后的 dataURL 存储）
function normalizeRoom(obj) {
  const o = obj || {}
  return {
    doneIds: Array.isArray(o.doneIds) ? o.doneIds : [],
    photo: typeof o.photo === 'string' && o.photo ? o.photo : null,
    photoStatus: o.photoStatus || null, // null | 'waiting' | 'approved' | 'retake'
    photoReply: typeof o.photoReply === 'string' && o.photoReply ? o.photoReply : null, // 子女快捷回复原文
    photoStepId: o.photoStepId || null,
    photoAt: typeof o.photoAt === 'number' && o.photoAt > 0 ? o.photoAt : null, // 照片更新时间，用于判断是否换了图
    currentStepId: o.currentStepId || null, // 爸妈当前停留的步骤，子女端用来显示「现在停在第几步」
    helpAt: typeof o.helpAt === 'number' && o.helpAt > 0 ? o.helpAt : null, // 「我卡住了」求助时间戳
    // 「重来一次」的持久化标记：比客户端时间窗可靠，云端延迟回写旧进度时可据此丢弃
    resetAt: typeof o.resetAt === 'number' && o.resetAt > 0 ? o.resetAt : null,
    // 版本号：每次写入自增，优先用它判断新旧，降低对设备时钟的依赖
    rev: typeof o.rev === 'number' && o.rev > 0 ? o.rev : 0,
    updatedAt: typeof o.updatedAt === 'number' ? o.updatedAt : 0 // 整份房间数据的更新时间
  }
}

// 房间内容指纹：用于判断云端数据是否有变化，避免重复刷新
function roomKey(room) {
  const r = normalizeRoom(room)
  return [
    r.doneIds.join(','),
    r.photo ? r.photoAt || r.photo.length : '',
    r.photoStatus || '',
    r.photoReply || '',
    r.photoStepId || '',
    r.currentStepId || '',
    r.helpAt || '',
    r.resetAt || ''
  ].join('|')
}

// ============================================================
// 本地演示模式：同浏览器 / 同源多标签页实时同步
// 用 BroadcastChannel 为主，storage 事件兜底（兼容不支持 BC 的环境）。
// ============================================================
class LocalSync {
  constructor({ flowId, roomCode }) {
    this.flowId = flowId
    this.roomCode = roomCode
    this.key = LS_ROOM_PREFIX + roomCode
    this._listeners = new Set()
    this._channel = null
    this._onStorage = null
    if (typeof window !== 'undefined') {
      if ('BroadcastChannel' in window) {
        try {
          this._channel = new BroadcastChannel(CHANNEL_NAME)
          this._channel.onmessage = (e) => {
            const d = e.data
            if (d && d.roomCode === this.roomCode) this._emit(d.room)
          }
        } catch {
          /* ignore */
        }
      }
      this._onStorage = (e) => {
        if (e.key === this.key && e.newValue != null) {
          const obj = safeParse(e.newValue, null)
          if (obj) this._emit(normalizeRoom(obj))
        }
      }
      window.addEventListener('storage', this._onStorage)
    }
  }
  _emit(room) {
    this._listeners.forEach((fn) => {
      try {
        fn(room)
      } catch {
        /* 单个监听器出错不影响其他 */
      }
    })
  }
  getCurrent() {
    if (typeof localStorage === 'undefined') return normalizeRoom(null)
    const obj = safeParse(localStorage.getItem(this.key), null)
    if (!obj || obj.flowId !== this.flowId) return normalizeRoom(null)
    return normalizeRoom(obj)
  }
  setRoom(room) {
    const data = { flowId: this.flowId, roomCode: this.roomCode, ...normalizeRoom(room), updatedAt: Date.now() }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(this.key, JSON.stringify(data))
      } catch {
        /* ignore */
      }
    }
    if (this._channel) {
      try {
        this._channel.postMessage({ roomCode: this.roomCode, flowId: this.flowId, room: data })
      } catch {
        /* ignore */
      }
    }
    this._emit(normalizeRoom(data))
  }
  subscribe(fn) {
    this._listeners.add(fn)
    fn(this.getCurrent())
    return () => this._listeners.delete(fn)
  }
  destroy() {
    this._listeners.clear()
    if (this._channel) {
      try {
        this._channel.close()
      } catch {
        /* ignore */
      }
    }
    if (this._onStorage && typeof window !== 'undefined') {
      window.removeEventListener('storage', this._onStorage)
    }
  }
}

// ============================================================
// CloudBase 云端适配器（跨设备真同步）—— 最佳努力
// SDK 加载、匿名登录、读写任何一步失败都不抛错，交由外层降级到本地。
// 需要：progress 集合的自定义安全规则放开读写 + 开启未登录/匿名访问。
// ============================================================
let cloudbaseAppPromise = null
function ensureCloudbase() {
  if (cloudbaseAppPromise) return cloudbaseAppPromise
  cloudbaseAppPromise = (async () => {
    const mod = await import('@cloudbase/js-sdk')
    const cloudbase = mod.default || mod
    console.info('[sync] 连接环境', CLOUDBASE_ENV)
    const app = cloudbase.init({ env: CLOUDBASE_ENV })
    try {
      const auth = app.auth({ persistence: 'local' })
      if (!auth.hasLoginState()) await auth.anonymousAuthProvider().signIn()
      console.info('[sync] 匿名登录成功')
    } catch (e) {
      console.warn('[sync] 匿名登录失败（若环境已开启未登录访问可忽略）', e)
    }
    return app
  })()
  return cloudbaseAppPromise
}

/**
 * 创建一个房间的同步句柄。
 * @param {{flowId:string, roomCode:string, autoConnect?: boolean|'idle'}} opts
 * @returns {{
 *   mode: import('vue').Ref<'local'|'cloud'>,
 *   getCurrent: () => {doneIds:string[], photo:string|null, photoStatus:string|null, photoStepId:string|null},
 *   ensureCloud: () => Promise<void>,
 *   setProgress: (ids:string[]) => void,
 *   setPhoto: (dataUrl:string, stepId:string) => void,
 *   setPhotoStatus: (status:'approved'|'retake') => void,
 *   clearPhoto: () => void,
 *   subscribe: (fn:(room:object)=>void) => (()=>void),
 *   destroy: () => void
 * }}
 */
export function createSync({ flowId, roomCode, autoConnect = true }) {
  const local = new LocalSync({ flowId, roomCode })
  const mode = ref('local') // 'local' | 'cloud'
  let db = null
  let pollTimer = null
  let pollDelay = 2000
  let pollFailures = 0
  let cloudReady = false
  let lastCloudKey = null
  let connectPromise = null
  let idleHandle = null
  let visibilityBound = false
  let watchHandle = null

  // 实时监听：可用时优先用它推送变更，不可用时静默退回轮询
  function startWatch() {
    if (!db || watchHandle) return
    try {
      const query = db.collection(COLLECTION).where({ _id: roomCode })
      if (typeof query.watch !== 'function') return
      watchHandle = query.watch({
        onChange: (snapshot) => {
          const docs = snapshot && snapshot.docs
          if (Array.isArray(docs) && docs.length) applyDocs(docs)
        },
        onError: (e) => {
          console.warn('[sync] 实时监听中断，改用轮询兜底', e)
          try {
            if (watchHandle && typeof watchHandle.close === 'function') watchHandle.close()
          } catch {
            /* ignore */
          }
          watchHandle = null
          schedulePoll(2000)
        }
      })
      // 监听可用后把轮询降为兜底频率，省电
      pollDelay = 15000
    } catch (e) {
      console.warn('[sync] 实时监听不可用，继续轮询', e)
      watchHandle = null
    }
  }

  // 云端文档 → 本地层；key 用于避免无变化时反复刷新
  function applyDocs(docs) {
    const doc = docs && docs[0]
    const room = normalizeRoom(doc)
    const key = roomKey(room)
    if (key === lastCloudKey) return
    const localRoom = local.getCurrent()
    // 版本号优先、时间戳兜底：避免设备时钟不准导致旧快照覆盖新进度
    const localNewer =
      localRoom.rev > room.rev ||
      (localRoom.rev === room.rev && localRoom.updatedAt > room.updatedAt)
    if (localNewer) {
      lastCloudKey = key
      writeRoom({})
      return
    }
    lastCloudKey = key
    local.setRoom(room)
  }

  async function pullOnce() {
    if (!db) return null
    try {
      const res = await db.collection(COLLECTION).where({ _id: roomCode }).get()
      applyDocs(res && res.data)
      return res
    } catch (e) {
      // 房间还没有任何数据属于正常空状态，不是错误
      if (e && e.code === 'DOCUMENT_NOT_FOUND') {
        applyDocs([])
        return null
      }
      throw e
    }
  }

  // 云端轮询：页面不可见时暂停，失败按 2s→4s→8s…最多 30s 退避
  function schedulePoll(delay) {
    clearTimeout(pollTimer)
    pollTimer = setTimeout(runPoll, delay)
  }
  async function runPoll() {
    if (typeof document !== 'undefined' && document.hidden) return
    try {
      await pullOnce()
      pollFailures = 0
      pollDelay = 2000
    } catch (e) {
      pollFailures += 1
      pollDelay = Math.min(30000, 2000 * 2 ** Math.min(pollFailures, 4))
      console.warn('[sync] 云端轮询失败，稍后重试', e)
    }
    schedulePoll(pollDelay)
  }
  function onVisibilityChange() {
    if (typeof document === 'undefined' || document.hidden) return
    // 回到前台立刻补一次，并恢复 2 秒轮询
    pollDelay = 2000
    schedulePoll(0)
  }

  // 最佳努力接入云端：SDK 动态加载，未邀请子女时可只走本地
  function ensureCloud() {
    if (connectPromise) return connectPromise
    connectPromise = (async () => {
      try {
        const app = await ensureCloudbase()
        db = app.database()
        // 不做全集合 count：既省一次请求，也避免客户端主动暴露/枚举数据规模
        // 注意：当前安全规则挡不住匿名读全集合，真正的隔离需走 token + 云函数中转
        // 直接尝试拉取当前房间作为连通性检查
        cloudReady = true
        mode.value = 'cloud'
        try {
          await pullOnce()
        } catch (e) {
          console.warn('[sync] 首次拉取失败，稍后自动重试', e)
        }
        if (typeof document !== 'undefined') {
          document.addEventListener('visibilitychange', onVisibilityChange)
          visibilityBound = true
        }
        console.info('[sync] 云端就绪')
        startWatch()
        schedulePoll(pollDelay)
      } catch (e) {
        console.error('[sync] 云端不可用，已降级本地', e)
        cloudReady = false
        mode.value = 'local'
      }
    })()
    return connectPromise
  }

  // autoConnect: true 立即连接；'idle' 首屏渲染后再连接；false 等调用 ensureCloud()
  if (autoConnect === true) {
    ensureCloud()
  } else if (autoConnect === 'idle') {
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleHandle = window.requestIdleCallback(() => ensureCloud(), { timeout: 3000 })
    } else {
      idleHandle = setTimeout(ensureCloud, 2000)
    }
  }

  // 写入节流：连续操作只提交最后一次完整快照，避免刷写云端
  let pendingDoc = null
  let writeTimer = null

  function buildCloudDoc(next) {
    const now = Date.now()
    const doc = {
      flowId,
      roomCode,
      ...normalizeRoom(next),
      updatedAt: now,
      // 进度数据整体过期：90 天
      expireAt: now + RETENTION_MS
    }
    // 如果有照片，单独存一个 72 小时的 photoExpireAt 供清理云函数识别
    if (doc.photo) {
      doc.photoExpireAt = now + PHOTO_RETENTION_MS
    } else {
      // 清除照片后也同步清掉 photoExpireAt
      doc.photoExpireAt = null
    }
    return doc
  }

  // 记录最后一次云端写入，destroy() 时可以被调用方等待，避免换号删除旧房间后被延迟写回
  let writePromise = Promise.resolve()
  function flushCloudWrite() {
    if (!pendingDoc || !db) return writePromise
    const doc = pendingDoc
    pendingDoc = null
    writePromise = db.collection(COLLECTION)
      .doc(roomCode)
      .set(doc)
      .then(() => {
        lastCloudKey = roomKey(doc)
      })
      .catch((e) => {
        console.error('[sync] 云端写入失败', e)
        cloudReady = false
        mode.value = 'local'
      })
    return writePromise
  }

  function scheduleCloudWrite(doc) {
    pendingDoc = doc
    if (writeTimer) return
    writeTimer = setTimeout(() => {
      writeTimer = null
      flushCloudWrite()
    }, WRITE_THROTTLE_MS)
  }

  // 修改房间数据：本地永远写；云端可用时节流提交
  function writeRoom(patch) {
    const current = local.getCurrent()
    const next = { ...current, ...patch, rev: (current.rev || 0) + 1 }
    local.setRoom(next)
    if (cloudReady && db) scheduleCloudWrite(buildCloudDoc(next))
    return next
  }

  return {
    mode,
    getCurrent: () => local.getCurrent(),
    // 手动触发云端连接（点邀请/二维码/分享时优先加载 SDK）
    ensureCloud,
    setProgress(doneIds) {
      writeRoom({ doneIds: Array.isArray(doneIds) ? doneIds : [] })
    },
    setPhoto(dataUrl, stepId) {
      if (!dataUrl) return
      writeRoom({
        photo: dataUrl,
        photoStatus: 'waiting',
        photoReply: null,
        photoStepId: stepId || null,
        photoAt: Date.now()
      })
    },
    setPhotoStatus(status, reply = null) {
      writeRoom({ photoStatus: status, photoReply: reply || null })
    },
    clearPhoto() {
      writeRoom({ photo: null, photoStatus: null, photoStepId: null, photoAt: null })
    },
    // 把爸妈当前所在步骤同步给子女端
    setCurrentStep(stepId) {
      writeRoom({ currentStepId: stepId || null })
    },
    // 「我卡住了」：子女端立刻显示醒目求助提示
    requestHelp() {
      writeRoom({ helpAt: Date.now() })
    },
    // 子女点了「知道了」后清除求助状态
    clearHelp() {
      writeRoom({ helpAt: null })
    },
    // 重来一次：清空进度与照片，并写入持久化重置标记
    markReset() {
      writeRoom({
        doneIds: [],
        photo: null,
        photoStatus: null,
        photoReply: null,
        photoStepId: null,
        photoAt: null,
        helpAt: null,
        resetAt: Date.now()
      })
    },
    subscribe(fn) {
      return local.subscribe(fn)
    },
    destroy() {
      clearTimeout(pollTimer)
      if (idleHandle != null) {
        if (typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
          window.cancelIdleCallback(idleHandle)
        } else {
          clearTimeout(idleHandle)
        }
        idleHandle = null
      }
      if (visibilityBound && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange)
        visibilityBound = false
      }
      // 退出前把最后一次改动立刻提交，避免节流窗口内丢写；返回 Promise 供换号时等待写完再删旧房间
      let flushed = writePromise
      if (writeTimer) {
        clearTimeout(writeTimer)
        writeTimer = null
        flushed = flushCloudWrite()
      }
      if (watchHandle) {
        try {
          if (typeof watchHandle.close === 'function') watchHandle.close()
        } catch {
          /* ignore */
        }
        watchHandle = null
      }
      local.destroy()
      return flushed
    }
  }
}

// 把链接里带过来的房间号绑定回本设备，避免回到首页再进入时换成一个新房间
export function bindRoom(flowId, roomCode) {
  if (!flowId || !roomCode) return
  try {
    localStorage.setItem(LS_ROOMMAP_PREFIX + flowId, roomCode)
  } catch {
    /* ignore */
  }
}

// 生成 / 读取本设备上某流程的房间号（持久化，便于反复分享同一个链接）
export function getRoomCode(flowId) {
  const key = LS_ROOMMAP_PREFIX + flowId
  let code = null
  try {
    code = localStorage.getItem(key)
  } catch {
    /* ignore */
  }
  if (code) return code
  code = genRoomCode()
  try {
    localStorage.setItem(key, code)
  } catch {
    /* ignore */
  }
  return code
}
function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // 去掉易混淆的 0/O/1/I
  const arr = new Uint8Array(ROOM_CODE_LENGTH)
  try {
    crypto.getRandomValues(arr)
  } catch {
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) arr[i] = Math.floor(Math.random() * 256)
  }
  let out = ''
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) out += chars[arr[i] % chars.length]
  return out
}

// 调用云函数 aiHint 做「让 AI 看看」
// 返回 { ok:true, text } 或 { ok:false, message }，把失败原因带回界面，便于排查
export async function aiInspect(payload) {
  try {
    const app = await ensureCloudbase()
    if (!app) return { ok: false, message: '云端未初始化' }
    const res = await app.callFunction({ name: 'aiHint', data: payload })
    const out = res && res.result
    if (!out) return { ok: false, message: '云函数没有返回内容' }
    if (!out.ok) return { ok: false, message: `${out.code || 'ERR'}: ${out.message || ''}` }
    if (!out.text) return { ok: false, message: '模型没有返回文字' }
    return { ok: true, text: String(out.text).slice(0, 200) }
  } catch (e) {
    console.error('[sync] AI 看图不可用', e)
    const raw = (e && (e.message || e.errMsg || e.code)) || '未知错误'
    return { ok: false, message: String(raw).slice(0, 160) }
  }
}

// 解除当前流程的房间绑定：下次进入会生成新房间号，旧分享链接不再指向新进度
export function forgetRoom(flowId) {
  if (!flowId) return
  try {
    localStorage.removeItem(LS_ROOMMAP_PREFIX + flowId)
  } catch {
    /* ignore */
  }
}

// 删除云端房间文档（换号时使用）：返回 true 表示删除成功或房间本就不存在
export async function removeRoom(roomCode) {
  if (!roomCode) return false
  try {
    const app = await ensureCloudbase()
    await app.database().collection(COLLECTION).doc(roomCode).remove()
    return true
  } catch (e) {
    console.warn('[sync] 删除云端旧房间失败', e)
    return false
  }
}

// 构造子女视图链接（hash 路由 + 相对 base，兼容子路径部署）
export function buildWatchUrl(roomCode, flowId) {
  if (typeof window === 'undefined') return ''
  const base = window.location.origin + window.location.pathname
  return `${base}#/watch/${encodeURIComponent(roomCode)}?flow=${encodeURIComponent(flowId)}`
}

// 构造「同一个房间」的操作端链接，分享给爸妈时进度才能对得上
export function buildGuideUrl(flowId, roomCode) {
  if (typeof window === 'undefined') return ''
  const base = window.location.origin + window.location.pathname
  return `${base}#/guide/${encodeURIComponent(flowId)}?room=${encodeURIComponent(roomCode)}`
}
