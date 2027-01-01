importScripts('src/platforms/youtube/youtube.js')
importScripts('src/platforms/instagram/instagram.js')
importScripts('src/platforms/x/x-post.js')
importScripts('src/platforms/tiktok/tiktok.js')
importScripts('src/core/scan.js')
importScripts('src/core/card-links.js')
importScripts('src/core/offline.js')
importScripts('src/core/captions.js')
importScripts('src/core/transcripts.js')
importScripts('src/core/media.js')
importScripts('src/core/media-store.js')
importScripts('src/intelligence/discovery.js')
importScripts('src/core/backup.js')
importScripts('src/core/post-archive.js')
importScripts('src/core/collection-edits.js')
importScripts('src/intelligence/ocr.js')

const local = typeof indexedDB==='undefined' ? chrome.storage.local : mediaStorage(chrome.storage.local)
const resolving = new Map()
const readingDetails = new Map()
const readingNative = new Map()
const readingVideo = new Map()
const pendingThreadsPhotos = new Map()

function mediaReferences(urls) {
  const mediaKeys = new Set()
  const parentKeys = new Set()
  for (const url of urls) {
    const link = parsePost(url, 'Facebook')
    if (link?.kind !== 'media' && !isFacebookVideo(link)) continue
    mediaKeys.add(link.key)
    if (link.parentKey) parentKeys.add(link.parentKey)
  }
  return { mediaKeys: [...mediaKeys], parentKeys: [...parentKeys] }
}

function related(a, b) {
  if (a.key === b.key) return true
  const overlap = a.mediaKeys.some(key => b.mediaKeys.includes(key))
  const sameParent = a.parentKeys.includes(b.key) || b.parentKeys.includes(a.key) ||
    a.parentKeys.some(key => b.parentKeys.includes(key))
  if (a.kind === 'post' && b.kind === 'post') {
    // A repost can reuse an attachment. Only bridge opaque and numeric post IDs
    // when a gallery or a View Post link also connects the two records.
    const differentFormats = /^fb:\d+$/.test(a.key) !== /^fb:\d+$/.test(b.key)
    return differentFormats && (sameParent || (overlap && (a.viewPost || b.viewPost)))
  }
  return sameParent || overlap
}

function existingFacebookRecords(records) {
  const items = []
  for (const [key, record] of Object.entries(records)) {
    if (record.source !== 'Facebook') continue
    const link = parsePost(record.url, 'Facebook')
    if (!link) continue
    const item = {
      ...mediaReferences([record.url]), ...record, key, kind: link.kind,
      title: cleanFacebookText(record.title), author: cleanFacebookName(record.author), group: cleanFacebookName(record.group)
    }
    items.push(item)
  }
  return items
}

function linkRank(item) {
  if (item.kind === 'post') return item.viewPost ? 4 : 3
  return item.kind === 'share' ? 2 : 1
}

function titleRank(item, author) {
  if (!item.title || item.title === item.author || item.title === item.group ||
      (author && facebookSourceAuthor(item.title) === author)) return 0
  // Keep a good feed caption when the viewer has only the author's name.
  return item.title.length + (item.caption ? 1000 : item.kind === 'post' ? 300 : 0)
}

function keepPersonal(target, records) {
  const archived = records.find(record=>record?.source === target.source && record.offlinePost)
  if (archived) target.offlinePost = archived.offlinePost
  const opened = Math.max(0,...records.map(record=>record?.lastOpenedAt || 0))
  if (opened) {
    target.lastOpenedAt = opened
    target.openCount = Math.max(...records.map(record=>record?.openCount || 1))
  }
  const collections = new Set(records.flatMap(record=>record?.collections || []))
  if (collections.size) target.collections = [...collections]
  const checked = records.find(record=>record?.url === target.url && record?.linkCheck)
  if (checked) target.linkCheck = checked.linkCheck
  for (const field of ['topics','pinned','favorite','note','standalone','customTitle']) {
    const original = records.find(record=>record?.[field] != null)
    if (original) target[field] = original[field]
  }
}

// A newer native save may replace a Trash wrapper. Keep the transcript tied to
// this exact key only, and never copy it from a permanent deletion marker.
function recoverTrashedTranscript(item,stored) {
  if (!inTrash(item.key,stored)) return
  const previous = stored.trash
  if (previous.offlinePost) item.offlinePost = previous.offlinePost
  if (previous.transcript) keepTranscript(item,[previous])
}

