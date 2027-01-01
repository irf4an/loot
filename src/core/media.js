// The extension worker owns media writes. Views resolve references on demand.
let mediaConnection
function mediaDatabase() {
  return mediaConnection ||= new Promise((resolve,reject)=>{
    const request = indexedDB.open('loot-media',1)
    request.onupgradeneeded = ()=>request.result.createObjectStore('images')
    request.onerror = ()=>reject(request.error)
    request.onsuccess = ()=>{
      const db = request.result
      db.onversionchange = ()=>{db.close(); mediaConnection = undefined}
      db.onclose = ()=>{mediaConnection = undefined}
      resolve(db)
    }
  }).catch(error=>{mediaConnection = undefined; throw error})
}

async function mediaTransaction(mode,work) {
  const db = await mediaDatabase()
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('images',mode,mode==='readwrite' ? {durability:'strict'} : undefined)
    let result
    tx.oncomplete = ()=>resolve(result?.result)
    tx.onabort = ()=>reject(tx.error || Error('Penyimpanan lokal dibatalkan.'))
    try { result = work(tx.objectStore('images')) }
    catch (error) { tx.abort(); reject(error) }
  })
}

function isTranscriptRef(value) {
  return typeof value === 'string' && /^loot-transcript:[1-9]\d{0,6}:[1-9]\d{0,4}:[a-f0-9]{64}$/.test(value)
}

function mediaFields(record) {
  const item = record?.trash || record
  if (!item || !item.source) return []
  const fields = []
  if (item.article) fields.push([item,'article'])
  if (item.offlinePost) fields.push([item,'offlinePost'])
  if (item.transcript) fields.push([item,'transcript'])
  if (item.snapshot) fields.push([item,'snapshot'])
  if (item.cover) fields.push([item,'cover'])
  if (item.video?.thumbnail) fields.push([item.video,'thumbnail'])
  for (const part of imageParts(item)) if (part.image) fields.push([part,'image'])
  return fields
}

async function mediaDigest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

async function mediaKey(data) {
  const hash = await mediaDigest(new TextEncoder().encode(data))
  const bytes = Math.floor(data.split(',')[1].replace(/=+$/,'').length*3/4)
  return 'loot-img:'+data.length+':'+bytes+':'+hash
}

function encodeMedia(data) {
  const [header,base64] = data.split(',')
  const binary = atob(base64)
  // Preserve the exact data URL for backup hashes, even with noncanonical padding.
  if (btoa(binary)!==base64) return data
  return {header,bytes:Uint8Array.from(binary,c=>c.charCodeAt(0))}
}

async function readMedia(value) {
  if (!isMediaRef(value)) return value
  const entry = await mediaTransaction('readonly',store=>store.get(value))
  if (!entry) throw Error('Gambar lokal tidak ditemukan. Periksa cadangan Loot.')
  let data = entry
  if (entry.bytes) {
    let binary = ''
    for (let i=0;i<entry.bytes.length;i+=8192) {
      binary += String.fromCharCode(...entry.bytes.subarray(i,i+8192))
    }
    data = entry.header+','+btoa(binary)
  }
  if (!isPhotoInput(data)) throw Error('Gambar lokal rusak.')
  return data
}

async function expandMedia(record) {
  for (const [part,field] of mediaFields(record)) {
    // Refreshing previews must not load or rewrite a video's transcript.
    if (field === 'transcript' || field === 'offlinePost') continue
    if (field === 'article') part.article = await readArticle(part)
    else if (isMediaRef(part[field])) part[field] = await readMedia(part[field])
  }
  return record
}

function collectMediaRefs(records) {
  const refs = new Set()
  for (const record of Object.values(records)) {
    for (const [part,field] of mediaFields(record)) {
      const value = part[field]
      if (field === 'transcript' ? isTranscriptRef(value) :
          field === 'offlinePost' ? isPostRef(value) :
          field === 'article' ? isArticleRef(value) : isMediaRef(value)) refs.add(value)
    }
  }
  return refs
}

async function mediaUsage() {
  const keys = await mediaTransaction('readonly',store=>store.getAllKeys())
  // Payload bytes only, without reading every thumbnail into memory.
  return keys.filter(isMediaRef).reduce((sum,key)=>sum+Number(key.split(':')[2]),0)
}
