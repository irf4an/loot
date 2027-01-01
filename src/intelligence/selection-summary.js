// Extract each selected card separately. In selection mode a paired source
// has its own checkbox, so its text must never be attributed to this key.
function selectionSummaryUnits(item,input) {
  const {blocks,skippedOCR,notices} = input
  const caption = [], image = [], content = []
  for (const block of blocks) {
    const lines = block.label === 'Teks gambar' ? image :
      ['Transkrip','Artikel offline'].includes(block.label) ? content : caption
    for (const line of block.text.split(/\r?\n+/)) {
      const text = line.trim().replace(summaryBulletRe,'').replace(summarySpacesRe,' ')
      if (summaryUrlOnlyRe.test(text) || summaryHashtagOnlyRe.test(text) || !/[\p{L}\p{N}]/u.test(text)) continue
      lines.push({text})
    }
  }
  // Prefer the author's own words, including captions shorter than the sentence cutoff.
  const lines = content.length ? content : caption.length ? caption : image
  let units = splitSummaryUnits(lines)
  if (!units.length && lines.length) {
    const text = truncateUnit(lines[0].text)
    units = [{text,words:unitWordSet(text)}]
  }
  const hints = [...notices]
  if (!units.length) hints.push('Tidak ada teks yang bisa dipakai.')
  if (skippedOCR) hints.push('Teks gambar yang kurang jelas dilewati.')
  if (content.length) hints.push(item.transcript ? 'Dari transkrip video.' : 'Dari artikel offline.')
  else if (!caption.length && units.length) hints.push('Diambil dari teks gambar.')
  if (!content.length && (item.video || item.source === 'Facebook' && isFacebookVideo(parsePost(item.url,item.source)))) {
    hints.push('Isi video tidak dianalisis.')
  }
  return {units,notice:hints.join(' ')}
}

// Derive topics from the cited material only. Never bring private notes or
// rejected OCR back in via the collection's broader search index.
function pointTopics(item,excerpts) {
  const source = {title:excerpts.join(' '),topics:item.topics,tags:item.tags}
  const labels = item.topics ?? automaticTopics(source)
  return cardSmartEntries({item:source,labels}).filter(candidate=>
    item.topics || candidate.priority > 1 || !['Belajar','Teknologi'].includes(candidate.name))
}

// Each set of citations stays intact. Assign the most specific shared topic
// first and leave unrelated excerpts in their original per-save layout.
function groupSelectionPoints(points,topics) {
  const byKeys = new Map()
  for (const {keys,text} of points) {
    const id = JSON.stringify(keys)
    if (!byKeys.has(id)) byKeys.set(id,{keys,texts:[]})
    byKeys.get(id).texts.push(text)
  }
  const rows = [...byKeys.values()]
  const buckets = new Map()
  for (const row of rows) {
    for (const entry of topics.get(row.keys[0]) || []) {
      if (row.keys.length > 1 && !row.keys.every(key=>topics.get(key)?.some(t=>t.id===entry.id))) continue
      if (!buckets.has(entry.id)) buckets.set(entry.id,{...entry,rows:[]})
      buckets.get(entry.id).rows.push(row)
    }
  }
  const assigned = new Set(), ordered = []
  const ranked = [...buckets.values()].sort((a,b)=>b.priority-a.priority || b.rows.length-a.rows.length)
  for (const bucket of ranked) {
    const members = bucket.rows.filter(row=>!assigned.has(row))
    if (!members.length) continue
    const keys = new Set()
    for (const row of members) for (const key of row.keys) keys.add(key)
    if (keys.size < 2) continue
    members[0].heading = bucket.name + ' · ' + keys.size + ' simpanan'
    // Surface concrete tools mentioned by multiple sources without claiming endorsement.
    const tools = new Map()
    for (const row of members) {
      const matches = row.texts.join(' ').match(/\b(?:Python|React|Vue|Figma|TypeScript|JavaScript|CSS|HTML|Node\.js|GitHub|Docker|ChatGPT|Claude|Gemini|Codex|SQL|Excel|Notion|Blender)\b/gi) || []
      for (const word of matches) {
        const id = word.toLowerCase()
        if (id === bucket.id) continue
        if (!tools.has(id)) tools.set(id,{word,keys:new Set()})
        for (const key of row.keys) tools.get(id).keys.add(key)
      }
    }
    const shared = [...tools.values()].filter(t=>t.keys.size>1).sort((a,b)=>b.keys.size-a.keys.size)
    if (shared.length) members[0].shared = 'Disebut berulang · ' + shared.slice(0,3).map(t=>t.word).join(', ')
    for (const row of members) {
      assigned.add(row)
      ordered.push(row)
    }
  }
  if (!ordered.length) return rows
  const rest = rows.filter(row=>!assigned.has(row))
  if (rest.length) rest[0].heading = 'Simpanan lainnya'
  return ordered.concat(rest)
}

