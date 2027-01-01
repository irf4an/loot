// Backups contain collection records only. Never import extension settings or
// arbitrary storage keys supplied by a file.
const manualCollectionsKey = 'loot:manualCollections'

function collectionNames(names = []) {
  if (!Array.isArray(names) || names.length > 500 || names.some(name=>
    typeof name !== 'string' || !name || name.length > 60 || name !== name.trim() || /[\x00-\x1f"]/.test(name))) {
    throw Error('Gunakan nama koleksi 1–60 karakter tanpa tanda petik ganda. Maksimal 500 koleksi.')
  }
  return [...new Set(names)]
}

function validPersonal(field,value) {
  if (field === 'customTitle') return typeof value === 'string' && value.length <= 200 && !/[\r\n]/.test(value)
  if (field === 'note') return typeof value === 'string' && value.length <= 4000
  return ['favorite','pinned','standalone'].includes(field) && typeof value === 'boolean'
}

function videoInfo(preview) {
  if (!preview || typeof preview !== 'object') return
  const video = {}
  if (isThumbnail(preview.thumbnail)) video.thumbnail = preview.thumbnail
  if (Number.isSafeInteger(preview.seconds) && preview.seconds > 0) video.seconds = preview.seconds
  return video
}

// Used in both the library (export) and the worker (restore and opening).
function isWebClip(key,item) {
  return item.source === 'Web' && /^clip:(quote|image):[a-f0-9]{64}$/.test(key) &&
    item.clip === key.split(':')[1] && typeof item.url === 'string' && parsePost(item.url,'Web')?.url === item.url
}

function validWebQuote(quote) {
  return typeof quote === 'string' && quote.length <= 16000 && Boolean(quote.trim())
}

function backupItem(item) {
  const invalid = () => { throw Error('Ada simpanan yang rusak. Pilih file cadangan Loot yang valid.') }
  const timestamp = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000
  if (!item || typeof item.key !== 'string' || !isLootItem(item.key,item) || !timestamp(item.at)) invalid()
  const {key,source,at} = item
  const record = {key,source,at}
  if (item.clip != null || key.startsWith('clip:')) {
    if (!isWebClip(key,item) || item.video || item.article || item.extraPhotos || item.transcript) invalid()
    record.url = item.url
    record.clip = item.clip
    if (item.clip === 'image') {
      if (!isThumbnail(item.image) || !isPhotoInput(item.snapshot) || item.quote != null) invalid()
      record.snapshot = item.snapshot
    } else if (!validWebQuote(item.quote) || item.image || item.snapshot || item.hasImage) invalid()
  } else if (source === 'Lokal') {
    if (!/^shot:[a-f0-9]{64}$/.test(key) || item.url || !isThumbnail(item.image) ||
        !isPhotoInput(item.snapshot) || item.video || item.extraPhotos) invalid()
    record.url = ''
    record.snapshot = item.snapshot
  } else if (key.startsWith('excerpt:')) {
    if (!/^excerpt:[\w-]+$/.test(key) || item.url || !item.title) invalid()
    record.url = ''
  } else {
    const link = parsePost(item.url,source)
    if (!link || link.key !== key || typeof item.url !== 'string') invalid()
    record.url = link.url
    if (link.positionSeconds != null) record.positionSeconds = link.positionSeconds
  }
  if (item.positionSeconds != null) {
    const webVideo = source==='Web' && key.startsWith('web:') && item.video && !item.clip
    if ((!webVideo && source!=='YouTube') || !Number.isSafeInteger(item.positionSeconds) || item.positionSeconds < 0) invalid()
    record.positionSeconds = item.positionSeconds
  }
  if (item.description != null || item.cover != null) {
    if (source !== 'Web' || item.clip) invalid()
    if (item.description != null) {
      if (typeof item.description !== 'string' || item.description.length > 280) invalid()
      record.description = item.description
    }
    if (item.cover != null) {
      if (!isThumbnail(item.cover)) invalid()
      record.cover = item.cover
    }
  }
  if (item.offlinePost !== undefined) record.offlinePost = normalizePostCopy(item.offlinePost,record)
  if (item.article !== undefined) {
    if (source !== 'Web' || !record.url) invalid()
    record.article = normalizeArticle(item.article,record.url)
  }
  if (item.collections !== undefined) record.collections = collectionNames(item.collections)
  for (const field of ['pinned','favorite','note','standalone','customTitle']) {
    if (!(field in item)) continue
    if (!validPersonal(field,item[field])) invalid()
    if (item[field]) record[field] = item[field]
  }
  if (item.topics != null) {
    if (!validTopics(item.topics)) invalid()
    record.topics = [...new Set(item.topics)]
  }
  for (const name of ['title','author','group','headline','quote']) {
    if (item[name] == null) continue
    if (typeof item[name] !== 'string') invalid()
    record[name] = item[name]
  }
  record.title ??= ''
  if (item.sortAt != null) {
    if (!timestamp(item.sortAt)) invalid()
    record.sortAt = item.sortAt
  }
  for (const name of ['viewPost','facebookSaved','nativeSave','caption','hasImage']) {
    if (item[name] == null) continue
    if (typeof item[name] !== 'boolean') invalid()
    record[name] = item[name]
  }
  for (const name of ['tags','mediaKeys','parentKeys']) {
    const values = item[name]
    if (values == null) continue
    if (!Array.isArray(values) || values.some(value => typeof value !== 'string' ||
      (name === 'tags' ? value.length > 80 : !/^fb:[\w-]+$/.test(value)))) invalid()
    record[name] = [...new Set(values)]
  }
  if (item.image != null) {
    if (!isThumbnail(item.image)) invalid()
    record.image = item.image
  }
  function analysis(input,target) {
    if (input.ocrText === undefined && input.visualLabels === undefined) return
    if (!target.image || item.video || (source === 'Web' && record.clip !== 'image')) invalid()
    if (input.ocrText !== undefined) {
      if (typeof input.ocrText !== 'string' || input.ocrText.length > 4000) invalid()
      target.ocrText = input.ocrText
    }
    if (input.visualLabels !== undefined) {
      if (!validVisualLabels(input.visualLabels)) invalid()
      target.visualLabels = input.visualLabels
    }
  }
  analysis(item,record)
  if (item.extraPhotos !== undefined) {
    if (!record.image || item.video || source === 'Web' || !Array.isArray(item.extraPhotos) ||
        item.extraPhotos.length >= photoLimit()) invalid()
    const seen = new Set([record.image])
    record.extraPhotos = item.extraPhotos.map(part=>{
      if (!isThumbnail(part?.image) || seen.has(part.image)) invalid()
      seen.add(part.image)
      const extra = {image:part.image}
      analysis(part,extra)
      return extra
    })
  }
  if (item.video != null) {
    const video = videoInfo(item.video)
    if (!video || Array.isArray(item.video) ||
        (item.video.thumbnail != null && !video.thumbnail) ||
        (item.video.seconds != null && !video.seconds)) invalid()
    record.video = video
  }
  if (item.transcript !== undefined) {
    if (!transcriptVideo(record)) invalid()
    record.transcript = normalizeTranscript(item.transcript)
  }
  return record
}

async function portableItem(key,item) {
  // Callers supply a detached storage snapshot, never the live view model.
  const record = {...await expandMedia(item),key}
  if (isTranscriptRef(record.transcript)) record.transcript = await readTranscript(record.transcript)
  if (isPostRef(record.offlinePost)) record.offlinePost = await readPostCopy(record)
  return backupItem(record)
}

async function exportCollection(storage=local) {
  const records = await storage.get(null)
  const entries = Object.entries(records).filter(([key,item]) => isLootItem(key,item))
  const items = []
  for (const [key,item] of entries) {
    items.push(await portableItem(key,item))
  }
  const collections = collectionNames(records[manualCollectionsKey])
  return {format:'loot',version:1,exportedAt:Date.now(),items,...(collections.length ? {collections} : {})}
}

// Keep large backups out of extension messages. Validation stays in the worker.
async function sendBackup(backup,file) {
  if (file.size<=16*1024*1024) return request({action:'restoreCollection',backup})
  const transfer = 'import:'+Date.now()+':'+crypto.randomUUID()
  await mediaTransaction('readwrite',store=>store.put(file,transfer))
  try { return await request({action:'restoreCollection',transfer}) }
  finally { await mediaTransaction('readwrite',store=>store.delete(transfer)) }
}

async function receiveBackup(key) {
  if (typeof key!=='string' || !/^import:\d+:[a-f0-9-]{36}$/.test(key)) throw Error('Cadangan tidak valid.')
  const file = await mediaTransaction('readonly',store=>store.get(key))
  if (!file || file.size>128*1024*1024) throw Error('Cadangan tidak tersedia.')
  return JSON.parse(await file.text())
}

async function restoreCollection(backup) {
  if (backup?.format !== 'loot' || backup.version !== 1 || !Array.isArray(backup.items)) {
    throw Error('Format cadangan tidak dikenali. Pilih file JSON dari Loot.')
  }
  const records = await local.get(null)
  const pending = new Map()
  const hasWebMarkers = Object.keys(records).some(key=>key.startsWith('removedWeb:'))
  for (const raw of backup.items) {
    const validated = backupItem(raw)
    const item = upgradeWebItem(validated)
    if (item.clip && await webClipKey(item) !== item.key) {
      throw Error('Isi atau sumber potongan web tidak cocok dengan cadangan.')
    }
    if (item.source==='Lokal' && await screenshotKey(item.snapshot)!==item.key) {
      throw Error('Gambar tidak cocok dengan kunci cadangan.')
    }
    if (Object.hasOwn(records,item.key)) continue
    if (hasWebMarkers && await previousWebRemoval(records,raw.url,item)) continue
    const previous = pending.get(item.key)
    if (!previous) pending.set(item.key,item)
    else if (linkPlatforms.has(item.source)) pending.set(item.key,combineCaptures(previous,item))
  }
  // Local records (including Trash) take precedence over every backup alias.
  const {updates,obsolete} = planLinkUpgrades(records,pending)
  const names = new Set(collectionNames(records[manualCollectionsKey]))
  for (const name of collectionNames(backup.collections)) names.add(name)
  for (const item of pending.values()) for (const name of item.collections || []) names.add(name)
  if (names.size) updates[manualCollectionsKey] = collectionNames([...names])
  let added = 0
  for (const [key,item] of pending) {
    if (Object.hasOwn(records,key)) continue
    updates[key] = item
    added++
  }
  if (Object.values(updates).some(item=>item.offlinePost)) {
    checkPostBudget(records,updates)
  }
  try {
    await commitCaptures(updates,obsolete)
  } catch {
    throw Error('Gagal memulihkan koleksi. Periksa ruang penyimpanan browser.')
  }
  return {added, skipped:backup.items.length - added}
}
