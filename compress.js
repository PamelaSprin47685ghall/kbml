'use strict'

// KBML Compressor — SAM → Greedy Macro Selection → 迭代优化
//
// 核心思路：候选宏按净收益排序，贪心选择非重叠出现，迭代优化直到收敛
//
// 对每个候选宏，计算在文本中能非重叠使用的最大次数，
// 然后按实际收益排序，逐个选取。

function escapeStr(s) {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '$') out += '$$'
    else if (c === '(') out += '$('
    else if (c === ')') out += '$)'
    else out += c
  }
  return out
}

// ── SAM ──────────────────────────────────────────────────────────
class Node {
  constructor(len) {
    this.len = len; this.link = -1; this.next = new Map()
    this.endpos = []; this.freq = 0
  }
}

function buildSAM(text) {
  const nodes = [new Node(0)]
  let last = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const cur = nodes.length
    nodes.push(new Node(nodes[last].len + 1))
    nodes[cur].endpos = [i]; nodes[cur].freq = 1
    let p = last
    while (p !== -1 && !nodes[p].next.has(ch)) { nodes[p].next.set(ch, cur); p = nodes[p].link }
    if (p === -1) nodes[cur].link = 0
    else {
      const q = nodes[p].next.get(ch)
      if (nodes[p].len + 1 === nodes[q].len) nodes[cur].link = q
      else {
        const cl = nodes.length
        const cn = new Node(nodes[p].len + 1)
        cn.next = new Map(nodes[q].next); cn.link = nodes[q].link
        cn.endpos = []; cn.freq = 0
        nodes.push(cn)
        while (p !== -1 && nodes[p].next.get(ch) === q) { nodes[p].next.set(ch, cl); p = nodes[p].link }
        nodes[q].link = cl; nodes[cur].link = cl
      }
    }
    last = cur
  }
  const order = [...Array(nodes.length).keys()].sort((a, b) => nodes[b].len - nodes[a].len)
  for (const v of order) {
    if (v === 0) continue
    const lk = nodes[v].link
    if (lk !== -1) { nodes[lk].endpos.push(...nodes[v].endpos); nodes[lk].freq += nodes[v].freq }
  }
  for (const n of nodes) n.endpos.sort((a, b) => a - b)
  return nodes
}

// ── 候选 ─────────────────────────────────────────────────────────
const TAX = 8

function findExact(nodes, textLen) {
  const list = []
  for (let v = 1; v < nodes.length; v++) {
    const { len, freq, endpos } = nodes[v]
    const net = len * freq - (3 + len + 2 * freq)
    if (net >= TAX && len <= textLen) {
      list.push({ len, freq, net, endpos, defChars: 3 + len, callChars: 2 })
    }
  }
  return list
}

function assignNames(arr) {
  const sorted = [...arr].sort((a, b) => b.net - a.net)
  const max = Math.min(sorted.length, 26 * 26)
  const keep = sorted.slice(0, max)
  for (let i = 0; i < keep.length; i++) {
    if (i < 26) {
      keep[i].name = String.fromCharCode(97 + i); keep[i].callChars = 2
    } else {
      const a = Math.floor((i - 26) / 26); const b = (i - 26) % 26
      keep[i].name = String.fromCharCode(97 + a, 97 + b); keep[i].callChars = 3
    }
  }
  return keep
}

// ── 贪心选择 ─────────────────────────────────────────────────────
// 对文本中每个位置，记录是否已被宏覆盖，以及被哪个宏覆盖
// greedySelect 在所有候选宏中选择最具收益的组合

