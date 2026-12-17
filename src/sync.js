import { ref } from 'vue'

// 腾讯云 CloudBase 环境 ID（用户的小程序云开发环境，已开通文档型数据库）
const CLOUDBASE_ENV = 'decade-d9gavnjjjeede7c27'
const CHANNEL_NAME = 'bama-sync'
// 房间号长度：32 个字符里取 10 位，避免被枚举后批量读取他人房间
export const ROOM_CODE_LENGTH = 10
// 房间号字符集：去掉易混淆的 0/O/1/I，导出供单测引用同一份规则（避免测试自证）
export const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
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
    // 子女发给爸妈屏幕的一句操作提示（发到房间后由操作端大字展示并朗读）
    guidanceText: typeof o.guidanceText === 'string' && o.guidanceText ? o.guidanceText : null,
    guidanceAt: typeof o.guidanceAt === 'number' && o.guidanceAt > 0 ? o.guidanceAt : null,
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
    r.resetAt || '',
    r.guidanceText || '',
    r.guidanceAt || ''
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
// SDK 加载、匿名登录、调用云函数任何一步失败都不抛错，交由外层降级到本地。
// 客户端不直连数据库：所有读写都走 room 云函数，只能按房间号精确访问，
// 无法枚举 progress 集合（数据库安全规则应为 read:false, write:false）。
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
  let cloudApp = null
  let pollTimer = null
  let pollDelay = 2000
  let pollFailures = 0
  let cloudReady = false
  let lastCloudKey = null
  let connectPromise = null
  let idleHandle = null
  let visibilityBound = false
  // 本地有改动还没成功写上云端：恢复云端后要补写一次
  let dirty = false
  // 业务校验/限流被拒不代表云端不可用：不能因此把同步永久降级成「本地演示」
  const BUSINESS_CODES = new Set(['RATE_LIMIT', 'BAD_ROOM_DATA', 'BAD_ROOM', 'BAD_ACTION'])

  // 统一走 room 云函数：只按房间号精确访问，不暴露数据库集合
  async function callRoom(action, payload) {
    const res = await cloudApp.callFunction({
      name: 'room',
      data: { action, roomCode, ...payload }
    })
    const out = res && res.result
    if (!out || !out.ok) {
      const code = (out && out.code) || 'CALL_FAILED'
      throw new Error(`${code}: ${(out && out.message) || '云函数调用失败'}`)
    }
    return out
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
    // 本地已被云端快照覆盖，没有待补写的改动了
    dirty = false
  }

  async function pullOnce() {
    if (!cloudApp) return null
    const out = await callRoom('get')
    applyDocs(out.room ? [out.room] : [])
    return out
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
      // 轮询成功说明云端已恢复：把模式切回云端，并补写掉线期间积累的本地改动
      // 只在「从本地恢复回云端」这一刻补写，避免被业务校验拒绝的快照每 2 秒重发一次
      if (cloudApp && !cloudReady) {
        cloudReady = true
        mode.value = 'cloud'
        if (dirty) scheduleCloudWrite(buildCloudDoc(local.getCurrent()))
      }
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
        cloudApp = await ensureCloudbase()
        // 直接拉取当前房间作为连通性检查（room 云函数内部只按 _id 精确查询）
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
        schedulePoll(pollDelay)
      } catch (e) {
        console.error('[sync] 云端不可用，已降级本地', e)
        cloudApp = null
        cloudReady = false
        mode.value = 'local'
        // 允许之后再次点击「邀请/分享」时重试连接，而不是一直用失败的 Promise
        connectPromise = null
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

  // 只提交房间内容；expireAt / photoExpireAt 由 room 云函数按服务器时间统一写入
  function buildCloudDoc(next) {
    return {
      flowId,
      roomCode,
      ...normalizeRoom(next),
      updatedAt: Date.now()
    }
  }

  // 记录最后一次云端写入，destroy() 时可以被调用方等待，避免换号删除旧房间后被延迟写回
  let writePromise = Promise.resolve()
  function flushCloudWrite() {
    if (!pendingDoc || !cloudApp) return writePromise
    const doc = pendingDoc
    pendingDoc = null
    writePromise = callRoom('set', { room: doc })
      .then(() => {
        lastCloudKey = roomKey(doc)
        dirty = false
      })
      .catch((e) => {
        const code = String((e && e.message) || '').split(':')[0]
        console.error('[sync] 云端写入失败', e)
        // 被限流或字段校验拒绝：云端本身没问题，保持云端模式等下次写入重试
        if (BUSINESS_CODES.has(code)) return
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
    dirty = true
    if (cloudReady && cloudApp) scheduleCloudWrite(buildCloudDoc(next))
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
      writeRoom({ photo: null, photoStatus: null, photoReply: null, photoStepId: null, photoAt: null })
    },
    // 把爸妈当前所在步骤同步给子女端
    setCurrentStep(stepId) {
      writeRoom({ currentStepId: stepId || null })
    },
    // 子女发给爸妈屏幕的一句操作提示：写入后操作端会弹大字卡片并朗读
    setGuidance(text) {
      const clean = typeof text === 'string' ? text.trim().slice(0, 160) : ''
      if (!clean) return
      writeRoom({ guidanceText: clean, guidanceAt: Date.now() })
    },
    clearGuidance() {
      writeRoom({ guidanceText: null, guidanceAt: null })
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
        guidanceText: null,
        guidanceAt: null,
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
// 生成房间号：导出给单测直接调用，验证的是生产代码本身而不是测试里复制的一份规则
export function genRoomCode() {
  const chars = ROOM_CHARS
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

// 删除云端房间文档（换号时使用）：走 room 云函数，返回 true 表示删除成功
export async function removeRoom(roomCode) {
  if (!roomCode) return false
  try {
    const app = await ensureCloudbase()
    const res = await app.callFunction({ name: 'room', data: { action: 'remove', roomCode } })
    return !!(res && res.result && res.result.ok)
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
