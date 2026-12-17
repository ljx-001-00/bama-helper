import { test } from 'node:test'
import assert from 'node:assert/strict'
import validate from '../../cloudfunctions/room/validate.js'

const { isRoomCode, sanitizeRoom, buildDoc, RETENTION_MS, PHOTO_RETENTION_MS } = validate
const CODE = 'ABCDEFGHJK'

test('room 云函数：房间号格式校验', () => {
  assert.equal(isRoomCode(CODE), true)
  assert.equal(isRoomCode('abcdefghjk'), false, '小写不应通过')
  assert.equal(isRoomCode('ABCDEFGHJ1'), false, '字符集外的 1 不应通过')
  assert.equal(isRoomCode('ABCDEFGHJ'), false, '长度不足不应通过')
  assert.equal(isRoomCode(null), false)
  assert.equal(isRoomCode({}), false)
})

test('room 云函数：字段白名单与照片校验', () => {
  const ok = sanitizeRoom({
    doneIds: ['a', 'a', 'b'],
    photo: null,
    photoStatus: 'waiting',
    photoReply: 'x'.repeat(300),
    evil: 'should be dropped'
  })
  assert.equal(ok.error, undefined)
  assert.deepEqual(ok.room.doneIds, ['a', 'b'], '重复步骤应去重')
  assert.equal(ok.room.photoReply.length, 200, '回复应截断到 200 字')
  assert.equal('evil' in ok.room, false, '非白名单字段不应保留')

  // 子女发给爸妈的提示：属于白名单，文本截断到 160 字
  const guided = sanitizeRoom({ guidanceText: 'x'.repeat(200), guidanceAt: 1700000000000 })
  assert.equal(guided.room.guidanceText.length, 160, '提示文本应截断到 160 字')
  assert.equal(guided.room.guidanceAt, 1700000000000)

  assert.equal(sanitizeRoom({ photo: 'http://example.com/a.jpg' }).error, '照片格式不合法')
  assert.equal(
    sanitizeRoom({ photo: `data:image/jpeg;base64,${'A'.repeat(400001)}` }).error,
    '照片太大'
  )
})

test('room 云函数：服务端写入 90 天/72 小时过期时间', () => {
  const now = 1700000000000
  const { doc } = buildDoc({
    flowId: 'pension-certification',
    roomCode: CODE,
    room: { doneIds: ['pc-1'], photo: 'data:image/jpeg;base64,AAA', expireAt: 1 },
    now
  })
  assert.equal(doc.expireAt, now + RETENTION_MS)
  assert.equal(doc.photoExpireAt, now + PHOTO_RETENTION_MS)
  assert.equal(doc.updatedAt, now, '更新时间应以服务器为准')
  assert.equal(doc.expireAt > now, true, '客户端传入的 expireAt 不应生效')

  const noPhoto = buildDoc({ flowId: 'x', roomCode: CODE, room: { doneIds: [] }, now }).doc
  assert.equal(noPhoto.photoExpireAt, null)
})
