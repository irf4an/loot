// A removed record stays at its original key, so existing sync checks apply
// throughout retention and after expiry. Only the nested payload can be restored.
const expiryAlarm = 'lootTrashExpiry'

// Web keys contain a full URL, sometimes with private query parameters.
// Use a digest for permanent suppression so deleting a page drops the URL too.
async function webMarkerKey(key) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
  return 'removedWeb:' + Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')
}

async function commitTrash(updates) {
  const obsolete = []
  const markers = {}
  for (const [key,record] of Object.entries(updates)) {
    if (!key.startsWith('web:') || !record.removed || record.trash) continue
    markers[await webMarkerKey(key)] = record
    obsolete.push(key)
  }
  // Strip payloads and write suppression markers before dropping URL keys.
  await local.set({...updates,...markers})
  if (obsolete.length) await local.remove(obsolete)
}

async function scheduleExpiry(records) {
  let next = Infinity
  for (const record of Object.values(records)) {
    if (record.removed && record.trash) next = Math.min(next,record.removedAt + trashLifetime)
  }
  if (Number.isFinite(next)) await chrome.alarms.create(expiryAlarm,{when:next})
  else await chrome.alarms.clear(expiryAlarm)
}

async function expireTrash() {
  const records = await local.get(null)
  const now = Date.now()
  const updates = {}
  for (const [key,record] of Object.entries(records)) {
    if (record.removed && (record.trash ? now >= record.removedAt + trashLifetime : key.startsWith('web:'))) {
      updates[key] = {removed:true,removedAt:record.removedAt}
    }
  }
  if (Object.keys(updates).length) await commitTrash(updates)
  await scheduleExpiry({...records,...updates})
}

async function changeTrash(action, keys) {
  const records = await local.get(null)
  const now = Date.now()
  const moving = action === 'trashItems' || action === 'clear'
  if (action === 'clear') {
    const active = Object.keys(records).filter(key=>isLootItem(key,records[key]))
    // Reject a stale confirmation if a new save arrived while the dialog was open.
    const expected = Array.isArray(keys) ? new Set(keys) : null
    if (keys !== undefined && (!expected || expected.size !== active.length ||
        active.some(key=>!expected.has(key)))) throw Error('Koleksi berubah. Periksa jumlah kartu dan coba lagi.')
    keys = active
  }
  if (!Array.isArray(keys) || (!keys.length && action !== 'clear')) throw Error('Pilih simpanan terlebih dahulu.')
  const updates = {}
  const restoredLinks = new Set()
  for (const key of new Set(keys)) {
    const record = records[key]
    if (typeof key !== 'string' || !(moving ? isLootItem(key,record) : inTrash(key,record,now))) {
      throw Error('Simpanan berubah atau sudah kedaluwarsa. Periksa pilihanmu.')
    }
    if (moving) updates[key] = {removed:true,removedAt:now,trash:record}
    else if (action === 'restoreItems') {
      updates[key] = record.trash
      const target = upgradeWebItem({...record.trash,key})
      if (linkPlatforms.has(target.source)) restoredLinks.add(target.key)
    } else updates[key] = {removed:true,removedAt:record.removedAt}
  }
  if (action === 'clear') {
    resolving.clear()
    readingDetails.clear()
    await facebookSync.cancel()
    await threadsSync.cancel()
    await phoneSync.cancelAll()
    await session.remove(threadsTopKey)
  }
  // Validate the whole selection before committing a single batch.
  if (keys.length) {
    if (moving) await scheduleExpiry({...records,...updates})
    if (restoredLinks.size) {
      // An older Web copy can still be in Trash beside its active platform card.
      const plan = planLinkUpgrades({...records,...updates},restoredLinks,true)
      await commitCaptures({...updates,...plan.updates},plan.obsolete)
    } else await commitTrash(updates)
  }
  return {count:Object.keys(updates).length}
}

chrome.alarms.onAlarm.addListener(alarm=>{
  if (alarm.name === expiryAlarm) return serialize(expireTrash)
})
chrome.runtime.onStartup.addListener(()=>serialize(expireTrash))
chrome.runtime.onInstalled?.addListener(()=>serialize(expireTrash))
