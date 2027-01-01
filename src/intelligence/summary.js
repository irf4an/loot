// Local per-card summarization. Uses Chrome's on-device Summarizer only when
// already available (never triggers model downloads), else assets/potion.bin MMR, else TF MMR.
const summaryUrlOnlyRe = /^https?:\/\/\S+$/i
const summaryUrlRe = /https?:\/\/[^\s<>)"'\]}]+/gi
const summaryHashtagOnlyRe = /^#[\p{L}\p{N}_]+(?:\s+#[\p{L}\p{N}_]+)*$/u
const summaryBulletRe = /^(?:[-•*·]+|\d+[.)])\s+/
const summaryAbbrRe = /(?:^|\s)(?:jl|no|dr|mr|ms|mrs|prof|st|vs|etc|dll|dsb|dkk|[0-9]+)$/i
const summaryWordRe = /[\p{L}\p{N}]+/gu
const summarySpacesRe = /\s+/g

function extractSummaryFacts(item, fullText) {
  const visualLabels = imageLabels(item)
  const domains = []
  const seen = new Set()
  summaryUrlRe.lastIndex = 0
  let match
  while ((match = summaryUrlRe.exec(fullText)) !== null && domains.length < 2) {
    const raw = match[0].replace(/[.,;:!?]+$/,'')
    if (!URL.canParse(raw)) continue
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./,'')
    if (!host || /^(?:(?:m|web)\.)?facebook\.com$|^threads\.(?:com|net)$/.test(host) || seen.has(host)) continue
    seen.add(host)
    domains.push(host)
  }
  return {visualLabels, domains}
}

// Reject fragmented OCR only at summary time. Keep original text intact for search.
function noisySummaryOCR(line) {
  const words = line.match(summaryWordRe) || []
  if (!words.length) return true
  let fragments = 0, unusual = 0
  for (const word of words) {
    if (/^[a-z]$/i.test(word)) fragments++
    else if (/[a-z][A-Z]|[a-z]\d|\d[a-z]/.test(word) ||
        /^[a-z]{2,}$/.test(word) && !/[aeiouy]/.test(word)) unusual++
  }
  const symbols = Math.min(2,line.match(/[©®|~^]/g)?.length || 0)
  return fragments >= 3 && fragments * 6 >= words.length ||
    fragments + unusual + symbols >= Math.max(4, words.length * 0.3)
}

// Read saved content on demand only. Distribute a limited input budget across
// the entire attachment so the end of a long document still has a chance.
function summarySample(lines) {
  const size = lines.reduce((n,line)=>n+line.length+1,0)
  if (size <= 10000 && lines.length <= 50) return {text:lines.join('\n'),partial:false}
  const chunks = []
  for (const line of lines) {
    for (const sentence of splitLongLine(line)) {
      let start = 0
      while (sentence.length-start > 200) {
        const offset = sentence.slice(start,start+198).lastIndexOf(' ')
        let end = start + (offset>=100 ? offset : 198)
        if (/[\uD800-\uDBFF]/.test(sentence[end-1])) end--
        chunks.push((start ? '…' : '') + sentence.slice(start,end) + '…')
        start = end + (sentence[end]===' ' ? 1 : 0)
      }
      chunks.push((start ? '…' : '') + sentence.slice(start))
    }
  }
  const count = Math.min(chunks.length,48)
  const picked = count===chunks.length ? chunks :
    Array.from({length:count},(_,i)=>chunks[Math.round(i*(chunks.length-1)/(count-1))])
  return {text:picked.join('\n'),partial:true}
}

function transcriptLines(segments) {
  const lines = []
  let line = '', end = 0
  for (const {text,startMs,endMs} of segments) {
    if (line && (startMs-end > 2000 || line.length+text.length > 200 || /[.!?。！？]$/u.test(line))) {
      lines.push(line)
      line = ''
    }
    line += (line ? ' ' : '') + text.trim().replace(summarySpacesRe,' ')
    end = endMs
  }
  if (line) lines.push(line)
  return lines
}

async function loadSummaryContent(item, signal) {
  const article = item.source === 'Web' && item.article
  const label = article ? 'Artikel offline' : 'Transkrip'
  try {
    let lines
    if (article) {
      const {blocks} = await readArticle(item)
      if (signal?.aborted) return
      lines = blocks.flatMap(block=>block.type === 'list' ? block.items : [block.text])
    } else {
      if (!transcriptVideo(item)) throw Error('Video tidak cocok.')
      const segments = await readTranscript(item.transcript)
      if (signal?.aborted) return
      lines = transcriptLines(segments)
    }
    return {label,...summarySample(lines)}
  } catch {
    return {label,error:label + ' tidak terbaca.'}
  }
}

