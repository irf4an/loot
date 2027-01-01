// BM-01–03. Only an explicit import reads the browser's bookmark tree.
const bookmarkSyncKey = 'loot:bookmarks'
const bookmarkImportKey = 'loot:browserImport'
const bookmarkAccess = {permissions:['bookmarks']}

// Chrome supplies the new URL on edits, never the old one. Keep a reverse
// lookup in worker memory only, so deleting a card leaves no second URL on disk.
const bookmarkTargets = new Map()
let indexedBookmarks = false
function indexBookmarks(records) {
  bookmarkTargets.clear()
  for (const [key,item] of Object.entries(records)) {
    for (const id of item.bookmarkIds || []) bookmarkTargets.set(id,key)
  }
  indexedBookmarks = true
}

function groupBookmarks(nodes) {
  const grouped = new Map(), byId = new Map()
  function visit(nodes) {
    for (const node of nodes) {
      if (node.children) visit(node.children)
      const target = webTarget(node.url)
      if (!target) continue
      const {key} = target
      byId.set(node.id,key)
      if (!grouped.has(key)) grouped.set(key,{target,node,ids:[]})
      const group = grouped.get(key)
      group.ids.push(node.id)
      if (node.dateAdded > group.node.dateAdded) Object.assign(group,{target,node})
    }
  }
  visit(nodes)
  return {grouped,byId}
}

async function requireBookmarks() {
  if (!chrome.bookmarks || !await chrome.permissions.contains(bookmarkAccess)) {
    throw Error('Akses bookmark tidak tersedia. Periksa izin ekstensi Loot di browser.')
  }
}

async function syncBookmarks() {
  await requireBookmarks()
  const batch = groupBookmarks(await chrome.bookmarks.getTree())
  const records = await local.get(null)
  return commitBookmarks(records,batch,true)
}

// Use the same duplicate, tombstone and annotation rules for one event and
// for a historical import. In a partial batch, unrelated IDs are still live.
async function commitBookmarks(records,{grouped,byId},full=false) {
  const {updates,obsolete} = planLinkUpgrades(records,grouped)
  let added = 0, changed = 0
  const hasWebMarkers = Object.keys(records).some(key=>key.startsWith('removedWeb:'))
  for (const [key,{target,node,ids}] of grouped) {
    const current = records[key] ?? (hasWebMarkers && await previousWebRemoval(records,node.url,target))
    if (current?.removed && !(node.dateAdded > current.removedAt)) continue
    if (current && !current.removed && !current.bookmarkIds) continue
    const item = capturedItem(target,node.title,node.dateAdded || Date.now())
    item.bookmarkIds = full ? ids : [...new Set([...(current?.bookmarkIds || []),...ids])]
    if (current?.bookmarkIds) {
      const title = node.title?.trim() ? item.title : current.title || item.title
      if (current.title === title && current.bookmarkIds.join() === item.bookmarkIds.join() &&
          (item.positionSeconds == null || item.positionSeconds === current.positionSeconds)) continue
      updates[key] = {...current,title,bookmarkIds:item.bookmarkIds}
      if (item.positionSeconds != null) updates[key].positionSeconds = item.positionSeconds
      changed++
    } else {
      const restored = inTrash(key,current) && current.trash
      if (restored && target.source === 'Web' && restored.bookmarkIds) {
        // A new save can recover this card, but not the IDs of deleted bookmarks.
        updates[key] = {...restored,...item}
      } else if (hasBoundContent(restored)) updates[key] = combineCaptures(restored,item)
      else if (restored && linkPlatforms.has(target.source)) updates[key] = combineCaptures(item,restored)
      else {
        if (restored) keepPersonal(item,[restored])
        updates[key] = item
      }
      added++
    }
  }
  for (const [key,item] of Object.entries(records)) {
    if (!item.bookmarkIds?.length || grouped.has(key)) continue
    const remaining = item.bookmarkIds.filter(id=>!byId.has(id))
    if (remaining.length === item.bookmarkIds.length) continue
    const destinationKey = byId.get(item.bookmarkIds[0])
    const retainNotes = records[destinationKey] && (item.note || item.topics || item.pinned || item.favorite)
    if (remaining.length || hasBoundContent(item) || retainNotes) {
      updates[key] = {...item}
      if (remaining.length) updates[key].bookmarkIds = remaining
      else delete updates[key].bookmarkIds
      continue
    }
    const destination = updates[destinationKey]
    if (!destination && !isLootItem(destinationKey,records[destinationKey])) continue
    obsolete.push(key)
    if (destination && !records[destinationKey]) keepPersonal(destination,[item])
  }
  await requireBookmarks()
  updates[bookmarkSyncKey] = {enabled:true,added,changed,checkedAt:Date.now()}
  await commitCaptures(updates,obsolete)
  if (full) indexBookmarks({...records,...updates})
  else for (const [id,key] of byId) bookmarkTargets.set(id,key)
  return {added,changed}
}

