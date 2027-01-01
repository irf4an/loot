// All imports and explicit captures use the same serialized writer as native saves.
function capturedItem(target, title, at) {
  const {key,url,source} = target
  const author = source === 'Threads' ? threadsAuthor(url) :
    source === 'Web' ? new URL(url).hostname : target.author || ''
  const item = {key,url,source,author,title:excerptText(title || url),at}
  if (target.positionSeconds != null) item.positionSeconds = target.positionSeconds
  if (platformVideo(target)) item.video = {}
  // A browser bookmark alone is not proof of a native Facebook Save.
  if (source === 'Facebook') item.facebookSaved = false
  return item
}

// Convert only a verified Web identity. A hostname and a raw link were the
// fallbacks for the old author and title, not metadata from the post.
function upgradeWebItem(item) {
  if (item?.source !== 'Web' || item.key !== 'web:' + item.url) return item
  // An offline copy is bound to its exact Web URL. A platform permalink
  // would invalidate that copy on read and on the next backup.
  if (item.article || item.positionSeconds!=null) return item
  const target = readPlatformLink(item.url)
  if (!target) return item
  const post = capturedItem(target,'',item.at)
  const upgraded = {...post,...item,key:post.key,source:post.source,url:post.url}
  delete upgraded.cover
  delete upgraded.description
  if (!item.author || item.author === new URL(item.url).hostname) upgraded.author = post.author
  if (!item.title || item.title === excerptText(item.url)) upgraded.title = post.title
  return upgraded
}

// Different Web URLs for one post could have been annotated independently.
function combineCaptures(current, other) {
  const item = {...current,at:Math.min(current.at,other.at)}
  keepPersonal(item,[current,other])
  keepTranscript(item,[other])
  if (current.note && other.note && current.note !== other.note) {
    item.note = current.note + '\n\n' + other.note
    if (!validPersonal('note',item.note)) throw Error('Catatan gabungan melebihi 4.000 karakter. Simpanan asli tetap ada.')
  }
  if (current.topics && other.topics) item.topics = [...new Set([...current.topics,...other.topics])]
  for (const field of ['author','quote','headline']) {
    if (!item[field] && other[field]) item[field] = other[field]
  }
  if (item.positionSeconds == null && other.positionSeconds != null) item.positionSeconds = other.positionSeconds
  if ((!item.title || item.title === excerptText(current.url)) && other.title) item.title = other.title
  if (current.bookmarkIds && other.bookmarkIds) {
    item.bookmarkIds = [...new Set([...current.bookmarkIds,...other.bookmarkIds])]
  } else delete item.bookmarkIds
  return item
}

// Plan changes in the caller's storage snapshot. No writes until the whole
// operation (including backup validation or a bookmark permission check) passes.
function planLinkUpgrades(records, targets, explicit = false) {
  const updates = {}
  const obsolete = []
  const trashed = []
  for (const key of Object.keys(records)) {
    if (!key.startsWith('web:')) continue
    const record = records[key]
    if (record?.replaced && !targets) {
      obsolete.push(key)
      continue
    }
    const original = record?.removed ? record.trash : record
    if (original?.source !== 'Web') continue
    const item = upgradeWebItem({...original,key})
    if (item.key === key || (targets && !targets.has(item.key))) continue
    if (record.removed) {
      trashed.push({key,record,item})
      continue
    }
    const current = records[item.key]
    if (current?.removed && !explicit) continue
    const active = inTrash(item.key,current) ? current.trash : current
    updates[item.key] = active && !active.removed ? combineCaptures(active,item) : item
    records[item.key] = updates[item.key]
    obsolete.push(key)
    delete records[key]
  }
  // Promote active copies first, regardless of storage order. A second copy in
  // Trash keeps its own key and retention date until explicitly restored.
  for (const {key,record,item} of trashed) {
    if (records[item.key]) continue
    updates[item.key] = {...record,trash:item}
    records[item.key] = updates[item.key]
    obsolete.push(key)
    delete records[key]
  }
  return {updates,obsolete}
}

async function commitCaptures(updates,obsolete) {
  // Retire Web aliases in the same write as their replacement. If cleanup
  // is interrupted, the next upgrade can discard the marker without re-merging notes.
  for (const key of obsolete) if (key.startsWith('web:')) updates[key] = {replaced:true}
  if (Object.keys(updates).length) await local.set(updates)
  if (obsolete.length) await local.remove(obsolete)
}

async function upgradeWebLinks() {
  const {updates,obsolete} = planLinkUpgrades(await local.get(null))
  await commitCaptures(updates,obsolete)
}

