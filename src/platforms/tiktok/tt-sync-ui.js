// Self-contained UI for one-way TikTok Favorites import inside
// Koleksi -> Pengaturan -> Sumber data. Uses textContent only.
(() => {
  if (typeof document === 'undefined') return
  const dialog = document.getElementById('settingsDialog')
  const slot = document.getElementById('ttSyncSlot')
  if (!dialog || !slot) return

  const statusKey = 'loot:ttSyncStatus'
  const dateFormat = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  })

  if (!document.getElementById('ttSyncStyles')) {
    const style = document.createElement('style')
    style.id = 'ttSyncStyles'
    style.textContent = [
      '#ttSyncSection .tt-sync-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:8px }',
      '#ttSyncSection button { font-size:13px; padding:8px 12px }',
      '#ttSyncPreview { margin-top:10px; padding:12px; border-radius:10px; border:1px solid var(--line); background:var(--paper) }',
      '#ttSyncPreview p { margin:0 0 8px; font-size:13px; color:var(--ink) }',
      '#ttSyncPreview #ttSyncPreviewHint { color:var(--muted) }',
      '#ttSyncLinksPanel { margin-top:10px; padding:12px; border:1px solid var(--line); border-radius:10px; background:var(--paper) }',
      '#ttSyncLinksPanel textarea { background:var(--surface); margin-top:6px; margin-bottom:8px; font-size:13px }',
      '#ttSyncStatus:empty { display:none }',
      '#ttSyncStatus.error { color:var(--alert) }'
    ].join('\n')
    document.head?.append(style)
  }

  function make(tag, text, id, className) {
    const el = document.createElement(tag)
    if (text) el.textContent = text
    if (id) el.id = id
    if (className) el.className = className
    return el
  }

  const section = make('div', '', 'ttSyncSection')
  const chooseBtn = make('button', 'Pilih file JSON', 'ttSyncChooseJson', 'primary')
  chooseBtn.type = 'button'
  chooseBtn.setAttribute('aria-describedby', 'ttSyncStatus')

  const fileInput = make('input', '', 'ttSyncFileInput')
  fileInput.type = 'file'
  fileInput.accept = '.json,application/json'
  fileInput.hidden = true

  const preview = make('div', '', 'ttSyncPreview')
  preview.hidden = true
  const previewText = make('p', '', 'ttSyncPreviewText')
  const previewHint = make(
    'p',
    'Pastikan berkas berasal dari akun TikTok yang sama untuk profil ini. Kartu di Sampah atau yang pernah dihapus akan dilewati.',
    'ttSyncPreviewHint'
  )
  const previewActions = make('div', '', '', 'tt-sync-actions')
  const confirmBtn = make('button', 'Impor ke Koleksi', 'ttSyncConfirmJson', 'primary')
  confirmBtn.type = 'button'
  const cancelBtn = make('button', 'Batal', 'ttSyncCancelJson')
  cancelBtn.type = 'button'
  previewActions.append(confirmBtn, cancelBtn)
  preview.append(previewText, previewHint, previewActions)

  const mainActions = make('div', '', '', 'tt-sync-actions')
  const linksToggleBtn = make('button', 'Tempel tautan', 'ttSyncLinksToggle')
  linksToggleBtn.type = 'button'
  linksToggleBtn.setAttribute('aria-expanded', 'false')
  linksToggleBtn.setAttribute('aria-controls', 'ttSyncLinksPanel')
  mainActions.append(chooseBtn, linksToggleBtn, fileInput)

  const linksPanel = make('div', '', 'ttSyncLinksPanel')
  linksPanel.hidden = true
  const linksHelp = make(
    'p',
    'Tempel satu tautan per baris dari Favorites desktop atau tautan yang dibagikan dari HP. Tautan pendek tidak diikuti otomatis.'
  )
  const linksInput = make('textarea', '', 'ttSyncLinksInput')
  linksInput.rows = 3
  linksInput.setAttribute('aria-label', 'Daftar tautan TikTok pilihan')
  linksInput.placeholder = 'https://www.tiktok.com/@kreator/video/…\nhttps://www.tiktokv.com/share/video/…/'
  const linksActions = make('div', '', '', 'tt-sync-actions')
  const importLinksBtn = make('button', 'Impor tautan', 'ttSyncImportLinks')
  importLinksBtn.type = 'button'
  importLinksBtn.setAttribute('aria-describedby', 'ttSyncStatus')
  const clearLinksBtn = make('button', 'Kosongkan', 'ttSyncClearLinks')
  clearLinksBtn.type = 'button'
  linksActions.append(importLinksBtn, clearLinksBtn)
  linksPanel.append(linksHelp, linksInput, linksActions)

  const statusEl = make('p', '', 'ttSyncStatus')
  statusEl.setAttribute('role', 'status')

  section.append(mainActions, preview, linksPanel, statusEl)
  slot.append(section)

  linksToggleBtn.onclick = () => {
    const open = linksPanel.hidden
    linksPanel.hidden = !open
    linksToggleBtn.setAttribute('aria-expanded', String(open))
    if (open) linksInput.focus()
  }

  let pendingJson = null
  let busy = false

  function setBusy(nextBusy) {
    busy = nextBusy
    chooseBtn.disabled = nextBusy
    linksToggleBtn.disabled = nextBusy
    confirmBtn.disabled = nextBusy
    cancelBtn.disabled = nextBusy
    importLinksBtn.disabled = nextBusy
    clearLinksBtn.disabled = nextBusy
  }

  function clearPreview() {
    pendingJson = null
    preview.hidden = true
    previewText.textContent = ''
  }

  function setStatus(text, isError = false) {
    statusEl.classList.toggle('error', isError)
    statusEl.textContent = text
  }

  function formatStatus(status) {
    if (!status) return ''
    if (status.error) return status.error
    const time = status.checkedAt ? dateFormat.format(status.checkedAt) : ''
    const modeLabel = status.mode === 'links' ? 'Tautan' : 'JSON'
    const prefix = [time, modeLabel].filter(Boolean).join(' · ')
    if (status.empty) {
      return (prefix ? prefix + ' · ' : '') + 'Bagian Favorite Videos kosong · 0 baru · 0 dilewati.'
    }
    const details = []
    if (status.skippedExisting) details.push(status.skippedExisting + ' sudah ada')
    if (status.skippedDeleted) details.push(status.skippedDeleted + ' dihapus/Sampah')
    if (status.skippedShort) details.push(status.skippedShort + ' tautan pendek')
    const otherInvalid = (status.skippedInvalid || 0) - (status.skippedShort || 0)
    if (otherInvalid > 0) details.push(otherInvalid + ' tidak valid')
    if (status.skippedDuplicate) details.push(status.skippedDuplicate + ' duplikat')
    const parts = [
      (status.added || 0) + ' baru',
      (status.skipped || 0) + ' dilewati' + (details.length ? ' (' + details.join(', ') + ')' : '')
    ]
    if (status.undated) parts.push(status.undated + ' tanpa waktu')
    const body = parts.join(' · ') + '.'
    return prefix ? prefix + ' · ' + body : body
  }

  function renderStatus(status) {
    if (!status) {
      setStatus('')
      return
    }
    const failedAll = !status.empty && (status.added || 0) === 0 &&
      (status.skippedExisting || 0) === 0 && (status.skippedDeleted || 0) === 0 &&
      (status.skippedInvalid || 0) > 0
    setStatus(formatStatus(status), Boolean(status.error || failedAll))
  }

  async function sendMessage(message) {
    const result = await chrome.runtime.sendMessage(message)
    if (result?.error) throw Error(result.error)
    return result
  }

  async function loadStatus() {
    try {
      const result = await sendMessage({ action: 'ttSyncStatus' })
      if (!busy) renderStatus(result?.status || null)
    } catch {
      if (!busy) {
        const saved = await chrome.storage?.local?.get(statusKey).catch(() => null)
        renderStatus(saved?.[statusKey] || null)
      }
    }
  }

  function formatPreviewText(parsed) {
    const kinds = []
    if (parsed.videoCount) kinds.push(parsed.videoCount + ' video')
    if (parsed.photoCount) kinds.push(parsed.photoCount + ' foto')
    const lines = [
      'Ditemukan ' + parsed.validCount + ' tautan unik' + (kinds.length ? ' (' + kinds.join(' · ') + ')' : '') + '.'
    ]
    const extras = []
    if (parsed.duplicateInFile) extras.push(parsed.duplicateInFile + ' duplikat di berkas')
    if (parsed.shortLinkCount) extras.push(parsed.shortLinkCount + ' tautan pendek tidak diikuti')
    const otherInvalid = parsed.invalidCount - parsed.shortLinkCount
    if (otherInvalid > 0) extras.push(otherInvalid + ' baris tidak valid')
    if (parsed.undatedCount) extras.push(parsed.undatedCount + ' tanpa waktu')
    if (extras.length) lines.push('Catatan: ' + extras.join(', ') + '.')
    return lines.join(' ')
  }

  chooseBtn.onclick = () => {
    if (busy) return
    fileInput.click()
  }

  fileInput.onchange = async () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (!file || busy) return
    clearPreview()
    setStatus('')
    if (file.size === 0) {
      setStatus('Berkas JSON kosong. Pilih berkas ekspor JSON dari TikTok.', true)
      return
    }
    if (file.size > TT_SYNC_LIMITS.maxFileBytes) {
      setStatus('Ukuran berkas melebihi batas 32 MiB.', true)
      return
    }
    setBusy(true)
    setStatus('Membaca berkas JSON…')
    try {
      const parsed = ttSyncParseExportJson(JSON.parse(await file.text()))
      if (parsed.candidates.length === 0) {
        const stats = {
          totalRows: parsed.totalRows,
          invalidCount: parsed.invalidCount,
          shortLinkCount: parsed.shortLinkCount,
          duplicateInFile: parsed.duplicateInFile
        }
        const status = await sendMessage({ action: 'ttSyncImport', mode: 'json', candidates: [], stats })
        renderStatus(status)
        return
      }
      pendingJson = {
        candidates: parsed.candidates,
        stats: {
          totalRows: parsed.totalRows,
          invalidCount: parsed.invalidCount,
          shortLinkCount: parsed.shortLinkCount,
          duplicateInFile: parsed.duplicateInFile
        }
      }
      previewText.textContent = formatPreviewText(parsed)
      preview.hidden = false
      setStatus('')
      confirmBtn.focus()
    } catch (error) {
      setStatus(
        error instanceof SyntaxError
          ? 'Berkas JSON rusak atau terpotong. Pilih berkas ekspor lain.'
          : error.message,
        true
      )
    } finally {
      setBusy(false)
    }
  }

  confirmBtn.onclick = async () => {
    if (!pendingJson || busy) return
    const payload = pendingJson
    clearPreview()
    setBusy(true)
    setStatus('Mengimpor TikTok Favorites…')
    try {
      const status = await sendMessage({
        action: 'ttSyncImport',
        mode: 'json',
        candidates: payload.candidates,
        stats: payload.stats
      })
      renderStatus(status)
    } catch (error) {
      setStatus(error.message || 'Gagal mengimpor berkas TikTok.', true)
    } finally {
      setBusy(false)
      chooseBtn.focus()
    }
  }

  cancelBtn.onclick = () => {
    clearPreview()
    setStatus('Impor dibatalkan. Koleksi tidak berubah.')
    chooseBtn.focus()
  }

  importLinksBtn.onclick = async () => {
    if (busy) return
    clearPreview()
    let parsed
    try {
      parsed = ttSyncParseLinkText(linksInput.value)
    } catch (error) {
      setStatus(error.message, true)
      return
    }
    if (parsed.totalRows === 0) {
      setStatus('Tempel minimal satu tautan TikTok terlebih dahulu.', true)
      return
    }
    if (parsed.candidates.length === 0) {
      setStatus(
        parsed.shortLinkCount > 0
          ? 'Tautan pendek (vm/vt/t) tidak diikuti otomatis. Buka postingan di browser lalu salin URL lengkapnya.'
          : 'Tidak ada tautan TikTok valid dengan ID postingan yang dikenali.',
        true
      )
      return
    }
    setBusy(true)
    setStatus('Mengimpor tautan TikTok…')
    try {
      const status = await sendMessage({
        action: 'ttSyncImport',
        mode: 'links',
        candidates: parsed.candidates,
        stats: {
          totalRows: parsed.totalRows,
          invalidCount: parsed.invalidCount,
          shortLinkCount: parsed.shortLinkCount,
          duplicateInFile: parsed.duplicateInFile
        }
      })
      renderStatus(status)
      if ((status.added || 0) > 0 || (status.skippedExisting || 0) > 0 || (status.skippedDeleted || 0) > 0) {
        linksInput.value = ''
      }
    } catch (error) {
      setStatus(error.message || 'Gagal mengimpor tautan TikTok.', true)
    } finally {
      setBusy(false)
    }
  }

  clearLinksBtn.onclick = () => {
    linksInput.value = ''
    linksInput.focus()
  }

  dialog.addEventListener('close', () => {
    if (!busy) clearPreview()
  })
  slot.addEventListener('showimport', loadStatus)
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && Object.hasOwn(changes, statusKey) && !busy) {
      renderStatus(changes[statusKey].newValue || null)
    }
  })
})()