async function upsertBookmark(id,node,change) {
  if (!node || node.id !== id || !node.url) return
  const batch = groupBookmarks([node])
  const key = batch.byId.get(id)
  if (!key) return
  const target = batch.grouped.get(key).target
  const keys = new Set([key])
  if (target.source === 'Web' || linkPlatforms.has(target.source)) {
    for (const url of new Set([node.url,target.url])) {
      const page = parsePost(url,'Web')
      if (page) keys.add(await webMarkerKey(page.key))
    }
  }
  const records = await local.get([...keys])
  if (change && !records[key]?.bookmarkIds?.includes(id)) {
    // A renamed pre-install bookmark is not a new save. Only look up a
    // previous card for URL edits, lazily, once per cold worker.
    if (!change.url) return
    if (!bookmarkTargets.has(id) && !indexedBookmarks) indexBookmarks(await local.get(null))
    const prior = bookmarkTargets.get(id)
    if (!prior || prior === key) return
    const old = (await local.get(prior))[prior]
    if (!old?.bookmarkIds?.includes(id)) return
    records[prior] = old
  }
  await commitBookmarks(records,batch)
  if (target.source === 'Web' && (!change || change.url)) return {key,url:target.url,id}
}

// BM-04. This function runs once in the isolated world of the matching tab.
// Read page metadata only. Never take a screenshot or inspect form fields.
async function readBookmarkMetadata(expected) {
  const current = ()=>location.href === expected && window === window.top && !document.hidden
  if (!current()) return
  function meta(...names) {
    for (const name of names) {
      const value = document.querySelector('meta[property="'+name+'"],meta[name="'+name+'" i]')?.content.trim()
      if (value) return value
    }
  }
  const result = {
    title:(meta('og:title','twitter:title') || document.title).slice(0,1000),
    description:(meta('og:description','description','twitter:description') || '').slice(0,1000)
  }
  function thumbnail(img) {
    const w = img.naturalWidth, h = img.naturalHeight
    if (!img.complete || w < 120 || h < 72 || w*h > 40000000) return
    const canvas = document.createElement('canvas')
    for (const [edge,quality] of [[480,.76],[320,.65],[200,.52],[128,.44]]) {
      const scale = Math.min(1,edge/Math.max(w,h))
      canvas.width = Math.round(w*scale)
      canvas.height = Math.round(h*scale)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      const data = canvas.toDataURL('image/webp',quality)
      if (data.length <= 24000) return data
    }
  }
  const declared = meta('og:image:secure_url','og:image','twitter:image','twitter:image:src')
  if (declared) {
    let timer
    try {
      const url = new URL(declared,document.baseURI)
      if (!url.username && !url.password &&
          (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === location.origin))) {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.referrerPolicy = 'no-referrer'
        img.src = url.href
        await Promise.race([img.decode(),new Promise((_,reject)=>{ timer=setTimeout(reject,2000) })])
        result.cover = thumbnail(img)
      }
    } catch {} finally { clearTimeout(timer) }
  }
  if (!result.cover && current()) {
    const root = document.querySelector('article') || document.querySelector('main') || document
    let tried = 0
    for (const img of root.getElementsByTagName('img')) {
      if (!img.complete || img.naturalWidth < 160 || img.naturalHeight < 90 ||
          img.closest('nav,aside,footer,[hidden]') || !img.getClientRects().length) continue
      try { result.cover = thumbnail(img) } catch {}
      if (result.cover || ++tried === 3) break
    }
  }
  if (current()) return result
}

