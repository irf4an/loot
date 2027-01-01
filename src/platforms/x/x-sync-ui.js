// X-02 · UI Koleksi → Pengaturan → Sumber data untuk Bookmark X/Twitter.
// Semua teks dirender melalui textContent. Tidak memakai elemen <details> agar
// tidak berbenturan dengan listener toggle global di library.js.
(function initXSyncUI() {
  const MAX_FILE_BYTES = 10 * 1024 * 1024
  const PREFS_KEY = 'loot:xSync'
  const RUN_KEY = 'loot:xSyncRun'
  const IDENTITY_PERM = { permissions: ['identity'] }

  const slot = document.getElementById('xSyncSlot')
  const dialog = document.getElementById('settingsDialog')
  if (!slot || !dialog || document.getElementById('xSyncSection')) return

  if (!document.getElementById('xSyncStyles')) {
    const style = document.createElement('style')
    style.id = 'xSyncStyles'
    style.textContent = [
      '#xSyncLinksInput{font-size:13px;margin:0}',
      '#xSyncSection .x-sync-head{display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:space-between}',
      '#xSyncSection .x-sync-badge{background:var(--tint);color:var(--green);font-weight:600;font-size:12px;border-radius:12px;padding:3px 9px}',
      '#xSyncSection .x-sync-badge.warn{color:var(--alert)}',
      '#xSyncSection .x-sync-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}',
      '#xSyncSection .x-sync-actions button{font-size:13px;padding:7px 11px}',
      '#xSyncSection .x-sync-status{margin:6px 0 10px;font-size:13px;color:var(--muted);overflow-wrap:anywhere}',
      '#xSyncSection .x-sync-status.error{color:var(--alert)}',
      '#xSyncSection .x-sync-note{font-size:12.5px;color:var(--muted);margin:6px 0 10px;line-height:1.45}',
      '#xSyncSection .x-sync-block{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:12px;margin-top:10px}',
      '#xSyncSection .x-sync-field{display:flex;flex-direction:column;gap:4px;margin-bottom:10px;font-size:13px;font-weight:600}',
      '#xSyncSection .x-sync-field input,#xSyncSection .x-sync-field select{width:100%;font:500 13px/1.4 system-ui;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink)}',
      '#xSyncSection .x-sync-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
      '#xSyncSection .x-sync-copy-row{display:flex;gap:6px;align-items:center}',
      '#xSyncSection .x-sync-copy-row input{min-width:0;flex:1;font-size:12px}',
      '#xSyncSection .x-sync-consent{display:flex;align-items:flex-start;gap:8px;font-size:12.5px;line-height:1.45;color:var(--ink);margin:10px 0 8px;cursor:pointer}',
      '#xSyncSection .x-sync-consent input{margin-top:2px;flex:none}',
      '#xSyncSection .x-sync-list{list-style:none;margin:8px 0;padding:0;max-height:190px;overflow:auto;border:1px solid var(--line);border-radius:8px;background:var(--surface)}',
      '#xSyncSection .x-sync-list li{display:flex;align-items:center;gap:8px;padding:7px 10px;border-top:1px solid var(--line);font-size:12.5px}',
      '#xSyncSection .x-sync-list li:first-child{border-top:0}',
      '#xSyncSection .x-sync-list label{display:flex;align-items:center;gap:8px;min-width:0;flex:1;cursor:pointer}',
      '#xSyncSection .x-sync-list bdi{min-width:0;overflow-wrap:anywhere;flex:1}',
      '#xSyncSection .x-sync-tag{font-size:11.5px;font-weight:600;color:var(--muted);white-space:nowrap}',
      '#xSyncSection .x-sync-tag.new{color:var(--green)}',
      '#xSyncSection a.x-sync-link{color:var(--accent);text-underline-offset:3px;font-size:12.5px}',
      '@media(max-width:460px){#xSyncSection .x-sync-grid{grid-template-columns:minmax(0,1fr)}}'
    ].join('\n')
    document.head.append(style)
  }

  function xEl(tag, props, ...children) {
    const node = document.createElement(tag)
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value == null || value === false) continue
        if (key === 'className') node.className = value
        else if (key === 'textContent') node.textContent = value
        else if (key === 'checked' || key === 'disabled' || key === 'hidden' || key === 'readOnly') node[key] = Boolean(value)
        else node.setAttribute(key, String(value))
      }
    }
    for (const child of children) {
      if (child == null || child === false) continue
      node.append(typeof child === 'string' ? document.createTextNode(child) : child)
    }
    return node
  }

  let currentState = null
  let selectedKeys = new Set()
  let lastRunId = null
  let configOpen = false
  let importingFile = false
  let cooldownTimer = null

  const stateBadge = xEl('span', { id: 'xSyncApiState', className: 'x-sync-badge', textContent: 'Memeriksa…' })
  const localStatus = xEl('p', { id: 'xSyncLocalStatus', className: 'x-sync-status', role: 'status' })
  const apiStatus = xEl('p', { id: 'xSyncApiStatus', className: 'x-sync-status', role: 'status' })
  const summaryEl = xEl('p', { id: 'xSyncSummary', className: 'x-sync-status', role: 'status' })

  const fileInput = xEl('input', {
    id: 'xSyncFileInput',
    type: 'file',
    accept: '.json,.jsonl,.txt,.csv,.js,application/json,text/plain,text/csv',
    hidden: true
  })
  const pickFileBtn = xEl('button', { id: 'xSyncPickFile', type: 'button', textContent: 'Pilih file bookmark' })

  const toggleConfigBtn = xEl('button', {
    id: 'xSyncToggleConfig',
    type: 'button',
    'aria-expanded': 'false',
    'aria-controls': 'xSyncConfigPanel',
    textContent: 'Konfigurasi API'
  })
  const clientIdInput = xEl('input', {
    id: 'xSyncClientId',
    type: 'text',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: 'Client ID klien publik (tanpa Client Secret)'
  })
  const pageSizeSelect = xEl('select', { id: 'xSyncPageSize', 'aria-label': 'Jumlah post per halaman' },
    xEl('option', { value: '10', textContent: '10 post/halaman' }),
    xEl('option', { value: '20', textContent: '20 post/halaman' }),
    xEl('option', { value: '50', textContent: '50 post/halaman' })
  )
  const maxPagesSelect = xEl('select', { id: 'xSyncMaxPages', 'aria-label': 'Batas halaman per cek' },
    xEl('option', { value: '1', textContent: 'Maks. 1 halaman' }),
    xEl('option', { value: '2', textContent: 'Maks. 2 halaman' }),
    xEl('option', { value: '3', textContent: 'Maks. 3 halaman' })
  )
  const redirectInput = xEl('input', { id: 'xSyncRedirectUrl', type: 'text', readOnly: true, 'aria-label': 'URL balik ekstensi' })
  const copyRedirectBtn = xEl('button', { id: 'xSyncCopyRedirect', type: 'button', textContent: 'Salin' })
  const costHint = xEl('p', { id: 'xSyncCostHint', className: 'x-sync-note' })
  const saveConfigBtn = xEl('button', { id: 'xSyncSaveConfig', type: 'button', className: 'primary', textContent: 'Simpan konfigurasi' })
  const revokeLink = xEl('a', {
    className: 'x-sync-link',
    href: 'https://help.x.com/en/managing-your-account/connect-or-revoke-access-to-third-party-apps',
    target: '_blank',
    rel: 'noopener noreferrer',
    textContent: 'Kelola / cabut akses aplikasi di X'
  })

  const configPanel = xEl('div', { id: 'xSyncConfigPanel', className: 'x-sync-block', hidden: true },
    xEl('label', { className: 'x-sync-field', for: 'xSyncClientId', textContent: 'Client ID publik OAuth 2.0 (PKCE)' }, clientIdInput),
    xEl('div', { className: 'x-sync-grid' },
      xEl('label', { className: 'x-sync-field', for: 'xSyncPageSize', textContent: 'Ukuran halaman' }, pageSizeSelect),
      xEl('label', { className: 'x-sync-field', for: 'xSyncMaxPages', textContent: 'Batas per pemeriksaan' }, maxPagesSelect)
    ),
    xEl('div', { className: 'x-sync-field' },
      xEl('span', { textContent: 'URL balik ekstensi (daftarkan persis sama di X Developer Console)' }),
      xEl('div', { className: 'x-sync-copy-row' }, redirectInput, copyRedirectBtn)
    ),
    costHint,
    xEl('div', { className: 'x-sync-actions' }, saveConfigBtn, revokeLink)
  )

  const consentCheck = xEl('input', { id: 'xSyncConsentCheck', type: 'checkbox' })
  const consentLabel = xEl('label', { className: 'x-sync-consent', for: 'xSyncConsentCheck' },
    consentCheck,
    xEl('span', {
      textContent: 'Saya setuju mengirim permintaan baca-saja ke API resmi X (scope: bookmark.read, tweet.read, users.read) sesuai batas halaman di atas dan memahami biaya API ditanggung pemilik aplikasi.'
    })
  )

  const checkBtn = xEl('button', { id: 'xSyncCheckBtn', type: 'button', textContent: 'Cek Bookmark X', disabled: true })
  const cancelBtn = xEl('button', { id: 'xSyncCancelBtn', type: 'button', textContent: 'Batalkan', hidden: true })
  const disconnectBtn = xEl('button', { id: 'xSyncDisconnectBtn', type: 'button', className: 'danger', textContent: 'Putuskan X', hidden: true })

  const reviewMeta = xEl('p', { id: 'xSyncReviewMeta', className: 'x-sync-note' })
  const reviewAll = xEl('input', { id: 'xSyncReviewAll', type: 'checkbox' })
  const candidateList = xEl('ul', { id: 'xSyncCandidateList', className: 'x-sync-list' })
  const commitBtn = xEl('button', { id: 'xSyncCommitBtn', type: 'button', className: 'primary', textContent: 'Impor pilihan' })
  const loadMoreBtn = xEl('button', { id: 'xSyncLoadMoreBtn', type: 'button', textContent: 'Muat halaman berikutnya', hidden: true })
  const discardBtn = xEl('button', { id: 'xSyncDiscardBtn', type: 'button', textContent: 'Tutup' })

  const reviewPanel = xEl('div', { id: 'xSyncReviewPanel', className: 'x-sync-block', hidden: true },
    reviewMeta,
    xEl('label', { className: 'x-sync-consent', for: 'xSyncReviewAll' },
      reviewAll,
      xEl('span', { textContent: 'Pilih semua kandidat baru' })
    ),
    candidateList,
    xEl('div', { className: 'x-sync-actions' }, commitBtn, loadMoreBtn, discardBtn)
  )

  const linksInput = xEl('textarea', {
    id: 'xSyncLinksInput', rows: 3, 'aria-label': 'Tautan postingan X', spellcheck: 'false',
    placeholder: 'https://x.com/nama/status/…'
  })
  const importLinksBtn = xEl('button', {
    id: 'xSyncImportLinks', type: 'button', className: 'primary', textContent: 'Impor tautan'
  })
  const apiToggle = xEl('button', {
    className: 'api-toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'xSyncApiPanel',
    textContent: 'Opsi lanjutan · API X'
  })
  const apiPanel = xEl('div', { id: 'xSyncApiPanel', hidden: true },
    xEl('div', { className: 'x-sync-head' },
      xEl('strong', { textContent: 'Cek daftar Markah utama' }),
      stateBadge
    ),
    xEl('div', { className: 'x-sync-actions' }, checkBtn, toggleConfigBtn, cancelBtn, disconnectBtn),
    consentLabel, apiStatus, configPanel, reviewPanel, summaryEl
  )
  slot.append(xEl('div', { id: 'xSyncSection' },
    linksInput,
    xEl('div', { className: 'x-sync-actions' }, importLinksBtn, pickFileBtn, fileInput),
    xEl('p', {
      className: 'x-sync-note',
      textContent: 'Sudah punya file markah? Pilih JSON, JSONL, CSV, TXT atau bookmarks.js (YTD) hingga 10 MiB untuk langsung mengimpor.'
    }),
    localStatus, apiToggle, apiPanel
  ))

  function setStatus(el, text, isError = false) {
    el.classList.toggle('error', Boolean(isError))
    el.textContent = text || ''
  }

  function formatSummary(res) {
    if (!res) return ''
    const parts = [
      res.added + ' baru',
      res.skipped + ' dilewati'
    ]
    if (res.failed) parts.push(res.failed + ' gagal')
    const detail = []
    if (res.skippedExisting) detail.push(res.skippedExisting + ' sudah ada')
    if (res.skippedRemoved) detail.push(res.skippedRemoved + ' di Sampah/dihapus')
    if (res.skippedDuplicate) detail.push(res.skippedDuplicate + ' duplikat file')
    if (res.skippedProtected) detail.push(res.skippedProtected + ' akun privat/tak terverifikasi')
    if (res.skippedFiltered) detail.push(res.skippedFiltered + ' bukan bookmark')
    if (res.skippedInvalid) detail.push(res.skippedInvalid + ' format tidak sah')
    const origin = res.mode === 'api' ? 'API X' : 'Impor lokal'
    return 'Terakhir (' + origin + '): ' + parts.join(' · ') + (detail.length ? ' (' + detail.join(', ') + ')' : '') + '.'
  }

  function updateCostHint() {
    const size = Number(pageSizeSelect.value) || 20
    const pages = Number(maxPagesSelect.value) || 1
    const maxPosts = size * pages
    costHint.textContent = 'Estimasi maks. ' + maxPosts + ' pembacaan Post (' + pages + '×' + size +
      ') ditambah 1× /2/users/me dan ekspansi penulis. Tarif publik X: Owned Reads USD 0,001/sumber daya (khusus pemilik app yang sama), tarif umum USD 0,005/Post & USD 0,010/User. Cek tarif aktual di X Developer Console.'
  }

  function clearCooldownTimer() {
    if (cooldownTimer) {
      clearTimeout(cooldownTimer)
      cooldownTimer = null
    }
  }

  function scheduleCooldownRefresh(retryAfterUntil) {
    clearCooldownTimer()
    const remaining = retryAfterUntil - Date.now()
    if (remaining <= 0) return
    cooldownTimer = setTimeout(() => {
      cooldownTimer = null
      renderState()
    }, Math.min(remaining + 250, 2147483647))
  }

  function identityUsable(state) {
    if (!state) return false
    if (state.identityApiReady) return true
    return !state.identityGranted && Boolean(chrome.permissions?.request)
  }

  function updateButtons() {
    if (!currentState) return
    const { prefs, run } = currentState
    const stage = run?.stage || 'idle'
    const busy = stage === 'auth' || stage === 'fetching'
    const cooldownActive = prefs.retryAfterUntil > Date.now()
    const configured = Boolean(prefs.clientId)

    checkBtn.disabled = !configured || !identityUsable(currentState) || !consentCheck.checked || busy || cooldownActive
    cancelBtn.hidden = !busy
    disconnectBtn.hidden = busy || (!prefs.hasAccount && !configured)
    loadMoreBtn.disabled = !consentCheck.checked || busy || cooldownActive

    const newSelected = [...selectedKeys].filter(key =>
      run?.candidates?.some(item => item.key === key && item.status === 'new')
    )
    commitBtn.disabled = !newSelected.length || busy
    commitBtn.textContent = newSelected.length ? 'Impor pilihan (' + newSelected.length + ')' : 'Impor pilihan'
  }

  function renderCandidates(run) {
    const candidates = Array.isArray(run?.candidates) ? run.candidates : []
    if (run?.runId !== lastRunId) {
      lastRunId = run?.runId || null
      selectedKeys = new Set(candidates.filter(item => item.status === 'new').map(item => item.key))
    } else {
      for (const key of [...selectedKeys]) {
        if (!candidates.some(item => item.key === key && item.status === 'new')) selectedKeys.delete(key)
      }
    }

    candidateList.replaceChildren()
    const newItems = candidates.filter(item => item.status === 'new')
    reviewAll.disabled = !newItems.length
    const selectedNewCount = newItems.filter(item => selectedKeys.has(item.key)).length
    reviewAll.checked = Boolean(newItems.length && selectedNewCount === newItems.length)
    reviewAll.indeterminate = Boolean(selectedNewCount && selectedNewCount < newItems.length)

    for (const item of candidates) {
      const isNew = item.status === 'new'
      const box = xEl('input', {
        type: 'checkbox',
        checked: isNew && selectedKeys.has(item.key),
        disabled: !isNew,
        'aria-label': 'Pilih ' + item.url
      })
      box.onchange = () => {
        if (box.checked) selectedKeys.add(item.key)
        else selectedKeys.delete(item.key)
        const nowCount = newItems.filter(c => selectedKeys.has(c.key)).length
        reviewAll.checked = Boolean(newItems.length && nowCount === newItems.length)
        reviewAll.indeterminate = Boolean(nowCount && nowCount < newItems.length)
        updateButtons()
      }
      const tagLabel = item.status === 'new'
        ? 'Baru'
        : item.status === 'existing'
          ? 'Sudah ada'
          : 'Di Sampah/dihapus'
      const urlNode = xEl('bdi', { dir: 'ltr', textContent: item.url })
      const li = xEl('li', null,
        xEl('label', null, box, urlNode),
        xEl('span', { className: 'x-sync-tag' + (isNew ? ' new' : ''), textContent: tagLabel })
      )
      candidateList.append(li)
    }

    const metaParts = [
      (run.pagesLoaded || 1) + ' halaman dibaca',
      newItems.length + ' baru',
      (run.existingCount || 0) + ' sudah ada',
      (run.removedCount || 0) + ' dihapus/Sampah'
    ]
    if (run.skippedProtected) metaParts.push(run.skippedProtected + ' privat/tak terverifikasi dilewati')
    if (run.partial) metaParts.push('parsial')
    reviewMeta.textContent = metaParts.join(' · ')
    loadMoreBtn.hidden = !run.hasNextPage
  }

  function renderState() {
    if (!currentState) return
    const { prefs, run, redirectUrl } = currentState
    const stage = run?.stage || 'idle'
    const cooldownActive = prefs.retryAfterUntil > Date.now()
    const canUseIdentity = identityUsable(currentState)

    if (!configOpen) {
      clientIdInput.value = prefs.clientId || ''
      pageSizeSelect.value = String(prefs.pageSize || 20)
      maxPagesSelect.value = String(prefs.maxPages || 1)
    }
    redirectInput.value = redirectUrl || 'Tidak tersedia di browser ini'
    updateCostHint()

    let badgeText = 'Akses belum tersedia'
    let badgeWarn = true
    if (stage === 'auth') {
      badgeText = 'Menunggu otorisasi…'
      badgeWarn = false
    } else if (stage === 'fetching') {
      badgeText = 'Mengambil daftar…'
      badgeWarn = false
    } else if (stage === 'review') {
      badgeText = 'Siap dipilih'
      badgeWarn = false
    } else if (cooldownActive) {
      badgeText = 'Batas laju aktif'
      badgeWarn = true
    } else if (prefs.clientId && canUseIdentity) {
      badgeText = 'Siap dicek manual'
      badgeWarn = false
    }
    stateBadge.textContent = badgeText
    stateBadge.classList.toggle('warn', badgeWarn)

    if (cooldownActive) scheduleCooldownRefresh(prefs.retryAfterUntil)
    else clearCooldownTimer()

    if (run?.error) {
      setStatus(apiStatus, run.error, true)
    } else if (run?.message && stage !== 'idle') {
      setStatus(apiStatus, run.message, false)
    } else if (cooldownActive) {
      const retryText = new Intl.DateTimeFormat('id-ID', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
      }).format(new Date(prefs.retryAfterUntil))
      setStatus(apiStatus, 'Batas laju X API aktif. Coba lagi setelah ' + retryText + '.', true)
    } else if (!canUseIdentity) {
      setStatus(apiStatus, 'Browser tidak menyediakan chrome.identity. Gunakan impor file lokal di atas.', false)
    } else if (!prefs.clientId) {
      setStatus(apiStatus, 'Akses API belum dikonfigurasi. Isi Client ID publik di Konfigurasi API atau pakai impor file lokal.', false)
    } else {
      setStatus(apiStatus, prefs.hasAccount
        ? 'Akun terikat pada profil ini. Otorisasi ulang dilakukan tiap cek manual.'
        : 'Siap mengecek daftar utama Bookmark X atas permintaan.', false)
    }

    reviewPanel.hidden = stage !== 'review'
    if (stage === 'review') renderCandidates(run)
    else if (stage !== 'fetching') lastRunId = null

    setStatus(summaryEl, formatSummary(prefs.lastResult), Boolean(prefs.lastResult?.failed))
    updateButtons()
  }

  async function loadState() {
    try {
      currentState = await request({ action: 'xSyncGetState' })
      renderState()
    } catch (error) {
      stateBadge.textContent = 'Akses belum tersedia'
      stateBadge.classList.add('warn')
      setStatus(apiStatus, error?.message || 'Status Bookmark X belum terbaca.', true)
    }
  }

  toggleConfigBtn.onclick = () => {
    configOpen = !configOpen
    configPanel.hidden = !configOpen
    toggleConfigBtn.setAttribute('aria-expanded', String(configOpen))
    if (configOpen && currentState) {
      clientIdInput.value = currentState.prefs.clientId || ''
      pageSizeSelect.value = String(currentState.prefs.pageSize || 20)
      maxPagesSelect.value = String(currentState.prefs.maxPages || 1)
      updateCostHint()
    }
  }

  pageSizeSelect.onchange = updateCostHint
  maxPagesSelect.onchange = updateCostHint
  consentCheck.onchange = updateButtons

  copyRedirectBtn.onclick = async () => {
    if (!redirectInput.value) return
    try {
      await navigator.clipboard.writeText(redirectInput.value)
      setStatus(apiStatus, 'URL balik disalin.')
    } catch {
      setStatus(apiStatus, 'Gagal menyalin. Pilih URL balik lalu salin manual.', true)
    }
  }

  saveConfigBtn.onclick = async () => {
    saveConfigBtn.disabled = true
    try {
      const result = await request({
        action: 'xSyncSaveConfig',
        clientId: clientIdInput.value.trim(),
        pageSize: Number(pageSizeSelect.value),
        maxPages: Number(maxPagesSelect.value)
      })
      if (currentState) currentState.prefs = result.prefs
      configOpen = false
      configPanel.hidden = true
      toggleConfigBtn.setAttribute('aria-expanded', 'false')
      setStatus(apiStatus, result.prefs.clientId
        ? 'Konfigurasi API disimpan. Tidak ada permintaan yang dikirim.'
        : 'Client ID dikosongkan. Gunakan impor file lokal atau isi ulang nanti.')
      renderState()
    } catch (error) {
      setStatus(apiStatus, error.message, true)
    } finally {
      saveConfigBtn.disabled = false
    }
  }

  pickFileBtn.onclick = () => {
    if (!importingFile) fileInput.click()
  }

  fileInput.onchange = async () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (file) await importLocal(file)
  }

  importLinksBtn.onclick = () => importLocal(null)

  async function importLocal(file) {
    if (importingFile) return
    const links = file ? '' : linksInput.value.trim()
    if (!file && !/^https:\/\//i.test(links)) {
      setStatus(localStatus, 'Tempel tautan postingan X, satu per baris.', true)
      linksInput.focus()
      return
    }
    if (file && /\.zip$/i.test(file.name)) {
      setStatus(localStatus, 'Ekstrak ZIP terlebih dahulu lalu pilih file markah.', true)
      return
    }
    if (file?.size === 0) {
      setStatus(localStatus, 'File kosong. Pilih file yang berisi bookmark X.', true)
      return
    }
    if (file?.size > MAX_FILE_BYTES || links.length > MAX_FILE_BYTES) {
      setStatus(localStatus, 'Ukuran data melebihi batas 10 MiB.', true)
      return
    }

    importingFile = true
    pickFileBtn.disabled = importLinksBtn.disabled = linksInput.disabled = true
    setStatus(localStatus, 'Membaca markah…')
    try {
      const text = file ? await file.text() : links
      const result = await request({ action: 'xSyncImportFile', fileName: file?.name || 'markah.txt', text })
      if (!file && !result.failed && !result.skippedInvalid) linksInput.value = ''
      const msg = result.added + ' baru · ' + result.skipped + ' dilewati' + (result.failed ? ' · ' + result.failed + ' gagal' : '') + '.'
      setStatus(localStatus, msg, Boolean(result.failed))
      setStatus(summaryEl, formatSummary(result), Boolean(result.failed))
      if (result.added && typeof refresh === 'function') await refresh()
      await loadState()
    } catch (error) {
      setStatus(localStatus, error.message, true)
    } finally {
      importingFile = false
      pickFileBtn.disabled = importLinksBtn.disabled = linksInput.disabled = false
    }
  }

  // Permintaan izin opsional identity dipanggil langsung di handler klik agar user gesture terjaga.
  checkBtn.onclick = async () => {
    if (checkBtn.disabled) return
    if (!consentCheck.checked) {
      setStatus(apiStatus, 'Centang persetujuan terlebih dahulu.', true)
      return
    }
    checkBtn.disabled = true
    setStatus(apiStatus, 'Memeriksa izin otorisasi…')
    try {
      if (!chrome.identity?.launchWebAuthFlow && !chrome.permissions?.request) {
        throw Error('API otorisasi browser (identity) belum tersedia. Gunakan impor file lokal.')
      }
      const already = await chrome.permissions?.contains(IDENTITY_PERM).catch(() => false)
      if (!already) {
        const granted = await chrome.permissions?.request(IDENTITY_PERM).catch(() => false)
        if (!granted) {
          throw Error('Izin browser identity ditolak. Kamu tetap bisa mengimpor file bookmark secara lokal.')
        }
      }
      await request({ action: 'xSyncStartCheck', consent: true })
      await loadState()
    } catch (error) {
      setStatus(apiStatus, error.message, true)
      await loadState()
    }
  }

  cancelBtn.onclick = async () => {
    cancelBtn.disabled = true
    try {
      await request({ action: 'xSyncCancel' })
      consentCheck.checked = false
      await loadState()
    } catch (error) {
      setStatus(apiStatus, error.message, true)
    } finally {
      cancelBtn.disabled = false
    }
  }

  disconnectBtn.onclick = async () => {
    const ok = typeof confirmAction === 'function'
      ? await confirmAction(
          'Putuskan koneksi X?',
          'Token sementara dan pengikat akun X di profil ini akan dihapus. Kartu yang sudah disimpan tetap ada di Koleksi.',
          'Putuskan',
          true
        )
      : true
    if (!ok) return
    disconnectBtn.disabled = true
    try {
      await request({ action: 'xSyncDisconnect' })
      await chrome.permissions?.remove(IDENTITY_PERM).catch(() => {})
      consentCheck.checked = false
      selectedKeys.clear()
      await loadState()
    } catch (error) {
      setStatus(apiStatus, error.message, true)
    } finally {
      disconnectBtn.disabled = false
    }
  }

  reviewAll.onchange = () => {
    const newItems = (currentState?.run?.candidates || []).filter(item => item.status === 'new')
    if (reviewAll.checked) selectedKeys = new Set(newItems.map(item => item.key))
    else selectedKeys.clear()
    for (const box of candidateList.querySelectorAll('input[type="checkbox"]:not(:disabled)')) {
      box.checked = reviewAll.checked
    }
    updateButtons()
  }

  commitBtn.onclick = async () => {
    const runId = currentState?.run?.runId
    const keys = [...selectedKeys]
    if (!runId || !keys.length) return
    commitBtn.disabled = true
    try {
      const result = await request({ action: 'xSyncCommitSelection', runId, keys })
      consentCheck.checked = false
      selectedKeys.clear()
      setStatus(summaryEl, formatSummary(result), Boolean(result.failed))
      if (result.added && typeof refresh === 'function') await refresh()
      await loadState()
    } catch (error) {
      setStatus(apiStatus, error.message, true)
      await loadState()
    }
  }

  loadMoreBtn.onclick = async () => {
    const runId = currentState?.run?.runId
    if (!runId || !consentCheck.checked) {
      setStatus(apiStatus, 'Centang persetujuan permintaan halaman berikutnya terlebih dahulu.', true)
      return
    }
    loadMoreBtn.disabled = true
    try {
      await request({ action: 'xSyncLoadMore', runId, consent: true })
      await loadState()
    } catch (error) {
      setStatus(apiStatus, error.message, true)
      await loadState()
    }
  }

  discardBtn.onclick = async () => {
    discardBtn.disabled = true
    try {
      await request({ action: 'xSyncCancel', reason: 'Daftar kandidat ditutup tanpa impor.' })
      consentCheck.checked = false
      selectedKeys.clear()
      await loadState()
    } catch (error) {
      setStatus(apiStatus, error.message, true)
    } finally {
      discardBtn.disabled = false
    }
  }

  slot.addEventListener('showimport', () => {
    consentCheck.checked = false
    loadState()
  })

  function refreshIfVisible() {
    if (dialog.open && !slot.hidden) loadState()
  }
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if ((area === 'local' && Object.hasOwn(changes, PREFS_KEY)) ||
        (area === 'session' && Object.hasOwn(changes, RUN_KEY))) {
      refreshIfVisible()
    }
  })
  chrome.permissions?.onAdded?.addListener(refreshIfVisible)
  chrome.permissions?.onRemoved?.addListener(refreshIfVisible)
})()
