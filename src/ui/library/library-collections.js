function createCollectionTools() {
  let names = []
  let listSignature
  let active = ''
  let dragging
  const pressed = id=>$(id).getAttribute('aria-pressed') === 'true'
  const count = item=>item.openCount || (item.lastOpenedAt ? 1 : 0)
  const edit = (op,data={})=>request({action:'editLibrary',op,...data})
  const ref = ({key,at})=>({key,at})
  const order = ()=>$('orderBy').value || (pressed('opens') ? 'recent' : '')
  const time = new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short'})
  function filters(query) {
    const operators = collectionQuery(query)
    $('naturalHint').textContent = operators.inferred.length ? 'Filter terbaca · '+operators.inferred.join('  ') : ''
    const history = pressed('opens')
    const dead = pressed('deadLinks')
    return {
      text:operators.text,
      filtered:Boolean(active || history || dead || operators.filtered),
      matches:card=>(!active || card.item.collections?.includes(active)) &&
        (!history || card.item.lastOpenedAt) && (!dead || card.item.linkCheck?.status === 'dead') && operators.matches(card)
    }
  }
  function sort(rows) {
    const recent = (a,b)=>(b.item.lastOpenedAt || 0) - (a.item.lastOpenedAt || 0)
    switch (order()) {
      case 'popular': rows.sort((a,b)=>count(b.item)-count(a.item) || recent(a,b)); break
      case 'recent': rows.sort(recent); break
      case 'old': rows.sort((a,b)=>a.item.at-b.item.at); break
      case 'new': rows.sort((a,b)=>b.item.at-a.item.at); break
    }
  }
  function reset() {
    active = ''
    $('orderBy').value = ''
    for (const id of ['opens','deadLinks']) $(id).setAttribute('aria-pressed','false')
  }
  function update() {
    for (const id of ['manual','checkLinks','opens','deadLinks','sortFacet']) $(id).hidden = trashView
    $('clearOpens').hidden = trashView || !pressed('opens')
    for (const button of $('manualList').querySelectorAll('[data-collection]')) {
      button.setAttribute('aria-pressed',String(button.dataset.collection === active))
    }
  }
  function refreshList(values) {
    if (values) names = [...values].sort((a,b)=>a.localeCompare(b,'id'))
    if (!names.includes(active)) active = ''
    const totals = new Map()
    if (names.length) for (const item of activeItems) {
      for (const name of item.collections || []) totals.set(name,1+(totals.get(name) || 0))
    }
    const signature = JSON.stringify(names.map(name=>[name,totals.get(name)]))
    if (signature === listSignature) return
    listSignature = signature
    const list = $('manualList')
    const focused = document.activeElement
    const previous = focused.closest?.('[data-group-name]')?.dataset.groupName
    list.replaceChildren()
    if (!names.length) add(list,'span','Gunakan + untuk membuat koleksi.','manual-hint')
    for (const name of names) {
      const row = add(list,'div','','manual-row')
      row.dataset.groupName = name
      const button = add(row,'button','')
      button.dataset.collection = name
      button.title = name
      add(button,'span',name)
      add(button,'small',String(totals.get(name) || 0))
      button.onclick = ()=>{
        active = active === name ? '' : name
        render()
      }
      const settings = add(row,'button','…')
      settings.title = 'Kelola ' + name
      settings.setAttribute('aria-label',settings.title)
      settings.onclick = ()=>organize(name)
      if (previous === name) (focused.dataset.collection ? button : settings).focus({preventScroll:true})
      row.ondragover = event=>{
        if (!dragging || !event.dataTransfer.types.includes('application/x-loot-card') || dragging.from === name) return
        event.preventDefault()
        event.dataTransfer.dropEffect = dragging.from && !event.ctrlKey && !event.metaKey ? 'move' : 'copy'
        row.classList.add('drop-target')
      }
      row.ondragleave = event=>{
        if (!row.contains(event.relatedTarget)) row.classList.remove('drop-target')
      }
      row.ondrop = async event=>{
        event.preventDefault()
        row.classList.remove('drop-target')
        if (!dragging || !event.dataTransfer.types.includes('application/x-loot-card') || dragging.from === name) return
        const {from,target} = dragging
        dragging = null
        const move = from && !event.ctrlKey && !event.metaKey
        try {
          await edit('assign',{targets:[target],add:[name],remove:move ? [from] : []})
          feedback((move ? 'Dipindahkan ke ' : 'Ditambahkan ke ')+name+'.')
        } catch (error) { feedback(error.message,true) }
      }
    }
    update()
  }

  function organize(previous='',targets=[],titleItem=null) {
    const dialog = $('organizeDialog')
    const field = $('organizeValue')
    const remove = $('organizeRemove')
    const form = $('organizeForm')
    const single = targets.length === 1
    const assigning = targets.length > 0
    const heading = titleItem && cardHeading({...titleItem,customTitle:''})
    const original = heading?.headline || heading?.title || ''
    const membership = $('membership')
    membership.replaceChildren()
    $('organizeError').textContent = ''
    $('organizeTitle').textContent = titleItem ? 'Ubah judul' : previous ? 'Kelola koleksi' :
      assigning ? single ? 'Atur koleksi' : 'Tambah ke koleksi' : 'Buat koleksi'
    $('organizeHint').textContent = titleItem ? 'Judul asli tetap bisa dicari. Kosongkan untuk memulihkannya.' :
      previous ? 'Menghapus koleksi tetap menyimpan semua kartu di Loot.' :
      assigning ? single ? 'Centang koleksi yang diinginkan. Hapus centang untuk mengeluarkan kartu.' :
        'Tambahkan '+targets.length+' simpanan tanpa mengubah koleksi yang lain.' :
        'Seret kartu ke nama koleksi atau gunakan menu kartu.'
    $('fieldLabel').textContent = titleItem ? 'Judul kartu' : assigning && names.length ? 'Koleksi baru (opsional)' : 'Nama koleksi'
    field.required = !titleItem && (!assigning || !names.length)
    field.maxLength = titleItem ? 200 : 60
    field.value = titleItem ? titleItem.customTitle || (original.length <= 200 ? original : '') : previous
    field.placeholder = titleItem ? original.slice(0,80) : 'Misalnya Ide desain'
    remove.hidden = !previous && !titleItem?.customTitle
    remove.textContent = titleItem ? 'Pulihkan judul' : 'Hapus koleksi'
    const boxes = []
    if (assigning) for (const name of names) {
      const label = add(membership,'label','')
      const box = add(label,'input','')
      box.type = 'checkbox'
      box.value = name
      box.checked = box.defaultChecked = single && Boolean(targets[0].collections?.includes(name))
      boxes.push(box)
      add(label,'span',name)
    }
    async function submit(deleting) {
      const value = field.value.trim()
      const buttons = form.querySelectorAll('button')
      for (const button of buttons) button.disabled = true
      try {
        let notice = 'Koleksi diperbarui.'
        if (titleItem) {
          const custom = deleting || value === original ? '' : value
          await request({action:'updatePersonal',key:titleItem.key,at:titleItem.at,field:'customTitle',
            previous:titleItem.customTitle || '',value:custom})
          notice = custom ? 'Judul disimpan.' : 'Judul asli dipulihkan.'
        } else if (previous) {
          if (deleting && !await confirmAction('Hapus “'+previous+'”?','Semua kartu tetap ada di Loot.','Hapus koleksi',true)) return
          const selected = active === previous
          await edit(deleting ? 'delete' : 'rename',{previous,name:value})
          if (selected) {
            active = deleting ? '' : value
            render()
          }
          notice = deleting ? 'Koleksi dihapus. Kartu tetap ada.' : 'Nama koleksi disimpan.'
        } else {
          const add = boxes.filter(box=>box.checked && !box.defaultChecked).map(box=>box.value)
          const remove = boxes.filter(box=>!box.checked && box.defaultChecked).map(box=>box.value)
          if (!value && !add.length && !remove.length) throw Error('Pilih koleksi atau isi nama baru.')
          await edit('assign',{targets:targets.map(ref),name:value,add,remove})
          if (!assigning) notice = 'Koleksi dibuat. Seret kartu ke '+value+'.'
        }
        dialog.close()
        feedback(notice)
      } catch (error) { $('organizeError').textContent = error.message }
      finally { for (const button of buttons) button.disabled = false }
    }
    form.onsubmit = event=>{ event.preventDefault(); submit(false) }
    remove.onclick = ()=>submit(true)
    $('organizeCancel').onclick = ()=>dialog.close()
    dialog.showModal()
    if (boxes.length) boxes[0].focus()
    else { field.focus(); field.select() }
  }

  function decorate(card,item,actions) {
    const origin = card.querySelector('.origin')
    const checked = item.linkCheck
    if (checked && checked.status !== 'ok') {
      const label = add(origin,'span',checked.status === 'dead' ? 'Tautan mati' : 'Belum pasti','link-'+checked.status)
      label.title = 'Diperiksa '+time.format(checked.at)
    }
    if (pressed('opens') || ['recent','popular'].includes(order())) {
      add(origin,'span',item.lastOpenedAt ? count(item)+'× dibuka · '+time.format(item.lastOpenedAt) : 'Belum dibuka','open-info')
    }
    if (selecting) return
    const menu = actions.querySelector('.menu')
    function action(title,handler) {
      const button = document.createElement('button')
      button.title = title
      button.setAttribute('aria-haspopup','dialog')
      button.onclick = handler
      menu.querySelector('.favorite').after(button)
    }
    if (item.url) action('Periksa tautan',()=>check([item]))
    action('Ubah judul',()=>organize('',[],item))
    action('Atur koleksi',()=>organize('',[item]))
    const content = card.querySelector('.content')
    content.draggable = true
    for (const image of content.querySelectorAll('img')) image.draggable = false
    content.ondragstart = event=>{
      dragging = {target:ref(item),from:active}
      event.dataTransfer.setData('application/x-loot-card','1')
      event.dataTransfer.effectAllowed = 'copyMove'
    }
    content.ondragend = ()=>{
      dragging = null
      for (const row of $('manualList').children) row.classList.remove('drop-target')
    }
  }

  $('newCollection').onclick = ()=>organize()
  $('bulkCollect').onclick = ()=>organize('',chosen())
  $('orderBy').onchange = render
  for (const id of ['opens','deadLinks']) $(id).onclick = ()=>{
    $(id).setAttribute('aria-pressed',String(!pressed(id)))
    render()
  }
  $('clearOpens').onclick = async ()=>{
    if (!await confirmAction('Hapus semua riwayat buka?','Waktu dan jumlah buka di seluruh koleksi dan Sampah akan dihapus. Simpanan tetap ada.','Hapus riwayat',true)) return
    try { await edit('clearHistory'); feedback('Riwayat buka dihapus.') }
    catch (error) { feedback(error.message,true) }
  }
  $('operatorHelp').onclick = ()=>$('operators').showModal()
  $('operatorExamples').onclick = event=>{
    const button = event.target.closest('button')
    if (!button) return
    $('operators').close()
    const input = $('query')
    input.value = (input.value.trim()+' '+button.textContent).trim()+' '
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.focus()
  }

  // Only probe saved HTTP(S) destinations after explicit confirmation.
  // Never follow redirects into another origin, use cookies or download bodies.
  function checkable(item) {
    if (!item.url || !parsePost(item.url,item.source)) return
    const url = new URL(item.url)
    const host = url.hostname.replace(/\.$/,'')
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port ||
        !host.includes('.') || host.includes(':') || /^\d+(\.\d+){3}$/.test(host) ||
        /\.(localhost|internal|local|lan|home|arpa|test|invalid)$/.test(host)) return
    url.hash = ''
    return url.href
  }
  async function probe(url,signal) {
    try {
      const response = await fetch(url,{method:'HEAD',credentials:'omit',redirect:'manual',
        referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])})
      if (response.status === 404 || response.status === 410) return 'dead'
      if (response.ok) return 'ok'
    } catch { /* Offline, timeout or restricted destinations cannot establish removal. */ }
    return 'unknown'
  }
  function check(targets,scope = 'Kartu ini') {
    const links = new Map()
    for (const item of targets) {
      const url = checkable(item)
      if (!url) continue
      if (!links.has(url)) links.set(url,[])
      links.get(url).push({...ref(item),url:item.url})
    }
    const dialog = $('checkDialog')
    const status = $('checkStatus')
    const start = $('checkStart')
    const close = $('checkClose')
    const progress = $('checkProgress')
    let running
    progress.hidden = true
    start.hidden = !links.size
    close.textContent = 'Tutup'
    $('checkScope').textContent = links.size ?
      scope+' mencakup '+links.size+' URL unik yang bisa diperiksa. Loot menghubungi situs tanpa cookie. Situs bisa melihat alamat IP dan URL yang diminta. Hanya respons 404 atau 410 ditandai mati. Kartu tetap disimpan.' :
      'Tidak ada tautan yang bisa diperiksa. Alamat lokal, alamat IP dan port khusus dilewati.'
    status.textContent = ''
    close.onclick = ()=>{
      if (running) running.abort()
      else dialog.close()
    }
    dialog.oncancel = event=>{
      if (running) { event.preventDefault(); running.abort() }
    }
    start.onclick = async ()=>{
      running = new AbortController()
      const {signal} = running
      const queue = [...links]
      const totals = {dead:0,unknown:0,ok:0}
      start.hidden = true
      close.textContent = 'Hentikan'
      progress.max = queue.length
      progress.value = 0
      progress.hidden = false
      status.textContent = 'Memeriksa…'
      try {
        for (let i=0;i<queue.length && !signal.aborted;i+=3) {
          const batch = await Promise.all(queue.slice(i,i+3).map(async ([url,rows])=>{
            const status = await probe(url,signal)
            return {status,rows}
          }))
          if (signal.aborted) break
          await edit('linkStatus',{targets:batch.flatMap(({rows,status})=>rows.map(row=>({...row,status})))})
          for (const {status} of batch) totals[status]++
          progress.value += batch.length
          status.textContent = progress.value+' dari '+queue.length+' diperiksa.'
        }
        status.textContent = (signal.aborted ? 'Dihentikan. ' : 'Selesai. ')+totals.ok+' merespons, '+
          totals.dead+' mati, '+totals.unknown+' belum pasti. Gunakan filter Tautan mati untuk melihat hasil.'
      } catch (error) { status.textContent = error.message }
      finally { running = null; close.textContent = 'Tutup' }
    }
    dialog.showModal()
  }
  $('checkLinks').onclick = ()=>{
    if (selecting) check(chosen(),'Pilihanmu')
    else check(results.flatMap(card=>card.pair ? [card.item,card.pair.other] : [card.item]),'Hasil saat ini')
  }
  return {filters,sort,reset,update,refreshList,decorate,order,get active(){ return active },get size(){ return names.length }}
}