// Keep word order, negations, quantities and case-sensitive URL paths.
// Allow minor wording changes only when at least 75% of the words remain.
function selectionPointSignature(text) {
  if (/https?:\/\//i.test(text)) return text
  const words = text.normalize('NFC').toLowerCase().replace(/[.,;:!…]+(?=\s|$)/gu,'').split(/\s+/)
  const core = words.filter(word=>!/^(?:yang|ini|itu|adalah|ialah|juga|pun|sangat|pada|untuk|the|is|are|also|very)$/.test(word))
  return (core.length >= 3 && core.length >= words.length * 0.75 ? core : words).join(' ')
}

function pauseSelectionSummary(signal) {
  return new Promise(resolve=>{
    const timer = setTimeout(finish,0)
    function finish() {
      clearTimeout(timer)
      signal?.removeEventListener('abort',finish)
      resolve()
    }
    signal?.addEventListener('abort',finish,{once:true})
  })
}

// Accept items from chosen() or collection entries {item}. Resolve to
// {points:[{text,keys}],notices,rows} or null on cancellation.
// Report completed cards at yield points, without updating the UI per card.
async function summarizeSelection(entries, signal, onProgress = null) {
  if (signal?.aborted) return null
  if (!entries?.length) return {points:[],notices:new Map(),rows:[]}

  const seen = new Set()
  const byText = new Map()
  const notices = new Map()
  const topics = new Map()
  // Serial local extraction needs no browser session, worker or page
  // listeners from createCardSummarizer. Yield to abort events between batches.
  let nextPause = 0
  for (let i=0;i<entries.length;i++) {
    if (Date.now() >= nextPause) {
      onProgress?.(i)
      await pauseSelectionSummary(signal)
      nextPause = Date.now() + 12
    }
    if (signal?.aborted) return null
    const item = entries[i]?.item ?? entries[i]
    const key = item?.key
    if (item?.removed || typeof key !== 'string' || !key.trim() || seen.has(key)) continue
    seen.add(key)
    const input = hasSummaryContent(item) ? await prepareSummaryInput(item,null,false,signal) : collectSummaryInput(item)
    if (!input || signal?.aborted) return null
    const {units,notice} = selectionSummaryUnits(item,input)
    if (notice) notices.set(key,notice)
    const count = units.reduce((length,unit)=>length+unit.text.length,0) > 260 ? 2 : 1
    const excerpts = lexicalSummarize(units,count).map(index=>units[index].text)
    if (entries.length>1 && excerpts.length) topics.set(key,pointTopics(item,excerpts))
    for (const text of excerpts) {
      const signature = selectionPointSignature(text)
      if (!byText.has(signature)) byText.set(signature,{text,keys:[]})
      const point = byText.get(signature)
      if (text.length < point.text.length) point.text = text
      // All contributions from one key are consecutive.
      if (point.keys.at(-1) !== key) point.keys.push(key)
    }
  }
  if (signal?.aborted) return null
  onProgress?.(entries.length)
  const points = [...byText.values()]
  return {points,notices,rows:groupSelectionPoints(points,topics)}
}