async function platformKeys(target) {
  // Only Web keys can hide an older alias. Avoid loading unrelated cards,
  // image metadata and preferences for each right-click on large collections.
  const keys = chrome.storage.local.getKeys
    ? await chrome.storage.local.getKeys() : Object.keys(await local.get(null))
  const {read} = linkPlatforms.get(target.source)
  const aliases = keys.filter(key=>key.startsWith('web:') && read(key.slice(4))?.key === target.key)
  return [target.key,...aliases]
}

// Older permanent deletions retained only a hash of the exact Web URL.
// Check both the supplied URL and the reader's canonical form when available.
async function previousWebRemoval(records, href, target) {
  if (target.clip) return
  if (target.source !== 'Web' && !linkPlatforms.has(target.source)) return
  const page = parsePost(href,'Web')
  if (!page) return
  const marker = records[await webMarkerKey(page.key)]
  if (marker || page.url === target.url) return marker
  return records[await webMarkerKey('web:' + target.url)]
}

// These fields describe the original content, not the browser bookmark ID.
function hasBoundContent(item) {
  return Boolean(item?.article || item?.transcript || item?.offlinePost)
}

async function shareToLoot(info, tab) {
  const url = info.linkUrl || info.pageUrl || tab?.url
  const target = webTarget(url)
  if (!target || tab?.incognito) throw Error('Tautan ini tidak bisa disimpan.')
  const title = info.linkUrl ? (linkPlatforms.has(target.source) ? target.url : info.linkUrl) : tab?.title
  await saveExplicitLink(target,title,{linkOnly:Boolean(info.linkUrl)})
}

// Runs once in the page world. Some For You layouts render only a feed
// index in HTML. Read the displayed item's props on this control's own
// component chain, never siblings, app state, or the list of recommendations.
function renderedTikTokVideo(marker) {
  if (!/^(?:www\.|m\.)?tiktok\.com$/.test(location.hostname)) return
  const targets = document.querySelectorAll('[data-loot-tiktok-target="' + marker + '"]')
  if (targets.length !== 1) return
  const valid = id => typeof id === 'string' && /^[1-9]\d{14,20}$/.test(id)
  const text = value => typeof value === 'string' ? value : ''
  let fiber, fallback
  for (let node=targets[0], n=0; node && n<6 && !fiber; node=node.parentElement,n++) {
    const key = Object.keys(node).find(name=>name.startsWith('__reactFiber$') || name.startsWith('__reactInternalInstance$'))
    if (key) fiber = node[key]
    if (node.matches('article,main,body,[role="feed"]')) break
  }
  for (let n=0; fiber && n<32; fiber=fiber.return,n++) {
    const props = fiber.memoizedProps
    if (!props) continue
    const explicit = props.awemeId || props.itemId || props.itemInfo?.itemId
    if (valid(explicit)) {
      if (fallback && fallback !== explicit) return
      fallback = explicit
    }
    for (const item of [props.itemInfo?.itemStruct,props.itemStruct,props.item?.itemStruct,props.item,props.itemInfo,
        props.value?.itemInfo?.itemStruct,props.value?.itemStruct,props.value?.item,props.value?.itemInfo,
        props.aweme,props.awemeInfo,props.videoData,props.itemData,props.video,props]) {
      if (!item?.video || item.imagePost || !valid(item.id)) continue
      if (fallback && item.id !== fallback) return
      const covers = [item.video.cover,item.video.originCover].flatMap(value=>
        typeof value === 'string' ? [value] : Array.isArray(value?.urlList) ? value.urlList.slice(0,2) : []
      ).filter(value=>text(value) && value.length <= 8192)
      return {id:item.id,author:(text(item.author?.uniqueId) || text(item.author)).slice(0,64),title:text(item.desc).slice(0,500),
        covers:[...new Set(covers)].slice(0,3)}
    }
    if (fiber.stateNode?.nodeType === 1 && fiber.stateNode.matches('main,body,[role="feed"]')) break
  }
  if (fallback) return {id:fallback}
}

async function tikTokTarget(marker,sender) {
  if (sender.frameId !== 0 || !Number.isInteger(sender.tab?.id) || sender.tab.incognito ||
      nativePlatform(sender.url) !== 'TikTok' || typeof marker !== 'string' || !/^[a-f0-9-]{36}$/.test(marker)) return
  const target = {tabId:sender.tab.id}
  if (sender.documentId) target.documentIds = [sender.documentId]
  else target.frameIds = [0]
  try {
    const [frame] = await chrome.scripting.executeScript({target,world:'MAIN',injectImmediately:true,func:renderedTikTokVideo,args:[marker]})
    return frame?.result
  } catch { /* The original document may already have gone away. */ }
}

