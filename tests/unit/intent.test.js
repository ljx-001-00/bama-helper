import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { matchFlows, normalizeQuery } from '../../src/intent.js'

const here = dirname(fileURLToPath(import.meta.url))
const flows = JSON.parse(readFileSync(resolve(here, '../../src/data/flows.json'), 'utf8')).flows

function topId(query) {
  const hits = matchFlows(query, flows, 3)
  return hits.length ? hits[0].flow.id : null
}

test('找事项：每个流程都有 keywords 数组，便于意图匹配', () => {
  for (const f of flows) {
    assert.ok(Array.isArray(f.keywords) && f.keywords.length > 0, `${f.id} 缺少 keywords`)
  }
})

test('找事项：老人常见口语能匹配到对应流程', () => {
  assert.equal(topId('每年领养老金刷脸'), 'pension-certification')
  assert.equal(topId('去外地看病要怎么备案'), 'cross-region-medical')
  assert.equal(topId('医保卡上的二维码怎么弄'), 'medical-voucher')
  assert.equal(topId('今年医保费怎么交'), 'resident-medical-payment')
  assert.equal(topId('社保卡丢了'), 'card-replacement')
  assert.equal(topId('80岁补贴'), 'elderly-allowance')
  assert.equal(topId('养老金想换一张银行卡'), 'pension-bank-change')
  assert.equal(topId('去医院看病怎么约号'), 'hospital-appointment')
  assert.equal(topId('到了60岁怎么领养老钱'), 'pension-claim')
  assert.equal(topId('老年公交卡年审'), 'senior-card-renewal')
})

test('找事项：无意义或空白输入不误匹配', () => {
  assert.equal(matchFlows('', flows).length, 0)
  assert.equal(matchFlows('   ？！  ', flows).length, 0)
  assert.equal(matchFlows('外星人入侵', flows).length, 0)
  assert.equal(normalizeQuery(' 社保 认证。'), '社保认证')
})