function hasSummaryContent(item) {
  return item && (item.transcript || item.source === 'Web' && item.article)
}

async function prepareSummaryInput(item,pair,includeNotes,signal) {
  const attachments = []
  for (const source of [item,pair?.other]) {
    if (!hasSummaryContent(source)) continue
    const content = await loadSummaryContent(source,signal)
    if (signal?.aborted) return null
    attachments.push(content)
  }
  return collectSummaryInput(item,pair,includeNotes,attachments)
}

function collectSummaryInput(item, pair, includeNotes = false, attachments = []) {
  const blocks = []
  const sources = []
  const seen = new Set()
  const notices = []
  const addBlock = (value, label) => {
    const text = String(value || '').trim()
    if (!text) return false
    const key = text.replace(summarySpacesRe,' ').toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    blocks.push({text, label})
    return true
  }
  for (const {label,text,error,partial} of attachments) {
    if (error) notices.push(error)
    else if (addBlock(text,label)) {
      sources.push(label)
      if (partial) notices.push(label + ' panjang. Poin diambil dari beberapa bagian.')
    }
  }
  let hasPost = false
  if (item.headline && item.headline !== item.author && item.headline !== item.title) {
    if (addBlock(item.headline, 'Judul')) hasPost = true
  }
  const screenshotLabel = item.source === 'Lokal' && item.title === 'Tangkapan layar'
  if (item.title && !screenshotLabel && item.title !== item.author && item.title !== item.group) {
    if (addBlock(item.title, 'Teks postingan')) hasPost = true
  }
  if (item.description && addBlock(item.description, 'Deskripsi halaman')) sources.push('Deskripsi halaman')
  if (hasPost) sources.push('Teks postingan')
  if (item.quote && addBlock(item.quote, 'Kutipan')) sources.push('Kutipan')
  if (includeNotes && item.note && addBlock(item.note, 'Catatan')) sources.push('Catatan')
  let ocrPhotos = 0, skippedOCR = false
  for (const part of imageParts(item)) {
    if (!part.ocrText) continue
    const clean = []
    for (const line of part.ocrText.split(/\r?\n+/)) {
      if (!line.trim()) continue
      for (const sentence of splitLongLine(line.trim(),0)) {
        if (noisySummaryOCR(sentence)) skippedOCR = true
        else clean.push(sentence)
      }
    }
    if (addBlock(clean.join('\n'), 'Teks gambar')) ocrPhotos++
  }
  if (ocrPhotos) sources.push(ocrPhotos > 1 ? ocrPhotos + ' foto OCR' : 'Teks gambar')
  if (pair?.other) {
    let addedPair = false
    if (includeNotes && pair.other.note && addBlock(pair.other.note, 'Catatan ' + pair.other.source)) addedPair = true
    if (pair.other.title && addBlock(pair.other.title, pair.other.source)) addedPair = true
    if (addedPair) sources.push(pair.other.source)
  }
  const text = blocks.map(block=>block.text).join('\n\n')
  const {visualLabels, domains} = extractSummaryFacts(item, text)
  return {text, blocks, sources, charCount:text.length, visualLabels, domains, skippedOCR, notices}
}

function canSummarize(item, pair) {
  if (hasSummaryContent(item) || hasSummaryContent(pair?.other)) return true
  const {charCount, blocks} = collectSummaryInput(item, pair, true)
  return charCount >= 140 || (blocks.length >= 2 && charCount >= 100)
}

function truncateUnit(text, max = 220) {
  if (text.length <= max) return text
  const cut = text.lastIndexOf(' ', max - 1)
  return text.slice(0, cut >= Math.floor(max * 0.65) ? cut : max - 1).trimEnd() + '…'
}

function splitLongLine(line, threshold = 140) {
  if (line.length <= threshold) return [line]
  const parts = []
  let start = 0
  for (let i=0;i<line.length-2;i++) {
    const ch = line[i]
    if (ch !== '.' && ch !== '!' && ch !== '?') continue
    if (!/\s/.test(line[i+1])) continue
    const next = line[i+2]
    if (!/[\p{L}\p{N}]/u.test(next)) continue
    if (ch === '.') {
      const before = line.slice(Math.max(start, i-12), i)
      if (summaryAbbrRe.test(before) || /[0-9]/.test(next) && /[0-9]$/.test(before)) continue
    }
    const piece = line.slice(start, i+1).trim()
    if (piece) parts.push(piece)
    start = i+2
  }
  const tail = line.slice(start).trim()
  if (tail) parts.push(tail)
  return parts
}

