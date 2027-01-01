// Resolve links only for visible references or an explicit copy request.
function selectionSummarySource(job, key) {
  const item = job.items.get(key)
  const link = parsePost(item.url,item.source)
  const name = item.author || (link && item.source === 'Web' && new URL(link.url).hostname) ||
    item.headline || (Number.isFinite(item.at) && dateFormat.format(item.at))
  const detail = name && truncateUnit(String(name).replace(/\s+/g,' ').trim(),48)
  const label = [item.source,detail].filter(Boolean).join(' · ')
  const text = [job.markers.get(key),label].filter(Boolean).join(' ') + (link ? '' : ' (tanpa tautan)')
  return {item,link,text}
}

// Bound the initial DOM even when thousands of cards share one point.
function appendSelectionSummaryBatches(list, rows, limit, noun, renderRow) {
  let shown = 0
  let more
  function append() {
    const fragment = document.createDocumentFragment()
    const end = Math.min(rows.length,shown + limit)
    while (shown < end) renderRow(fragment,rows[shown++])
    const first = fragment.firstElementChild
    list.append(fragment)
    if (more) {
      if (!first.matches('a')) first.tabIndex = -1
      first.focus()
    }
    if (shown === rows.length) {
      more?.remove()
      return
    }
    if (!more) {
      more = document.createElement('button')
      more.className = 'bulk-summary-more'
      more.onclick = append
      list.after(more)
    }
    more.textContent = 'Tampilkan ' + Math.min(limit,rows.length-shown) + ' ' + noun + ' lagi'
  }
  append()
}

