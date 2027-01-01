// IG-02. Self-contained settings UI under Koleksi -> Pengaturan -> Sumber data.
;(() => {
  const dialog = document.getElementById('settingsDialog')
  if (!dialog || document.getElementById('igSyncSection')) return

  const byId = id => document.getElementById(id)
  const make = (tag, props, text) => {
    const node = document.createElement(tag)
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (key === 'className') node.className = value
        else if (key === 'hidden' || key === 'disabled') node[key] = value
        else node.setAttribute(key, value)
      }
    }
    if (text !== undefined) node.textContent = text
    return node
  }

  async function sendRequest(message) {
    if (typeof request === 'function') return request(message)
    const result = await chrome.runtime.sendMessage(message)
    if (result?.error) throw Error(result.error)
    return result
  }

  if (!document.getElementById('igSyncStyle')) {
    const style = make('style', {id: 'igSyncStyle'})
    style.textContent = [
      '.ig-sync-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:8px }',
      '#igSyncSection button { font-size:13px; padding:8px 12px }',
      '#igSyncLinksPanel { margin-top:10px; padding:12px; border:1px solid var(--line); border-radius:10px; background:var(--paper) }',
      '#igSyncLinksLabel { display:block; font-size:13px; font-weight:600; color:var(--ink); margin-bottom:6px }',
      '#igSyncLinksInput { background:var(--surface); margin-bottom:8px; font-size:13px }',
      '#settingsDialog #igSyncStatus:empty, #settingsDialog #igSyncLastRun:empty { display:none }',
      '#settingsDialog #igSyncStatus.error { color:var(--alert) }',
      '#settingsDialog #igSyncLastRun { font-size:12px; color:var(--muted); margin-top:6px }'
    ].join('\n')
    document.head.append(style)
  }

  const slot = byId('igSyncSlot')
  if (!slot) return
  const section = make('div', {id: 'igSyncSection'})
  const actions = make('div', {className: 'ig-sync-actions'})
  const fileInput = make('input', {id: 'igSyncFile', type: 'file', accept: '.json,application/json', hidden: true})
  const importJsonBtn = make('button', {id: 'igSyncImportJson', type: 'button', className: 'primary', 'aria-describedby': 'igSyncStatus'}, 'Impor file JSON')
  const linksToggleBtn = make('button', {id: 'igSyncLinksToggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'igSyncLinksPanel'}, 'Tempel tautan')
  actions.append(fileInput, importJsonBtn, linksToggleBtn)

  const linksPanel = make('div', {id: 'igSyncLinksPanel', hidden: true})
  const linksHelp = make(
    'p',
    {id: 'igSyncLinksHelp'},
    'Tempel tautan post, Reel, atau carousel Instagram (satu per baris, maks. 500). Menempelkan salinan dari halaman Saved desktop akan mengambil tautan postingan saja. Untuk satu tautan, klik kanan → Simpan tautan ke Loot juga tersedia.'
  )
  const linksLabel = make('label', {id: 'igSyncLinksLabel', for: 'igSyncLinksInput'}, 'Tautan Instagram pilihan')
  const linksInput = make('textarea', {
    id: 'igSyncLinksInput',
    rows: '3',
    placeholder: 'https://www.instagram.com/p/...\nhttps://www.instagram.com/reel/...'
  })
  const importLinksBtn = make('button', {id: 'igSyncImportLinks', type: 'button', className: 'primary'}, 'Impor tautan')
  linksPanel.append(linksHelp, linksLabel, linksInput, importLinksBtn)

  const statusText = make('p', {id: 'igSyncStatus', role: 'status'})
  const lastRunText = make('p', {id: 'igSyncLastRun'})
  section.append(actions, linksPanel, statusText, lastRunText)
  slot.append(section)

  let busy = false

  function setStatus(message, isError = false) {
    statusText.classList.toggle('error', Boolean(isError))
    statusText.textContent = message
  }

  function setBusy(state) {
    busy = state
    importJsonBtn.disabled = state
    importLinksBtn.disabled = state
    linksToggleBtn.disabled = state
  }

  function renderLastRun(saved) {
    if (!igSyncIsPlainObject(saved) || !Number.isSafeInteger(saved.lastImportAt)) {
      lastRunText.textContent = ''
      return
    }
    const modeLabel = saved.lastMode === 'export' ? 'JSON Saved' : 'tautan pilihan'
    const formattedDate = new Date(saved.lastImportAt).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    })
    const parts = [
      'Terakhir diimpor ' + formattedDate + ' (' + modeLabel + ')',
      (saved.added || 0) + ' baru',
      (saved.skipped || 0) + ' dilewati'
    ]
    if (saved.invalid) parts.push(saved.invalid + ' gagal')
    lastRunText.textContent = parts.join(' · ')
  }

  async function loadStatus() {
    try {
      const response = await sendRequest({action: 'igSyncStatus'})
      renderLastRun(response?.status)
    } catch {}
  }

  function formatSummary(result) {
    if (result.empty) return 'Tidak ada tautan yang diimpor.'
    const skipDetails = []
    if (result.existing) skipDetails.push(result.existing + ' sudah ada')
    if (result.duplicates) skipDetails.push(result.duplicates + ' duplikat')
    if (result.removed) skipDetails.push(result.removed + ' pernah dihapus')
    if (result.skippedCollaborative) skipDetails.push(result.skippedCollaborative + ' kolaboratif')
    const skipLabel = result.skipped + ' dilewati' + (skipDetails.length ? ' (' + skipDetails.join(', ') + ')' : '')
    const parts = [result.added + ' baru', skipLabel, result.invalid + ' gagal']
    let message = parts.join(' · ') + '.'
    if (result.undated > 0 && result.added > 0) {
      message += ' Tanggal kartu tanpa waktu Save mengikuti waktu impor.'
    }
    if (result.upgraded > 0) {
      message += ' ' + result.upgraded + ' tautan Web lama digabung.'
    }
    return message
  }

  async function finishImport(result) {
    setStatus(formatSummary(result), result.added === 0 && result.invalid > 0)
    await loadStatus()
    if ((result.added > 0 || result.upgraded > 0) && typeof refresh === 'function') {
      await refresh()
    }
  }

  importJsonBtn.addEventListener('click', () => {
    if (busy) return
    fileInput.click()
  })

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (!file || busy) return
    setBusy(true)
    setStatus('Membaca berkas Saved…')
    try {
      if (file.name.toLowerCase().endsWith('.zip') || /zip/i.test(file.type)) {
        throw Error('Ekstrak berkas ZIP terlebih dahulu, lalu pilih file JSON Saved (misalnya saved_posts.json).')
      }
      if (file.size > IG_SYNC_MAX_FILE_BYTES) {
        throw Error('Ukuran file melebihi batas 16 MiB. Pilih file JSON Saved saja, bukan seluruh arsip.')
      }
      if (file.size === 0) {
        throw Error('File JSON kosong.')
      }
      let parsedJson
      try {
        parsedJson = JSON.parse(await file.text())
      } catch {
        throw Error('File JSON rusak atau tidak dapat dibaca. Pilih file JSON Saved dari Pusat Akun.')
      }
      const parsed = igSyncParseExport(parsedJson)
      if (parsed.empty) {
        setStatus('Berkas Saved ini kosong. Tidak ada kartu yang ditambahkan.')
        return
      }
      if (!parsed.entries.length) {
        if (parsed.skippedCollaborative && !parsed.invalid) {
          setStatus('Tidak ada simpanan pribadi yang dapat diimpor (' + parsed.skippedCollaborative + ' entri kolaboratif dilewati).')
          return
        }
        let message = 'Berkas ini tidak memuat tautan simpanan Instagram yang dikenali.'
        if (parsed.invalid) message += ' ' + parsed.invalid + ' entri gagal divalidasi.'
        if (parsed.skippedCollaborative) message += ' ' + parsed.skippedCollaborative + ' entri kolaboratif dilewati.'
        throw Error(message)
      }
      setStatus('Mengimpor ' + parsed.entries.length + ' tautan…')
      const result = await sendRequest({
        action: 'igSyncImport',
        mode: 'export',
        entries: parsed.entries,
        clientInvalid: parsed.invalid,
        skippedCollaborative: parsed.skippedCollaborative
      })
      await finishImport(result)
    } catch (error) {
      setStatus(error?.message || 'Gagal mengimpor berkas Saved.', true)
    } finally {
      setBusy(false)
    }
  })

  linksToggleBtn.addEventListener('click', () => {
    const open = linksPanel.hidden
    linksPanel.hidden = !open
    linksToggleBtn.setAttribute('aria-expanded', String(open))
    if (open) linksInput.focus()
  })

  linksInput.addEventListener('paste', event => {
    const clipboard = event.clipboardData
    if (!clipboard) return
    const plain = clipboard.getData('text/plain') || ''
    try {
      if (igSyncParseLinks(plain).entries.length > 0) return
    } catch {
      return
    }
    const html = clipboard.getData('text/html') || ''
    if (!html) return
    const extracted = igSyncParseHtmlLinks(html)
    if (!extracted.length) return
    event.preventDefault()
    const start = linksInput.selectionStart ?? linksInput.value.length
    const end = linksInput.selectionEnd ?? linksInput.value.length
    const before = linksInput.value.slice(0, start)
    const after = linksInput.value.slice(end)
    const prefix = before && !before.endsWith('\n') ? '\n' : ''
    const suffix = after && !after.startsWith('\n') ? '\n' : ''
    const insertion = prefix + extracted.join('\n') + suffix
    if (typeof linksInput.setRangeText === 'function') {
      linksInput.setRangeText(insertion, start, end, 'end')
    } else {
      linksInput.value = before + insertion + after
    }
    setStatus(extracted.length + ' tautan Instagram diambil dari tempelan. Klik Impor tautan untuk melanjutkan.')
  })

  importLinksBtn.addEventListener('click', async () => {
    if (busy) return
    setBusy(true)
    setStatus('Memeriksa tautan…')
    try {
      const parsed = igSyncParseLinks(linksInput.value)
      if (parsed.empty) {
        throw Error('Tempel minimal satu tautan post, Reel, atau carousel Instagram.')
      }
      if (!parsed.entries.length) {
        throw Error('Tidak ada tautan Instagram yang sah. ' + parsed.invalid + ' gagal divalidasi.')
      }
      setStatus('Mengimpor ' + parsed.entries.length + ' tautan…')
      const result = await sendRequest({
        action: 'igSyncImport',
        mode: 'links',
        entries: parsed.entries,
        clientInvalid: parsed.invalid
      })
      linksInput.value = ''
      await finishImport(result)
    } catch (error) {
      setStatus(error?.message || 'Gagal mengimpor tautan Instagram.', true)
    } finally {
      setBusy(false)
    }
  })

  slot.addEventListener('showimport', loadStatus)

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && Object.hasOwn(changes, IG_SYNC_STORAGE_KEY)) {
      renderLastRun(changes[IG_SYNC_STORAGE_KEY].newValue)
    }
  })

})()