function unitWordSet(text) {
  const words = new Set()
  const normalized = normalizeText(text)
  if (!normalized) return words
  for (const word of normalized.split(' ')) {
    if (word.length >= 2 && !filler.has(word)) words.add(word)
  }
  return words
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0
  let shared = 0
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  for (const word of small) if (large.has(word)) shared++
  return shared / (a.size + b.size - shared)
}

function splitSummaryUnits(blocks) {
  const units = []
  for (const block of blocks) {
    const before = units.length
    const lines = String(block.text || '').split(/\r?\n+/)
    for (const rawLine of lines) {
      for (const piece of splitLongLine(rawLine.trim())) {
        const cleaned = piece.replace(summaryBulletRe,'').replace(summarySpacesRe,' ').trim()
        if (cleaned.length < 18 || summaryUrlOnlyRe.test(cleaned) || summaryHashtagOnlyRe.test(cleaned)) continue
        const tokenCount = cleaned.match(summaryWordRe)?.length || 0
        if (tokenCount < 3) continue
        const text = truncateUnit(cleaned, 220)
        const words = unitWordSet(text)
        if (units.some(unit=>jaccard(unit.words, words) >= 0.75)) continue
        units.push({text, words})
        if (units.length >= 60) return units
      }
    }
    if (units.length === before && ['Artikel offline','Transkrip'].includes(block.label)) {
      const text = truncateUnit(block.text.trim().replace(summarySpacesRe,' '))
      if (text && !summaryUrlOnlyRe.test(text)) units.push({text,words:unitWordSet(text)})
    }
  }
  if (units.length) return units
  for (const block of blocks) {
    const cleaned = String(block.text || '').replace(summarySpacesRe,' ').trim()
    if (cleaned.length < 18) continue
    const text = truncateUnit(cleaned, 220)
    units.push({text, words:unitWordSet(text)})
    if (units.length >= 60) break
  }
  return units
}

function lexicalSummarize(units, count = 3) {
  if (!units.length) return []
  const limit = Math.max(1, Math.min(count, units.length))
  if (units.length <= limit) return units.map((_, i)=>i)
  const tf = new Map()
  const unitTokens = units.map(unit=>{
    const tokens = normalizeText(unit.text).split(' ').filter(word=>word.length >= 3 && !filler.has(word))
    for (const word of tokens) tf.set(word, (tf.get(word) || 0) + 1)
    return tokens
  })
  const rawScores = unitTokens.map((tokens, i)=>{
    if (!tokens.length) return 0
    let sum = 0
    for (const word of tokens) sum += Math.min(tf.get(word) || 0, 5)
    const len = units[i].text.length
    const lengthFactor = len < 35 ? 0.85 : len > 220 ? 0.92 : len >= 45 && len <= 180 ? 1.05 : 1
    const leadBoost = i === 0 ? 1.04 : 1
    return (sum / Math.sqrt(tokens.length)) * lengthFactor * leadBoost
  })
  const maxRaw = Math.max(0, ...rawScores)
  const scores = maxRaw ? rawScores.map(value=>value / maxRaw) : rawScores
  const selected = []
  const chosen = new Uint8Array(units.length)
  for (let round=0;round<limit;round++) {
    let bestIdx = -1
    let bestScore = -Infinity
    for (let i=0;i<units.length;i++) {
      if (chosen[i]) continue
      let maxOverlap = 0
      for (const picked of selected) {
        const overlap = jaccard(units[i].words, units[picked].words)
        if (overlap > maxOverlap) maxOverlap = overlap
      }
      const mmr = 0.72 * scores[i] - 0.28 * maxOverlap
      if (mmr > bestScore) {
        bestScore = mmr
        bestIdx = i
      }
    }
    if (bestIdx === -1) break
    chosen[bestIdx] = 1
    selected.push(bestIdx)
  }
  selected.sort((a,b)=>a-b)
  return selected
}

function parseBrowserSummary(raw) {
  const points = []
  const seen = new Set()
  for (const line of String(raw || '').split(/\r?\n+/)) {
    const cleaned = line
      .replace(/^[\s*\-•·]+|^\s*\d+[.)]\s*/,'')
      .replace(/\*\*|__/g,'')
      .replace(summarySpacesRe,' ')
      .trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    points.push(cleaned)
    if (points.length >= 5) break
  }
  return points
}

