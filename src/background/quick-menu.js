// Popup-only controls. Keep the main list at its existing height.
function bindCaptureMenu() {
  const trigger = $('captureToggle')
  const menu = $('capturePanel')
  const picker = $('tabPicker')
  const result = $('captureResult')
  const all = $('pickAllTabs')
  const options = $('tabOptions')
  let rows = [],busy = false,revision = 0,videoPage

  function status(message='',failed=false) {
    result.textContent = message
    result.classList.toggle('failed',failed)
  }
  // An unpacked extension can serve the edited popup while Chrome is
  // still running its previous manifest. Never label the popup binding
  // as the shortcut for saving a page.
  async function showShortcut() {
    const help = $('shortcutHelp')
    const fix = $('fixShortcut')
    help.hidden = true
    $('pageShortcut').textContent = ''
    const commands = await chrome.commands?.getAll().catch(()=>[]) || []
    const save = commands.find(c=>c.name==='save-page')
    const popup = commands.find(c=>c.name==='_execute_action')?.shortcut
    if (save?.shortcut && save.shortcut!==popup) {
      $('pageShortcut').textContent = save.shortcut
      return
    }
    help.hidden = false
    if (!save && !chrome.runtime.getManifest().commands?.['save-page']) {
      $('shortcutReason').textContent = 'Muat ulang Loot untuk mendaftarkan pintasan simpan halaman.'
      fix.textContent = 'Muat ulang Loot'
      fix.onclick = ()=>chrome.runtime.reload()
      return
    }
    $('shortcutReason').textContent = (popup ? popup+' membuka popup. ' : '')+
      'Atur tombol untuk “Simpan halaman aktif ke Loot”.'
    fix.textContent = 'Atur pintasan'
    fix.onclick = ()=>{
      const url = navigator.userAgent.includes('Edg/') ? 'edge://extensions/shortcuts' : 'chrome://extensions/shortcuts'
      chrome.tabs.create({url}).catch(()=>status('Buka '+url+' di tab baru.',true))
    }
  }
  function update() {
    const target = activeTab && !activeTab.incognito && !activeTab.pendingUrl && webTarget(activeTab.url)
    const saved = Boolean(target && store.hasActive(target.key))
    const label = saved ? 'Halaman tersimpan · Opsi simpan' : 'Simpan ke Loot'
    trigger.title = label
    trigger.setAttribute('aria-label',label)
    trigger.classList.toggle('saved',saved)
    $('captureIcon').setAttribute('d',saved ? 'M4 12l5 5L20 6' : 'M12 5v14M5 12h14')
    $('savePage').firstElementChild.textContent = saved ? 'Halaman sudah tersimpan' : 'Simpan halaman ini'
    $('savePage').disabled = busy || saved || !target
    $('saveArea').disabled = busy || !target
    $('saveTime').hidden = target?.source!=='YouTube' && !(target && videoPage===target.url)
    const last = saved && store.getActiveCard(target.key)?.item.positionSeconds
    $('savedTime').textContent = Number.isInteger(last) ? 'Tersimpan '+mediaTime(last) : ''
    $('saveTime').disabled = busy
    $('chooseTabs').disabled = busy || Boolean(activeTab?.incognito)
  }
  function showPicker(open) {
    revision++
    status()
    picker.hidden = !open
    $('captureActions').hidden = open
    rows = []
    options.replaceChildren()
    syncSelection()
  }
  function show(open) {
    menu.hidden = !open
    trigger.setAttribute('aria-expanded',String(open))
    showPicker(false)
    if (open) {
      showSync(false)
      videoPage = undefined
      update()
      const tab = activeTab
      if (tab && !tab.incognito && !tab.pendingUrl && webTarget(tab.url)?.source==='Web' &&
          !nativePlatform(tab.url) && !identify(tab.url) && chrome.scripting?.executeScript) {
        const started = revision
        chrome.scripting.executeScript({target:{tabId:tab.id},func:readPlayback,args:[tab.url,null]})
          .then(([frame])=>{
            if (revision!==started || !Number.isSafeInteger(frame?.result)) return
            videoPage = tab.url
            update()
          }).catch(()=>{})
      }
      showShortcut()
    }
  }
  trigger.onclick = ()=>show(menu.hidden)
  for (const event of ['click','focusin']) document.addEventListener(event,e=>{
    if (!menu.hidden && !menu.contains(e.target) && !trigger.contains(e.target)) show(false)
  })
  document.addEventListener('keydown',e=>{
    if (menu.hidden || e.key!=='Escape') return
    e.preventDefault()
    if (!picker.hidden) $('cancelTabs').click()
    else { show(false); trigger.focus() }
  })

  function syncSelection() {
    const count = rows.filter(row=>row.input.checked).length
    all.checked = count>0 && count===rows.length
    all.indeterminate = count>0 && count<rows.length
    all.disabled = busy || !rows.length
    $('cancelTabs').disabled = busy
    for (const {input} of rows) input.disabled = busy
    $('saveTabs').disabled = busy || !count
    $('saveTabs').textContent = busy ? 'Menyimpan…' : count ? 'Simpan '+count+' tab' : 'Simpan'
  }
  all.onchange = ()=>{
    for (const {input} of rows) input.checked = all.checked
    syncSelection()
  }
  options.onchange = syncSelection
  $('cancelTabs').onclick = ()=>{
    showPicker(false)
    $('chooseTabs').focus()
  }
  $('chooseTabs').onclick = async()=>{
    showPicker(true)
    const started = revision
    const tabs = await chrome.tabs.query({currentWindow:true}).catch(()=>[])
    if (started!==revision) return
    const seen = new Set()
    // Prefer the highlighted copy when the same page is open twice.
    for (const tab of tabs.sort((a,b)=>Number(Boolean(b.highlighted))-Number(Boolean(a.highlighted)))) {
      const target = !tab.incognito && !tab.pendingUrl && webTarget(tab.url)
      if (!target || seen.has(target.key) || store.hasActive(target.key)) continue
      seen.add(target.key)
      const label = add(options,'label','')
      label.title = tab.url
      const input = add(label,'input','')
      input.type = 'checkbox'
      input.checked = Boolean(tab.highlighted || tab.active)
      add(label,'span',tab.title || new URL(tab.url).hostname)
      rows.push({input,id:tab.id,url:tab.url})
    }
    if (!rows.length) status('Tidak ada tab web baru untuk disimpan.')
    syncSelection()
    const focus = rows.length ? all : $('cancelTabs')
    focus.focus()
  }
  async function save(action,selected) {
    if (busy) return
    const started = revision
    busy = true
    status('Menyimpan…')
    update()
    syncSelection()
    try {
      const reply = await chrome.runtime.sendMessage({action,tabId:activeTab?.id,url:activeTab?.url,selected})
      if (reply?.selecting) return window.close()
      if (started!==revision) return
      if (reply?.error) return status(reply.error,true)
      if (!picker.hidden) showPicker(false)
      status(reply?.message || 'Tersimpan di Loot')
    } catch {
      if (started===revision) status('Gagal menyimpan. Muat ulang halaman lalu coba lagi.',true)
    } finally {
      busy = false
      update()
      syncSelection()
    }
  }
  $('savePage').onclick = ()=>save('capturePage')
  $('saveArea').onclick = ()=>save('captureArea')
  $('saveTime').onclick = ()=>save('captureTime')
  $('saveTabs').onclick = ()=>save('captureTabs',rows.filter(row=>row.input.checked).map(({id,url})=>({id,url})))
  return update
}
