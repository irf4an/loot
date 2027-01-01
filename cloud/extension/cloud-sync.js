const lootCloud = (()=>{
  const transport = cloudTransport
  const alarm = 'loot-cloud-v1'
  const soon = 'loot-cloud-soon'
  const deviceFields = ['lastOpenedAt','openCount','linkCheck','bookmarkIds']
  let busy = false
  let progress = ''
  let conflicts = []

  async function getAccount() {
    if (typeof indexedDB==='undefined') return null
    const account = await transport.state('account')
    if (!account || account.expires<=Date.now()) return null
    return account
  }
  async function checkPermission() {
    if (!await chrome.permissions.contains({permissions:['identity'],origins:[publicOrigin+'/*']})) {
      throw Error('Akses Cloud Sync dicabut. Izinkan kembali lewat Pengaturan.')
    }
  }
  function cardId(key) {
    // Permanent web suppression markers already contain the digest of the URL key.
    return key.startsWith('removedWeb:') ? key.slice(11) : transport.hash(key)
  }
  function comparable(value) {
    return JSON.stringify(value,(_,part)=>{
      if (!part || typeof part!=='object' || Array.isArray(part)) return part
      return Object.fromEntries(Object.keys(part).sort().map(name=>[name,part[name]]))
    })
  }
  async function signature(key,record) {
    if (record?.removed) return 'removed'
    if (!record) return 'absent'
    if (key===manualCollectionsKey) return transport.hash(comparable(record))
    const copy = {...record,key}
    for (const field of deviceFields) delete copy[field]
    return transport.hash(comparable(copy))
  }
  async function localIndex() {
    const records = await local.get(null)
    const map = new Map()
    for (const [key,record] of Object.entries(records)) {
      if (key!==manualCollectionsKey && !isLootItem(key,record) &&
          !(record?.removed && !key.startsWith('loot:'))) continue
      const id = await cardId(key)
      if (record?.removed && map.has(id)) continue
      map.set(id,{key,record,hash:await signature(key,record)})
    }
    return map
  }
  async function portable(row) {
    if (row.record.removed) return {removed:true,removedAt:row.record.removedAt}
    if (row.key===manualCollectionsKey) return {names:collectionNames(row.record)}
    return {item:await portableItem(row.key,row.record)}
  }
  async function receive(account,id,rev) {
    const data = await transport.pull(account,id,rev)
    if (id===await cardId(manualCollectionsKey)) {
      if (!Array.isArray(data?.names)) throw Error('Daftar koleksi cloud tidak valid.')
      return {names:collectionNames(data.names)}
    }
    if (data?.removed===true && Number.isSafeInteger(data.removedAt) && data.removedAt>0) {
      return {removed:true,removedAt:data.removedAt}
    }
    const item = backupItem(data?.item)
    if (id!==await cardId(item.key) || (item.clip && await webClipKey(item)!==item.key) ||
        (item.source==='Lokal' && await screenshotKey(item.snapshot)!==item.key)) {
      throw Error('Identitas kartu cloud tidak cocok.')
    }
    return {item}
  }
  function describe(data) {
    if (data.names) return data.names.join(', ') || 'Tanpa koleksi'
    const item = data.item
    return [item.source,item.customTitle,item.author,item.title || item.url,item.note && 'Catatan — '+item.note,
      item.collections?.join(', '),item.topics?.join(', '),item.favorite && 'Favorit',item.pinned && 'Disematkan',
      item.transcript && 'Transkrip',(item.offlinePost || item.article) && 'Salinan offline',
      item.image && 'Gambar',item.video && 'Video'].filter(Boolean).join(' · ').slice(0,5000)
  }
  function sameCapture(a,b) {
    if (!a.item || !b.item) return comparable(a)===comparable(b)
    // A bookmark can have different creation times on two browser profiles.
    const content = ({at,sortAt,...rest})=>comparable(rest)
    return content(a.item)===content(b.item)
  }
  async function apply(row,data) {
    return serialize(async()=>{
      if (data.removed && (!row || row.record.removed)) return row?.hash || 'absent'
      const key = data.names ? manualCollectionsKey : data.item?.key || row.key
      const keys = [key]
      if (key.startsWith('web:')) keys.push(await webMarkerKey(key))
      const records = await local.get(data.item?.offlinePost ? null : keys)
      const current = records[key]
      const found = current || (keys.length>1 ? records[keys[1]] : undefined)
      if (await signature(key,found)!==(row?.hash || 'absent')) throw Error('Kartu berubah saat sync. Coba lagi.')
      if (data.removed) {
        // Retention begins on this device when the deletion arrives, even
        // after a month offline. Only the marker travels over the network.
        const removed = {removed:true,removedAt:Date.now(),trash:current}
        await scheduleExpiry({...await local.get(null),[key]:removed})
        await commitTrash({[key]:removed})
        return 'removed'
      }
      const next = data.names || data.item
      if (data.item) {
        const prior = current?.trash || current
        for (const field of deviceFields) if (prior?.[field]!=null) next[field] = prior[field]
        if (next.offlinePost) checkPostBudget(records,{[key]:next})
      }
      await local.set({[key]:next})
      return signature(key,(await local.get(key))[key])
    })
  }

  async function sync(account,choice) {
    progress = 'Memeriksa koleksi cloud…'
    const remote = await transport.manifest(account)
    const rows = await localIndex()
    const ledger = 'history:'+account.scope
    const history = await transport.state(ledger) || {}
    const pending = []
    let pushed = 0, pulled = 0, failed = 0, detail = '', done = 0
    const ids = new Set([...rows.keys(),...remote.keys()])
    for (const id of ids) {
      if (account.expires<=Date.now()) throw Error('Sesi berakhir. Masuk lagi dengan Google.')
      const row = rows.get(id)
      const hash = row?.hash || 'absent'
      const rev = remote.get(id)
      const base = history[id]
      if (base && rev===base.rev && hash===base.hash) continue
      if (!rev && row.record.removed) continue
      progress = 'Menggabungkan koleksi · '+(pushed+pulled)+' kartu diproses'
      try {
        let direction = rev && (!row || base?.rev!==rev) ? 'pull' : 'push'
        let data
        if (direction==='pull') {
          data = await receive(account,id,rev)
          if (row && base?.hash!==hash) {
            if (row.record.removed || data.removed) {
              // Explicit deletion wins over a concurrent edit. Never let an old
              // local tombstone erase a new remote card on first connection.
              if (row.record.removed && !data.removed) {
                direction = !base && data.item?.at>row.record.removedAt ? 'pull' : 'push'
              } else if (!base && !row.record.removed && row.record.at>data.removedAt) direction = 'push'
            } else {
              const mine = await portable(row)
              if (sameCapture(mine,data)) direction = 'equal'
              else if (!base && data.names) {
                // Keep empty collections and memberships from both profiles on first login.
                const both = {names:collectionNames([...new Set([...data.names,...mine.names])])}
                const nextRev = await transport.push(account,id,rev,both)
                history[id] = {rev:nextRev,hash:await apply(row,both)}
                pushed++
                pulled++
                continue
              }
              else if (choice?.id===id && choice.rev===rev && choice.hash===hash) direction = choice.direction
              else {
                pending.push({id,rev,hash,mine:describe(mine),theirs:describe(data)})
                continue
              }
            }
          }
        }
        if (direction==='push') {
          history[id] = {rev:await transport.push(account,id,rev,await portable(row)),hash}
          pushed++
        } else if (direction==='pull') {
          history[id] = {rev,hash:await apply(row,data)}
          pulled++
        } else history[id] = {rev,hash}
      } catch (error) {
        // Continue past a damaged/oversized individual card, stop on a transport failure.
        if (error.unauthorized || /Worker|internet/.test(error.message)) {
          await transport.state(ledger,history)
          throw error
        }
        detail ||= error.message
        failed++
      }
      if (++done%10===0) await transport.state(ledger,history)
    }
    if (pushed || pulled || done) await transport.state(ledger,history)
    conflicts = pending
    account.last = {at:Date.now(),pushed,pulled,failed,conflicts:pending.length,detail}
    account.error = ''
    await transport.state('account',account)
  }

  async function status() {
    const account = await getAccount()
    const {email,expires,last,error,enabled} = account || {}
    return {email,expires,last,error,enabled:!!enabled,busy,progress,linked:!!(await transport.state('linked')),conflicts:account ? conflicts.slice(0,10) : []}
  }
  async function schedule() {
    const account = await getAccount()
    if (account?.enabled) {
      await chrome.alarms.create(alarm,{delayInMinutes:5,periodInMinutes:5})
    } else {
      await chrome.alarms.clear(alarm)
      await chrome.alarms.clear(soon)
    }
    if (account) await chrome.alarms.create('loot-session-end',{when:account.expires})
    else await chrome.alarms.clear('loot-session-end')
  }
  async function disconnect() {
    conflicts = []
    await transport.state('account',null)
    await schedule()
  }
  async function command(message) {
    const op = message.op
    if (op==='status') return status()
    if (busy) throw Error('Loot masih menyinkronkan koleksi.')
    busy = true
    progress = op==='login' ? 'Menunggu Google…' : 'Menghubungi Cloudflare…'
    try {
      let account = await getAccount()
      if (op==='logout') {
        // Drop local access before attempting revocation, including offline.
        await disconnect()
        // Only the old token is revoked. Let finally release the lock now
        // so a slow server cannot block a new login.
        if (!account) return {revoked:true}
        return transport.logout(account).then(()=>({revoked:true}),()=>({revoked:false}))
      }
      if (op!=='pause') await checkPermission()
      if (op==='login') {
        if (account) throw Error('Akun sudah terhubung.')
        account = await transport.login()
        const linked = await transport.state('linked')
        if (linked && linked!==account.scope) {
          await transport.logout(account).catch(()=>{})
          throw Error('Profil browser ini sudah terhubung ke akun lain. Gunakan akun semula atau profil Chrome lain.')
        }
        account.enabled = false
        conflicts = []
        await transport.state('account',account)
        await schedule()
      } else {
        if (!account) throw Error('Masuk lagi dengan Google.')
        if (op==='enable' || op==='pause') {
          if (op==='enable') {
            const linked = await transport.state('linked')
            if (linked && linked!==account.scope) throw Error('Akun tidak sesuai.')
            await transport.state('linked',account.scope)
          }
          account.enabled = op==='enable'
          await transport.state('account',account)
          await schedule()
        } else if (!['sync','resolve'].includes(op) || !account.enabled) throw Error('Lanjutkan sinkronisasi dahulu.')
      }
      if (account.enabled) {
        if (await transport.state('linked')!==account.scope) throw Error('Akun tidak sesuai.')
        let choice
        if (op==='resolve') {
          if (!['pull','push'].includes(message.direction)) throw Error('Pilihan tidak valid.')
          const {id,rev,hash,direction} = message
          choice = {id,rev,hash,direction}
        }
        try { await sync(account,choice) }
        catch (error) {
          if (error.unauthorized || account.expires<=Date.now()) await disconnect()
          else {
            account.error = error.message
            await transport.state('account',account)
          }
          throw error
        }
      }
    } finally { busy=false; progress='' }
    return status()
  }
  async function auto() {
    const account = await getAccount()
    if (!account?.enabled) return schedule()
    if (!busy) await command({op:'sync'})
  }
  chrome.alarms.onAlarm.addListener(event=>{
    if ([alarm,soon].includes(event.name)) auto().catch(()=>{})
    if (event.name==='loot-session-end') getAccount().then(active=>{
      if (!active && !busy) return disconnect()
    }).catch(()=>{})
  })
  const start = ()=>schedule().then(async()=>{if ((await getAccount())?.enabled) await auto()}).catch(()=>{})
  chrome.runtime.onStartup.addListener(start)
  chrome.runtime.onInstalled?.addListener(start)
  chrome.storage.onChanged?.addListener((changes,area)=>{
    if (area!=='local' || busy ||
        !Object.keys(changes).some(key=>key===manualCollectionsKey || !key.startsWith('loot:'))) return
    getAccount().then(account=>{
      if (account?.enabled) return chrome.alarms.create(soon,{delayInMinutes:0.5})
    }).catch(()=>{})
  })
  return {command}
})()
