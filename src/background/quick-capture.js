// The badge is per tab. Look up only the canonical card, never persist browsing history.
const badgeReads = new Map()
async function refreshSavedBadge(tabId) {
  if (!chrome.action?.setBadgeText || !chrome.tabs.get || !Number.isInteger(tabId) || captureBadges.has(tabId)) return
  const ticket = {}
  badgeReads.set(tabId,ticket)
  try {
    const tab = await chrome.tabs.get(tabId)
    if (tab.incognito) return
    const target = !tab.pendingUrl && webTarget(tab.url)
    const saved = target && isLootItem(target.key,(await chrome.storage.local.get(target.key))[target.key])
    if (badgeReads.get(tabId)!==ticket || captureBadges.has(tabId)) return
    await Promise.all([
      chrome.action.setBadgeText({tabId,text:saved ? '✓' : ''}),
      chrome.action.setTitle({tabId,title:saved ? 'Sudah tersimpan di Loot' : chrome.runtime.getManifest().action.default_title})
    ])
  } catch { /* The tab may already be closed. */ }
  finally { if (badgeReads.get(tabId)===ticket) badgeReads.delete(tabId) }
}
if (chrome.action?.setBadgeText) {
  chrome.tabs.onActivated.addListener(({tabId})=>refreshSavedBadge(tabId))
  chrome.tabs.onUpdated.addListener((id,change,tab)=>{
    if (change.url) {
      clearTimeout(captureBadges.get(id))
      captureBadges.delete(id)
    }
    if (change.url || change.status==='complete' && tab?.active) refreshSavedBadge(id)
  })
  chrome.tabs.onRemoved.addListener(id=>{
    clearTimeout(captureBadges.get(id))
    captureBadges.delete(id)
    badgeReads.delete(id)
  })
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area!=='local' || !Object.values(changes).some(c=>c.newValue?.url || c.oldValue?.url)) return
    chrome.tabs.query({active:true,windowType:'normal'}).then(tabs=>{
      for (const tab of tabs) {
        if (tab.incognito) continue
        const target = webTarget(tab.url)
        if (target && Object.hasOwn(changes,target.key)) refreshSavedBadge(tab.id)
      }
    }).catch(()=>{})
  })
}

chrome.commands?.onCommand.addListener(async(command,tab)=>{
  if (command!=='save-page') return
  tab ||= (await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]
  if (!tab?.active || tab.incognito || tab.pendingUrl || !webTarget(tab.url)) return
  await saveCurrentPage(tab)
})

function saveNewTab(tab,target) {
  return serialize(async()=>{
    if (isLootItem(target.key,(await local.get(target.key))[target.key])) return false
    const title = target.source==='YouTube' ? tab.title?.replace(/ - YouTube$/,'') : tab.title
    await saveExplicitLink(target,title,{})
    return true
  })
}

async function saveCurrentPage(tab) {
  let message
  try {
    const added = await saveNewTab(tab,webTarget(tab.url))
    message = added ? 'Halaman tersimpan di Loot' : 'Sudah ada di Loot'
  } catch {
    const error = 'Halaman gagal disimpan. Periksa ruang penyimpanan Loot.'
    if (chrome.action) await captureFeedback(tab,'!',error)
    return {error}
  }
  if (chrome.action) await captureFeedback(tab,'OK',message)
  return {message}
}

// Only the popup supplies tab IDs. Revalidate each selection against its window
// and original URL in case a tab navigated while the picker was open.
async function savePickedTabs(windowId,selected) {
  if (!Array.isArray(selected) || !selected.length) throw Error('Pilih tab dulu.')
  const current = await chrome.tabs.query({windowId})
  const tabs = new Map(current.map(tab=>[tab.id,tab]))
  const seen = new Set()
  let added=0, skipped=0, failed=0
  for (const choice of selected) {
    const tab = tabs.get(choice?.id)
    const target = tab && !tab.incognito && !tab.pendingUrl && tab.url===choice.url && webTarget(tab.url)
    if (!target) { failed++; continue }
    if (seen.has(target.key)) { skipped++; continue }
    seen.add(target.key)
    try {
      const saved = await saveNewTab(tab,target)
      if (saved) added++
      else skipped++
    } catch { failed++ }
  }
  return {message:[added+' tersimpan',skipped && skipped+' sudah ada',failed && failed+' gagal'].filter(Boolean).join(' · ')}
}

