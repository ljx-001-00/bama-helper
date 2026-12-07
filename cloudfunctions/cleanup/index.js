// 定时清理过期房间：删除 expireAt 已过期的文档，并兜底清理 90 天未更新的旧文档
const tcb = require('@cloudbase/node-sdk')

const app = tcb.init({ env: tcb.SYMBOL_CURRENT_ENV })
const db = app.database()
const _ = db.command
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000

exports.main = async () => {
  const now = Date.now()
  const res = await db
    .collection('progress')
    .where(
      _.or([
        { expireAt: _.lt(now) },
        { expireAt: _.exists(false), updatedAt: _.lt(now - RETENTION_MS) }
      ])
    )
    .remove()
  const removed = (res && res.deleted) || 0
  console.log(`[cleanup] removed ${removed} expired rooms`)
  return { removed, at: now }
}
