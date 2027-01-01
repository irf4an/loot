// Match a phrase first, including one that crosses a cue boundary. For a
// memory query (e.g. a date and some keywords), keep all terms in one cue.
function transcriptWord(word) {
  const token = normalizeText(word)
  return equivalents.get(token) || token
}

function transcriptLine(segments,index,raw) {
  const {text,endMs} = segments[index]
  const next = segments[index+1]
  if (!next || next.startMs > endMs+1000 || !raw.includes(' ')) return text
  const line = text+' '+next.text
  const hit = line.toLowerCase().indexOf(raw)
  return hit >= 0 && hit < text.length && hit+raw.length > text.length ? line : text
}

function transcriptExcerpt(segments,index,query) {
  const text = transcriptLine(segments,index,query.raw)
  let hit = text.toLowerCase().indexOf(query.raw)
  if (hit < 0) {
    for (const word of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      if (query.terms.includes(transcriptWord(word[0]))) {
        hit = word.index
        break
      }
    }
  }
  const length = Math.max(160,query.raw.length+48)
  const start = Math.max(0,Math.min(hit-48,text.length-length))
  const end = start+length
  return {startMs:segments[index].startMs,
    text:(start ? '…' : '')+text.slice(start,end)+(end < text.length ? '…' : '')}
}

async function matchTranscript(segments,query,cancelled) {
  const exact = [], related = []
  let last = performance.now()
  for (let i=0;i<segments.length;i++) {
    if (i%256 === 0 && performance.now()-last > 12) {
      await new Promise(resolve=>setTimeout(resolve,0))
      if (cancelled()) return
      last = performance.now()
    }
    if (transcriptLine(segments,i,query.raw).toLowerCase().includes(query.raw)) exact.push(i)
    else if (!exact.length && query.terms.length) {
      if (query.terms.length === 1 && query.raw === query.terms[0] &&
          !equivalents.has(query.raw) && !nonAscii.test(segments[i].text)) continue
      const terms = new Set(normalizeText(segments[i].text).split(' ').map(word=>equivalents.get(word) || word))
      if (query.terms.every(term=>terms.has(term))) related.push(i)
    }
  }
  const hits = exact.length ? exact : related
  if (!hits.length) return
  // Keep only a short excerpt and positions. Other excerpts are read on demand.
  return {query,indices:Uint16Array.from(hits),first:transcriptExcerpt(segments,hits[0],query)}
}

function createTranscriptSearch(refresh) {
  const status = $('transcriptStatus')
  const cache = new Map()
  let current, timer, bytes = 0

  function evict(ref) {
    bytes -= cache.get(ref).size
    cache.delete(ref)
  }

  // Bound retained payloads even when the collection has many long videos.
  function read(ref) {
    if (!isTranscriptRef(ref)) return readTranscript(ref)
    const cached = cache.get(ref)
    if (cached) {
      cache.delete(ref)
      cache.set(ref,cached)
      return cached.promise
    }
    const size = Number(ref.split(':')[1])
    const promise = readTranscript(ref).catch(error=>{
      if (cache.get(ref)?.promise === promise) evict(ref)
      throw error
    })
    cache.set(ref,{size,promise})
    bytes += size
    while (bytes > 8*1024*1024) evict(cache.keys().next().value)
    return promise
  }

  async function run(job) {
    let last = performance.now()
    for (const ref of job.refs) {
      if (job !== current) return
      if (job.checked.has(ref)) continue
      try {
        const segments = await read(ref)
        if (job !== current) return
        const match = await matchTranscript(segments,job.query,()=>job !== current)
        if (job !== current) return
        if (match) job.matches.set(ref,match)
        job.checked.add(ref)
      } catch { job.failed = true }
      if (performance.now()-last > 16) {
        await new Promise(resolve=>setTimeout(resolve,0))
        last = performance.now()
      }
    }
    if (job !== current) return
    job.pending = false
    status.textContent = job.failed ? 'Ada transkrip yang tidak terbaca. Coba lampirkan ulang berkasnya.' : ''
    if (collectionQuery($('query').value.trim()).text.toLowerCase() === job.query.raw) refresh()
  }

  function search(index,query,accept) {
    const refs = new Set()
    if (query.raw && query.raw.length <= 256 && (query.from === -Infinity || query.terms.length)) {
      for (const card of index) {
        const {item} = card
        if (item.transcript && accept(card) && transcriptVideo(item)) refs.add(item.transcript)
      }
    }
    const previous = current?.query.raw === query.raw ? current : null
    if (previous && previous.refs.size === refs.size &&
        [...refs].every(ref=>previous.refs.has(ref))) return previous.matches
    clearTimeout(timer)
    for (const ref of cache.keys()) if (!refs.has(ref)) evict(ref)
    status.textContent = ''
    current = undefined
    if (!refs.size) return
    const job = current = {query,refs,checked:new Set(),matches:new Map()}
    // A filter change or an edit to one video must not drop selections or
    // force a second scan of unchanged subtitles for the same query.
    if (previous) for (const ref of refs) {
      if (previous.checked.has(ref)) job.checked.add(ref)
      if (previous.matches.has(ref)) job.matches.set(ref,previous.matches.get(ref))
    }
    if (job.checked.size === refs.size) return job.matches
    job.pending = true
    status.textContent = 'Mencari di transkrip…'
    timer = setTimeout(()=>run(job),120)
    return job.matches
  }

  function retry(ref) {
    if (!current?.failed || !current.refs.has(ref)) return
    current = undefined
    refresh()
  }
  return {search,read,retry,get pending(){ return current?.pending }}
}