async function saveVideoTime(tab) {
  const target = webTarget(tab.url)
  if (target.source!=='YouTube' && (target.source!=='Web' || nativePlatform(tab.url) || identify(tab.url))) {
    throw Error('Buka halaman satu video dulu.')
  }
  const [frame] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:readPlayback,
    args:[tab.url,target.source==='YouTube' ? target.key.slice(3) : null]})
  const seconds = frame?.result
  if (!Number.isSafeInteger(seconds) || seconds<0) throw Error('Tampilkan videonya dan tunggu iklan selesai.')
  target.positionSeconds = seconds
  const title = target.source==='YouTube' ? tab.title?.replace(/ - YouTube$/,'') : tab.title
  const item = await serialize(()=>saveExplicitLink(target,title,{}))
  if (target.source==='YouTube') queueNativePreview(item)
  return {message:'Mulai dari '+mediaTime(seconds)+' saat dibuka dari Loot.'}
}

// Only seek in a new tab explicitly opened from a saved card. Never seek
// on a regular visit or pass a private playback position to a web server.
const pendingPlayback = new Map()
async function openTimedWeb(key) {
  if (typeof key!=='string' || !key.startsWith('web:')) throw Error('Kartu tidak valid.')
  const item = (await local.get(key))[key]
  const link = parsePost(item?.url,'Web')
  const seconds = item?.source==='Web' && link?.key===key && sourcePosition(item,link)
  if (!Number.isSafeInteger(seconds)) throw Error('Posisi video tidak tersedia.')
  const tab = await chrome.tabs.create({url:link.url})
  pendingPlayback.set(tab.id,{url:link.url,seconds})
  setTimeout(()=>pendingPlayback.delete(tab.id),20000)
  // onUpdated can precede the response to tabs.create on cached documents.
  await chrome.tabs.get(tab.id).then(resumePlayback,()=>pendingPlayback.delete(tab.id))
  await markOpened(key,item)
  return {}
}
function resumePlayback(tab) {
  const job = pendingPlayback.get(tab.id)
  if (!job || tab.status!=='complete' || tab.pendingUrl) return
  pendingPlayback.delete(tab.id)
  if (tab.incognito || tab.url!==job.url) return
  chrome.scripting.executeScript({target:{tabId:tab.id},func:readPlayback,
    args:[job.url,null,job.seconds]}).catch(()=>{})
}
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
  if (pendingPlayback.has(id) && change.status==='complete' && tab) resumePlayback(tab)
})
chrome.tabs.onRemoved.addListener(id=>pendingPlayback.delete(id))

// Injected only after the popup action. The selection never receives the
// screenshot. Only viewport coordinates go back to the worker.
function selectCaptureArea(expected) {
  if (location.href!==expected || document.hidden || visualViewport?.scale!==1) return
  return new Promise(resolve=>{
    const host = document.createElement('div')
    host.style.cssText='all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;cursor:crosshair!important;touch-action:none!important;user-select:none!important'
    const root = host.attachShadow({mode:'closed'})
    const box = document.createElement('div')
    const hint = document.createElement('div')
    hint.textContent='Seret untuk memilih area · Esc untuk batal'
    hint.style.cssText='position:absolute;left:50%;top:18px;transform:translateX(-50%);padding:9px 15px;background:#164936;color:white;border-radius:12px;font:600 14px system-ui;pointer-events:none'
    box.style.cssText='position:absolute;outline:2px solid #94efbc;box-shadow:0 0 0 100vmax #081b165e;pointer-events:none'
    root.append(box,hint)
    document.documentElement.append(host)
    const controller = new AbortController()
    const options = {capture:true,signal:controller.signal}
    const view = {w:innerWidth,h:innerHeight,scrollX,scrollY}
    let start,rect
    const timer = setTimeout(()=>finish(),25000)
    function finish(result) {
      if (controller.signal.aborted) return
      clearTimeout(timer)
      controller.abort()
      host.remove()
      if (!result) return resolve()
      requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(result)))
    }
    for (const event of ['blur','resize','scroll','pagehide','pointercancel']) {
      window.addEventListener(event,()=>finish(),options)
    }
    window.addEventListener('keydown',e=>{
      if (e.key==='Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish() }
    },options)
    host.addEventListener('pointerdown',e=>{
      if (!e.isTrusted || e.button!==0 || start) return
      e.preventDefault()
      host.setPointerCapture(e.pointerId)
      hint.hidden = true
      start = e
    },options)
    function move(e) {
      if (!start || start.pointerId!==e.pointerId) return
      const x = Math.max(0,Math.min(innerWidth,e.clientX)), y = Math.max(0,Math.min(innerHeight,e.clientY))
      rect = {...view,left:Math.min(start.clientX,x),y:Math.min(start.clientY,y),
        right:Math.max(start.clientX,x),bottom:Math.max(start.clientY,y)}
      Object.assign(box.style,{left:rect.left+'px',top:rect.y+'px',width:rect.right-rect.left+'px',height:rect.bottom-rect.y+'px'})
    }
    host.addEventListener('pointermove',move,options)
    host.addEventListener('pointerup',e=>{
      if (!e.isTrusted || start?.pointerId!==e.pointerId) return
      move(e)
      finish(rect.right-rect.left>=8 && rect.bottom-rect.y>=8 ? rect : null)
    },options)
  })
}

