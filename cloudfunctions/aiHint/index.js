// 子女端「让 AI 看看」：调用智谱 GLM-4V-Flash 识别照片里的手机页面，给出面向老人的短建议
// 环境变量：ZHIPU_API_KEY（在云函数配置里填写，不要写进代码或前端）
const https = require('https')

const API_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
const MODEL = 'glm-4v-flash'
// 约 1.6MB，避免函数超时与调用费用失控
const MAX_IMAGE_CHARS = 2200000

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
  const { image, flowTitle, stepTitle, stepDetail } = event
  if (!image || typeof image !== 'string') {
    return { ok: false, code: 'NO_IMAGE', message: '缺少照片数据' }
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
              { type: 'text', text: buildPrompt({ flowTitle, stepTitle, stepDetail }) }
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