// Do not hold the shared write queue while a tab decodes its preview.
async function enrichBookmark({key,url,id}) {
  if (!chrome.scripting) return
  const matches = item=>item?.source === 'Web' && item.url === url && item.bookmarkIds?.includes(id)
  const original = (await local.get(key))[key]
  if (!matches(original) || (original.description && original.cover)) return
  const [tab] = await chrome.tabs.query({active:true,lastFocusedWindow:true})
  if (tab?.url !== url || tab.incognito || tab.pendingUrl || !Number.isInteger(tab.id)) return
  const [frame] = await chrome.scripting.executeScript({
    target:{tabId:tab.id,frameIds:[0]},func:readBookmarkMetadata,args:[url]
  })
  const data = frame?.result
  if (!data) return
  await serialize(async()=>{
    const item = (await local.get(key))[key]
    if (!matches(item) || item.at !== original.at) return
    const fields = {}
    if ((!item.title || item.title === excerptText(url)) && data.title) fields.title = excerptText(data.title)
    const description = excerptText(data.description)
    if (description && description !== (fields.title || item.title)) fields.description = description
    if (isThumbnail(data.cover)) fields.cover = data.cover
    if (Object.keys(fields).length) await local.set({[key]:{...item,...fields}})
  })
}

async function detachBookmarks(node) {
  if (!node) return
  const {grouped,byId} = groupBookmarks([node])
  if (!grouped.size) return
  const records = await local.get([...grouped.keys()])
  const updates = {}
  for (const [key,item] of Object.entries(records)) {
    if (!item?.bookmarkIds) continue
    const ids = item.bookmarkIds.filter(id=>!byId.has(id))
    if (ids.length === item.bookmarkIds.length) continue
    // An empty set can reattach to a later save. A missing field is an
    // independent capture (native post, context menu or offline article).
    updates[key] = {...item,bookmarkIds:ids}
  }
  if (Object.keys(updates).length) await local.set(updates)
  for (const id of byId.keys()) bookmarkTargets.delete(id)
}

function bookmarkEvent(task) {
  return serialize(async()=>{
    try {
      if ((await session.get(bookmarkImportKey))[bookmarkImportKey]) return
      await requireBookmarks()
      return await task()
    } catch {
      await local.set({[bookmarkSyncKey]:{error:'Bookmark belum tersalin. Coba Impor bookmark lama.'}})
    }
  }).then(target=>target && enrichBookmark(target)).catch(()=>{})
}

let bookmarkListeners
function watchBookmarks() {
  if (!chrome.bookmarks || bookmarkListeners===chrome.bookmarks) return
  bookmarkListeners=chrome.bookmarks
  // Browser-wide imports can emit thousands of create events for old URLs.
  chrome.bookmarks.onImportBegan.addListener(()=>serialize(()=>session.set({[bookmarkImportKey]:true})))
  chrome.bookmarks.onImportEnded.addListener(()=>serialize(()=>session.remove(bookmarkImportKey)))
  chrome.bookmarks.onCreated.addListener((id,node)=>bookmarkEvent(async()=>{
    return upsertBookmark(id,node || (await chrome.bookmarks.get(id))[0])
  }))
  chrome.bookmarks.onChanged.addListener((id,change)=>bookmarkEvent(async()=>{
    const [node] = await chrome.bookmarks.get(id)
    return upsertBookmark(id,node,change || {url:node?.url})
  }))
  chrome.bookmarks.onRemoved.addListener((_id,info)=>bookmarkEvent(()=>detachBookmarks(info.node)))
}

watchBookmarks()
chrome.permissions?.onAdded.addListener(({permissions})=>{
  if (permissions?.includes('bookmarks')) watchBookmarks()
})
