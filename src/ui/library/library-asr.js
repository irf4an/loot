// Consume only the audio track of a user-selected file. No microphone, URL
// downloads, server recognition or automatic transcript replacement.
function openTranscription(item) {
  const dialog = $('asrDialog')
  const file = $('asrFile')
  const lang = $('asrLang')
  const status = $('asrStatus')
  const preview = $('asrPreview')
  const progress = $('asrProgress')
  const start = $('asrStart')
  const save = $('asrSave')
  const close = $('asrClose')
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition
  const supported = Recognition?.available && 'processLocally' in Recognition.prototype &&
    typeof HTMLMediaElement.prototype.captureStream === 'function'
  const fallback = 'Gunakan Lampirkan transkrip dengan berkas SRT atau VTT.'
  let session,segments
  $('asrCard').textContent = (item.customTitle || item.title || item.headline || item.author || item.source).slice(0,120)
  file.value = ''
  lang.value = 'id-ID'

  function release() {
    if (!session) return
    const job = session
    session = null
    clearTimeout(job.timer)
    job.recognition?.abort()
    job.audio?.pause()
    for (const track of job.stream?.getTracks() || []) track.stop()
    if (job.url) URL.revokeObjectURL(job.url)
    progress.hidden = true
    start.disabled = file.disabled = lang.disabled = false
    close.textContent = 'Tutup'
  }

  function reset() {
    segments = []
    preview.replaceChildren()
    save.hidden = progress.hidden = true
    save.disabled = false
    save.textContent = item.transcript ? 'Ganti transkrip' : 'Simpan transkrip'
    file.disabled = lang.disabled = start.disabled = !supported
    status.textContent = !supported ? 'Pengenalan suara lokal tidak tersedia. '+fallback :
      item.transcript ? 'Ada transkrip lama. Hasil baru bisa ditinjau sebelum menggantinya.' : ''
  }
  reset()
  file.onchange = lang.onchange = reset
  const teardown = ()=>{
    release()
    file.value = ''
    preview.replaceChildren()
    segments = []
    window.removeEventListener('pagehide',teardown)
  }
  close.onclick = ()=>dialog.close()
  dialog.onclose = teardown
  window.addEventListener('pagehide',teardown)
  start.onclick = async ()=>{
    const source = file.files[0]
    if (!source) { status.textContent = 'Pilih berkas video atau audio terlebih dahulu.'; return }
    reset()
    const job = session = {}
    start.disabled = file.disabled = lang.disabled = true
    close.textContent = 'Batalkan'
    const options = {langs:[lang.value],processLocally:true}
    const fail = message=>{
      if (session !== job) return
      release()
      status.textContent = message+' '+fallback
    }
    status.textContent = 'Memeriksa paket bahasa lokal…'
    try {
      const state = await Recognition.available(options)
      if (session !== job) return
      if (state === 'downloadable' && Recognition.install) {
        status.textContent = 'Mengunduh paket bahasa di browser…'
        const installed = await Recognition.install(options)
        if (session !== job) return
        release()
        status.textContent = installed ? 'Paket siap. Klik Mulai untuk memutar berkas.' : 'Paket belum terpasang. '+fallback
        return
      }
      if (state !== 'available') return fail(state === 'downloading' ?
        'Paket masih diunduh. Coba lagi setelah selesai.' : 'Bahasa ini belum tersedia secara lokal.')
      const audio = job.audio = new Audio()
      audio.muted = true
      audio.onerror = ()=>fail('Format audio tidak didukung.')
      audio.ontimeupdate = ()=>{
        if (session !== job) return
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          progress.max = audio.duration
          progress.value = audio.currentTime
        }
      }
      audio.oncanplay = ()=>{
        audio.oncanplay = null
        if (session !== job) return
        try {
          clearTimeout(job.timer)
          const stream = job.stream = audio.captureStream()
          const [track] = stream.getAudioTracks()
          if (track?.kind !== 'audio' || track.readyState !== 'live') return fail('Jalur audio tidak ditemukan.')
          const recognition = job.recognition = new Recognition()
          recognition.lang = lang.value
          recognition.processLocally = true
          if (recognition.processLocally !== true) return fail('Mode lokal tidak tersedia.')
          recognition.continuous = true
          recognition.interimResults = false
          let speechStart = 0
          let finished = false
          const elapsed = ()=>Math.round(audio.currentTime*1000)
          recognition.onspeechstart = ()=>{ speechStart = elapsed() }
          recognition.onresult = event=>{
            if (session !== job) return
            for (let i=event.resultIndex;i<event.results.length;i++) {
              const result = event.results[i]
              if (!result.isFinal) continue
              const text = result[0].transcript.replace(/\s+/g,' ').trim()
              if (!text) continue
              const startMs = Math.max(segments.at(-1)?.endMs || 0,speechStart)
              const endMs = Math.max(startMs+1,elapsed())
              segments.push({startMs,endMs,text})
              speechStart = endMs
              const line = add(preview,'div','')
              add(line,'strong',mediaTime(Math.floor(startMs/1000))+' ')
              line.append(text)
              preview.scrollTop = preview.scrollHeight
            }
          }
          recognition.onerror = event=>fail('Transkripsi terhenti ('+event.error+').')
          recognition.onend = ()=>{
            if (session !== job) return
            if (!finished && !audio.ended) return fail('Pengenalan berhenti sebelum akhir berkas.')
            if (!segments.length) return fail('Tidak ada ucapan yang dikenali.')
            try { normalizeTranscript(segments) }
            catch (error) { return fail(error.message) }
            release()
            status.textContent = segments.length+' segmen. Periksa teks dan perkiraan waktunya sebelum menyimpan.'
            save.hidden = false
          }
          audio.onended = ()=>{
            if (session !== job) return
            finished = true
            status.textContent = 'Menyelesaikan transkrip…'
            job.timer = setTimeout(()=>fail('Pengenalan tidak merespons.'),15000)
            recognition.stop()
          }
          recognition.onstart = ()=>{
            if (session !== job) return
            clearTimeout(job.timer)
            status.textContent = 'Mengenali suara di perangkat ini…'
            progress.hidden = false
          }
          job.timer = setTimeout(()=>fail('Pengenalan lokal belum siap.'),15000)
          audio.play().catch(()=>fail('Pemutaran berkas diblokir.'))
          recognition.start(track)
        } catch { fail('Browser belum bisa mengenali audio dari file ini.') }
      }
      job.timer = setTimeout(()=>fail('Berkas tidak dapat dimuat.'),20000)
      audio.src = job.url = URL.createObjectURL(source)
      audio.load()
    } catch { fail('Paket bahasa lokal tidak dapat digunakan.') }
  }
  save.onclick = async ()=>{
    if (item.transcript && !await confirmAction('Ganti transkrip?', 'Transkrip yang lama akan diganti dengan hasil ini.', 'Ganti',true)) return
    save.disabled = start.disabled = file.disabled = lang.disabled = close.disabled = true
    dialog.oncancel = event=>event.preventDefault()
    try {
      const result = await request({action:'saveLocalTranscript',key:item.key,at:item.at,ref:item.transcript ?? null,segments})
      dialog.close()
      feedback('Transkrip tersimpan · '+result.count+' segmen. Cari kata yang diucapkan di Koleksi.')
    } catch (error) { status.textContent = error.message }
    finally {
      dialog.oncancel = null
      save.disabled = start.disabled = file.disabled = lang.disabled = close.disabled = false
    }
  }
  dialog.showModal()
}
