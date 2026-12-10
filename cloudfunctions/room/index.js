// 房间读写云函数：客户端不直连数据库，只能按房间号精确 get / set / remove，
// 因此无法枚举整个 progress 集合。数据库安全规则应设为 read:false, write:false。
const tcb = require('@cloudbase/node-sdk')
const { isRoomCode, buildDoc } = require('./validate')

const app = tcb.init({ env: tcb.SYMBOL_CURRENT_ENV })
const db = app.database()

const RATE_WINDOW_MS = 60 * 1000
const RATE_MAX_READ = 90 // 轮询约 30 次/分钟，留余量
const RATE_MAX_WRITE = 120
const RATE_MAX_KEYS = 5000

const buckets = new Map()

function rateLimit(key, max) {
  const now = Date.now()
  let b = buckets.get(key)
  if (!b) {
    if (buckets.size >= RATE_MAX_KEYS) buckets.clear()
    b = { start: now, count: 0 }
    buckets.set(key, b)
  }
  if (now - b.start >= RATE_WINDOW_MS) {
    b.start = now
    b.count = 0
  }
  if (b.count >= max) return { ok: false, code: 'RATE_LIMIT', message: '操作太频繁，请稍后再试' }
  b.count += 1
  return null
}

function callerOf(event) {
  const info = event.userInfo || {}
  return String(info.uid || info.openId || info.customUserId || info.clientIP || 'anon')
}

exports.main = async (event = {}) => {
  const action = event.action
  const roomCode = event.roomCode
  if (!isRoomCode(roomCode)) {
    return { ok: false, code: 'BAD_ROOM', message: '房间号不合法' }
  }
  if (action !== 'get' && action !== 'set' && action !== 'remove') {
    return { ok: false, code: 'BAD_ACTION', message: '不支持的操作' }
  }
  const limited = rateLimit(`${callerOf(event)}:${action}`, action === 'get' ? RATE_MAX_READ : RATE_MAX_WRITE)
  if (limited) return limited

  try {
    if (action === 'get') {
      let doc = null
      try {
        const res = await db.collection('progress').doc(roomCode).get()
        const data = res && res.data
        doc = Array.isArray(data) ? data[0] : data
      } catch (e) {
        // 房间还没有数据属于正常空状态
        if (!(e && e.code === 'DOCUMENT_NOT_FOUND')) throw e
      }
      return { ok: true, room: doc || null }
    }

    if (action === 'set') {
      const { doc, error } = buildDoc({ flowId: event.flowId, roomCode, room: event.room })
      if (error) return { ok: false, code: 'BAD_ROOM_DATA', message: error }
      await db.collection('progress').doc(roomCode).set(doc)
      return { ok: true, updatedAt: doc.updatedAt, expireAt: doc.expireAt, photoExpireAt: doc.photoExpireAt }
    }

    const res = await db.collection('progress').doc(roomCode).remove()
    return { ok: true, removed: (res && res.deleted) || 0 }
  } catch (e) {
    console.error('[room]', action, e && e.message)
    return { ok: false, code: 'DB_ERROR', message: '云端暂时不可用' }
  }
}
