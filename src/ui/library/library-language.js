function languageText(item) {
  return [...new Set([item.headline,item.title,item.description,item.quote,imageText(item)]
    .map(part=>part?.trim()).filter(part=>part && part !== item.url))].join('\n\n')
}

function openLanguage(item) {
  const dialog = $('languageDialog')
  const from = $('languageFrom')
  const to = $('languageTo')
  const status = $('languageStatus')
  const original = languageText(item)
  const output = $('translation')
  const copy = $('copyTranslation')
  const submit = $('translate')
  const names = new Intl.DisplayNames(['id'],{type:'language'})
  const controller = new AbortController()
  const {signal} = controller
  const supported = 'id en ar bg bn zh hr cs da nl et fi fr de el he hi hu it ja kn ko lv lt mr no pl pt ro ru sk sl es sv ta te th tr uk vi'.split(' ')
  from.replaceChildren(new Option('Deteksi otomatis',''))
  to.replaceChildren()
  for (const lang of supported) {
    from.add(new Option(names.of(lang),lang))
    to.add(new Option(names.of(lang),lang))
  }
  const text = original.slice(0,12000)
  $('languageOriginal').textContent = text
  const clear = ()=>{
    output.textContent = ''
    copy.hidden = true
    status.textContent = !globalThis.Translator ? 'Terjemahan lokal tidak tersedia di browser ini.' :
      original.length > text.length ? 'Hanya 12.000 karakter pertama yang diproses.' : ''
  }
  clear()
  submit.disabled = !globalThis.Translator && !globalThis.LanguageDetector
  submit.textContent = globalThis.Translator ? 'Terjemahkan' : 'Deteksi bahasa'
  from.disabled = to.disabled = false
  from.onchange = to.onchange = clear
  if (!globalThis.LanguageDetector) {
    from.options[0].disabled = true
    from.value = 'en'
    if (globalThis.Translator) status.textContent = 'Pilih bahasa asal secara manual. Deteksi lokal tidak tersedia.'
  }
  dialog.onclose = ()=>controller.abort()
  $('languageClose').onclick = ()=>dialog.close()
  copy.onclick = async ()=>{
    try { await navigator.clipboard.writeText(output.textContent); status.textContent = 'Terjemahan disalin.' }
    catch { status.textContent = 'Pilih teks dan salin secara manual.' }
  }
  function monitor(m) {
    m.addEventListener('downloadprogress',event=>{
      if (!signal.aborted) status.textContent = 'Mengunduh model bahasa · '+Math.round(event.loaded*100)+'%'
    })
  }
  submit.onclick = async ()=>{
    clear()
    let detector,translator
    submit.disabled = from.disabled = to.disabled = true
    try {
      if (!from.value || !globalThis.Translator) {
        status.textContent = 'Mendeteksi bahasa…'
        if (await LanguageDetector.availability() === 'unavailable') throw Error('Pilih bahasa asal secara manual.')
        signal.throwIfAborted()
        detector = await LanguageDetector.create({signal,monitor})
        const [result] = await detector.detect(text.slice(0,2500),{signal})
        signal.throwIfAborted()
        const code = result?.detectedLanguage
        if (!code || code === 'und' || result.confidence < 0.45) throw Error('Bahasa belum jelas. Pilih bahasa asal secara manual.')
        if (!supported.includes(code)) from.add(new Option(names.of(code),code))
        from.value = code
      }
      if (!globalThis.Translator) {
        status.textContent = 'Terdeteksi · '+names.of(from.value)+'. Terjemahan lokal tidak tersedia di browser ini.'
        return
      }
      const options = {sourceLanguage:from.value,targetLanguage:to.value}
      if (from.value === to.value) throw Error('Teks sudah dalam bahasa tujuan. Pilih bahasa lain.')
      const state = await Translator.availability(options)
      signal.throwIfAborted()
      if (state === 'unavailable') throw Error('Pasangan bahasa ini belum tersedia di perangkatmu.')
      if (state !== 'available' && !navigator.userActivation.isActive) {
        throw Error('Klik Terjemahkan lagi untuk mengunduh paket bahasa.')
      }
      status.textContent = 'Menyiapkan terjemahan…'
      translator = await Translator.create({...options,signal,monitor})
      const parts = []
      let rest = text
      while (rest) {
        let end = Math.min(rest.length,1000)
        if (end < rest.length) {
          const split = Math.max(rest.lastIndexOf('\n',end),rest.lastIndexOf(' ',end))
          if (split > 500) end = split
          if (/[\uD800-\uDBFF]/.test(rest[end-1])) end--
        }
        parts.push(await translator.translate(rest.slice(0,end),{signal}))
        signal.throwIfAborted()
        rest = rest.slice(end).trimStart()
      }
      output.textContent = parts.join('\n')
      copy.hidden = false
      status.textContent = names.of(from.value)+' → '+names.of(to.value)+(original.length > text.length ? ' · 12.000 karakter pertama' : '')
    } catch (error) {
      if (!signal.aborted) status.textContent = error instanceof DOMException ?
        'Model belum siap. Periksa paket bahasa atau pilih bahasa asal dan coba lagi.' : error.message
    } finally {
      detector?.destroy()
      translator?.destroy()
      if (!signal.aborted) submit.disabled = from.disabled = to.disabled = false
    }
  }
  dialog.showModal()
}
