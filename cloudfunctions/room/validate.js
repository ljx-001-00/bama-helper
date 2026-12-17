// room 云函数的输入校验与文档构造：不依赖数据库 SDK，方便本地单测
const ROOM_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000
const PHOTO_RETENTION_MS = 72 * 60 * 60 * 1000
const MAX_PHOTO_CHARS = 400000
const MAX_STEPS = 60
const MAX_ID = 40

function isRoomCode(v) {
  return typeof v === 'string' && ROOM_CODE_RE.test(v)
}

function text(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : ''
}

function nullableText(v, max) {
  if (typeof v !== 'string') return null
  const t = v.slice(0, max)
  return t || null
}

function nullableTime(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : null
}

// 只接受白名单字段，返回 { room } 或 { error }
function sanitizeRoom(input) {
  if (!input || typeof input !== 'object') return { error: 'room 必须是对象' }
  const doneIds = Array.isArray(input.doneIds)
    ? [
        ...new Set(
          input.doneIds
            .filter((id) => typeof id === 'string' && id)
            .map((id) => id.slice(0, MAX_ID))
        )
      ].slice(0, MAX_STEPS)
    : []
  const photo = typeof input.photo === 'string' && input.photo ? input.photo : null
  if (photo) {
    if (!photo.startsWith('data:image/')) return { error: '照片格式不合法' }
    if (photo.length > MAX_PHOTO_CHARS) return { error: '照片太大' }
  }
  return {
    room: {
      doneIds,
      photo,
      photoStatus: ['waiting', 'approved', 'retake'].includes(input.photoStatus) ? input.photoStatus : null,
      photoReply: nullableText(input.photoReply, 200),
      photoStepId: nullableText(input.photoStepId, MAX_ID),
      photoAt: nullableTime(input.photoAt),
      currentStepId: nullableText(input.currentStepId, MAX_ID),
      guidanceText: nullableText(input.guidanceText, 160),
      guidanceAt: nullableTime(input.guidanceAt),
      helpAt: nullableTime(input.helpAt),
      resetAt: nullableTime(input.resetAt),
      rev: typeof input.rev === 'number' && input.rev >= 0 ? Math.min(Math.floor(input.rev), 1e9) : 0
    }
  }
}

// 服务端统一写过期时间，不信任客户端传来的 expireAt / photoExpireAt
function buildDoc({ flowId, roomCode, room, now = Date.now() }) {
  const { room: clean, error } = sanitizeRoom(room)
  if (error) return { error }
  return {
    doc: {
      flowId: text(flowId, 60),
      roomCode,
      ...clean,
      updatedAt: now,
      expireAt: now + RETENTION_MS,
      photoExpireAt: clean.photo ? now + PHOTO_RETENTION_MS : null
    }
  }
}

module.exports = {
  isRoomCode,
  sanitizeRoom,
  buildDoc,
  RETENTION_MS,
  PHOTO_RETENTION_MS,
  MAX_PHOTO_CHARS
}
