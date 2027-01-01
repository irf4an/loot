// Portable article copies contain text only. Keep storage keys and other fields
// returned by the page reader out of the backup format.
const articleLimit = 1024 * 1024

function articleBytes(article) {
  const bytes = new TextEncoder().encode(JSON.stringify(article))
  if (bytes.length > articleLimit) throw Error('Ukuran artikel melebihi batas 1 MiB.')
  return bytes
}

function normalizeArticle(article,url) {
  const invalid = ()=>{ throw Error('Salinan artikel tidak valid.') }
  if (!article || parsePost(article.url,'Web')?.url !== url || !url ||
      typeof article.title !== 'string' || article.title.length > 4096 ||
      !Number.isSafeInteger(article.savedAt) || article.savedAt < 0 || article.savedAt > 8640000000000000 ||
      !Array.isArray(article.blocks) || !article.blocks.length || article.blocks.length > 10000) invalid()
  let characters = 0
  let lines = 0
  function text(value) {
    if (typeof value !== 'string' || !value.trim()) invalid()
    characters += value.length
    if (characters > articleLimit) throw Error('Ukuran artikel melebihi batas 1 MiB.')
    if (++lines > 10000) invalid()
    return value
  }
  const blocks = []
  let list
  for (const block of article.blocks) {
    const type = typeof block === 'string' ? 'paragraph' : block?.type
    if (typeof type !== 'string' || (block.ordered !== undefined && typeof block.ordered !== 'boolean')) invalid()
    if (type === 'li' || type === 'list-item') {
      const ordered = block.ordered === true
      if (!list || list.ordered !== ordered) {
        list = {type:'list',ordered,items:[]}
        blocks.push(list)
      }
      list.items.push(text(block.text))
      continue
    }
    list = null
    if (type === 'list' || type === 'ol' || type === 'ul') {
      if (!Array.isArray(block.items) || !block.items.length || block.items.length > 10000) invalid()
      blocks.push({type:'list',ordered:type === 'ol' || block.ordered === true,items:block.items.map(text)})
      continue
    }
    const value = text(typeof block === 'string' ? block : block?.text)
    if (type === 'heading' || /^h[1-6]$/.test(type)) {
      const level = type === 'heading' ? block.level ?? 2 : Number(type[1])
      if (!Number.isInteger(level) || level < 1 || level > 6) invalid()
      blocks.push({type:'heading',level,text:value})
    } else if (type === 'code' || type === 'pre') blocks.push({type:'code',text:value})
    else if (type === 'quote' || type === 'blockquote') blocks.push({type:'quote',text:value})
    else if (type === 'paragraph' || type === 'p') blocks.push({type:'paragraph',text:value})
    else invalid()
  }
  const copy = {url,title:article.title,savedAt:article.savedAt,blocks}
  articleBytes(copy)
  return copy
}

function isArticleRef(value) {
  return typeof value === 'string' && /^loot-article:[1-9]\d{0,6}:[a-f0-9]{64}$/.test(value)
}

function articleRevision(value) {
  return isArticleRef(value) ? value : value.savedAt
}

function articleSize(value) {
  return isArticleRef(value) ? Number(value.split(':')[1]) : articleBytes(value).length
}

async function articleKey(article) {
  const bytes = articleBytes(article)
  return 'loot-article:'+bytes.length+':'+await mediaDigest(bytes)
}

async function readArticle(item) {
  const ref = item.article
  if (!isArticleRef(ref)) return normalizeArticle(ref,item.url)
  const data = await mediaTransaction('readonly',store=>store.get(ref))
  if (!data) throw Error('Salinan artikel tidak ditemukan. Simpan ulang dari tab sumber.')
  const article = normalizeArticle(data,item.url)
  if (await articleKey(data) !== ref) throw Error('Salinan artikel rusak. Simpan ulang dari tab sumber.')
  return article
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B'
  const mib = bytes >= 1048576
  return (bytes / (mib ? 1048576 : 1024)).toLocaleString('id-ID',{maximumFractionDigits:2}) +
    (mib ? ' MiB' : ' KiB')
}

// Post archives are independent snapshots. A later sync can replace a card's
// thumbnail without changing its saved copy. Never render remote image URLs.
function offlinePrefs(value) {
  return {photos:value?.photos === true,limit:[25,50,100].includes(value?.limit) ? value.limit : 50}
}

function supportsPostCopy(item) {
  return item?.source === 'Facebook' || item?.source === 'Threads' || linkPlatforms.has(item?.source)
}

function isPostRef(value) {
  return typeof value === 'string' && /^loot-post:[1-9]\d{0,6}:[a-f0-9]{64}$/.test(value)
}

function postBytes(copy) {
  return new TextEncoder().encode(JSON.stringify(copy))
}

function postSize(value) {
  return isPostRef(value) ? Number(value.split(':')[1]) : postBytes(value).length
}

function postUsage(records) {
  const refs = new Set()
  let bytes = 0
  for (const row of records) {
    const ref = (row?.trash || row)?.offlinePost
    if (!ref || refs.has(ref)) continue
    refs.add(ref)
    bytes += postSize(ref)
  }
  return bytes
}

function normalizePostCopy(data,item) {
  const invalid = ()=>{ throw Error('Salinan postingan tidak valid.') }
  if (!supportsPostCopy(item) || data?.source !== item.source ||
      !Number.isSafeInteger(data.savedAt) || data.savedAt < 0 || data.savedAt > 8640000000000000 ||
      typeof data.video !== 'boolean' || !Array.isArray(data.photos) ||
      data.photos.length > (data.video ? 1 : photoLimit())) invalid()
  const copy = {source:data.source,savedAt:data.savedAt,video:data.video}
  for (const field of ['heading','author','group','text','quote','ocr']) {
    const value = data[field]
    if (typeof value !== 'string' || value.length > (field === 'ocr' ? 80000 : 16000)) invalid()
    copy[field] = value
  }
  copy.photos = data.photos.map(photo=>{
    if (!isPhotoInput(photo?.pixels) || typeof photo.large !== 'boolean' ||
        typeof photo.digest !== 'string' || !/^[a-f0-9]{64}$/.test(photo.digest)) invalid()
    return {pixels:photo.pixels,large:photo.large,digest:photo.digest}
  })
  if (!copy.photos.length && ![copy.heading,copy.text,copy.quote,copy.ocr].some(text=>text.trim())) invalid()
  return copy
}

async function postCopyKey(copy) {
  const bytes = postBytes(copy)
  return 'loot-post:'+bytes.length+':'+await mediaDigest(bytes)
}

async function readPostCopy(item) {
  const ref = item.offlinePost
  if (!isPostRef(ref)) return normalizePostCopy(ref,item)
  const data = await mediaTransaction('readonly',store=>store.get(ref))
  if (!data) throw Error('Salinan tidak ditemukan. Hapus salinan dan simpan lagi dari kartu.')
  const copy = normalizePostCopy(data,item)
  if (await postCopyKey(copy) !== ref) throw Error('Salinan postingan rusak.')
  return copy
}