async function changeTranscript(item,file) {
  const {key,at} = item
  const ref = item.transcript ?? null
  try {
    if (file) {
      if (!/\.(vtt|srt)$/i.test(file.name) || !file.size || file.size > transcriptLimit) {
        throw Error('Pilih berkas .vtt atau .srt hingga 2 MiB.')
      }
      feedback('Membaca subtitle…')
      let text
      try { text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()) }
      catch { throw Error('Berkas tidak terbaca. Pilih subtitle dengan format teks UTF-8.') }
      const {count} = await request({action:'setTranscript',key,at,ref,text})
      feedback('Transkrip '+(ref ? 'diganti' : 'dilampirkan')+' · '+count.toLocaleString('id-ID')+' segmen. Cari teksnya di Koleksi.')
    } else {
      const title = (item.headline || item.title || item.author || item.source).slice(0,100)
      if (!await confirmAction('Hapus transkrip?','Video “'+title+'” tetap di Koleksi. Hanya transkrip lokalnya yang dihapus.','Hapus transkrip',true)) return
      await request({action:'removeTranscript',key,at,ref})
      feedback('Transkrip dihapus. Video tetap di Koleksi.')
    }
    await refresh([key])
    if (file) transcriptSearch.retry(ref)
  } catch (error) { feedback(error.message,true) }
}

function chooseTranscript(item) {
  const input = $('transcriptFile')
  input.oncancel = ()=>{ input.onchange = null }
  input.onchange = ()=>{
    const file = input.files[0]
    input.value = ''
    input.onchange = null
    if (file) return changeTranscript(item,file)
  }
  input.click()
}

function renderTranscript(card,item,link,match,editable,paired) {
  if (!transcriptVideo(item,item.key,link)) return
  const label = 'transkrip'+(paired ? ' '+item.source : '')
  if (editable) {
    const actions = $('transcriptActions').content.cloneNode(true)
    const edit = actions.querySelector('.edit-transcript')
    edit.title = (item.transcript ? 'Ganti ' : 'Lampirkan ')+label
    edit.setAttribute('aria-label',edit.title+' (.vtt atau .srt, maksimal 2 MiB)')
    edit.onclick = ()=>chooseTranscript(item)
    const remove = actions.querySelector('.remove-transcript')
    if (item.transcript) {
      remove.title = 'Hapus '+label
      remove.onclick = ()=>changeTranscript(item)
    } else remove.remove()
    card.querySelector('.delete').before(actions)
  }
  if (!item.transcript) return
  const heading = paired ? 'Transkrip '+item.source : 'Transkrip'
  if (!match) {
    const count = isTranscriptRef(item.transcript) ? Number(item.transcript.split(':')[2]) :
      Array.isArray(item.transcript) ? item.transcript.length : 0
    const info = count ? count.toLocaleString('id-ID')+' segmen' : 'tidak terbaca'
    add(card.querySelector('.origin'),'span',heading+' · '+info,'transcript-label')
    return
  }

  // A seek link is a sibling of the normal source link, never nested in it.
  const row = document.createElement('div')
  row.className = 'transcript-match'
  card.querySelector('.meta').before(row)
  const head = add(row,'div','','transcript-head')
  add(head,'strong',heading)
  const time = add(head,'span','')
  const snippet = add(row,'span','')
  snippet.setAttribute('aria-live','polite')
  const mark = searchHighlighter(match.query.raw,word=>match.query.terms.includes(transcriptWord(word)))
  function show({startMs,text}) {
    const seconds = Math.floor(startMs/1000)
    const stamp = mediaTime(seconds)
    if (item.source === 'YouTube' && link?.key === item.key && !selecting) {
      time.replaceChildren()
      const anchor = add(time,'a',stamp)
      anchor.target = '_blank'
      anchor.rel = 'noopener noreferrer'
      anchor.setAttribute('aria-label','Buka video YouTube pada '+stamp)
      const target = {...item,positionSeconds:seconds}
      if (trashView) anchor.href = sourceHref(target,link)
      else bindSourceLink(anchor,target,link,message=>feedback(message,true))
    } else time.textContent = stamp
    snippet.textContent = text
    mark([snippet],row,{})
  }
  show(match.first)
  if (match.indices.length < 2 || selecting) return
  let position = 0
  const total = match.indices.length
  const next = add(head,'button','')
  next.type = 'button'
  next.title = 'Kecocokan berikutnya'
  function updateCounter() {
    next.textContent = (position+1)+' / '+total+' ›'
    next.setAttribute('aria-label','Kecocokan berikutnya di '+label+' · '+(position+1)+' dari '+total)
  }
  updateCounter()
  next.onclick = async ()=>{
    if (next.hasAttribute('aria-busy')) return
    next.setAttribute('aria-busy','true')
    try {
      const segments = await transcriptSearch.read(item.transcript)
      if (!row.isConnected) return
      position = (position+1)%total
      show(transcriptExcerpt(segments,match.indices[position],match.query))
      updateCounter()
    } catch (error) { feedback(error.message,true) }
    finally { next.removeAttribute('aria-busy') }
  }
}
