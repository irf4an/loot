// Only mutate from the worker's serialized write queue. Commit payloads before
// publishing references. A failed metadata write leaves the original card intact.
function mediaStorage(raw) {
  async function prune(candidates,records) {
    if (!candidates.size) return
    const live = collectMediaRefs(records || await raw.get(null))
    for (const key of live) candidates.delete(key)
    if (!candidates.size) return
    await mediaTransaction('readwrite',store=>{
      for (const key of candidates) store.delete(key)
    })
  }

  async function set(values) {
    const keys = Object.keys(values).filter(key=>!key.startsWith('loot:'))
    if (!keys.length) return raw.set(values)
    const previous = collectMediaRefs(await raw.get(keys))
    const prepared = {...values}
    const writes = new Map()
    for (const key of keys) {
      const record = values[key]
      if (!mediaFields(record).length) continue
      const copy = prepared[key] = structuredClone(record)
      for (const [part,field] of mediaFields(copy)) {
        const data = part[field]
        let id
        if (field === 'transcript') {
          if (isTranscriptRef(data)) continue
          id = await transcriptKey(data)
        } else if (field === 'offlinePost') {
          if (isPostRef(data)) continue
          id = await postCopyKey(data)
        } else if (field === 'article') {
          if (isArticleRef(data)) continue
          id = await articleKey(data)
        } else {
          if (isMediaRef(data)) continue
          if (!(field==='snapshot' ? isPhotoInput(data) : isThumbnail(data))) continue
          id = await mediaKey(data)
        }
        part[field] = id
        // Reattaching identical subtitles can repair a missing local payload.
        if (field === 'transcript' || !previous.has(id)) writes.set(id,data)
      }
    }
    if (writes.size) {
      await mediaTransaction('readwrite',store=>{
        for (const [id,data] of writes) store.put(isMediaRef(id) ? encodeMedia(data) : data,id)
      })
    }
    try { await raw.set(prepared) }
    catch (error) {
      await prune(new Set(writes.keys())).catch(()=>{})
      throw error
    }
    for (const ref of collectMediaRefs(prepared)) previous.delete(ref)
    // Cleanup is retryable. Never report an already committed save as failed.
    await prune(previous).catch(()=>{})
  }

  async function remove(keys) {
    const previous = collectMediaRefs(await raw.get(keys))
    await raw.remove(keys)
    await prune(previous).catch(()=>{})
  }

  async function migrate() {
    const records = await raw.get(null)
    // Start with snapshots to free space on nearly full profiles.
    const pending = Object.entries(records).filter(([,record])=>
      mediaFields(record).some(([part,field])=>field === 'transcript' ? Array.isArray(part.transcript) :
        field === 'offlinePost' ? !isPostRef(part.offlinePost) :
        field === 'article' ? !isArticleRef(part.article) : isPhotoInput(part[field])))
    pending.sort((a,b)=>Number(Boolean(b[1]?.snapshot))-Number(Boolean(a[1]?.snapshot)))
    for (let i=0;i<pending.length;i+=12) {
      await set(Object.fromEntries(pending.slice(i,i+12)))
    }
    // Finish interrupted writes/deletions from a previous worker lifetime.
    const keys = await mediaTransaction('readonly',store=>store.getAllKeys())
    const candidates = keys.filter(key=>isMediaRef(key) || isArticleRef(key) || isTranscriptRef(key) || isPostRef(key) ||
      (key.startsWith('import:') && Number(key.split(':')[1])<Date.now()-3600000))
    await prune(new Set(candidates),pending.length ? undefined : records)
  }
  return {get:key=>raw.get(key),set,remove,migrate}
}
