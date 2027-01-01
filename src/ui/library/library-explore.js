function createExplorer() {
  const dialog = $('exploreDialog')
  const progress = $('exploreProgress')
  const start = $('exploreStart')
  const close = $('exploreClose')
  const status = $('exploreStatus')
  const file = $('visualFile')
  const list = $('clusterList')
  const partial = $('explorePartial')
  const photos = new Map()
  let session, scope, revision = 0
  function stop() {
    session?.controller.abort()
    session?.worker.terminate()
    session = null
    partial.hidden = true
    partial.onclick = null
    progress.hidden = true
    file.disabled = false
    close.textContent = 'Tutup'
  }
  function dismiss() {
    stop()
    file.value = ''
    start.onclick = null
    list.replaceChildren()
    dialog.close()
  }
  close.onclick = dismiss
  dialog.oncancel = dismiss
  window.addEventListener('pagehide',stop)

  function run(job,data) {
    return new Promise((resolve,reject)=>{
      const {worker,controller} = job
      const signal = controller.signal
      signal.throwIfAborted()
      const cancel = ()=>reject(signal.reason)
      signal.addEventListener('abort',cancel,{once:true})
      worker.onerror = ()=>{ signal.removeEventListener('abort',cancel); reject(Error('Mesin lokal tidak tersedia.')) }
      worker.onmessage = event=>{
        signal.removeEventListener('abort',cancel)
        if (event.data.error) reject(Error('Data tidak bisa dianalisis.'))
        else resolve(event.data)
      }
      worker.postMessage(data)
    })
  }
  function show(label,entries) {
    dismiss()
    resetFilters()
    rebuildSmartGroups()
    scope = new Map(entries.map(({item},i)=>[item.key,i]))
    for (const entry of entries) if (entry.photo) photos.set(entry.item.key,entry.photo)
    $('exploreScope').querySelector('span').textContent = label
    $('exploreScope').hidden = false
    render()
    $('endExplore').focus()
  }
  function reset() {
    revision++
    photos.clear()
    scope = null
    $('exploreScope').querySelector('span').textContent = ''
    $('exploreScope').hidden = true
  }
  $('endExplore').onclick = ()=>{ reset(); render(); $('query').focus() }

  function previews(item) {
    return [item.video?.thumbnail,item.cover,...imageParts(item).map(p=>p.image)].filter(storedPreview)
  }
  async function blobFor(ref) {
    const data = await readMedia(ref)
    if (!isThumbnail(data)) throw Error('Pratinjau tidak tersedia.')
    return (await fetch(data)).blob()
  }
  function featureRow({item,labels}) {
    return {
      title:[item.customTitle,item.headline,item.title,item.quote].filter(Boolean).join(' ').slice(0,800),
      body:[item.description,imageText(item)].filter(Boolean).join(' ').slice(0,900),
      tags:[...labels,...(item.tags || []),...imageLabels(item)].join(' ').slice(0,320)
    }
  }
  function chooseGroups(rows,groups) {
    status.textContent = groups.length ? 'Pilih kelompok untuk melihat kartu. Koleksi asli tetap utuh.' :
      'Belum ada dua simpanan dengan cukup banyak kata yang sama.'
    for (const {name,indices} of groups) {
      const button = add(list,'button',name)
      add(button,'small',indices.length+' kartu')
      button.onclick = ()=>show('Kelompok · '+name,indices.map(i=>rows[i]))
    }
  }
  function open(mode,item) {
    const visual = mode === 'visual'
    const groups = mode === 'clusters'
    const description = item && (item.customTitle || item.headline || item.title || item.author || item.source).slice(0,70)
    $('exploreTitle').textContent = groups ? 'Kelompok otomatis' : visual ? 'Cari dengan gambar' : 'Simpanan serupa'
    $('exploreInfo').textContent = groups ? 'Mengelompokkan seluruh koleksi berdasarkan kata yang khas dan topik yang sama.' :
      visual ? 'Bandingkan '+(item ? 'pratinjau pertama kartu' : 'gambar PNG, JPEG atau WebP hingga 10 MiB')+
        ' dengan gambar dan sampul di seluruh koleksi. Model lokal berjalan satu gambar per giliran dan bisa memakai CPU cukup tinggi.' :
      'Mencari kartu yang berhubungan dengan “'+description+'”.'
    file.hidden = !visual || Boolean(item)
    file.value = ''
    list.replaceChildren()
    status.textContent = ''
    start.hidden = !visual
    start.disabled = false
    start.textContent = 'Cari'
    dialog.showModal()
    start.onclick = async ()=>{
      const reference = file.files[0]
      if (!file.hidden && (!reference || !['image/png','image/jpeg','image/webp'].includes(reference.type) ||
          reference.size > 10*1024*1024)) {
        status.textContent = 'Pilih gambar PNG, JPEG atau WebP hingga 10 MiB.'
        return
      }
      const original = item && store.getActiveCard(item.key)
      if (item && (!original || item.at !== original.item.at)) { status.textContent = 'Kartu sudah berubah. Buka kembali.'; return }
      const rows = store.activeIndex.filter(card=>card.item.key !== item?.key && !(
        item && pairs.get(item.key)?.other.key === card.item.key))
      let worker
      try { worker = new Worker('explore-worker.js') }
      catch { status.textContent = 'Mesin lokal gagal dibuka. Muat ulang Loot.'; return }
      const job = session = {worker,controller:new AbortController()}
      progress.hidden = false
      progress.removeAttribute('value')
      status.textContent = 'Menganalisis koleksi…'
      start.hidden = true
      file.disabled = true
      close.textContent = 'Batalkan'
      try {
        if (!visual) {
          if (original) rows.unshift(original)
          const data = await run(job,{action:mode,rows:rows.map(featureRow)})
          if (session !== job) return
          if (groups) chooseGroups(rows,data.groups)
          else if (data.matches.length) show('Serupa · '+description,data.matches.map(match=>rows[match.index]))
          else status.textContent = 'Belum ada teks atau topik lain yang cukup mirip.'
          return
        }
        const blob = original ? await blobFor(previews(original.item)[0]) : reference
        await run(job,{action:'reference',blob})
        if (session !== job) return
        const candidates = rows.map(card=>({card,refs:previews(card.item)})).filter(row=>row.refs.length)
        progress.max = candidates.length || 1
        progress.value = 0
        const matches = []
        const showMatches = label=>show(label,matches.sort((a,b)=>b.score-a.score).slice(0,30)
          .map(({card,photo})=>({item:card.item,photo})))
        partial.onclick = ()=>showMatches('Gambar mirip · hasil sementara')
        let failed = 0
        for (const {card,refs} of candidates) {
          let score = -1,photo = 0
          for (const ref of refs) {
            job.controller.signal.throwIfAborted()
            const blob = await blobFor(ref).catch(()=>null)
            if (!blob) { failed++; continue }
            const result = await run(job,{action:'compare',blob})
            if (session !== job) return
            if (result.skipped) { failed++; continue }
            if (result.score > score) {
              score = result.score
              photo = Math.max(0,imageParts(card.item).findIndex(part=>part.image === ref))
            }
          }
          if (session !== job) return
          if (score >= 0.4) {
            matches.push({card,score,photo})
            partial.hidden = false
          }
          progress.value++
          status.textContent = progress.value+' dari '+candidates.length+' kartu bergambar diperiksa.'
        }
        if (matches.length) showMatches('Gambar paling mirip')
        else status.textContent = 'Tidak ada gambar yang cukup mirip.'+(failed ? ' Ada pratinjau yang tidak terbaca.' : '')
      } catch (error) {
        if (session === job) status.textContent = error.message || 'Analisis tidak selesai.'
      } finally {
        if (session === job) {
          stop()
          start.hidden = !visual
          file.disabled = false
        }
      }
    }
    if (!visual) start.onclick()
  }
  $('findClusters').onclick = ()=>open('clusters')
  $('findVisual').onclick = ()=>open('visual')
  function decorate(actions,item) {
    const entry = actions.querySelector('.edit')
    function insert(label,handle) {
      const button = document.createElement('button')
      button.title = label
      button.setAttribute('aria-haspopup','dialog')
      button.onclick = handle
      entry.before(button)
    }
    insert('Simpanan serupa',()=>open('related',item))
    if (previews(item).length) insert('Gambar serupa',()=>open('visual',item))
    if (languageText(item)) insert('Terjemahkan',()=>openLanguage(item))
    if (transcriptVideo(item)) insert('Transkripsi lokal',()=>openTranscription(item))
  }
  return {decorate,reset,photo:key=>photos.get(key) || 0,get revision(){return revision},get scope(){ return scope }}
}