function createCardSummarizer() {
  let worker
  let seq = 0
  let pending

  function dispose() {
    if (pending) {
      clearTimeout(pending.timer)
      const done = pending.resolve
      pending = undefined
      done(null)
    }
    if (worker) {
      worker.terminate()
      worker = undefined
    }
  }

  function runWorker(sentences, count, signal) {
    if (typeof Worker !== 'function' || signal?.aborted) return Promise.resolve(null)
    dispose()
    return new Promise(resolve=>{
      const id = ++seq
      let client
      const finish = indices=>{
        if (!pending || pending.id !== id) return
        clearTimeout(pending.timer)
        signal?.removeEventListener('abort', onAbort)
        pending = undefined
        resolve(indices)
      }
      const onAbort = ()=>{
        finish(null)
        dispose()
      }
      try {
        client = new Worker('semantic-worker.js')
        worker = client
      } catch {
        return resolve(null)
      }
      const timer = setTimeout(()=>{
        finish(null)
        dispose()
      }, 10000)
      pending = {id, timer, resolve}
      signal?.addEventListener('abort', onAbort, {once:true})
      client.onerror = event=>{
        event.preventDefault?.()
        finish(null)
      }
      client.onmessage = ({data})=>{
        if (data?.id !== id) return
        if (data.error || !Array.isArray(data.indices) ||
            data.indices.some(i=>!Number.isInteger(i) || i < 0 || i >= sentences.length)) {
          return finish(null)
        }
        finish(data.indices)
      }
      try {
        client.postMessage({id, action:'summarize', sentences, count})
      } catch {
        finish(null)
      }
    })
  }

  function withTimeout(promise, ms) {
    let timer
    return Promise.race([
      promise,
      new Promise(resolve=>{ timer = setTimeout(()=>resolve(undefined), ms) })
    ]).finally(()=>clearTimeout(timer))
  }

  async function summarize(item, pair, signal, includeNotes = false) {
    if (signal?.aborted) return null
    const input = await prepareSummaryInput(item,pair,includeNotes,signal)
    if (!input || signal?.aborted) return null
    if (!input.text) return {engine:'local',engineLabel:'Ekstraktif lokal',points:[],input,browserNote:''}
    const units = splitSummaryUnits(input.blocks)
    const target = input.charCount >= 1200 && units.length >= 6 ? 4 : Math.min(3, Math.max(1, units.length))
    let browserNote = ''
    const api = globalThis.Summarizer
    if (typeof api?.availability === 'function' && typeof api?.create === 'function') {
      const options = {type:'key-points', format:'plain-text', length:'short'}
      // Chromium can leave Summarizer.availability() pending when the on-device service is unavailable offline.
      const status = await withTimeout(api.availability(options).catch(()=>'unavailable'), 1200) || 'unavailable'
      if (signal?.aborted) return null
      if (status === 'available') {
        let session
        try {
          session = await withTimeout(api.create({...options, signal}), 5000)
          if (session) {
            const out = await withTimeout(session.summarize(input.text.slice(0, 12000), {signal}), 10000)
            if (signal?.aborted) return null
            const points = parseBrowserSummary(out)
            if (points.length) return {engine:'browser', engineLabel:'AI bawaan browser', points, input, browserNote:''}
          }
        } catch {
          if (signal?.aborted) return null
        } finally {
          session?.destroy?.()
        }
      } else if (status === 'downloadable' || status === 'downloading') {
        browserNote = 'AI bawaan browser belum siap; memakai ringkasan ekstraktif lokal.'
      }
    }
    if (signal?.aborted) return null
    if (units.length <= target) {
      return {engine:'local', engineLabel:'Ekstraktif lokal', points:units.map(unit=>unit.text), input, browserNote}
    }
    const semanticIndices = await runWorker(units.map(unit=>unit.text), target, signal)
    if (signal?.aborted) return null
    if (semanticIndices?.length) {
      return {engine:'semantic', engineLabel:'Ekstraktif lokal (AI)',
        points:semanticIndices.map(i=>units[i].text), input, browserNote}
    }
    const indices = lexicalSummarize(units, target)
    return {engine:'lexical', engineLabel:'Ekstraktif lokal', points:indices.map(i=>units[i].text), input, browserNote}
  }

  if (typeof window !== 'undefined') window.addEventListener('pagehide', dispose)
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', ()=>{
      if (document.visibilityState === 'hidden') dispose()
    })
  }
  return {summarize, dispose}
}