async function storeItem(item,captured,synced=false,newPhoto=false) {
  if (item.video || !item.image) {
    delete item.extraPhotos
    delete item.ocrText
    delete item.visualLabels
  }
  try {
    await local.set({ [item.key]: item })
  } catch (error) {
    // Do not lose the permalink if only the thumbnail exceeds local storage.
    if (!(item.image || item.video?.thumbnail) || !/quota/i.test(error.message)) throw error
    if (item.extraPhotos) {
      const previous = (await local.get(item.key))[item.key]
      if (!previous?.extraPhotos) {
        delete item.extraPhotos
        return storeItem(item,captured,synced,newPhoto)
      }
      // If this retry still fails, leave the entire old album in storage.
      await expandMedia(previous)
      item.image = previous.image
      inheritImageText(item,[previous])
    } else {
      if (item.image && !item.video) item.hasImage = true
      delete item.image
      delete item.ocrText
      delete item.visualLabels
      if (item.video) delete item.video.thumbnail
    }
    await local.set({ [item.key]: item })
  }
  enqueuePhoto(item,captured,{synced})
  if (newPhoto) await retainPostPhoto(item,captured)
}

// Saved may show a shorter version of a long feed caption. Only accept a
// prefix when Facebook explicitly marks truncation and the text is distinctive.
function captionMatches(a, b) {
  const left = cleanFacebookText(a).replace(/\.{3}$/, '…')
  const right = cleanFacebookText(b).replace(/\.{3}$/, '…')
  if (left === right) return left.length >= 24
  const [shorter, longer] = left.length < right.length ? [left, right] : [right, left]
  return shorter.length >= 65 && shorter.endsWith('…') && longer.startsWith(shorter.slice(0,-1).trimEnd())
}

function matchingExcerpt(records, incoming, matches, batch = []) {
  if (incoming.title.length < 24) return
  const sameText = Object.entries(records).filter(([, record]) =>
    record.source === 'Facebook' && captionMatches(record.title, incoming.title)
  )
  const excerpts = sameText.filter(([key, record]) => key.startsWith('excerpt:') && !record.url)
  if (excerpts.length !== 1) return
  const [key, record] = excerpts[0]
  if (record.author && incoming.author && cleanFacebookName(record.author) !== incoming.author) return
  if (record.group && incoming.group && record.group !== incoming.group) return
  if (!incoming.video && !record.video) {
    if (incoming.kind !== 'post') return
    if ((!record.author || !incoming.author) && Math.min(record.title.length, incoming.title.length) < 65) return
  }
  if (batch.some(other => other.key !== incoming.key && captionMatches(record.title, other.title))) return
  if (sameText.some(([otherKey, other]) => other.url && !matches.some(match => match.key === otherKey))) return
  return { ...record, key, mediaKeys: [], parentKeys: [] }
}

// A pre-existing record may have the group in the old author field. Keep
// names independent of whichever source provided the longest caption.
function facebookDetails(entries) {
  const group = entries.map(entry => cleanFacebookName(entry.group)).find(Boolean) || ''
  const author = entries.map(entry => cleanFacebookName(entry.author)).find(name => name && name !== group) || ''
  const headline = entries.map(entry => cleanFacebookText(entry.headline))
    .find(text => text && text !== group && text !== author && (!author || facebookSourceAuthor(text) !== author)) || ''
  return {author, group, headline}
}

