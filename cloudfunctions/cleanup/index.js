// 定时清理：先清超过 72 小时的照片字段（保留进度），再删 90 天到期的整份房间文档
const tcb = require('@cloudbase/node-sdk')

const app = tcb.init({ env: tcb.SYMBOL_CURRENT_ENV })
const db = app.database()
const _ = db.command
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000
const PHOTO_RETENTION_MS = 72 * 60 * 60 * 1000

// 只清照片相关字段，不动 doneIds / updatedAt，避免把 90 天房间有效期往后顺延
const EMPTY_PHOTO = {
  photo: null,
  photoStatus: null,
  photoReply: null,
  photoStepId: null,
  photoAt: null,
  photoExpireAt: null
}

function updatedCount(res) {
  if (!res) return 0
  return res.updated || res.modified || (res.stats && (res.stats.updated || res.stats.modified)) || 0
}

exports.main = async () => {
  const now = Date.now()

  // 1) 照片到期：有 photoExpireAt 的按它判断；历史文档没有该字段的，用 photoAt + 72 小时兜底
  let photosCleared = 0
  try {
    const res = await db
      .collection('progress')
      .where(
        _.or([
          { photoExpireAt: _.lt(now) },
          { photo: _.exists(true), photoExpireAt: _.exists(false), photoAt: _.lt(now - PHOTO_RETENTION_MS) }
        ])
      )
      .update(EMPTY_PHOTO)
    photosCleared = updatedCount(res)
  } catch (e) {
    console.error('[cleanup] 清理过期照片失败', e && e.message)
  }

  // 2) 整份房间到期：expireAt 已过期，或没有 expireAt 的历史文档超过 90 天未更新
  let removed = 0
  try {
    const res = await db
      .collection('progress')
      .where(
        _.or([
          { expireAt: _.lt(now) },
          { expireAt: _.exists(false), updatedAt: _.lt(now - RETENTION_MS) }
        ])
      )
      .remove()
    removed = (res && res.deleted) || 0
  } catch (e) {
    console.error('[cleanup] 删除过期房间失败', e && e.message)
  }

  console.log(`[cleanup] photos cleared ${photosCleared}, rooms removed ${removed}`)
  return { photosCleared, removed, at: now }
}
