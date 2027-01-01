// YT-02. Compact Indonesian UI inside Koleksi -> Pengaturan -> Sumber data.
// Wrapped in an IIFE so no helper leaks onto window when scripts share scope.
(() => {
  'use strict'

  const settingsDialog = document.getElementById('settingsDialog')
  const slot = document.getElementById('ytSyncSlot')
  if (!settingsDialog || !slot) return

  const MAX_FILES = 10
  const PRIVACY_LABELS = {
    public: 'Publik',
    unlisted: 'Tidak publik',
    private: 'Privat'
  }

  function makeEl(tag, text, className, attrs) {
    const el = document.createElement(tag)
    if (text != null) el.textContent = text
    if (className) el.className = className
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    }
    return el
  }

  function injectStyles() {
    if (document.getElementById('ytSyncStyles')) return
    const style = document.createElement('style')
    style.id = 'ytSyncStyles'
    style.textContent = [
      '#ytSyncSection .yt-sync-subhead { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 12px; }',
      '#ytSyncSection .yt-sync-badge { background: var(--tint); color: var(--green); font-weight: 600; font-size: 12px; border-radius: 12px; padding: 3px 9px; }',
      '#ytSyncSection .yt-sync-badge.yt-sync-muted { background: var(--paper); color: var(--muted); border: 1px solid var(--line); }',
      '#ytSyncSection .yt-sync-badge.error { color: var(--alert); }',
      '#ytSyncSection .yt-sync-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 8px; }',
      '#ytSyncSection button { font-size: 13px; padding: 8px 12px; }',
      '#ytSyncSection label.yt-sync-field { display: grid; gap: 4px; margin-top: 8px; font-size: 13px; color: var(--muted); }',
      '#ytSyncSection select { width: 100%; font-size: 13px; }',
      '#ytSyncSection p.yt-sync-status:empty { display: none; }',
      '#ytSyncSection p.yt-sync-status.error { color: var(--alert); }',
      '#ytSyncSection .yt-sync-note { background: var(--paper); border: 1px solid var(--line); border-radius: 9px; padding: 9px 11px; color: var(--muted); font-size: 13px; margin: 8px 0; }',
      '#ytSyncSection .yt-sync-revoke { display: inline-block; margin-top: 6px; font-size: 13px; color: var(--accent); text-underline-offset: 3px; }',
      '#ytSyncSection .yt-sync-meta { font-size: 13px; color: var(--ink); font-weight: 600; margin: 6px 0; }'
    ].join('\n')
    document.head.append(style)
  }

  function buildSection() {
    const existing = document.getElementById('ytSyncSection')
    if (existing) existing.remove()

    const section = makeEl('div', null, null, { id: 'ytSyncSection' })

    const csvInput = makeEl('input', null, null, {
      id: 'ytSyncCsvFile',
      type: 'file',
      accept: '.csv,text/csv',
      multiple: '',
      hidden: ''
    })
    const csvActions = makeEl('div', null, 'yt-sync-actions')
    const csvButton = makeEl('button', 'Impor file CSV', 'primary', {
      id: 'ytSyncCsvButton',
      type: 'button',
      'aria-describedby': 'ytSyncCsvStatus'
    })
    csvActions.append(csvButton)
    section.append(csvInput, csvActions)
    const csvStatus = makeEl('p', '', 'yt-sync-status', { id: 'ytSyncCsvStatus', role: 'status' })
    section.append(csvStatus)

    // Sub-block B: Optional official read-only API check for regular playlists
    const apiToggle = makeEl('button', 'Opsi lanjutan · API YouTube', 'api-toggle', {
      type: 'button', 'aria-controls': 'ytSyncApiPanel', 'aria-expanded': 'false'
    })
    const api = makeEl('div', null, null, { id: 'ytSyncApiPanel', hidden: '' })
    section.append(apiToggle, api)
    const apiHead = makeEl('div', null, 'yt-sync-subhead')
    apiHead.append(makeEl('strong', 'Cek manual playlist biasa (API baca-saja)'))
    const apiState = makeEl('span', 'Memeriksa…', 'yt-sync-badge yt-sync-muted', { id: 'ytSyncApiState' })
    apiHead.append(apiState)
    api.append(apiHead)

    api.append(makeEl(
      'p',
      'Khusus playlist biasa milik kanalmu lewat YouTube Data API resmi baca-saja (hanya video publik yang terverifikasi). Berjalan hanya saat kamu menekan tombol di bawah. Tanpa alarm, tab otomatis, atau akses Watch Later.'
    ))

    const oauthNote = makeEl(
      'p',
      'Klien OAuth (oauth2.client_id + scope youtube.readonly) belum dikonfigurasi pada build ini. Jalur impor CSV Takeout di atas tetap bisa dipakai. Lihat panduan konfigurasi di docs/yt-sync.md.',
      'yt-sync-note',
      { id: 'ytSyncOAuthNote', hidden: '' }
    )
    api.append(oauthNote)

    const connectWrap = makeEl('div', null, null, { id: 'ytSyncConnectWrap', hidden: '' })
    connectWrap.append(makeEl(
      'p',
      'Izin baca YouTube (youtube.readonly) mencakup akses baca akun YouTube lebih luas daripada satu playlist pilihan. Loot hanya membaca playlist yang kamu pilih dan tidak menyimpan token di penyimpanan atau cadangan.',
      'yt-sync-note',
      { id: 'ytSyncScopeDisclosure' }
    ))
    const connectActions = makeEl('div', null, 'yt-sync-actions')
    const connectBtn = makeEl('button', 'Hubungkan YouTube', null, {
      id: 'ytSyncConnectBtn',
      type: 'button',
      'aria-describedby': 'ytSyncApiStatus'
    })
    connectActions.append(connectBtn)
    connectWrap.append(connectActions)
    api.append(connectWrap)

    const connectedWrap = makeEl('div', null, null, { id: 'ytSyncConnectedWrap', hidden: '' })
    const channelInfo = makeEl('div', '', 'yt-sync-meta', { id: 'ytSyncChannelInfo' })
    const playlistLabel = makeEl('label', 'Playlist biasa', 'yt-sync-field', { for: 'ytSyncPlaylistSelect' })
    const playlistSelect = makeEl('select', null, null, { id: 'ytSyncPlaylistSelect' })
    playlistLabel.append(playlistSelect)
    const playlistMeta = makeEl('p', '', 'yt-sync-status', { id: 'ytSyncPlaylistMeta' })

    const apiActions = makeEl('div', null, 'yt-sync-actions')
    const checkBtn = makeEl('button', 'Tetapkan awal', 'primary', {
      id: 'ytSyncCheckBtn',
      type: 'button',
      'aria-describedby': 'ytSyncApiStatus'
    })
    const importAllBtn = makeEl('button', 'Impor isi playlist', null, {
      id: 'ytSyncImportAllBtn',
      type: 'button',
      'aria-describedby': 'ytSyncApiStatus'
    })
    const disconnectBtn = makeEl('button', 'Putuskan YouTube', 'danger', {
      id: 'ytSyncDisconnectBtn',
      type: 'button'
    })
    apiActions.append(checkBtn, importAllBtn, disconnectBtn)
    connectedWrap.append(channelInfo, playlistLabel, playlistMeta, apiActions)
    api.append(connectedWrap)

    const apiStatus = makeEl('p', '', 'yt-sync-status', { id: 'ytSyncApiStatus', role: 'status' })
    const revokeLink = makeEl('a', 'Kelola atau cabut akses di pengaturan akun Google', 'yt-sync-revoke', {
      id: 'ytSyncRevokeLink',
      href: YT_SYNC_PERMISSIONS_URL,
      target: '_blank',
      rel: 'noopener noreferrer',
      hidden: ''
    })
    api.append(apiStatus, revokeLink)

    slot.append(section)
    return {
      section,
      csvInput,
      csvButton,
      csvStatus,
      apiState,
      oauthNote,
      connectWrap,
      connectBtn,
      connectedWrap,
      channelInfo,
      playlistSelect,
      playlistMeta,
      checkBtn,
      importAllBtn,
      disconnectBtn,
      apiStatus,
      revokeLink
    }
  }

  injectStyles()
  const ui = buildSection()
  let busyCsv = false
  let busyApi = false
  let currentStatus = null

  async function sendYt(message) {
    const result = await chrome.runtime.sendMessage(message)
    if (result?.error) throw Error(result.error)
    return result
  }

  function formatTime(ms) {
    if (!Number.isSafeInteger(ms)) return ''
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(ms))
    } catch {
      return ''
    }
  }

  function setStatusText(el, text, isError = false) {
    el.textContent = text || ''
    el.classList.toggle('error', Boolean(isError))
  }

  function formatCsvSummary(summary) {
    if (!summary) return ''
    const kindLabel = summary.listKind === 'watchLater' ? 'Watch Later' : 'Playlist'
    const timeLabel = formatTime(summary.checkedAt)
    const prefix = [timeLabel, kindLabel].filter(Boolean).join(' · ')
    if (summary.empty) {
      return (prefix ? prefix + ' · ' : '') + 'Daftar kosong (0 baris video).'
    }
    const parts = [
      summary.added + ' baru',
      summary.updated ? summary.updated + ' diperbarui' : '',
      summary.skippedExisting ? summary.skippedExisting + ' sudah ada' : '',
      summary.skippedRemoved ? summary.skippedRemoved + ' pernah dihapus' : '',
      summary.duplicateRows ? summary.duplicateRows + ' duplikat CSV' : '',
      summary.invalidCount ? summary.invalidCount + ' baris tidak valid dilewati' : ''
    ].filter(Boolean)
    return (prefix ? prefix + ' · ' : '') + parts.join(' · ') + '.'
  }

  function formatApiSummary(summary) {
    if (!summary) return ''
    const timeLabel = formatTime(summary.checkedAt)
    const modeLabel = summary.mode === 'baseline'
      ? 'Penanda awal dibuat (' + summary.totalEntries + ' entri)'
      : summary.mode === 'importAll'
        ? 'Impor isi playlist'
        : 'Cek tambahan baru'
    const parts = [modeLabel]
    if (summary.mode !== 'baseline') {
      parts.push(summary.added + ' baru')
      if (summary.updated) parts.push(summary.updated + ' diperbarui')
      if (summary.skippedExisting) parts.push(summary.skippedExisting + ' sudah ada')
      if (summary.skippedRemoved) parts.push(summary.skippedRemoved + ' pernah dihapus')
    }
    if (summary.skippedUnavailable) parts.push(summary.skippedUnavailable + ' privat/tak tersedia dilewati')
    if (summary.skippedUncertainDate) parts.push(summary.skippedUncertainDate + ' tanggal meragukan dilewati')
    if (summary.skippedOutsideWindow) parts.push(summary.skippedOutsideWindow + ' di luar jendela 24 jam')
    return (timeLabel ? timeLabel + ' · ' : '') + parts.join(' · ') + '.'
  }

  function renderStatus(status, keepMessages = false) {
    currentStatus = status
    if (!status) return

    ui.csvButton.disabled = busyCsv
    if (!keepMessages && status.lastCsv) {
      setStatusText(ui.csvStatus, formatCsvSummary(status.lastCsv), false)
    }

    if (!status.oauthConfigured) {
      ui.apiState.textContent = 'Belum dikonfigurasi'
      ui.apiState.className = 'yt-sync-badge yt-sync-muted'
      ui.oauthNote.hidden = false
      ui.connectWrap.hidden = false
      ui.connectedWrap.hidden = true
      ui.connectBtn.disabled = true
      if (!keepMessages && status.lastApi) {
        setStatusText(ui.apiStatus, formatApiSummary(status.lastApi), false)
      }
      return
    }

    ui.oauthNote.hidden = true
    if (!status.connected) {
      ui.apiState.textContent = status.sessionExpired ? 'Sesi berakhir' : 'Belum terhubung'
      ui.apiState.className = status.sessionExpired ? 'yt-sync-badge error' : 'yt-sync-badge yt-sync-muted'
      ui.connectWrap.hidden = false
      ui.connectedWrap.hidden = true
      ui.connectBtn.disabled = busyApi || !status.identityAvailable
      if (!keepMessages) {
        if (!status.identityAvailable) {
          setStatusText(ui.apiStatus, 'Layanan otorisasi browser tidak tersedia.', true)
        } else if (status.sessionExpired) {
          setStatusText(ui.apiStatus, 'Sesi YouTube berakhir. Hubungkan kembali untuk mengecek playlist.', true)
        } else if (status.lastApi) {
          setStatusText(ui.apiStatus, formatApiSummary(status.lastApi), false)
        }
      }
      return
    }

    ui.apiState.textContent = status.checking ? 'Mengecek…' : 'Terhubung (sesi ini)'
    ui.apiState.className = 'yt-sync-badge'
    ui.connectWrap.hidden = true
    ui.connectedWrap.hidden = false
    ui.channelInfo.textContent = 'Kanal aktif: ' + (status.channel?.title || 'Kanal YouTube')

    const playlists = Array.isArray(status.playlists) ? status.playlists : []
    ui.playlistSelect.replaceChildren()
    const placeholder = document.createElement('option')
    placeholder.value = ''
    placeholder.textContent = playlists.length ? 'Pilih playlist biasa…' : 'Tidak ada playlist milik kanal ini'
    ui.playlistSelect.append(placeholder)
    for (const item of playlists) {
      const option = document.createElement('option')
      option.value = item.id
      const privacy = PRIVACY_LABELS[item.privacy] || item.privacy
      option.textContent = item.title + ' (' + privacy + ' · ' + item.itemCount + ' item)'
      ui.playlistSelect.append(option)
    }
    ui.playlistSelect.value = status.selectedPlaylistId || ''
    ui.playlistSelect.disabled = busyApi || Boolean(status.checking) || !playlists.length

    const hasSelection = Boolean(status.selectedPlaylistId)
    ui.checkBtn.textContent = status.hasCheckpoint ? 'Cek tambahan baru' : 'Tetapkan awal'
    ui.checkBtn.disabled = busyApi || Boolean(status.checking) || !hasSelection
    ui.importAllBtn.disabled = busyApi || Boolean(status.checking) || !hasSelection
    ui.disconnectBtn.disabled = busyApi

    if (!hasSelection) {
      ui.playlistMeta.textContent = 'Pilih satu playlist biasa milik kanalmu. Penanda hanya berlaku di sesi ini.'
    } else if (status.hasCheckpoint) {
      const atText = formatTime(status.checkpointAt)
      ui.playlistMeta.textContent = 'Penanda awal aktif' + (atText ? ' (' + atText + ')' : '') +
        ' · ' + status.checkpointCount + ' entri dipantau.'
    } else {
      ui.playlistMeta.textContent = 'Belum ada penanda awal. Pilih Tetapkan awal agar riwayat tidak masuk otomatis, atau Impor isi playlist untuk memasukkan video publik yang ada.'
    }

    if (!keepMessages && status.lastApi) {
      setStatusText(ui.apiStatus, formatApiSummary(status.lastApi), false)
    }
  }

  async function loadStatus(keepMessages = false) {
    try {
      const status = await sendYt({ action: 'ytSyncStatus' })
      renderStatus(status, keepMessages)
    } catch (error) {
      ui.apiState.textContent = 'Belum terbaca'
      ui.apiState.className = 'yt-sync-badge error'
      setStatusText(ui.apiStatus, error.message || 'Status YouTube belum terbaca.', true)
    }
  }

  async function importCsvFiles(fileList) {
    const files = Array.from(fileList || [])
    if (!files.length || busyCsv) return
    if (files.length > MAX_FILES) {
      setStatusText(ui.csvStatus, 'Pilih maksimal ' + MAX_FILES + ' file CSV sekaligus.', true)
      return
    }
    busyCsv = true
    ui.csvButton.disabled = true
    ui.csvButton.textContent = 'Memproses…'
    let totalAdded = 0
    let totalUpdated = 0
    let totalExisting = 0
    let totalRemoved = 0
    let totalDupCsv = 0
    let totalInvalid = 0
    let emptyFiles = 0
    let failedFiles = 0
    let watchLaterFiles = 0
    let lastError = ''
    let latestStatus = null

    try {
      for (const file of files) {
        const name = String(file.name || '')
        if (/\.zip$/i.test(name) || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
          failedFiles++
          lastError = 'Tidak perlu memilih seluruh ZIP. Ekstrak lalu pilih file .csv dari folder playlists Google Takeout.'
          continue
        }
        const looksCsv = /\.csv$/i.test(name) || file.type === 'text/csv' || file.type === 'application/vnd.ms-excel'
        if (!looksCsv) {
          failedFiles++
          lastError = 'Pilih file berformat .csv dari ekspor playlist YouTube Google Takeout.'
          continue
        }
        if (!file.size) {
          failedFiles++
          lastError = 'File CSV kosong. Pilih file CSV playlist dari Google Takeout.'
          continue
        }
        if (file.size > YT_SYNC_CSV_MAX_BYTES) {
          failedFiles++
          lastError = 'Ukuran file CSV melebihi batas 5 MiB.'
          continue
        }
        let text
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
        } catch {
          failedFiles++
          lastError = 'File tidak terbaca sebagai teks UTF-8.'
          continue
        }
        setStatusText(ui.csvStatus, 'Mengimpor ' + name + '…', false)
        try {
          const result = await sendYt({ action: 'ytSyncImportCsv', text, fileName: name })
          totalAdded += result.added || 0
          totalUpdated += result.updated || 0
          totalExisting += result.skippedExisting || 0
          totalRemoved += result.skippedRemoved || 0
          totalDupCsv += result.duplicateRows || 0
          totalInvalid += result.invalidCount || 0
          if (result.empty) emptyFiles++
          if (result.listKind === 'watchLater') watchLaterFiles++
          if (result.status) latestStatus = result.status
        } catch (error) {
          failedFiles++
          lastError = error.message || 'Gagal mengimpor file CSV.'
        }
      }

      const okFiles = files.length - failedFiles
      const parts = []
      if (okFiles > 0) {
        if (watchLaterFiles > 0) parts.push('Watch Later terbaca')
        if (emptyFiles === okFiles) parts.push('Daftar kosong (0 baris video)')
        else {
          parts.push(totalAdded + ' baru')
          if (totalUpdated) parts.push(totalUpdated + ' diperbarui')
          if (totalExisting) parts.push(totalExisting + ' sudah ada')
          if (totalRemoved) parts.push(totalRemoved + ' pernah dihapus')
          if (totalDupCsv) parts.push(totalDupCsv + ' duplikat CSV')
          if (totalInvalid) parts.push(totalInvalid + ' baris tidak valid dilewati')
        }
      }
      if (failedFiles > 0) {
        parts.push(failedFiles + ' file gagal: ' + lastError)
      }
      setStatusText(ui.csvStatus, parts.join(' · ') + '.', failedFiles > 0)
      if (latestStatus) renderStatus(latestStatus, true)
    } finally {
      busyCsv = false
      ui.csvButton.disabled = false
      ui.csvButton.textContent = 'Impor file CSV'
    }
  }

  ui.csvButton.addEventListener('click', () => {
    if (busyCsv) return
    ui.csvInput.value = ''
    ui.csvInput.click()
  })

  ui.csvInput.addEventListener('change', () => {
    const files = ui.csvInput.files
    ui.csvInput.value = ''
    if (files?.length) importCsvFiles(files)
  })

  ui.connectBtn.addEventListener('click', async () => {
    if (busyApi || !currentStatus?.oauthConfigured) return
    busyApi = true
    ui.revokeLink.hidden = true
    ui.connectBtn.disabled = true
    setStatusText(ui.apiStatus, 'Meminta izin baca YouTube…', false)
    try {
      if (chrome.permissions?.contains && chrome.permissions?.request) {
        const granted = await chrome.permissions.contains({ permissions: ['identity'] }).catch(() => false)
        if (!granted) {
          const accepted = await chrome.permissions.request({ permissions: ['identity'] }).catch(() => false)
          if (!accepted) {
            setStatusText(ui.apiStatus, 'Izin identitas browser ditolak. Jalur impor CSV Takeout tetap tersedia.', true)
            return
          }
        }
      }
      const status = await sendYt({ action: 'ytSyncConnect' })
      renderStatus(status, true)
      setStatusText(ui.apiStatus, 'Terhubung ke kanal ' + (status.channel?.title || 'YouTube') + '. Pilih playlist biasa.', false)
    } catch (error) {
      setStatusText(ui.apiStatus, error.message || 'Gagal menghubungkan YouTube.', true)
    } finally {
      busyApi = false
      if (currentStatus) renderStatus(currentStatus, true)
    }
  })

  ui.playlistSelect.addEventListener('change', async () => {
    if (busyApi) return
    busyApi = true
    ui.playlistSelect.disabled = true
    ui.checkBtn.disabled = true
    ui.importAllBtn.disabled = true
    try {
      const status = await sendYt({
        action: 'ytSyncSelectPlaylist',
        playlistId: ui.playlistSelect.value
      })
      renderStatus(status, true)
      setStatusText(
        ui.apiStatus,
        status.selectedPlaylistId
          ? 'Playlist dipilih. Klik Tetapkan awal untuk mulai memantau tambahan baru.'
          : 'Pilihan playlist dilepas.',
        Boolean(status.error)
      )
    } catch (error) {
      setStatusText(ui.apiStatus, error.message || 'Gagal memilih playlist.', true)
      await loadStatus(true)
    } finally {
      busyApi = false
      if (currentStatus) renderStatus(currentStatus, true)
    }
  })

  async function runPlaylistCheck(mode) {
    if (busyApi || !currentStatus?.selectedPlaylistId) return
    busyApi = true
    ui.revokeLink.hidden = true
    ui.checkBtn.disabled = true
    ui.importAllBtn.disabled = true
    ui.playlistSelect.disabled = true
    setStatusText(
      ui.apiStatus,
      mode === 'importAll' ? 'Membaca isi playlist…' : 'Mengecek playlist…',
      false
    )
    try {
      const result = await sendYt({
        action: 'ytSyncCheckPlaylist',
        playlistId: currentStatus.selectedPlaylistId,
        mode
      })
      if (result.status) renderStatus(result.status, true)
      setStatusText(ui.apiStatus, formatApiSummary(result), false)
    } catch (error) {
      setStatusText(ui.apiStatus, error.message || 'Cek playlist gagal.', true)
      await loadStatus(true)
    } finally {
      busyApi = false
      if (currentStatus) renderStatus(currentStatus, true)
    }
  }

  ui.checkBtn.addEventListener('click', () => runPlaylistCheck('delta'))
  ui.importAllBtn.addEventListener('click', () => runPlaylistCheck('importAll'))

  ui.disconnectBtn.addEventListener('click', async () => {
    if (busyApi) return
    busyApi = true
    ui.disconnectBtn.disabled = true
    setStatusText(ui.apiStatus, 'Memutuskan koneksi dan membersihkan sesi API…', false)
    try {
      const result = await sendYt({ action: 'ytSyncDisconnect' })
      if (result.status) renderStatus(result.status, true)
      if (result.revokedRemotely === false) {
        ui.revokeLink.hidden = false
        setStatusText(
          ui.apiStatus,
          'Sesi lokal sudah dibersihkan tanpa menghapus kartu Koleksi. Pencabutan di Google gagal; cabut manual lewat tautan di bawah.',
          true
        )
      } else {
        ui.revokeLink.hidden = true
        setStatusText(ui.apiStatus, 'YouTube diputuskan dan data sesi API dibersihkan. Kartu di Koleksi tetap aman.', false)
      }
    } catch (error) {
      setStatusText(ui.apiStatus, error.message || 'Gagal memutuskan koneksi YouTube.', true)
    } finally {
      busyApi = false
      if (currentStatus) renderStatus(currentStatus, true)
    }
  })

  slot.addEventListener('showimport', () => loadStatus())

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (!settingsDialog.open || slot.hidden) return
    if ((area === 'local' && Object.prototype.hasOwnProperty.call(changes, YT_SYNC_PREFS_KEY)) ||
        (area === 'session' && Object.prototype.hasOwnProperty.call(changes, YT_SYNC_SESSION_KEY))) {
      loadStatus(busyCsv || busyApi)
    }
  })

})()