async function saveFacebook(message, link, records = null, batch = []) {
  const incoming = {
    ...link, source: 'Facebook', at: message.action === 'startupImport' ? message.at : Date.now(),
    ...mediaReferences([link.url, ...(message.media || []).slice(0, 50)]),
    video: videoInfo(message.video),
    viewPost: Boolean(message.viewPost), caption: Boolean(message.caption),
    title: cleanFacebookText(message.title), ...facebookDetails([message])
  }
  records ||= await local.get(null)
  const all = existingFacebookRecords(records)
  if (message.action === 'resolveMedia' && !all.some(item => incoming.mediaKeys.includes(item.key))) return {}

  let matches = all.filter(item => related(incoming, item))
  if (incoming.kind !== 'post' && matches.filter(item => item.kind === 'post').length > 1) {
    matches = matches.filter(item => item.kind !== 'post')
  }
  const linkedVideo = message.action === 'startupImport' && link.kind === 'post' &&
    incoming.mediaKeys.includes(message.linkedVideoKey)
  if (linkedVideo) {
    // Another group can repost the same video. Only consolidate the exact
    // post and its standalone player, not another full post.
    matches = all.filter(entry => entry.key === link.key ||
      (entry.key === message.linkedVideoKey && isFacebookVideo(entry)))
  }
  const excerpt = matchingExcerpt(records, incoming, matches, batch)
  const repairVideo = linkedVideo && matches.length > 0
  if (message.repairOnly && message.action === 'startupImport' && !repairVideo &&
      (!excerpt?.nativeSave || !(excerpt.at >= message.repairCutoff))) return {}
  if (excerpt) matches.push(excerpt)
  for (const match of matches) await expandMedia(match)
  const candidates = [...matches, incoming]
  const target = candidates.reduce((a, b) => linkRank(b) > linkRank(a) ? b : a)
  const details = facebookDetails(message.action === 'save' || linkedVideo ? [incoming, ...matches] : candidates)
  const preview = candidates.reduce((a, b) => titleRank(b, details.author) > titleRank(a, details.author) ? b : a)
  const item = {
    key: target.key, source: 'Facebook', url: target.url, viewPost: Boolean(target.viewPost),
    // Local-only saves never appear in Facebook Saved. Older records without
    // the flag can still be recognised by their permalink during migration.
    facebookSaved: message.action === 'startupImport' || Boolean(message.nativeSave) ||
      matches.some(entry => entry.facebookSaved !== false),
    title: preview.title, caption: Boolean(preview.caption),
    ...details,
    at: matches.length ? Math.min(...matches.map(entry => entry.at)) : incoming.at,
    mediaKeys: [...new Set(candidates.flatMap(entry => entry.mediaKeys))],
    parentKeys: [...new Set(candidates.flatMap(entry => entry.parentKeys))]
  }
  const sortAt = matches.length ? matches.find(entry => entry.sortAt)?.sortAt
    : message.action === 'startupImport' && message.sortAt
  if (Number.isSafeInteger(sortAt)) item.sortAt = sortAt
  const videos = candidates.map(entry => entry.video).filter(Boolean)
  keepPersonal(item,matches)
  const quote = candidates.find(entry=>entry.quote)?.quote
  if (quote) item.quote = quote
  if (videos.length) item.video = Object.assign({}, ...videos)
  keepTranscript(item,matches)
  recoverTrashedTranscript(item,records[item.key])
  const image = isThumbnail(message.image) ? message.image : matches.find(entry => entry.image)?.image
  if (item.video && !item.video.thumbnail && isThumbnail(image)) item.video.thumbnail = image
  if (image && !item.video) item.image = image
  if (!item.video && (message.hasImage === true || matches.some(entry=>entry.hasImage))) item.hasImage = true
  // Write the combined record first so retrying a partial merge is safe.
  await storeItem(inheritImageText(item,matches,message),message,message.action==='startupImport',!matches.some(entry=>entry.image))
  const obsolete = matches.filter(entry => entry.key !== item.key).map(entry => entry.key)
  if (obsolete.length) await local.remove(obsolete)
  records[item.key] = item
  for (const key of obsolete) delete records[key]
  return { duplicate: matches.length > 0, upgraded: Boolean(excerpt || (repairVideo && obsolete.length)) }
}

function threadsRecord(message, key, url, previous, at) {
  const tags = [...new Set([...(previous?.tags || []), ...(Array.isArray(message.tags) ? message.tags : [])]
    .filter(tag => typeof tag === 'string' && tag.length <= 80))].slice(0,10)
  const record = {key,url,source:'Threads',author:threadsAuthor(url),tags,
    title:excerptText(message.title) || previous?.title || '',at:previous?.at ?? at}
  const image = isThumbnail(message.image) ? message.image : previous?.image
  if (message.video || previous?.video) {
    record.video = {...previous?.video,...videoInfo(message.video)}
    if (!record.video.thumbnail && isThumbnail(image)) record.video.thumbnail = image
  } else if (image) record.image = image
  if (!record.video && (message.hasImage === true || previous?.hasImage)) record.hasImage = true
  if (previous?.sortAt != null) record.sortAt = previous.sortAt
  keepPersonal(record,[previous])
  keepTranscript(record,[previous])
  if (previous?.quote) record.quote = previous.quote
  return inheritImageText(record,[previous],message)
}

