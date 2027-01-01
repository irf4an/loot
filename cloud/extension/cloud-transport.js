// Extension-origin IndexedDB keeps session credentials out of content scripts,
// chrome.storage, the media garbage collector and collection backups.
const cloudTransport = (()=>{
  let connection
  const hex = /^[a-f0-9]{64}$/
  const hash = value=>mediaDigest(new TextEncoder().encode(value))
  async function database() {
    return connection ||= new Promise((resolve,reject)=>{
      const open = indexedDB.open('loot-cloud:'+publicOrigin,1)
      open.onupgradeneeded = ()=>open.result.createObjectStore('sync')
      open.onsuccess = ()=>{
        const db = open.result
        db.onclose = ()=>{connection = undefined}
        db.onversionchange = ()=>{db.close(); connection = undefined}
        resolve(db)
      }
      open.onerror = ()=>reject(open.error)
    }).catch(error=>{connection=undefined; throw error})
  }
  async function state(key,value) {
    const db = await database()
    const tx = db.transaction('sync',value===undefined ? 'readonly' : 'readwrite')
    const store = tx.objectStore('sync')
    const task = value===undefined ? store.get(key) : value===null ? store.delete(key) : store.put(value,key)
    return new Promise((resolve,reject)=>{
      tx.oncomplete = ()=>resolve(task.result)
      tx.onabort = ()=>reject(Error('Gagal menyimpan status Cloud Sync.'))
    })
  }
  async function api(account,path,method='GET',body,headers={}) {
    if (account.token) headers.Authorization = 'Bearer '+account.token
    let response
    try {
      response = await fetch(publicOrigin+path,{method,headers,body,credentials:'omit',
        cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)})
    } catch { throw Error('Worker tidak terhubung. Periksa URL atau koneksi internet.') }
    if (response.status===401) throw Object.assign(Error('Sesi berakhir. Masuk lagi dengan Google.'),{unauthorized:true})
    if (response.status===409) throw Error('Koleksi berubah di perangkat lain. Coba sinkronkan lagi.')
    if (response.status===507) throw Error('Penyimpanan cloud 50 MiB penuh.')
    if (response.status===413) throw Error('Ukuran kartu melebihi batas Cloud Sync.')
    if (!response.ok) throw Error('Worker belum siap (HTTP '+response.status+'). Periksa konfigurasi Cloudflare.')
    return response
  }

  // An anonymous request to our Worker must return the expected 401.
  async function probe() {
    const response = await fetch(publicOrigin+'/cards',{credentials:'omit',redirect:'error',cache:'no-store',
      referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6000)}).catch(()=>null)
    if (!response) return {reachable:false,issue:'Server Loot tidak terjangkau. Periksa koneksi internet.'}
    if (response.status===503) return {reachable:false,issue:'Layanan Cloud Sync belum siap. Koleksi lokal tetap tersedia.'}
    if (response.status!==401 || await response.text()!=='Unauthorized') {
      return {reachable:false,issue:'Respons server Loot tidak sesuai. Periksa jaringan dan konfigurasi Worker.'}
    }
    return {reachable:true}
  }

  async function login() {
    const check = await probe()
    if (!check.reachable) throw Error(check.issue)
    const redirect = chrome.identity.getRedirectURL('cloud')
    if (redirect!=='https://'+chrome.runtime.id+'.chromiumapp.org/cloud') {
      throw Error('Alamat login browser ini belum didukung. Gunakan Chrome.')
    }
    const proof = (crypto.randomUUID()+crypto.randomUUID()).replaceAll('-','')
    const params = new URLSearchParams({challenge:await hash(proof),id:chrome.runtime.id})
    let result
    try {
      result = await chrome.identity.launchWebAuthFlow({interactive:true,url:publicOrigin+'/auth/start?'+params})
    } catch (error) {
      const reason = error?.message || ''
      if (/user did not approve|user closed|cancelled/i.test(reason)) {
        throw Error('Jendela Google ditutup sebelum login selesai. Coba lagi dan tunggu sampai kembali ke Loot.')
      }
      if (/not granted|permission/i.test(reason)) {
        throw Error('Chrome belum memberikan izin identitas. Izinkan akses saat masuk ke Loot.')
      }
      if (/could not be loaded|failed to load/i.test(reason)) {
        throw Error('Server Loot terhubung. Periksa akses ke Google dan izin ID ekstensi di Worker.')
      }
      throw Error('Chrome gagal menjalankan login Google. Coba lagi dari jendela Chrome biasa.')
    }
    if (!result?.startsWith(redirect+'#')) throw Error('Alamat balasan login tidak valid.')
    const code = new URL(result).hash.slice(1)
    if (code==='cancel') throw Error('Google belum memberikan izin masuk. Coba lagi dengan akun yang terdaftar.')
    if (code==='network') throw Error('Google belum bisa dihubungi. Coba lagi nanti.')
    if (code==='config') throw Error('Google menolak pertukaran kode login. Periksa Client Secret dan callback Worker.')
    if (code==='denied') throw Error('Gunakan akun Google terverifikasi milik server ini.')
    if (!hex.test(code)) throw Error('Login belum selesai. Periksa konfigurasi Google OAuth.')
    const response = await api({},'/auth/exchange','POST',undefined,
      {'X-Loot-Code':code,'X-Loot-Proof':proof})
    const {token,email,expires,scope} = await response.json()
    if (!hex.test(scope) || !hex.test(token) || typeof email!=='string' || !email.includes('@') ||
        !Number.isSafeInteger(expires) || expires<=Date.now()) throw Error('Sesi Google tidak valid.')
    return {email,expires,token,scope}
  }

  async function manifest(account) {
    const map = new Map()
    let after = ''
    for (;;) {
      const rows = await (await api(account,'/cards?after='+after)).json()
      if (!Array.isArray(rows) || rows.length>500) throw Error('Indeks cloud tidak valid.')
      for (const {id,rev} of rows) {
        if (!hex.test(id) || !hex.test(rev) || id<=after) throw Error('Indeks cloud tidak valid.')
        map.set(id,rev)
        after = id
      }
      if (rows.length<500) return map
    }
  }

  async function pack(data) {
    const bytes = new Blob([JSON.stringify(data)])
    if (bytes.size>8*1024*1024) throw Error('Kartu melebihi 8 MiB.')
    const body = bytes.stream().pipeThrough(new CompressionStream('gzip'))
    const compressed = new Uint8Array(await new Response(body).arrayBuffer())
    let binary = ''
    for (let i=0;i<compressed.length;i+=8192) binary += String.fromCharCode(...compressed.subarray(i,i+8192))
    return btoa(binary)
  }
  async function push(account,id,rev,data) {
    const body = await pack(data)
    if (body.length>1950000) throw Error('Kartu melebihi batas cloud setelah dikompresi.')
    const result = await (await api(account,'/cards/'+id,'PUT',body,{'X-Loot-Revision':rev || 'new'})).json()
    if (!hex.test(result.rev)) throw Error('Revisi cloud tidak valid.')
    return result.rev
  }
  async function pull(account,id,rev) {
    const response = await api(account,'/cards/'+id)
    if (response.headers.get('X-Loot-Revision')!==rev) throw Error('Revisi berubah. Coba sinkronkan lagi.')
    const payload = await response.text()
    if (payload.length>1950000) throw Error('Ukuran kartu cloud tidak valid.')
    const bytes = Uint8Array.from(atob(payload),char=>char.charCodeAt(0))
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
    const chunks = []
    let total = 0
    for (;;) {
      const {done,value} = await reader.read()
      if (done) break
      total += value.length
      if (total>8*1024*1024) {
        await reader.cancel()
        throw Error('Ukuran kartu terlalu besar.')
      }
      chunks.push(value)
    }
    return JSON.parse(await new Blob(chunks).text())
  }
  return {state,hash,probe,login,manifest,push,pull,logout:account=>api(account,'/auth/logout','POST')}
})()