function countNonOverlap(endpos, len, covered, T) {
  // 在 endpos 列表中找出能非重叠放置的所有位置
  // 每个位置 start = ep - len + 1
  // 覆盖范围 [start, ep]
  //
  // 限制：不能分裂转义序列 $$ $（$） — 覆盖范围必须要么包含整个
  // 转义序列要么不碰它
  const starts = []
  for (const ep of endpos) {
    const s = ep - len + 1
    if (s < 0) continue
    // 拒绝从中切开转义序列：开头紧跟在 $ 后（属于 $$ / $( / $) 的第二字）
    if (s > 0 && T[s - 1] === '$' && '$$()'.includes(T[s])) continue
    // 拒绝结尾劈开转义序列：结尾在 $ 处（后还有转义第二字）
    if (T[ep] === '$' && ep + 1 < T.length && '$$()'.includes(T[ep + 1])) continue
    // 检查这个位置是否已被覆盖
    let ok = true
    for (let j = s; j <= ep; j++) {
      if (covered[j]) { ok = false; break }
    }
    if (ok) starts.push({ start: s, end: ep })
  }
  // 贪心取最早的不重叠位置
  const taken = []
  let lastEnd = -1
  for (const { start, end } of starts) {
    if (start > lastEnd) {
      taken.push({ start, end })
      lastEnd = end
    }
  }
  return taken
}

function greedyEncode(T, macros) {
  // T: 转义后文本
  // 输出：宏定义列表、主体段列表
  const N = T.length
  const covered = new Array(N).fill(false)
  const used = [] // 被选中的宏

  // 按净收益排序（从高到低）
  const candidates = [...macros].sort((a, b) => b.net - a.net)

  for (const m of candidates) {
    // 找出非重叠出现
    const occs = countNonOverlap(m.endpos, m.len, covered, T)
    if (occs.length === 0) continue

    // 净收益：len * count - defChars - callChars * count
    const net = m.len * occs.length - m.defChars - m.callChars * occs.length
    if (net < TAX) continue

    // 采纳这个宏
    m.occs = occs
    used.push(m)
    for (const { start, end } of occs) {
      for (let j = start; j <= end; j++) covered[j] = true
    }
  }

  // 生成 KBML
  // 宏定义
  const defs = used
    .sort((a, b) => a.name < b.name ? -1 : 1)
    .map(m => {
      const tmpl = T.slice(m.occs[0].start, m.occs[0].start + m.len)
      return `$${m.name}(${tmpl})`
    })
    .join('')

  // 主体：遍历文本，遇到宏覆盖就用 $name，否则输出原字符
  const body = []
  let i = 0
  while (i < N) {
    let found = false
    for (const m of used) {
      // 检查 i 是否在某个 occ 的起始位置
      for (const { start, end } of m.occs) {
        if (i === start) {
          body.push(`$${m.name}`)
          i = end + 1
          found = true
          break
        }
      }
      if (found) break
    }
    if (!found) {
      body.push(T[i])
      i++
    }
  }

  const kbml = defs + body.join('')
  return { kbml, used, body: body.join(''), defs }
}

// ── 剪枝迭代 ─────────────────────────────────────────────────────
function compress(input) {
  if (input.length < 4) return escapeStr(input)

  const T = escapeStr(input)
  const N = T.length
  if (N < 4) return T

  const sam = buildSAM(T)

  // 候选挖掘 + 命名
  let macros = assignNames(findExact(sam, N))
  if (macros.length === 0) return T

  // 贪心编码 + 迭代剪枝
  let best = T

  for (let iter = 0; iter < 10; iter++) {
    const { kbml, used } = greedyEncode(T, macros)
    if (kbml.length < best.length) best = kbml
    if (used.length === 0) break

    // 剔除被选用的宏中净收益为负的（理论与实际差异）
    let changed = false
    macros = macros.filter(m => {
      const u = used.find(x => x.name === m.name)
      if (!u) return true // 未使用的保留
      const net = m.len * u.occs.length - m.defChars - m.callChars * u.occs.length
      if (net < TAX) { changed = true; return false }
      return true
    })

    if (!changed) break
    if (macros.length === 0) break
  }

  return best.length < N ? best : T
}

module.exports = { compress, escapeStr, buildSAM, findExact, assignNames, TAX }