async function savePost(message, sender) {
  const source = identify(sender.url)
  // Link readers do not authorize native Save messages or automatic sync.
  if (!['Facebook','Threads'].includes(source) || sender.frameId !== 0) throw Error('Sumber postingan tidak dikenal.')
  const title = excerptText(message.title)
  let key
  let url = ''
  if (message.url) {
    const post = parsePost(message.url, source)
    if (!post) throw Error('Tautan postingan tidak dikenali.')
    if (source === 'Facebook') return saveFacebook(message, post)
    key = post.key
    url = post.url
  } else {
    if (!title) throw Error('Teks dan tautan postingan belum tersedia.')
    const author = source === 'Facebook' ? cleanFacebookName(message.author) : ''
    const excerptKey = async suffix => {
      const bytes = new TextEncoder().encode(source + '\n' + title + suffix)
      const hash = await crypto.subtle.digest('SHA-256', bytes)
      return 'excerpt:' + Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
    }
    key = await excerptKey('')
    if (author) {
      const legacy = (await local.get(key))[key]
      if (!legacy || (legacy.author && legacy.author !== author)) key = await excerptKey('\n' + author)
    }
  }
  const existing = await local.get(key)
  const stored = existing[key]
  if (existing[key]?.removed) delete existing[key]
  await expandMedia(existing[key])
  if (!url && source === 'Facebook') {
    const previous = existing[key]
    const video = (previous?.video || message.video) && { ...previous?.video, ...videoInfo(message.video) }
    const image = isThumbnail(message.image) ? message.image : previous?.image
    const record = { ...previous, key, url, title, source, video, image, ...facebookDetails([message, previous || {}]), at: previous?.at || Date.now(),
      ...(!video && message.hasImage === true && {hasImage:true}),
      caption: Boolean(message.caption || previous?.caption), nativeSave: Boolean(message.nativeSave || previous?.nativeSave),
      facebookSaved: Boolean(message.nativeSave || previous?.nativeSave) }
    recoverTrashedTranscript(record,stored)
    await storeItem(inheritImageText(record,[previous],message),message,false,!previous?.image)
    if (message.nativeSave && title.length >= 24 && (await facebookSync.getPrefs()).enabled) {
      await facebookSync.start(true, true)
      if ((await facebookSync.getRun())?.started) return { excerpt: true, recovering: true }
    }
    if (previous) return { duplicate: true }
    return { excerpt: true }
  }
  if (source === 'Threads') {
    const previous = existing[key]
    const record = threadsRecord(message,key,url,previous,Date.now())
    recoverTrashedTranscript(record,stored)
    await storeItem(record,message,false,!previous?.image)
    const result = previous ? {duplicate:true} : {excerpt:!url}
    if (url && !record.video && !record.image) result.photoAt = record.at
    return result
  }
  if (existing[key]) return { duplicate: true }
  await local.set({ [key]: { key, url, title, source, at: Date.now() } })
  return { excerpt: !url }
}

// A late photo can only fill the original save. Never call savePost here:
// the user may already have edited, replaced or deleted the card.
async function attachThreadsPhoto(key,at,photo) {
  if (!key || parsePost(photo?.url,'Threads')?.key !== key || !Number.isSafeInteger(at) ||
      (!isThumbnail(photo.image) && photo.hasImage !== true)) return
  const record = (await local.get(key))[key]
  if (record?.source !== 'Threads' || record.removed || record.at !== at ||
      parsePost(record.url,'Threads')?.key !== key || record.video || record.image) return
  const updated = {...record,hasImage:true}
  if (isThumbnail(photo.image)) updated.image = photo.image
  else if (record.hasImage) return
  await storeItem(inheritImageText(updated,[record],photo),photo,false,true)
}

// A failed timestamp write must never evict a thumbnail or block opening the link.
async function markOpened(key, record) {
  const openCount = (record.openCount || (record.lastOpenedAt ? 1 : 0)) + 1
  await local.set({[key]:{...record,lastOpenedAt:Date.now(),openCount}}).catch(()=>{})
}

// Older saves may have just a photo or video URL. Resolve only the specific
// tab the user opened from Loot, after the site's viewer has loaded.
async function openSavedItem(key, kind) {
  const record = (await local.get(key))[key]
  const link = parsePost(record?.url,record?.source)
  if (!link || link.key !== key || !['Facebook','Threads'].includes(record.source) ||
      (kind === 'photo' ? record.source !== 'Threads' :
        kind !== 'video' && (record.source !== 'Facebook' || link.kind !== kind))) {
    throw Error('Muat ulang koleksi untuk membuka postingan ini.')
  }
  const tab = await chrome.tabs.create({ url: link.url })
  if (kind === 'media') resolving.set(tab.id,key)
  if (kind === 'post') readingDetails.set(tab.id,key)
  if (kind === 'photo' && !record.image && !record.video) {
    pendingThreadsPhotos.set(tab.id,{key,at:record.at,title:record.title})
  }
  if (needsVideoPreview(record,link)) readingVideo.set(tab.id,key)
  setTimeout(() => clearPendingTab(tab.id), 30000)
  if (tab.status === 'complete') requestPost(tab.id)
  await markOpened(key,record)
  return {}
}

// Recovery only fills a matching live card and never revives Trash.
async function openNativePost(key) {
  const item = (await local.get(key))[key]
  const link = parsePost(item?.url,item?.source)
  if (!link || link.key !== key || item.removed || !['Instagram','X','TikTok'].includes(item.source)) {
    throw Error('Muat ulang koleksi untuk membuka postingan ini.')
  }
  const tab = await chrome.tabs.create({url:link.url})
  const request = trackNativeTab(tab.id,item)
  await markOpened(key,item)
  if (tab.status === 'complete' && readingNative.get(tab.id) === request) readNativeInTab(tab.id)
  return {}
}

