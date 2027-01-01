function imagePassages(item) {
  const passages = []
  let offset = 0
  for (const part of imageParts(item)) {
    const text = part.ocrText || ''
    for (let start=0;start<text.length;start+=140) {
      passages.push({text:text.slice(start,start+180),offset:offset+start})
      if (start+180>=text.length) break
    }
    offset += text.length+2
  }
  return passages
}

// Send text only to the bundled worker. Keep notes separate from the post so a
// long personal note cannot dilute a short caption. No URLs, media or record IDs.
function semanticDocument({item}) {
  const fields = [[item.headline,item.title,item.description,item.quote].filter(Boolean).join(' '),
    [item.group,...(item.tags || []),...(item.topics || []),...imageLabels(item)].filter(Boolean).join(' '), item.note]
  // Slots 0..2 stay fixed. Overlap OCR passages so a match near a boundary
  // can still be explained with a short excerpt from the image.
  for (const passage of imagePassages(item)) fields.push(passage.text)
  return fields.map(text=>(text || '').replace(/https?:\/\/\S+/gi,' ').trim().slice(0,4000))
}

function createSemanticSearch(button,refresh) {
  let worker, timer, idleTimer, lastIndex, lastText, indexed, scores
  let busy = false
  let revision = 0
  const preference = 'loot:semanticEnabled'
  const box = document.getElementById('semanticEnabled')
  const notice = document.getElementById('semanticStatus')
  let enabled, waiting = false
  let failed = false

  function state(running) {
    button.setAttribute('aria-pressed',String(enabled && !failed))
    button.setAttribute('aria-busy',String(running))
    button.textContent = failed ? 'Coba AI' : running ? 'Mencari…' : 'AI lokal'
    button.title = failed ? 'Model lokal belum tersedia. Klik untuk mencoba lagi.' :
      enabled ? 'Cari juga berdasarkan makna di perangkat ini. Klik untuk menonaktifkan.' :
        'Klik untuk menambahkan hasil berdasarkan makna.'
  }

  function releaseWorker() {
    clearTimeout(idleTimer)
    idleTimer = undefined
    if (!worker || busy) return
    worker.terminate()
    worker = indexed = undefined
  }

  function stop() {
    revision++
    clearTimeout(timer)
    clearTimeout(idleTimer)
    idleTimer = undefined
    busy = false
    worker?.terminate()
    worker = indexed = scores = lastText = lastIndex = undefined
    state(false)
  }

  document.addEventListener('visibilitychange',()=>{
    if (document.visibilityState === 'hidden') releaseWorker()
  })
  window.addEventListener('pagehide',stop)

  function fail() {
    failed = true
    stop()
    refresh()
  }

  function applyPreference(value) {
    const initial = enabled === undefined
    if (box) box.checked = value
    if (enabled === value && !failed) return
    enabled = value
    failed = false
    stop()
    if (!initial || waiting) refresh()
  }

  async function savePreference(value) {
    const before = enabled
    if (notice) notice.textContent = ''
    applyPreference(value)
    try {
      if (value) await chrome.storage.local.remove([preference])
      else await chrome.storage.local.set({[preference]:false})
    } catch {
      if (enabled === value) applyPreference(before)
      const message = 'Pilihan pencarian belum tersimpan. Coba lagi.'
      if (notice) notice.textContent = message
      button.title = message
    }
  }

  button.onclick = ()=>failed ? applyPreference(true) : savePreference(!enabled)
  if (box) box.onchange = ()=>savePreference(box.checked)
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area==='local' && changes[preference]) applyPreference(changes[preference].newValue !== false)
  })
  chrome.storage.local.get(preference).then(records=>{
    if (enabled === undefined) applyPreference(records[preference] !== false)
  }).catch(()=>{
    if (enabled === undefined) applyPreference(false)
    if (notice) notice.textContent = 'Pilihan pencarian belum terbaca.'
  })

  function start() {
    const client = new Worker('semantic-worker.js')
    client.onerror = event=>{
      event.preventDefault()
      if (worker === client) fail()
    }
    client.onmessage = ({data})=>{
      if (data.id !== revision || worker !== client) return
      busy = false
      if (data.error || data.scores?.length !== indexed.length) return fail()
      scores = new Map()
      for (let i=0;i<indexed.length;i++) {
        const score = data.scores[i]
        if (score < 0.38) continue
        const part = data.parts?.[i]
        scores.set(indexed[i].item.key,part >= 3 ? {score,ocrPart:imagePassages(indexed[i].item)[part-3]?.offset} : score)
      }
      state(false)
      refresh()
      if (document.visibilityState === 'hidden') releaseWorker()
      else idleTimer = setTimeout(releaseWorker,90000)
    }
    return client
  }

  let pending, typedAt
  function search(index,query) {
    clearTimeout(pending)
    pending=undefined
    const elapsed=typedAt===undefined ? 0 : performance.now()-typedAt
    typedAt=undefined
    const text = query.words.join(' ')
    const eligible = index.length && !query.identifiers.length && text.replace(/[^a-z]/g,'').length >= 4 &&
      !/[@#:/]/.test(query.raw) && query.raw.length <= 256
    waiting = eligible && enabled === undefined
    button.hidden = !eligible || waiting
    if (!eligible || !enabled || failed) {
      if (lastIndex) stop()
      return
    }
    if (index === lastIndex && text === lastText) return scores
    clearTimeout(timer)
    clearTimeout(idleTimer)
    idleTimer = undefined
    lastIndex = index
    lastText = text
    scores = undefined
    const id = ++revision
    state(true)
    timer = setTimeout(()=>{
      try {
        worker ||= start()
        let documents
        if (indexed !== index) {
          if (indexed) {
            const slots = new Map()
            for (let i=0;i<indexed.length;i++) slots.set(indexed[i],i)
            documents = index.map(card=>slots.has(card) ? slots.get(card) : semanticDocument(card))
          } else documents = index.map(semanticDocument)
        }
        indexed = index
        busy = true
        worker.postMessage({id,query:text,documents})
      } catch { busy = false; fail() }
    },Math.max(0,200-elapsed))
  }

  // Invalidate in-flight AI results as soon as text changes, before
  // the deferred keyword pass. Keep the worker's document index warm.
  search.bindInput=(input,size,render)=>{
    const flush=()=>{
      clearTimeout(pending)
      pending=undefined
      render()
    }
    input.oninput=event=>{
      clearTimeout(pending)
      pending=undefined
      clearTimeout(timer)
      revision++
      lastText=scores=undefined
      typedAt=performance.now()
      if(event?.isComposing) return
      if(!event || !input.value.trim() || size()<=80 || event.inputType==='insertFromPaste') return flush()
      pending=setTimeout(flush,90)
    }
    input.addEventListener('compositionend',input.oninput)
    input.addEventListener('blur',()=>{ if(pending!==undefined) flush() })
    input.addEventListener('keydown',event=>{
      if(pending!==undefined && !event.isComposing && ['Enter','Tab'].includes(event.key)) flush()
    })
  }
  return search
}
