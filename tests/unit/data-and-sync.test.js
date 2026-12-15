import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

// 直接引用生产代码里的规则，而不是在测试里复制一份（复制 = 自证，生产代码改了测试也发现不了）
import { genRoomCode, ROOM_CHARS, ROOM_CODE_LENGTH } from '../../src/sync.js'

const here = dirname(fileURLToPath(import.meta.url))
const flowsData = JSON.parse(readFileSync(resolve(here, '../../src/data/flows.json'), 'utf8'))
const flows = flowsData.flows

test('流程数据：10 个流程且 id 唯一', () => {
  assert.equal(flows.length, 10)
  const ids = flows.map((f) => f.id)
  assert.equal(new Set(ids).size, ids.length, '存在重复的流程 id')
})

test('流程数据：每个流程字段完整', () => {
  for (const f of flows) {
    for (const key of ['id', 'title', 'subtitle', 'icon', 'source', 'steps']) {
      assert.ok(f[key], `${f.id} 缺少字段 ${key}`)
    }
    assert.ok(typeof f.needsVerify === 'boolean', `${f.id} 的 needsVerify 应为布尔值`)
    assert.ok(f.region, `${f.id} 缺少 region`)
    assert.ok(f.verifiedAt, `${f.id} 缺少 verifiedAt`)
    assert.ok(f.policyVersion, `${f.id} 缺少 policyVersion`)
    assert.ok(f.steps.length >= 5, `${f.id} 步骤过少`)
  }
})

test('流程数据：每个步骤有说明、口语话术和示意图', () => {
  for (const f of flows) {
    const stepIds = f.steps.map((s) => s.id)
    assert.equal(new Set(stepIds).size, stepIds.length, `${f.id} 存在重复的步骤 id`)
    for (const s of f.steps) {
      assert.ok(s.id && s.title && s.detail && s.script, `${f.id}/${s.id} 字段不完整`)
      assert.ok(typeof s.image === 'string' && s.image.length > 0, `${f.id}/${s.id} 缺少示意图`)
    }
  }
})

test('流程数据：需要刷脸的流程与不需要的都有，避免一刀切', () => {
  const verify = flows.filter((f) => f.needsVerify).length
  assert.ok(verify > 0 && verify < flows.length, 'needsVerify 不应全为 true 或全为 false')
})

test('流程数据：刷脸标识与步骤文案一致', () => {
  for (const f of flows) {
    const text = f.steps.map((s) => `${s.title}${s.detail}${s.script}`).join('')
    const mentioned = /刷脸|人脸/.test(text)
    if (f.needsVerify) {
      assert.ok(mentioned, `${f.id} 标记了可能需要刷脸，但步骤里一次都没提到`)
    } else {
      assert.ok(!mentioned, `${f.id} 没有标记刷脸，但步骤里提到了刷脸/人脸`)
    }
  }
})

test('房间号：10 位且只用易辨识字符（直接调用生产代码 genRoomCode）', () => {
  const charset = new Set(ROOM_CHARS)
  // 校验字符集本身：32 个易辨识字符，不含 0/1/O/I
  assert.equal(ROOM_CHARS.length, 32, '字符集应为 32 个易辨识字符')
  assert.ok(!/[01OI]/.test(ROOM_CHARS), '字符集不应包含易混淆的 0/1/O/I')
  // 校验生产函数的输出：长度、字符合法、多次生成不完全相同（排除常量返回）
  const seen = new Set()
  for (let i = 0; i < 500; i++) {
    const code = genRoomCode()
    assert.equal(code.length, ROOM_CODE_LENGTH, `房间号长度应为 10，实际 ${code.length}`)
    for (const ch of code) assert.ok(charset.has(ch), `出现了不该有的字符 ${ch}`)
    seen.add(code)
  }
  assert.ok(seen.size > 1, 'genRoomCode 多次生成结果不应完全相同')
})

test('同步层：房间号持久化与分享链接构造', async () => {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  }
  globalThis.window = {
    location: { origin: 'https://ljx-001-00.github.io', pathname: '/bama-helper/' }
  }

  const { getRoomCode, buildWatchUrl, buildGuideUrl, bindRoom } = await import('../../src/sync.js')

  const code = getRoomCode('pension-certification')
  assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/)
  // 同一流程再次读取应拿到同一个房间号（持久化生效）
  assert.equal(getRoomCode('pension-certification'), code)
  // 不同流程拿到不同房间号
  assert.notEqual(getRoomCode('medical-voucher'), code)

  assert.equal(
    buildWatchUrl(code, 'pension-certification'),
    `https://ljx-001-00.github.io/bama-helper/#/watch/${code}?flow=pension-certification`
  )
  assert.equal(
    buildGuideUrl('pension-certification', code),
    `https://ljx-001-00.github.io/bama-helper/#/guide/pension-certification?room=${code}`
  )

  // 从分享链接进入后，房间号要绑定回本设备
  bindRoom('medical-voucher', 'ABCDEFGHJK')
  assert.equal(getRoomCode('medical-voucher'), 'ABCDEFGHJK')

  delete globalThis.localStorage
  delete globalThis.window
})