function trackNativeTab(tabId,item) {
  const request = {key:item.key,at:item.at,source:item.source}
  readingNative.set(tabId,request)
  setTimeout(()=>{
    if (readingNative.get(tabId) === request) readingNative.delete(tabId)
  },30000)
  return request
}

function readNativeInTab(tabId,item,queuedCover) {
  let request = readingNative.get(tabId)
  if (item && (request?.key !== item.key || request.at !== item.at)) request = trackNativeTab(tabId,item)
  if (!request || request.started) return
  request.started = true
  recoverNativeDetails(tabId,request,queuedCover).catch(()=>{}).finally(()=>{
    if (readingNative.get(tabId) === request) readingNative.delete(tabId)
  })
}

async function recoverNativeDetails(tabId,request,queuedCover) {
  const {key,at,source} = request
  const details = await chrome.tabs.sendMessage(tabId,{action:'readNativeDetails',key},{frameId:0})
  if (details?.key !== key || parsePost(details.url,source)?.key !== key) return
  await serialize(async()=>{
    const item = (await local.get(key))[key]
    if (readingNative.get(tabId) !== request || item?.removed || item?.at !== at ||
        item.source !== source || parsePost(item.url,source)?.key !== key) return
    if (!item.author && typeof details.author === 'string') item.author = excerptText(details.author).slice(0,120)
    if (source === 'Instagram') applyInstagramCredit(item)
    if (missingNativeCaption(item) && typeof details.title === 'string' && details.title.trim()) {
      item.title = excerptText(details.title)
    }
    if (source === 'TikTok' && !tikTokPost(item.url)?.author && tikTokPost(details.url)?.author) {
      item.url = tikTokPost(details.url).url
    }
    addNativePreview(item,details,source !== 'TikTok')
    await local.set({[key]:item})
    const observed = source === 'TikTok' && Array.isArray(details.covers)
      ? details.covers.slice(0,3).filter(url=>url !== queuedCover) : details.previewUrl
    queueNativePreview(item,observed,details.thumbnail)
  })
}

async function recoverVideo(tabId,key) {
  const result = await chrome.tabs.sendMessage(tabId,{action:'readVideoPreview',key},{frameId:0})
  const preview = videoInfo(result?.video)
  if (!preview?.thumbnail) return
  await serialize(async()=>{
    const record = (await local.get(key))[key]
    if (readingVideo.get(tabId) !== key || !isLootItem(key,record)) return
    const link = parsePost(record.url,record.source)
    if (link?.key !== key || parsePost(result.url,record.source)?.key !== key || !needsVideoPreview(record,link)) return
    await storeItem({...record,video:{...preview,...record.video}})
    readingVideo.delete(tabId)
  })
}

function requestPost(tabId) {
  readNativeInTab(tabId)
  const target = pendingThreadsPhotos.get(tabId)
  if (target) {
    chrome.tabs.sendMessage(tabId,{action:'readThreadsPhoto',key:target.key,title:target.title},{frameId:0})
      .then(photo=>serialize(async()=>{
        if (pendingThreadsPhotos.get(tabId) !== target) return
        pendingThreadsPhotos.delete(tabId)
        await attachThreadsPhoto(target.key,target.at,photo)
      })).catch(()=>pendingThreadsPhotos.delete(tabId))
  }
  const videoKey = readingVideo.get(tabId)
  if (videoKey) recoverVideo(tabId,videoKey).catch(()=>{})
  const key = resolving.get(tabId)
  if (key) chrome.tabs.sendMessage(tabId, { action: 'resolveMedia', key }).catch(() => resolving.delete(tabId))
  const detailKey = readingDetails.get(tabId)
  if (!detailKey) return
  chrome.tabs.sendMessage(tabId, {action:'readPostDetails',key:detailKey}, {frameId:0})
    .then(details => serialize(async () => {
      if (!details || readingDetails.get(tabId) !== detailKey) return
      const record = (await local.get(detailKey))[detailKey]
      if (parsePost(record?.url, 'Facebook')?.key !== detailKey) return
      if (!details.linked && !captionMatches(record.title, details.title)) return
      await storeItem({...record, key:detailKey, ...facebookDetails([details, record]), title:record.title || cleanFacebookText(details.title)})
      readingDetails.delete(tabId)
    })).catch(() => readingDetails.delete(tabId))
}

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'complete') requestPost(tabId)
})
function clearPendingTab(tabId) {
  readingNative.delete(tabId)
  pendingThreadsPhotos.delete(tabId)
  resolving.delete(tabId)
  readingDetails.delete(tabId)
  readingVideo.delete(tabId)
}
chrome.tabs.onRemoved.addListener(clearPendingTab)

