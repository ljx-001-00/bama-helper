// 子女端「让 AI 看看」：调用智谱 GLM-4V-Flash 识别照片里的手机页面，给出面向老人的短建议
// 环境变量：ZHIPU_API_KEY（在云函数配置里填写，不要写进代码或前端）
const https = require('https')

const API_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
const MODEL = 'glm-4v-flash'
// 约 300KB：客户端压缩后只有 50-90KB，收紧上限避免被当作免费图片转发通道
const MAX_IMAGE_CHARS = 400000
// 调用限流：同一调用方每分钟 10 次、每天 100 次（内存计数，冷启动会重置，属尽力而为）
const RATE_WINDOW_MS = 60 * 1000
const RATE_MAX_PER_WINDOW = 10
const RATE_DAY_MS = 24 * 60 * 60 * 1000
const RATE_MAX_PER_DAY = 100
const RATE_MAX_KEYS = 2000

const buckets = new Map()

function rateLimit(key) {
  const now = Date.now()
  let b = buckets.get(key)
  if (!b) {
    if (buckets.size >= RATE_MAX_KEYS) buckets.clear()
    b = { windowStart: now, windowCount: 0, dayStart: now, dayCount: 0 }
    buckets.set(key, b)
  }
  if (now - b.dayStart >= RATE_DAY_MS) {
    b.dayStart = now
    b.dayCount = 0
  }
  if (now - b.windowStart >= RATE_WINDOW_MS) {
    b.windowStart = now
    b.windowCount = 0
  }
  if (b.dayCount >= RATE_MAX_PER_DAY) {
    return { ok: false, code: 'RATE_LIMIT_DAY', message: '今天用得太多啦，明天再试' }
  }
  if (b.windowCount >= RATE_MAX_PER_WINDOW) {
    return { ok: false, code: 'RATE_LIMIT', message: '用得有点快，请一分钟后再试' }
  }
  b.dayCount += 1
  b.windowCount += 1
  return null
}

// 限制进入提示词的文本长度，避免被塞入超长内容
function clip(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : ''
}

function postJson(url, body, headers, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(JSON.stringify(body))
    const req = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': payload.length,
          ...headers
        }
      },
      (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          raw += chunk
        })
        res.on('end', () => resolve({ status: res.statusCode, body: raw }))
      }
    )
    req.on('error', reject)
    req.setTimeout(timeoutMs, () => req.destroy(new Error('upstream timeout')))
    req.write(payload)
    req.end()
  })
}

function buildPrompt({ flowTitle, stepTitle, stepDetail }) {
  const lines = ['你是在帮老人用手机办事的助手，语气要像家人，别用专业术语。']
  if (flowTitle) lines.push(`老人正在办理：${flowTitle}`)
  if (stepTitle) lines.push(`当前步骤：${stepTitle}`)
  if (stepDetail) lines.push(`这一步的说明：${stepDetail}`)
  lines.push(
    '下面是老人拍来的手机屏幕照片。请用 2 到 3 句普通话、总共 60 字以内回答：',
    '1) 画面大概是什么页面；2) 拍得清不清楚；3) 下一步该点哪里，或者需要重拍（比如有反光、字太小）。',
    '只描述画面里真实能看到的内容，不要编造按钮。'
  )
  return lines.join('\n')
}

exports.main = async (event = {}) => {
  const apiKey = process.env.ZHIPU_API_KEY
  if (!apiKey) {
    return { ok: false, code: 'NO_KEY', message: '云函数未配置 ZHIPU_API_KEY' }
  }
  // 按调用方身份限流：优先 uid / openId，其次客户端 IP，都没有时归入 anon 共享桶
  const info = event.userInfo || {}
  const caller = String(info.uid || info.openId || info.customUserId || info.clientIP || 'anon')
  const limited = rateLimit(caller)
  if (limited) return limited

  const image = event.image
  if (!image || typeof image !== 'string') {
    return { ok: false, code: 'NO_IMAGE', message: '缺少照片数据' }
  }
  // 只接受前端压缩后的图片 dataURL，拒绝把本函数当作任意转发通道
  if (!image.startsWith('data:image/')) {
    return { ok: false, code: 'BAD_IMAGE', message: '照片格式不对，请重新拍照' }
  }
  if (image.length > MAX_IMAGE_CHARS) {
    return { ok: false, code: 'TOO_LARGE', message: '照片太大，请压缩后重试' }
  }

  let res
  try {
    res = await postJson(
      API_URL,
      {
        model: MODEL,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: image } },
              {
                type: 'text',
                text: buildPrompt({
                  flowTitle: clip(event.flowTitle, 60),
                  stepTitle: clip(event.stepTitle, 60),
                  stepDetail: clip(event.stepDetail, 200)
                })
              }
            ]
          }
        ],
        temperature: 0.2
      },
      { Authorization: `Bearer ${apiKey}` }
    )
  } catch (e) {
    console.error('[aiHint] 请求失败', e && e.message)
    return { ok: false, code: 'NETWORK', message: '模型服务暂时不可用' }
  }

  if (res.status !== 200) {
    console.error(`[aiHint] 上游 ${res.status}`, String(res.body).slice(0, 200))
    return { ok: false, code: `UPSTREAM_${res.status}`, message: '模型返回异常' }
  }

  let text = ''
  try {
    const data = JSON.parse(res.body)
    text = (data.choices && data.choices[0] && data.choices[0].message.content) || ''
  } catch (e) {
    console.error('[aiHint] 解析失败', e && e.message)
  }
  const clean = String(text).trim().slice(0, 200)
  if (!clean) return { ok: false, code: 'EMPTY', message: '模型没有返回内容' }
  return { ok: true, text: clean }
}
