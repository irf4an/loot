;(() => {
  const $ = id => document.getElementById(id)
  const store = createCollectionStore()
  const year = $('wrappedYear')
  const month = $('wrappedMonth')
  const dialog = $('wrappedSaves')
  const list = $('relatedSaves')
  const number = new Intl.NumberFormat('id-ID').format
  const date = options => new Intl.DateTimeFormat('id-ID',options).format
  const fullDate = date({day:'numeric',month:'long',year:'numeric'})
  const shortDate = date({day:'numeric',month:'short',year:'numeric'})
  const monthName = date({month:'long'})
  const shortMonth = date({month:'short'})
  const pageSize = 20
  const shortcuts = new Map()
  const links = new Map()
  let recap, selected, offset
  let initialPeriod = true

  function add(parent, tag, text, className) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text != null) node.textContent = text
    parent.append(node)
    return node
  }

  for (let i=0; i<12; i++) month.add(new Option(monthName(new Date(2000,i,1)),i))

  function updateYears() {
    const now = new Date().getFullYear()
    const choice = year.value ? Number(year.value) : now
    const years = new Set([now,now-1,choice])
    let latest
    for (const {at,removed,removedAt,replaced} of store.activeItems) {
      if (removed || removedAt != null || replaced || !Number.isSafeInteger(at) || at < 0) continue
      const y = new Date(at).getFullYear()
      if (!Number.isFinite(+new Date(y+1,0,1))) continue
      years.add(y)
      if (latest == null || at > latest) latest = at
    }
    const options = [...years].sort((a,b)=>b-a)
    if (options.length !== year.length || options.some((y,i)=>y !== Number(year.options[i].value))) {
      year.replaceChildren(...options.map(y=>new Option(y,y)))
      year.value = choice
    }
    year.disabled = month.disabled = false
    if (initialPeriod && latest != null) {
      year.value = new Date(latest).getFullYear()
      month.value = new Date(latest).getMonth()
      initialPeriod = false
    }
    return latest == null ? null : new Date(latest).getFullYear()
  }

  // Keep original storage keys (which can contain full Web URLs) in memory.
  function shortcut(button, id, title, keys) {
    shortcuts.set(id,{button,title,keys})
    button.setAttribute('aria-haspopup','dialog')
    button.onclick = ()=>{
      selected = id
      offset = 0
      renderSaves()
      dialog.showModal()
      list.scrollTop = 0
    }
  }

  function drawTrend() {
    const chart = $('wrappedChart')
    const daily = recap.unit === 'day'
    const max = Math.max(...recap.trend.map(row=>row.count))
    const peaks = recap.trend.filter(row=>row.count === max)
    const label = daily ? fullDate : monthName
    $('trendHeading').textContent = daily ? 'Simpanan per hari' : 'Simpanan per bulan'
    $('trendPeak').textContent = peaks.length === 1
      ? 'Terbanyak pada ' + label(peaks[0].from) + ' · ' + number(max) + ' simpanan'
      : number(peaks.length) + (daily ? ' hari' : ' bulan') + ' mencapai angka tertinggi, masing-masing ' + number(max) + ' simpanan.'
    chart.replaceChildren()
    chart.dataset.unit = recap.unit
    chart.style.setProperty('--periods',recap.trend.length)
    for (const {from,count,keys} of recap.trend) {
      const title = daily ? fullDate(from) : monthName(from) + ' ' + year.value
      const column = add(chart,'button')
      column.setAttribute('aria-label',title + ' · ' + number(count) + ' simpanan')
      column.disabled = !count
      if (count) shortcut(column, 'trend:' + from, title, keys)
      if (count === max) column.className = 'peak'
      add(column,'span',number(count),'value')
      add(column,'span',null,'bar-fill').style.setProperty('--fill',count / max)
      add(column,'span',daily ? new Date(from).getDate() : shortMonth(from),'tick')
    }
  }

  function rank(container, rows, empty) {
    container.replaceChildren()
    if (!rows.length) add(container,'p',empty)
    for (const {name,source,count,keys} of rows) {
      const button = add(container,'button')
      const label = source ? name + ' · ' + source : name
      button.setAttribute('aria-label',label + ' · ' + number(count) + ' simpanan')
      const title = add(button,'span',null,'rank-name')
      add(title,'bdi',name)
      if (source) add(title,'small',source)
      add(button,'span',number(count),'rank-count')
      const meter = add(button,'span',null,'meter')
      add(meter,'span').style.width = 100 * count / rows[0].count + '%'
      shortcut(button,container.id + ':' + (source || '') + ':' + name,label,keys)
    }
  }

  function reflect(period) {
    const {total,topics,creators,sources,changes,previousFrom,previousTotal,unopened} = recap
    const lead = topics[0]
    const tied = lead && topics[1]?.count === lead.count
    const topicAction = $('storyTopic')
    topicAction.hidden = !lead
    if (lead) {
      $('wrappedStory').textContent = lead.name + (tied ? ' termasuk topik teratasmu' : ' paling sering kamu simpan')
      $('storyText').textContent = number(lead.count) + ' dari ' + number(total) + ' simpanan membahas ' + lead.name + '.'
      topicAction.textContent = 'Lihat ' + lead.name
      shortcut(topicAction,'story:'+lead.name,lead.name + ' · ' + period,lead.keys)
    } else {
      $('wrappedStory').textContent = number(total) + ' simpanan pilihanmu'
      $('storyText').textContent = 'Kamu menyimpan dari ' + number(sources.length) + ' sumber selama ' + period + '.'
    }
    const comparison = $('periodComparison')
    const rows = $('interestChanges')
    rows.replaceChildren()
    const comparisonName = month.value ? monthName(previousFrom)+' '+new Date(previousFrom).getFullYear() :
      String(new Date(previousFrom).getFullYear())
    const delta = total-previousTotal
    if (previousTotal) {
      comparison.textContent = delta === 0 ? 'Jumlah simpanan sama dengan ' + comparisonName + '.' :
        number(Math.abs(delta)) + ' simpanan lebih ' + (delta>0?'banyak':'sedikit') + ' dari ' + comparisonName + '.'
    } else comparison.textContent = ''
    comparison.hidden = !previousTotal
    $('reflectionTitle').textContent = changes.length ? 'Perubahan minatmu' : 'Yang sering kamu simpan'
    function highlight(row,detail,id) {
      const button = add(rows,'button')
      add(button,'bdi',row.name)
      add(button,'span',detail)
      shortcut(button,id+':'+row.name,row.name+' · '+period,row.keys)
    }
    if (changes.length) {
      const visible = changes.slice(0,3)
      const fresh = changes.find(row=>!row.previous)
      if (fresh && !visible.includes(fresh)) visible[2] = fresh
      for (const row of visible) {
        highlight(row,row.previous ? number(row.previous)+' → '+number(row.count) :
          'Baru · '+number(row.count),'change')
      }
    } else {
      highlight(sources[0],'Sumber · '+number(sources[0].count),'source')
      if (creators.length) highlight(creators[0],'Kreator · '+number(creators[0].count),'creator')
    }
    const unread = $('showUnopened')
    unread.hidden = !unopened.length
    if (unopened.length) {
      $('unopenedLabel').textContent = number(unopened.length)+' belum dibuka lewat Loot'
      shortcut(unread,'unopened','Belum dibuka lewat Loot · '+period,unopened)
    }
  }

  function render() {
    const latest = updateYears()
    const y = Number(year.value)
    const m = Number(month.value)
    const from = +new Date(y,m,1)
    const until = month.value ? +new Date(y,m+1,1) : +new Date(y+1,0,1)
    const period = month.value ? monthName(from) + ' ' + y : String(y)
    recap = personalRecap(store.activeIndex,from,until,store.pairs)
    const focused = [...shortcuts].find(([,entry])=>entry.button === document.activeElement)?.[0]
    shortcuts.clear()
    $('wrappedReport').hidden = !recap.total
    $('wrappedEmpty').hidden = Boolean(recap.total)
    $('wrappedStatus').textContent = period + ' · ' + number(recap.total) + ' simpanan'
    $('wrappedStatus').className = 'visually-hidden'
    if (!recap.total) {
      for (const id of ['wrappedChart','wrappedSources','wrappedTopics','wrappedCreators','interestChanges',
        'wrappedPeriod','wrappedCount','wrappedStory','storyText','periodComparison','unopenedLabel','storyTopic','trendPeak']) $(id).replaceChildren()
      $('showSaves').onclick = null
      $('emptyHeading').textContent = latest == null ? 'Belum ada simpanan' : 'Tidak ada simpanan pada ' + period
      $('emptyHint').textContent = latest == null ? 'Rekap akan muncul setelah kamu menyimpan sesuatu di Loot.' : 'Coba pilih bulan atau tahun lain.'
      const show = $('showYear')
      show.hidden = latest == null
      if (!show.hidden) {
        show.textContent = 'Lihat rekap ' + latest
        show.onclick = ()=>{
          year.value = latest
          month.value = ''
          render()
          year.focus()
        }
      }
    } else {
      $('wrappedPeriod').textContent = period
      $('wrappedCount').textContent = number(recap.total)
      shortcut($('showSaves'),'all','Simpanan ' + period,recap.keys)
      reflect(period)
      drawTrend()
      rank($('wrappedSources'),recap.sources)
      rank($('wrappedTopics'),recap.topics.slice(0,5),'Belum ada topik untuk periode ini.')
      rank($('wrappedCreators'),recap.creators.slice(0,5),'Nama kreator belum tersedia.')
    }
    if (dialog.open) {
      if (shortcuts.has(selected)) renderSaves()
      else dialog.close()
    } else if (focused) {
      const trigger = shortcuts.get(focused)?.button || year
      trigger.focus({preventScroll:true})
    }
  }

  // Plain links preserve playback position and require an explicit user click.
  function sourceLink(parent, item, link, className) {
    const anchor = add(parent,'a',null,className)
    bindSourceLink(anchor,item,link)
    anchor.target = '_blank'
    anchor.rel = 'noopener noreferrer'
    links.set(item.key,anchor)
    return anchor
  }

  function showItem(item) {
    const row = add(list,'li')
    const link = parsePost(item.url,item.source)
    const photo = item.source === 'Lokal' && storedPreview(item.image)
    const card = link ? sourceLink(row,item,link,'save') : add(row,photo ? 'button' : 'div',null,'save')
    if (photo) {
      card.onclick = ()=>openImages(item)
      links.set(item.key,card)
    }
    const preview = item.video?.thumbnail || item.image
    if (storedPreview(preview)) {
      const image = add(card,'img')
      image.alt = ''
      image.onerror = ()=>image.remove()
      showStoredImage(image,preview)
    }
    const copy = add(card,'span')
    const start = sourcePosition(item,link)
    const meta = [item.source,shortDate(item.at),[item.author,item.group].filter(Boolean).join(' di ')]
    if (start != null) meta.push('Mulai ' + mediaTime(start))
    if (!link && !photo) meta.push('Cuplikan lokal')
    add(copy,'small',meta.filter(Boolean).join(' · '))
    const estimate = item.visualLabels?.length ? 'Perkiraan objek · ' + item.visualLabels.join(' · ') : ''
    const caption = photo && (item.ocrText || estimate)
    add(copy,'bdi',caption || item.headline || item.title || item.quote || item.ocrText || item.source)
    if (link) add(card,'span','↗','external').setAttribute('aria-hidden','true')
    const other = store.pairs.get(item.key)?.other
    if (other && other.at >= recap.from && other.at < recap.until) {
      const second = parsePost(other.url,other.source)
      if (second) sourceLink(row,other,second,'other-source').textContent = other.source + ' ↗'
    }
  }

  function renderSaves() {
    const {title,keys} = shortcuts.get(selected)
    const hadFocus = list.contains(document.activeElement)
    const focused = hadFocus && [...links].find(([,link])=>link === document.activeElement)?.[0]
    offset = Math.min(offset,Math.floor((keys.length-1)/pageSize)*pageSize)
    const end = Math.min(offset+pageSize,keys.length)
    $('savesHeading').textContent = title
    $('savesRange').textContent = (keys.length > pageSize ? number(offset+1) + '–' + number(end) + ' dari ' : '') + number(keys.length) + ' simpanan'
    $('savesNav').hidden = keys.length <= pageSize
    $('previousSaves').disabled = offset === 0
    $('nextSaves').disabled = end === keys.length
    links.clear()
    list.replaceChildren()
    for (const key of keys.slice(offset,end)) showItem(store.getActiveCard(key).item)
    if (hadFocus) (links.get(focused) || list).focus({preventScroll:true})
  }

  function changePage(delta) {
    offset += delta * pageSize
    renderSaves()
    list.scrollTop = 0
    list.focus()
  }
  $('previousSaves').onclick = ()=>changePage(-1)
  $('nextSaves').onclick = ()=>changePage(1)
  $('wrappedChart').onkeydown = event=>{
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
    const bars = [...$('wrappedChart').querySelectorAll('button:enabled')]
    const index = bars.indexOf(event.target)
    if (index<0) return
    event.preventDefault()
    const to = event.key==='Home' ? 0 : event.key==='End' ? bars.length-1 :
      index+(event.key==='ArrowRight'?1:-1)
    bars[to]?.focus()
  }
  dialog.onclose = ()=>{
    if (dialog.open) return
    links.clear()
    list.replaceChildren()
    const trigger = shortcuts.get(selected)?.button || year
    trigger.focus({preventScroll:true})
    selected = null
  }
  year.onchange = month.onchange = render

  // Replay any changes that arrived while the initial local snapshot was loading.
  let pending = Object.create(null)
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area !== 'local') return
    if (pending) Object.assign(pending,changes)
    else if (store.loaded && store.apply(changes).activeChanged) render()
  })
  chrome.storage.local.get(null).then(records=>{
    store.replace(records)
    store.apply(pending)
    pending = null
    render()
  }).catch(()=>{
    pending = null
    $('wrappedStatus').className = ''
    $('wrappedStatus').textContent = 'Koleksi belum terbaca. Muat ulang halaman untuk mencoba lagi.'
  })
})()