function createSelectionSummaryDialog(chosenItems) {
  const trigger = $('bulkSummarize')
  const dialog = $('bulkSummaryDialog')
  const closeButton = $('bulkSummaryClose')
  const status = $('bulkSummaryStatus')
  const progress = $('bulkSummaryProgress')
  const results = $('bulkSummaryResults')
  const cancel = $('bulkSummaryCancel')
  const retry = $('bulkSummaryRetry')
  const copy = $('bulkSummaryCopy')
  const edit = $('bulkSummaryEdit')
  const notice = $('bulkSummaryNotice')
  let current

  function active(job) {
    return dialog.open && current === job && !job.controller.signal.aborted
  }

  function clear() {
    const previous = current
    current = null
    previous?.controller.abort()
    results.replaceChildren()
    results.hidden = true
    progress.hidden = cancel.hidden = copy.hidden = retry.hidden = true
    edit.hidden = notice.hidden = true
    $('bulkSummaryTitle').textContent = 'Poin per simpanan'
    status.textContent = ''
  }

  function stop(message) {
    clear()
    status.textContent = message
    retry.hidden = trigger.disabled
    edit.hidden = false
    if (dialog.open) (retry.hidden ? closeButton : retry).focus()
  }

  function close() {
    clear()
    if (dialog.open) dialog.close()
    const fallback = $('selectAll').disabled ? $('cancelSelect') : $('selectAll')
    const target = trigger.hidden ? $('query') : trigger.disabled ? fallback : trigger
    target.focus({preventScroll:true})
  }

  function render(job, {points,notices,rows}) {
    // Number each source once, in order of first mention, for both views.
    const markers = new Map()
    for (const {keys} of rows) {
      for (const key of keys) {
        if (!markers.has(key)) markers.set(key,'[' + (markers.size+1) + ']')
      }
    }
    job.markers = markers
    job.rows = rows
    if (rows[0]?.heading) $('bulkSummaryTitle').textContent = 'Poin per topik'
    const visibleRows = rows.slice()
    for (const key of job.items.keys()) {
      if (!markers.has(key)) visibleRows.push({keys:[key],texts:[],
        heading:rows.length && visibleRows.length === rows.length ? 'Dilewati' : ''})
    }
    const list = add(results,'ul','')
    appendSelectionSummaryBatches(list,visibleRows,20,'hasil',(parent,{keys,texts,heading,shared})=>{
      const row = add(parent,'li','')
      if (heading) add(row,'h3',heading)
      if (shared) add(row,'div',shared,'shared-tools')
      const refs = add(row,'div','','bulk-summary-sources')
      appendSelectionSummaryBatches(refs,keys,5,'sumber',(group,key)=>{
        const {item,link,text} = selectionSummarySource(job,key)
        const ref = add(group,'div','')
        if (!link) add(ref,'span',text)
        else {
          const anchor = add(ref,'a',text + ' ↗')
          anchor.target = '_blank'
          anchor.rel = 'noopener noreferrer'
          bindSourceLink(anchor,item,link,message=>{
            if (message && active(job)) status.textContent = message
          })
        }
        if (notices.has(key)) add(ref,'small',notices.get(key))
      })
      for (const text of texts) add(row,'p',text)
    })
    const skipped = job.items.size - markers.size
    status.textContent = points.length ? points.length + ' poin dari ' + markers.size + ' simpanan.' +
      (skipped ? ' ' + skipped + ' dilewati.' : '') : 'Belum ada teks yang bisa dipakai. Pilih simpanan lain.'
    notice.textContent = 'Poin diambil dari teks asli di perangkat ini. Catatan pribadi tidak disertakan.'
    results.hidden = notice.hidden = edit.hidden = false
    copy.hidden = !points.length
    results.scrollTop = 0
    if (document.activeElement === cancel) (copy.hidden ? edit : copy).focus()
    progress.hidden = cancel.hidden = true
  }

  async function start() {
    if (trigger.disabled) return
    clear()
    const items = chosenItems()
    const job = {controller:new AbortController(),items:new Map(items.map(item=>[item.key,item]))}
    current = job
    progress.max = items.length
    progress.value = 0
    progress.hidden = cancel.hidden = false
    status.textContent = 'Mengambil poin dari ' + items.length + ' simpanan di perangkat ini…'
    if (!dialog.open) dialog.showModal()
    else closeButton.focus()
    try {
      const result = await summarizeSelection(items,job.controller.signal,done=>{
        if (active(job)) progress.value = done
      })
      if (!active(job)) return
      if (!result) return stop('Ringkasan dibatalkan.')
      render(job,result)
    } catch {
      if (active(job)) stop('Ringkasan belum bisa dibuat. Coba lagi.')
    }
  }

  copy.onclick = async ()=>{
    const job = current
    if (!job?.rows?.length || job.copying || !active(job)) return
    job.copying = true
    try {
      const lines = []
      for (const {keys,texts,heading,shared} of job.rows) {
        if (heading) {
          if (lines.length) lines.push('')
          lines.push(heading)
        }
        if (shared) lines.push(shared)
        const refs = keys.map(key=>job.markers.get(key)).join(' ')
        for (const text of texts) lines.push('• ' + text + ' ' + refs)
      }
      lines.push('','Sumber')
      for (const key of job.markers.keys()) {
        const {item,link,text} = selectionSummarySource(job,key)
        lines.push(text + (link ? ' ' + sourceHref(item,link) : ''))
      }
      await navigator.clipboard.writeText(lines.join('\n'))
      if (active(job)) status.textContent = 'Semua poin dan sumber disalin.'
    } catch {
      if (active(job)) status.textContent = 'Gagal menyalin. Pilih teks lalu salin secara manual.'
    } finally {
      job.copying = false
    }
  }
  trigger.onclick = retry.onclick = start
  cancel.onclick = ()=>stop('Ringkasan dibatalkan.')
  closeButton.onclick = close
  edit.onclick = ()=>{
    close()
    $('selectAll').focus()
  }
  dialog.oncancel = event=>{ event.preventDefault(); close() }
  dialog.onclose = ()=>{ if (!dialog.open) clear() }
  window.addEventListener('pagehide',()=>{ if (dialog.open) close() })

  // Called after filters, selection and storage updates. Reuse the card
  // comparison so opening a reference alone does not invalidate its summary.
  return function update(enabled,count) {
    trigger.hidden = !enabled
    trigger.disabled = !enabled || count < 1
    if (!dialog.open) return
    if (!enabled) return close()
    if (trigger.disabled) return stop('Pilih setidaknya satu simpanan.')
    if (!current) {
      retry.hidden = false
      return
    }
    const snapshot = current.items
    if (snapshot.size !== count || chosenItems().some(item=>{
      const previous = snapshot.get(item.key)
      return previous !== item && (!previous || !sameCard({item:previous},{item}))
    })) stop('Pilihan atau isi kartu berubah. Coba lagi untuk meringkas pilihan terbaru.')
  }
}