async function saveNativePlatform(message,sender) {
  const source = nativePlatform(sender.url)
  const target = source && parsePost(message.url,source)
  if (sender.frameId !== 0 || !Number.isInteger(sender.tab?.id) || sender.tab.incognito ||
      !target || target.key !== message.key || target.url !== message.url) {
    throw Error('Sumber simpanan tidak valid.')
  }
  if (!target.author && typeof message.author === 'string') {
    target.author = excerptText(message.author).slice(0,120)
  }
  if (source === 'YouTube' && Number.isSafeInteger(message.positionSeconds) && message.positionSeconds > 0) {
    target.positionSeconds = message.positionSeconds
  }
  const title = typeof message.title === 'string' ? excerptText(message.title) : ''
  const saved = await saveExplicitLink(target,title,{native:message})
  // Detail players sometimes provide their poster only after the click.
  // The card is already committed. Reuse the existing tab, never reopen it.
  if (source === 'TikTok' && message.detail === true && tikTokPost(target.url)?.kind === 'video' &&
      (missingNativeCaption(saved) || (!isThumbnail(message.thumbnail) && previewMissing(saved)))) {
    readNativeInTab(sender.tab.id,saved,tikTokCover(message.previewUrl))
  }
  return {key:target.key}
}

function addNativePreview(item,native,includePixels=true) {
  if (item.image || item.video?.thumbnail) return
  if (native.video === true || platformVideo(item)) item.video ||= {}
  if (!item.video && native.hasImage === true) item.hasImage = true
  if (includePixels && isThumbnail(native.thumbnail)) {
    if (item.video) item.video.thumbnail = native.thumbnail
    else item.image = native.thumbnail
  }
}

async function saveExplicitLink(target,title,{linkOnly,native}) {
  const platform = linkPlatforms.has(target.source)
  const records = await local.get(platform ? await platformKeys(target) : target.key)
  const obsolete = platform ? planLinkUpgrades(records,new Set([target.key]),true).obsolete : []
  const stored = records[target.key]
  const previous = (platform || hasBoundContent(stored?.trash)) && inTrash(target.key,stored)
    ? stored.trash : stored
  const item = previous && !previous.removed ? {...previous} : capturedItem(target,title,Date.now())
  if (platform) {
    if (target.positionSeconds != null && (!native || item.positionSeconds == null)) item.positionSeconds = target.positionSeconds
    const missingTitle = missingNativeCaption(item)
    if (native && target.source === 'TikTok') {
      Object.assign(item,ttSyncMergeActiveCard(item,target))
    } else if (target.author && !item.author) item.author = target.author
    if (title && !linkOnly && missingTitle) {
      if (target.source === 'Instagram') applyInstagramCredit(item)
      item.title = excerptText(title)
    }
    // Commit the link even if the thumbnail's IndexedDB write fails.
    if (native) addNativePreview(item,native,!['YouTube','X','TikTok'].includes(target.source))
  }
  if (target.source==='Web' && target.positionSeconds!=null) {
    item.positionSeconds = target.positionSeconds
    item.video ||= {}
  }
  // Keep an explicitly captured page even if its bookmark later moves.
  delete item.bookmarkIds
  if (platform) await commitCaptures({[item.key]:item},obsolete)
  else await storeItem(item)
  if (native) queueNativePreview(item,native.previewUrl,native.thumbnail)
  return item
}

// Runs in the same queue as native saves, bookmarks and Trash. Re-read the
// source because the links dialog can outlive changes made in another tab.
async function saveCardLink({key,at,url}) {
  const page = parsePost(url,'Web')
  if (!page || typeof key !== 'string' || !Number.isSafeInteger(at)) {
    throw Error('Tautan atau kartu asal tidak valid.')
  }
  const target = webTarget(page.url)
  // The card menu keeps the Web identity, but another Web URL may point
  // to the same platform post before the next migration or bookmark sync.
  const destinations = linkPlatforms.has(target.source) ? await platformKeys(target) :
    target.key === page.key ? [page.key] : [page.key,target.key]
  const records = await local.get([key,...destinations])
  const source = records[key]
  if (!isLootItem(key,source) || source.at !== at ||
      !extractCardLinks(normalizeCollectionItem(key,source)).some(link=>link.url === page.url)) {
    throw Error('Kartu asal berubah. Buka kembali daftar tautannya.')
  }

  // A known platform permalink may already have its own native card.
  // New links from this menu always use the Web identity.
  for (const id of destinations) {
    if (isLootItem(id,records[id])) return {key:id,duplicate:true}
  }
  for (const id of destinations) {
    if (inTrash(id,records[id])) return {key:id,inTrash:true}
  }
  const item = capturedItem({...page,source:'Web'},page.url,Date.now())
  try { await storeItem(item) }
  catch { throw Error('Tautan gagal disimpan. Periksa ruang penyimpanan browser.') }
  return {key:page.key}
}

