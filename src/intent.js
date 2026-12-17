// 首页「不知道办哪个？打字/说话问问」的本地意图匹配：
// 不依赖网络和 API Key，老人说得口语化也能命中；命中多个时按相关度排序。
export function normalizeQuery(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[\s，。？！,.?!"'“”‘’、;；:：()（）【】[\]]/g, '')
}

export function scoreFlow(query, flow) {
  const q = normalizeQuery(query)
  if (!q || !flow) return 0
  let score = 0
  const terms = [...(flow.keywords || []), flow.title, flow.subtitle].filter(Boolean)
  for (const raw of terms) {
    const t = normalizeQuery(raw)
    if (!t) continue
    if (q.includes(t)) {
      // 命中的关键词越长，说明意图越明确
      score += Math.max(2, t.length * 2)
    } else if (q.length >= 2 && t.includes(q)) {
      // 老人只说了几个字（如“社保”“医保”），也算弱命中
      score += q.length
    }
  }
  return score
}

export function matchFlows(query, flows, limit = 3) {
  const list = Array.isArray(flows) ? flows : []
  return list
    .map((flow, index) => ({ flow, index, score: scoreFlow(query, flow) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
}