async function saveArea(tab) {
  const [selection] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:selectCaptureArea,args:[tab.url]})
  const rect = selection?.result
  if (!rect || !selection.documentId) return
  async function verify() {
    const [current] = await chrome.tabs.query({active:true,windowId:tab.windowId})
    if (current?.id!==tab.id || current.url!==tab.url || current.pendingUrl) return false
    const [check] = await chrome.scripting.executeScript({
      target:{tabId:tab.id,documentIds:[selection.documentId]},args:[tab.url,rect],
      func:(url,r)=>!document.hidden && location.href===url && visualViewport.scale===1 &&
        innerWidth===r.w && innerHeight===r.h && scrollX===r.scrollX && scrollY===r.scrollY
    })
    return check?.result
  }
  if (!await verify()) throw Error('Tampilan berubah. Pilih area lagi.')
  const png = await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'})
  if (!await verify()) throw Error('Tampilan berubah. Pilih area lagi.')
  const pixels = await cropTabImage(png,rect)
  if (!isThumbnail(pixels?.image) || !isPhotoInput(pixels?.snapshot)) throw Error('Area tidak terbaca.')
  const url = clipSource({},tab)
  return serialize(()=>saveWebClip({source:'Web',clip:'image',url,author:new URL(url).hostname,
    title:excerptText(tab.title) || 'Tangkapan layar',hasImage:true,...pixels}))
}

async function quickCapture(message,sender) {
  const clip = message.action==='quickClip'
  if (clip) {
    if (sender.frameId!==0 || !sender.tab?.active || sender.tab.incognito ||
        !['image','quote'].includes(message.kind)) throw Error('Sumber klip tidak valid.')
  } else if (sender.url!==chrome.runtime.getURL('index.html') || sender.tab?.incognito) {
    throw Error('Buka Loot dari tab sumber.')
  }
  const [tab] = await chrome.tabs.query({active:true,lastFocusedWindow:true})
  if (!tab || tab.incognito) throw Error('Buka jendela biasa.')
  if (!clip && message.action==='captureTabs') return savePickedTabs(tab.windowId,message.selected)
  if (tab.id!==(clip ? sender.tab.id : message.tabId) || tab.url!==message.url || tab.pendingUrl ||
      !webTarget(tab.url) || (clip && sender.url?.split('#')[0]!==tab.url.split('#')[0])) {
    throw Error('Tab berubah atau tidak bisa disimpan.')
  }
  if (clip) {
    const image = message.kind==='image'
    return handleWebCapture({menuItemId:image?'loot-image':'loot-quote',pageUrl:tab.url,
      selectionText:message.text,srcUrl:message.src,linkUrl:message.link},tab)
  }
  if (message.action==='captureArea') {
    // Acknowledge the validated action before the popup closes. The worker
    // keeps the pending script call and all pixels out of the popup.
    saveArea(tab).then(result=>{
      if (result) return captureFeedback(tab,'OK',result)
    }).catch(()=>captureFeedback(tab,'!','Gagal menangkap area. Coba lagi di halaman web biasa.'))
    return {selecting:true}
  }
  if (message.action==='captureTime') return saveVideoTime(tab)
  return saveCurrentPage(tab)
}