// Only the popup can start a capture. Bind both injections to the main
// document and check the URL again for same-document navigation.
async function readTabArticle(tabId,url) {
  // A stalled renderer must not hold the shared save queue indefinitely.
  let timer
  const deadline = new Promise((_,reject)=>{
    timer = setTimeout(()=>reject(Error('Tab tidak merespons. Coba lagi setelah halaman selesai dimuat.')),10000)
  })
  function inject(options) {
    const task = chrome.scripting.executeScript({...options,injectImmediately:true}).catch(()=>{
      throw Error('Pembaca artikel tidak tersedia atau browser membatasi akses ke halaman ini.')
    })
    return Promise.race([task,deadline])
  }
  try {
    const [frame] = await inject({
      target:{tabId,frameIds:[0]},files:['src/content/article-reader.js']
    })
    if (!frame?.documentId) throw Error('Dokumen sudah berubah. Buka ulang Loot.')
    const [result] = await inject({
      target:{tabId,documentIds:[frame.documentId]},
      func:expected=>{
        if (location.href !== expected || window !== window.top || document.hidden) return null
        try { return extractArticle(document,expected) }
        catch (error) {
          if (error instanceof RangeError) return {tooLarge:true}
          throw error
        }
      },
      args:[url]
    })
    return result?.result
  } finally { globalThis.clearTimeout?.(timer) }
}

async function saveArticle(tabId,url) {
  const page = webTarget(url)
  if (page?.source !== 'Web' || identify(page.url) || !Number.isInteger(tabId) || tabId < 0) {
    throw Error('Buka artikel di halaman web biasa.')
  }
  async function activePage() {
    const [tab] = await chrome.tabs.query({active:true,lastFocusedWindow:true})
    if (tab?.id !== tabId || tab.incognito || tab.url !== page.url || tab.pendingUrl) {
      throw Error('Tab aktif berubah. Buka ulang Loot di tab sumber.')
    }
    if (!chrome.scripting || !await chrome.permissions.contains({permissions:['scripting']})) {
      throw Error('Izin untuk membaca artikel belum diberikan.')
    }
    return tab
  }
  await activePage()
  const result = await readTabArticle(tabId,page.url)
  const tab = await activePage()
  if (result?.tooLarge) throw Error('Artikel terlalu besar. Pilih artikel yang lebih pendek.')
  if (!result?.blocks?.length) throw Error('Teks artikel tidak ditemukan di halaman ini.')
  const now = Date.now()
  const article = normalizeArticle({...result,title:result.title || tab.title || '',savedAt:now},page.url)
  const {key} = page
  const record = (await local.get(key))[key]
  const current = inTrash(key,record,now) ? record.trash : record
  const item = isLootItem(key,current) ? {...current} : capturedItem(page,article.title,now)
  if (item.source !== 'Web' || item.url !== page.url) throw Error('Tautan kartu sudah berubah.')
  if (article.title && (!item.title || item.title === excerptText(page.url))) item.title = excerptText(article.title)
  delete item.bookmarkIds
  item.article = article
  try {
    await local.set({[key]:item})
  } catch {
    throw Error('Artikel gagal disimpan. Periksa ruang penyimpanan browser.')
  }
  return {key,bytes:articleSize(article)}
}

async function removeArticle({key,at,ref}) {
  if (typeof key !== 'string') throw Error('ID simpanan tidak valid.')
  const item = (await local.get(key))[key]
  if (item?.source !== 'Web' || item.at !== at || parsePost(item.url,'Web')?.key !== key ||
      !item.article || articleRevision(item.article) !== ref) {
    throw Error('Salinan sudah berubah. Buka kembali kartu.')
  }
  delete item.article
  await local.set({[key]:item})
  return {}
}

if (chrome.contextMenus) {
  chrome.runtime.onInstalled.addListener(()=>{
    chrome.contextMenus.removeAll(()=>{
      const documentUrlPatterns = ['http://*/*','https://*/*']
      for (const [id,title,contexts] of [
        ['loot-share','Simpan halaman ke Loot',['page']],
        ['loot-link','Simpan tautan ke Loot',['link']],
        ['loot-quote','Simpan kutipan ke Loot',['selection']],
        ['loot-image','Simpan gambar ke Loot',['image']]
      ]) chrome.contextMenus.create({id,title,contexts,documentUrlPatterns})
    })
  })
  chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
    return handleWebCapture(info,tab)
    if (tab?.id!=null && chrome.action) await captureFeedback(tab,'!','Masuk ke Loot dahulu')
  })
}
