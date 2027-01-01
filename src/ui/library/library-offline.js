function createPostLibrary() {
  const dialog = $('postReader')
  const body = $('postBody')
  const status = $('postStatus')
  let reading
  let batch = false
  let settingsSeq = 0

  function edit(item,remove=false) {
    return request({action:'editPostCopy',key:item.key,at:item.at,ref:item.offlinePost || null,remove})
  }

  function label(item) {
    return (item.customTitle || item.headline || item.title || item.author || item.source).slice(0,90)
  }

  async function removeCopy(item,report) {
    if (!await confirmAction('Hapus salinan postingan?', 'Salinan “' + label(item) +
        '” akan dihapus permanen, termasuk foto beresolusi lebih tinggi. Kartu dan pratinjau tetap ada.', 'Hapus salinan',true)) return
    try {
      await edit(item,true)
      if (reading === item) dialog.close()
      feedback('Salinan dihapus. Kartu tetap ada di Koleksi.')
    } catch (error) { report.textContent = error.message }
  }

  function draw(copy,item) {
    const owner = [copy.author,copy.group].filter(Boolean).join(' di ')
    add(body,'p',[copy.source,new Date(copy.savedAt).toLocaleString('id-ID'),formatBytes(postSize(item.offlinePost))].join(' · '),'post-meta')
    if (owner) add(body,'strong',owner)
    if (copy.heading) add(body,'h2',copy.heading)
    if (copy.text) add(body,'p',copy.text)
    if (copy.quote && copy.quote !== copy.text) add(body,'blockquote',copy.quote)
    if (copy.video) add(body,'p','Pemutaran video memerlukan sumber asli.','post-meta')
    for (const [index,photo] of copy.photos.entries()) {
      const figure = add(body,'figure','')
      const image = add(figure,'img','')
      image.alt = copy.video ? 'Pratinjau video' : 'Foto ' + (index+1)
      image.onerror = ()=>figure.replaceChildren('Gambar tidak dapat ditampilkan.')
      image.src = photo.pixels
      add(figure,'figcaption',image.alt + (photo.large ? ' · Resolusi lebih tinggi' : ' · Pratinjau'),'post-meta')
    }
    if (copy.ocr) {
      const details = add(body,'details','')
      add(details,'summary','Teks dari gambar')
      add(details,'p',copy.ocr)
    }
    const link = parsePost(item.url,item.source)
    if (link?.key === item.key) {
      const anchor = add(body,'a','Buka sumber asli ↗')
      anchor.target = '_blank'
      anchor.rel = 'noopener noreferrer'
      bindSourceLink(anchor,item,link)
    }
  }

  async function open(item) {
    reading = item
    body.replaceChildren()
    status.textContent = 'Membuka salinan…'
    $('refreshPost').disabled = true
    $('removePost').onclick = ()=>removeCopy(item,status)
    dialog.showModal()
    dialog.scrollTop = 0
    try {
      const copy = await readPostCopy(item)
      if (reading !== item || !dialog.open) return
      draw(copy,item)
      status.textContent = ''
      $('refreshPost').disabled = false
      request({action:'markOpened',key:item.key,at:item.at}).catch(()=>{})
    } catch (error) {
      if (reading === item) status.textContent = error.message
    }
  }

  $('refreshPost').onclick = async ()=>{
    const item = reading
    if (!item || !await confirmAction('Perbarui salinan?', 'Salinan lama akan diganti dengan teks dan gambar yang tersedia di kartu saat ini. Foto lebih tajam dipertahankan jika pratinjaunya masih sama.', 'Perbarui') || reading !== item) return
    $('refreshPost').disabled = true
    try {
      await edit(item)
      if (reading === item) dialog.close()
      feedback('Salinan diperbarui dari kartu.')
    } catch (error) {
      if (reading === item) {
        status.textContent = error.message
        $('refreshPost').disabled = false
      }
    }
  }
  $('closePostReader').onclick = ()=>dialog.close()
  dialog.onclose = ()=>{
    if (dialog.open) return
    reading = null
    body.replaceChildren()
    $('removePost').onclick = null
  }

  async function save(items) {
    if (batch) return
    const targets = items.filter(item=>supportsPostCopy(item) && !item.offlinePost)
    if (!targets.length) return feedback('Pilih postingan media sosial yang belum punya salinan offline.')
    if (items.length > 1 && !await confirmAction('Simpan ' + targets.length + ' postingan offline?',
      'Loot menyalin teks dan gambar yang tersedia. Video hanya menyertakan pratinjau. Kartu lain dan salinan lama dilewati.', 'Simpan offline')) return
    batch = true
    $('bulkOffline').disabled = true
    let saved = 0
    let failure = ''
    try {
      for (let index=0;index<targets.length;index+=12) {
        if (targets.length > 1) feedback('Menyimpan offline · ' + saved + ' dari ' + targets.length)
        const rows = targets.slice(index,index+12).map(({key,at})=>({key,at}))
        const result = await request({action:'archiveSelection',targets:rows})
        saved += result.saved
        if (result.failure) failure = result.failure
        if (/batas salinan/i.test(failure)) break
      }
      if (selecting && !failure) toggleSelection(false)
      feedback(saved + ' dari ' + targets.length + ' postingan disimpan offline. ' +
        (failure || 'Pilih Baca offline di kartu.'),Boolean(failure))
    } catch (error) {
      feedback(saved + ' dari ' + targets.length + ' postingan disimpan offline. ' + error.message,true)
    } finally {
      batch = false
      updateSelection()
    }
  }
  $('bulkOffline').onclick = ()=>save(chosen())

  function decorate(card,actions,item,other) {
    if (!supportsPostCopy(item)) return
    for (const archived of [item,other]) {
      if (!archived?.offlinePost) continue
      const name = 'Baca offline' + (other ? ' · ' + archived.source : '')
      const button = add(card.querySelector('.origin'),'button',name + ' · ' + formatBytes(postSize(archived.offlinePost)),'read-article')
      button.setAttribute('aria-label',name + ' · ' + label(archived))
      button.setAttribute('aria-haspopup','dialog')
      button.onclick = ()=>open(archived)
    }
    if (!item.offlinePost) {
      const button = document.createElement('button')
      button.title = 'Simpan offline' + (other ? ' · ' + item.source : '')
      button.onclick = ()=>save([item])
      actions.querySelector('.edit').before(button)
    }
  }

  function listCopies() {
    const list = $('postList')
    list.replaceChildren()
    if (!$('postManager').open) return
    const copies = activeItems.filter(item=>item.offlinePost)
    copies.sort((a,b)=>postSize(b.offlinePost)-postSize(a.offlinePost))
    if (!copies.length) add(list,'p','Belum ada salinan postingan aktif.')
    for (const item of copies) {
      const row = add(list,'div','')
      const info = add(row,'span',label(item))
      add(info,'small',item.source + ' · ' + formatBytes(postSize(item.offlinePost)))
      const button = add(row,'button','Hapus','danger')
      button.setAttribute('aria-label','Hapus salinan · ' + label(item))
      button.onclick = ()=>removeCopy(item,$('postWarning'))
    }
  }
  $('postManager').ontoggle = listCopies

  async function settings() {
    const seq = ++settingsSeq
    try {
      const records = await chrome.storage.local.get([offlinePrefsKey,'loot:offlineSkipped'])
      if (seq !== settingsSeq) return
      const prefs = offlinePrefs(records[offlinePrefsKey])
      $('postPhotos').checked = prefs.photos
      $('postLimit').value = String(prefs.limit)
      const used = postUsage([...activeItems,...trashItems])
      const trash = postUsage(trashItems)
      const max = prefs.limit*1048576
      $('postMeter').max = max
      $('postMeter').value = Math.min(used,max)
      $('postUsageInfo').textContent = formatBytes(used) + ' dari ' + formatBytes(max) +
        (trash ? ' · ' + formatBytes(trash) + ' di Sampah' : '')
      const skipped = records['loot:offlineSkipped']
      $('postWarning').textContent = used >= max ? 'Batas tercapai. Salinan lama tetap tersimpan. Hapus salinan atau naikkan batas.' :
        prefs.photos && skipped ? 'Terakhir gagal mengarsipkan foto pada ' + new Date(skipped).toLocaleString('id-ID') + '. Periksa ruang penyimpanan.' : ''
      listCopies()
    } catch { $('postWarning').textContent = 'Pengaturan offline belum terbaca.' }
  }
  $('postLimit').onchange = $('postPhotos').onchange = async ()=>{
    ++settingsSeq
    $('postLimit').disabled = $('postPhotos').disabled = true
    try {
      await request({action:'savePostPrefs',limit:Number($('postLimit').value),photos:$('postPhotos').checked})
      await settings()
    } catch (error) {
      await settings()
      $('postWarning').textContent = error.message
    } finally { $('postLimit').disabled = $('postPhotos').disabled = false }
  }

  function reconcile() {
    if (!reading) return
    const current = store.getActiveCard(reading.key)?.item
    if (!current || current.at !== reading.at || current.offlinePost !== reading.offlinePost) dialog.close()
  }
  return {decorate,settings,reconcile,get busy(){return batch}}
}