async function handle(message, sender) {
  if (message.action==='powerChanged' && sender.url===chrome.runtime.getURL('offscreen.html')) {
    if (scanBatch?.power==='battery') await readNextPhoto()
    return {}
  }
  if (message.action === 'save') return savePost(message, sender)
  if (message.action === 'tikTokTarget') return tikTokTarget(message.marker,sender)
  if (message.action === 'nativePlatformSave') return saveNativePlatform(message, sender)
  if (message.action === 'attachThreadsPhoto' && sender.frameId === 0 && identify(sender.url) === 'Threads') {
    await attachThreadsPhoto(message.key,message.at,message)
    return {}
  }
  if (message.action === 'resolveMedia') {
    const media = parsePost(sender.url, 'Facebook')
    const post = parsePost(message.url, 'Facebook')
    if (media?.kind === 'media' && post?.kind === 'post' && sender.frameId === 0 &&
        resolving.get(sender.tab?.id) === media.key) {
      resolving.delete(sender.tab.id)
      const result = await saveFacebook({action: 'resolveMedia', viewPost: true, media: [media.url]}, post)
      if (readingVideo.get(sender.tab.id) === media.key) readingVideo.set(sender.tab.id,post.key)
      return result
    }
  }
  const library = sender.url === chrome.runtime.getURL('library.html')
  if (message.action === 'saveArticle' && sender.url === chrome.runtime.getURL('index.html')) {
    return saveArticle(message.tabId,message.url)
  }
  if (library) {
    if (message.action === 'editPostCopy') return editPostCopy(message)
    if (message.action === 'archiveSelection') return archiveSelection(message.targets)
    if (message.action === 'savePostPrefs') return savePostPrefs(message)
    if (['setTranscript','removeTranscript','saveLocalTranscript'].includes(message.action)) return updateTranscript(message)
    if (message.action === 'removeArticle') return removeArticle(message)
    if (message.action==='batteryPreference') {
      if (typeof message.enabled!=='boolean') throw Error('Pengaturan baterai tidak valid.')
      await local.set({[batteryKey]:message.enabled})
      if (scanBatch?.paused) await readNextPhoto()
      return {}
    }
    if (message.action === 'ocrPreference') return setAnalysisEnabled(ocrKey,message.enabled)
    if (message.action === 'visionPreference') return setAnalysisEnabled(visionKey,message.enabled)
    if (message.action === 'startImageScan') return startImageScan()
    if (message.action === 'stopImageScan') return stopImageScan()
    if (message.action === 'imageScanStatus') return scanStatus()
    if (message.action === 'importScreenshot') return importScreenshot(message)
    if (message.action === 'importBookmarks') return syncBookmarks()
    if (message.action === 'igSyncImport' || message.action === 'igSyncStatus') {
      return igSyncHandleMessage(message, sender)
    }
    if (typeof message.action === 'string' && message.action.startsWith('xSync')) {
      return handleXSyncMessage(message, sender)
    }
    if (message.action === 'saveCardLink') return saveCardLink(message)
    if (message.action === 'editLibrary') return editLibrary(message)
    if (message.action === 'editTopics' || message.action === 'updatePersonal') {
      const key = message.key
      if (typeof key !== 'string') throw Error('ID simpanan tidak valid.')
      const item = (await local.get(key))[key]
      if (!isLootItem(key,item)) throw Error('Simpanan sudah tidak ada.')
      if (message.action === 'updatePersonal') {
        const {field,value} = message
        if (!validPersonal(field,value)) throw Error('Perubahan kartu tidak valid.')
        if (field === 'customTitle' && (item.at !== message.at || (item.customTitle || '') !== message.previous)) {
          throw Error('Judul berubah. Buka kembali kartu sebelum mengedit.')
        }
        if (field === 'note' && (item.note || '') !== message.previous) {
          throw Error('Catatan berubah di tab lain. Salin draf lalu buka kembali kartu.')
        }
        if (value) item[field] = value
        else delete item[field]
      } else if (message.topics === null) delete item.topics
      else if (validTopics(message.topics)) item.topics = [...new Set(message.topics)]
      else throw Error('Topik tidak dikenali.')
      await local.set({[key]:item})
      return {}
    }
    if (message.action === 'exportCollection') return exportCollection()
    if (message.action === 'restoreCollection') return restoreCollection(message.transfer ? await receiveBackup(message.transfer) : message.backup)
    if (message.action === 'removeItem') return changeTrash('trashItems',[message.key])
    if (['clear','trashItems','restoreItems','purgeItems'].includes(message.action)) {
      const result = await changeTrash(message.action,message.keys)
      if (message.action === 'clear') {
        if (typeof ytSyncOnClear === 'function') await ytSyncOnClear()
        if (typeof xSyncCancel === 'function') await xSyncCancel('Koleksi dibersihkan.')
      }
      return result
    }
  }
  const popup = sender.url === chrome.runtime.getURL('index.html')
  if (sender.url===chrome.runtime.getURL('library.html') && message.action==='syncPreference' && message.enabled===false && phoneLists.has(message.source)) {
    return phoneSync.configure(message)
  }
  if (popup && !sender.tab?.incognito && phoneLists.has(message.source)) {
    if (message.action === 'syncNow') return phoneSync.check(message.source,true,message.tabId)
    if (message.action === 'syncPreference') return phoneSync.configure(message)
  }
  if (popup && message.action === 'refreshTikTokPreview') {
    const {tabId,key,at} = message
    if (!Number.isInteger(tabId) || typeof key !== 'string' || !/^tt:[1-9]\d{0,31}$/.test(key)) return {}
    const tab = await chrome.tabs.get(tabId)
    const post = readTikTok(tab?.url)
    if (!tab?.active || tab.incognito || tab.discarded || post?.key !== key || !post.url.includes('/video/')) return {}
    const item = (await local.get(key))[key]
    if (item?.source === 'TikTok' && item.key === key && item.at === at && !item.removed &&
        readTikTok(item.url)?.key === key && sourceAction(item,post) === 'openNativePost' && !previewJobs.has(key)) {
      readNativeInTab(tabId,item)
    }
    return {}
  }
  if (message.action === 'markOpened' && (library || popup || sender.url === chrome.runtime.getURL('wrapped.html'))) {
    const {key,at} = message
    if (typeof key !== 'string') throw Error('ID simpanan tidak valid.')
    const item = (await local.get(key))[key]
    if (isLootItem(key,item) && item.at === at &&
        (parsePost(item.url,item.source)?.key === key || isWebClip(key,item) || item.source === 'Lokal' || item.offlinePost)) {
      await markOpened(key,item)
    }
    return {}
  }
  if (library || popup) {
    if (message.action === 'loadYouTubePreview') {
      const {key,at} = message
      if (typeof key === 'string' && /^yt:[\w-]{11}$/.test(key)) {
        const item = (await local.get(key))[key]
        if (item?.source === 'YouTube' && item.key === key && item.at === at) queueNativePreview(item)
      }
      return {}
    }
    if (message.action === 'acceptThreadsTop') return acceptThreadsTop(message.id)
    if (['syncNow','syncPreference','syncWithTab'].includes(message.action)) {
      const sync = message.source === 'Threads' ? threadsSync : message.source === 'Facebook' ? facebookSync : null
      if (!sync) throw Error('Pilih Cek Facebook atau Cek Threads di popup Loot.')
      if (message.action === 'syncWithTab') return sync.start(false,false,'tab')
      if (message.action === 'syncNow') {
        if (!library && message.retryPreviews === true) return sync.start(false,false,'retry')
        const temporary = !library && sync === threadsSync && message.allowTemporaryTab === true
        return sync.start(false,false,temporary ? 'fallback' : 'silent')
      }
      return sync.setSyncPreference(message.enabled,message.intervalMinutes)
    }
    if (message.action === 'openTimedWeb') return openTimedWeb(message.key)
    if (message.action === 'openNativePost') return openNativePost(message.key)
    if (message.action === 'openMedia') return openSavedItem(message.key,'media')
    if (message.action === 'openPost') return openSavedItem(message.key,'post')
    if (message.action === 'openVideo') return openSavedItem(message.key,'video')
    if (message.action === 'openPhoto') return openSavedItem(message.key,'photo')
  }
  if (typeof handleTtSyncMessage === 'function') {
    const ttResult = await handleTtSyncMessage(message, sender)
    if (ttResult !== undefined) return ttResult
  }
  throw Error('Aksi tidak dikenal.')
}

