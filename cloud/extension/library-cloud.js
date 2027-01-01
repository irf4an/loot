const refreshPublicCloud = (()=>{
  const el = id=>document.getElementById('cloud'+id[0].toUpperCase()+id.slice(1))
  const panel = el('panel')
  const send = async (op,fields={})=>{
    const result = await chrome.runtime.sendMessage({action:'lootCloud',op,...fields})
    if (!result || (result.error && !result.email)) throw Error(result?.error || 'Muat ulang Loot untuk melanjutkan.')
    return result
  }
  let waiting = false
  let timer, expiryTimer
  function report(message,error=false) {
    el('status').textContent = message
    el('status').classList.toggle('error',error)
  }
  function lock(value) {
    for (const button of panel.querySelectorAll('button')) button.disabled = value
  }
  function show(state) {
    const {email,expires,enabled,last,conflicts,busy,progress,error} = state
    const expired = !email || Date.now()>=expires
    clearTimeout(expiryTimer)
    if (!expired) expiryTimer = setTimeout(()=>run('status'),Math.min(2147483647,expires-Date.now()))
    el('email').hidden = !email
    el('email').textContent = email || ''
    el('login').hidden = !!email
    el('logout').hidden = !email
    el('enable').hidden = !email || enabled
    el('pause').hidden = el('sync').hidden = !enabled
    el('enable').textContent = state.linked ? 'Lanjutkan sinkronisasi' : 'Aktifkan Cloud Sync'
    el('intro').textContent = !email ? 'Mode lokal' : enabled ? 'Sinkronisasi aktif' : 'Sinkronisasi nonaktif'
    el('info').textContent = !email
      ? state.linked ? 'Hubungkan kembali akun yang sama. Gunakan profil browser lain untuk akun berbeda.' :
        'Hubungkan Google untuk melanjutkan koleksi di perangkat lain. Kamu bisa tetap memakai Loot tanpa akun.'
      : enabled ? 'Koleksi tersinkron otomatis. Keluar tetap menyisakan data di perangkat ini.' :
        'Mengaktifkan sync akan menggabungkan koleksi lokal dan cloud, termasuk gambar dan catatan. Pengelola layanan dapat membaca data. Profil browser ini akan ditautkan ke akun di atas.'
    el('last').hidden = !last
    el('last').textContent = last ? 'Terakhir diperiksa '+new Date(last.at).toLocaleString('id-ID')+
      ' · '+last.pushed+' dikirim · '+last.pulled+' diterima · '+last.failed+' gagal' : ''
    el('conflicts').hidden = !enabled || !conflicts.length || Boolean(expired)
    el('choices').replaceChildren()
    for (const entry of conflicts) {
      const article = document.createElement('article')
      for (const [source,description] of [['Perangkat ini',entry.mine],['Cloud',entry.theirs]]) {
        const name = document.createElement('strong')
        name.textContent = source
        const text = document.createElement('p')
        text.textContent = description
        article.append(name,text)
      }
      const actions = document.createElement('div')
      actions.className = 'cloudActions'
      for (const [direction,label] of [['push','Pakai versi perangkat ini'],['pull','Pakai versi cloud']]) {
        const button = document.createElement('button')
        button.textContent = label
        button.onclick = ()=>{
          if (confirm('Ganti versi lain dengan pilihan ini?')) run('resolve',{id:entry.id,rev:entry.rev,hash:entry.hash,direction})
        }
        actions.append(button)
      }
      article.append(actions)
      el('choices').append(article)
    }
    const issue = error || last?.detail || (last?.conflicts ? last.conflicts+' konflik. '+(conflicts.length ? 'Pilih versi di bawah.' : 'Sinkronkan lagi untuk meninjau.') : '')
    report(busy ? progress : issue,!busy && Boolean(issue))
    lock(busy)
    if (busy) timer = setTimeout(()=>run('status'),1500)
  }
  async function run(op,fields={}) {
    if (waiting) return
    waiting = true
    clearTimeout(timer)
    lock(true)
    if (op!=='status') report(op==='logout' ? 'Keluar…' : 'Memproses perubahan…')
    const progressTimer = ['sync','enable','resolve'].includes(op) && setInterval(async()=>{
      try {
        const state = await send('status')
        if (waiting && state.busy) report(state.progress)
      } catch {}
    },1500)
    try {
      if (['login','enable','sync'].includes(op)) {
        const granted=await chrome.permissions.request({permissions:['identity'],origins:[publicOrigin+'/*']})
        if (!granted) throw Error('Akses belum diberikan. Koleksi lokal tetap tersedia.')
      }
      const result = await send(op,fields)
      show(op==='logout' ? await send('status') : result)
      if (op==='logout') report(result.revoked ? 'Keluar dari perangkat ini.' :
        'Sesi lokal dihapus. Worker tidak bisa dihubungi untuk mencabut sesi.',!result.revoked)
    } catch (error) {
      try { show(await send('status')) } catch { lock(false) }
      report(error.message,true)
    } finally { clearInterval(progressTimer); waiting=false }
  }
  for (const id of ['login','enable','sync','pause','logout']) el(id).onclick = ()=>run(id)
  window.addEventListener('focus',()=>{if (panel.closest('dialog').open) run('status')})
  return ()=>run('status')
})()
