// Runs inside the worker's serialized queue. Use only data already available
// on the card or handed to us during the same native photo capture.
function checkPostBudget(records,updates) {
  const {limit} = offlinePrefs(records[offlinePrefsKey])
  const used = postUsage(Object.values({...records,...updates}))
  if (used > limit*1048576 && used > postUsage(Object.values(records))) {
    throw Error('Batas salinan postingan tercapai. Kelola salinan atau naikkan batas di Pengaturan.')
  }
}

async function buildPostCopy(item,captured) {
  const card = normalizeCollectionItem(item.key,item)
  const video = Boolean(card.video || isFacebookVideo(parsePost(card.url,card.source)))
  const heading = card.customTitle || card.headline || ''
  const title = card.title && card.title !== heading && card.title !== card.url ? card.title : ''
  const copy = {
    source:card.source,savedAt:Date.now(),video,heading,
    author:card.author || '',group:card.group || '',text:title,
    quote:card.quote || '',ocr:imageText(card).slice(0,80000),photos:[]
  }
  const incoming = captured ? imageParts(captured) : []
  const previous = item.offlinePost ? await readPostCopy(item) : null
  const images = video ? [card.video?.thumbnail || card.image] : imageParts(card).map(part=>part.image)
  for (const value of images) {
    if (!storedPreview(value)) continue
    const thumb = await readMedia(value)
    if (!isThumbnail(thumb)) continue
    const digest = await mediaDigest(new TextEncoder().encode(thumb))
    const larger = incoming.find(part=>part.image === thumb && isPhotoInput(part.ocrInput))
    const retained = previous?.photos.find(photo=>photo.large && photo.digest === digest)
    const pixels = larger?.ocrInput || retained?.pixels || thumb
    copy.photos.push({pixels,large:pixels !== thumb,digest})
  }
  if (!copy.photos.length && !heading && !title && !copy.quote && !copy.ocr) {
    throw Error('Kartu ini belum punya teks atau gambar yang bisa disimpan offline.')
  }
  return normalizePostCopy(copy,item)
}

async function writePostCopy(records,item,captured) {
  const copy = await buildPostCopy(item,captured)
  if (captured && !copy.photos.some(photo=>photo.large)) return
  const updates = {[item.key]:{...item,offlinePost:copy}}
  checkPostBudget(records,updates)
  await local.set(updates)
  return {bytes:postSize(copy),photos:copy.photos.length,video:copy.video}
}

function postTarget(records,{key,at,ref}) {
  const item = records[key]
  if (!isLootItem(key,item) || !supportsPostCopy(item) || (item.key && item.key !== key) ||
      item.at !== at || (item.offlinePost || null) !== ref) {
    throw Error('Kartu berubah. Buka kembali dari Koleksi.')
  }
  return {...item,key}
}

async function editPostCopy(message) {
  const {key,remove} = message
  if (typeof key !== 'string') throw Error('Kartu tidak valid.')
  const records = await local.get(remove === true ? key : null)
  const item = postTarget(records,message)
  if (remove === true) {
    delete item.offlinePost
    await local.set({[key]:item})
    return {}
  }
  return writePostCopy(records,item)
}

// One metadata read and one publish per small batch. Never replace an
// existing copy, including one created in another window during selection.
async function archiveSelection(targets) {
  if (!Array.isArray(targets) || targets.length > 12) throw Error('Pilihan tidak valid.')
  const records = await local.get(null)
  let available = offlinePrefs(records[offlinePrefsKey]).limit*1048576 - postUsage(Object.values(records))
  const updates = {}
  let failure = ''
  for (const {key,at} of targets) {
    try {
      const item = postTarget(records,{key,at,ref:null})
      if (Object.hasOwn(updates,key)) continue
      const copy = await buildPostCopy(item)
      const bytes = postSize(copy)
      if (bytes > available) {
        failure = 'Batas salinan postingan tercapai. Kelola salinan atau naikkan batas di Pengaturan.'
        break
      }
      available -= bytes
      updates[key] = {...item,offlinePost:copy}
    } catch (error) { failure = error.message }
  }
  const saved = Object.keys(updates).length
  if (saved) await local.set(updates)
  return {saved,failure}
}

async function savePostPrefs({photos,limit}) {
  const prefs = offlinePrefs({photos,limit})
  if (photos !== prefs.photos || limit !== prefs.limit) throw Error('Pengaturan offline tidak valid.')
  await local.set({[offlinePrefsKey]:prefs})
  return {}
}

// A large copy is optional. Publish the regular save first and never turn
// budget pressure or a failed archive write into a failed native save.
async function retainPostPhoto(item,captured) {
  if (!captured || item.offlinePost || item.video || !item.image ||
      !imageParts(captured).some(part=>isPhotoInput(part.ocrInput))) return
  try {
    if (!(await local.get(offlinePrefsKey))[offlinePrefsKey]?.photos) return
    const records = await local.get(null)
    const current = records[item.key]
    if (!current || current.at !== item.at || current.offlinePost || current.removed) return
    if (await writePostCopy(records,current,captured)) {
      item.offlinePost = (await local.get(item.key))[item.key].offlinePost
    }
  } catch {
    await local.set({'loot:offlineSkipped':Date.now()}).catch(()=>{})
  }
}