// Native saves, imported records and clearing the library share one write queue.
let queue = Promise.resolve()
function serialize(task) {
  const result = queue.then(()=>task())
  queue = result.catch(() => {})
  return result
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  dispatchMessage(message,sender,reply)
  return true
})

function dispatchMessage(message,sender,reply) {
  // UI gestures can wait for a drag or a cross-origin image. Only enqueue
  // their writes, never hold the collection lock while waiting for input.
  if (['quickClip','captureArea','captureTabs','captureTime','capturePage'].includes(message?.action)) {
    quickCapture(message,sender).then(reply,error=>reply({error:error.message}))
    return true
  }
  if (typeof message?.action === 'string' && message.action.startsWith('ytSync') &&
      typeof ytSyncHandleMessage === 'function') {
    ytSyncHandleMessage(message, sender).then(reply, error => reply({ error: error.message }))
    return true
  }
  serialize(() => handle(message, sender)).then(reply, error => reply({ error: error.message }))
}

importScripts('src/core/site-scripts.js')
importScripts('src/ui/shared/source-settings.js')
importScripts('src/background/startup.js')
importScripts('src/background/web-clips.js')
importScripts('src/background/capture.js')
importScripts('src/background/quick-capture.js')
importScripts('src/background/native-previews.js')
importScripts('src/background/phone-reader.js')
importScripts('src/background/phone-sync.js')
importScripts('src/background/bookmarks.js')
importScripts('src/core/trash.js')
importScripts('src/platforms/instagram/ig-sync.js')
importScripts('src/platforms/tiktok/tt-sync-parser.js')
importScripts('src/platforms/tiktok/tt-sync.js')
importScripts('src/platforms/youtube/yt-sync.js')
importScripts('src/platforms/youtube/yt-sync-worker.js')
importScripts('src/platforms/x/x-sync.js')

