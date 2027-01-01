// Called only from the library, inside the worker's serialized write queue.
// Keep empty collections in the registry. Membership travels with the card.
async function editLibrary(message) {
  const {op,targets,name,previous} = message
  const updates = {}
  const broad = ['rename','delete','clearHistory'].includes(op)
  if (!broad && (!Array.isArray(targets) || targets.some(row=>typeof row?.key !== 'string'))) {
    throw Error('Pilihan tidak valid.')
  }
  const records = await local.get(broad ? null : [manualCollectionsKey,...targets.map(row=>row.key)])
  const names = new Set(collectionNames(records[manualCollectionsKey]))
  const stale = ()=>{ throw Error('Koleksi berubah. Buka kembali lalu coba lagi.') }
  const create = ()=>{
    collectionNames([name])
    if ([...names].some(entry=>entry !== previous && entry.toLowerCase() === name.toLowerCase())) {
      throw Error('Nama koleksi sudah dipakai.')
    }
    names.add(name)
  }
  if (broad) {
    if (op !== 'clearHistory') {
      if (!names.delete(previous)) stale()
      if (op === 'rename') create()
    }
    for (const [key,row] of Object.entries(records)) {
      const item = isLootItem(key,row) ? row : inTrash(key,row) ? row.trash : null
      if (!item) continue
      if (op === 'clearHistory') {
        if (!item.lastOpenedAt && !item.openCount) continue
        delete item.lastOpenedAt
        delete item.openCount
      } else {
        if (!item.collections?.includes(previous)) continue
        item.collections = item.collections.filter(entry=>entry !== previous)
        if (op === 'rename') item.collections.push(name)
        if (!item.collections.length) delete item.collections
      }
      updates[key] = row
    }
  } else if (op === 'linkStatus') {
    for (const {key,at,url,status} of targets) {
      const item = records[key]
      if (!isLootItem(key,item) || item.at !== at || item.url !== url ||
          !['dead','unknown','ok'].includes(status)) continue
      updates[key] = {...item,linkCheck:{status,at:Date.now()}}
    }
  } else if (op === 'assign') {
    if (name) create()
    const add = collectionNames(message.add)
    const remove = collectionNames(message.remove)
    if ([...add,...remove].some(entry=>!names.has(entry))) stale()
    for (const {key,at} of targets) {
      const item = records[key]
      if (!isLootItem(key,item) || item.at !== at) stale()
      const groups = new Set(item.collections)
      for (const entry of remove) groups.delete(entry)
      for (const entry of add) groups.add(entry)
      if (name) groups.add(name)
      if (groups.size) item.collections = [...groups]
      else delete item.collections
      updates[key] = item
    }
  } else throw Error('Perubahan tidak dikenal.')
  if (op === 'rename' || op === 'delete' || op === 'assign' && name) {
    updates[manualCollectionsKey] = collectionNames([...names])
  }
  if (Object.keys(updates).length) await local.set(updates)
  return {changed:Object.keys(updates).length}
}