chrome.runtime.onInstalled?.addListener(details=>serialize(async()=>{
  if (details?.reason==='update' && details.previousVersion==='0.33.0') {
    // Retire the previous beta's session and alarms without touching the local library.
    for (const name of ['loot-cloud-v1','loot-cloud-soon','loot-session-end']) await chrome.alarms.clear(name)
    if (typeof indexedDB!=='undefined') await new Promise(resolve=>{
      const request=indexedDB.deleteDatabase('loot-cloud')
      request.onsuccess=request.onerror=request.onblocked=()=>resolve()
    })
  }
  if (details?.reason==='install') {
    // Never initiate social scans on a new profile. Enabling a site only
    // captures future saves. Scheduled checks require a separate opt-in.
    const prefs=await local.get([facebookSyncKey,threadsSyncKey])
    const defaults={}
    for (const key of [facebookSyncKey,threadsSyncKey]) if (!prefs[key]) defaults[key]={enabled:false}
    if (Object.keys(defaults).length) await local.set(defaults)
  }
  await upgradeWebLinks()
}))

// An extension update invalidates old content scripts. Reconnect only
// matching top frames that have no live listener, without reloading a tab.
async function reconnectNativeTabs() {
  if (!chrome.scripting?.getRegisteredContentScripts) return
  const sites = new Map()
  // Persistent registrations can still point at the old flat source tree.
  // Update file paths only, preserving the user's enabled sites and matches.
  const registered = await chrome.scripting.getRegisteredContentScripts()
  for (const entry of registered) {
    const site = Object.values(lootSites).find(item=>item.id===entry.id)
    if (!site) continue
    const changed = ['js','css'].some(key=>
      JSON.stringify(entry[key] || []) !== JSON.stringify(site[key] || []))
    if (changed) {
      try {
        await chrome.scripting.updateContentScripts([{id:site.id,js:site.js,css:site.css || []}])
      } catch {
        continue
      }
    }
    if (!site.js.includes('src/content/native-capture.js')) continue
    for (const pattern of entry.matches) {
      if (['YouTube','X','TikTok'].includes(nativePlatform(pattern))) sites.set(pattern,site.js)
    }
  }
  if (!sites.size) return
  const tabs = await chrome.tabs.query({url:[...sites.keys()],status:'complete'})
  await Promise.allSettled(tabs.map(async tab=>{
    if (tab.incognito || tab.discarded || tab.status === 'loading' || !Number.isInteger(tab.id) ||
        !nativePlatform(tab.url)) return
    const files = sites.get(new URL(tab.url).origin+'/*')
    if (!files) return
    const ready = await chrome.tabs.sendMessage(tab.id,{action:'nativeCaptureReady'},{frameId:0}).catch(()=>null)
    if (ready === nativePlatform(tab.url)) return
    await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},files})
  }))
}
chrome.runtime.onInstalled?.addListener(()=>reconnectNativeTabs().catch(()=>{}))

watchIdle()
chrome.permissions?.onAdded.addListener(({permissions})=>{
  if (permissions?.includes('idle')) watchIdle()
})
chrome.permissions?.onRemoved.addListener(({permissions})=>{
  if (permissions?.includes('idle')) return resumeWaitingScan()
})

if (local.migrate) serialize(local.migrate).catch(()=>{
  console.warn('Migrasi gambar Loot belum selesai. Akan dicoba lagi saat worker dimulai.')
})
if (chrome.permissions) serialize(restoreWaitingScan)
