const $ = id => document.getElementById(id)
let items = []
let searchIndex = []
const meaningSearch = createSemanticSearch($('semanticToggle'),updateList)
let pairs = new Map()
const panel = $('syncPanel')
const toggle = $('syncToggle')
const schedules = $('syncSchedules')
const sourceFilter = $('sourceFilter')
const popupSyncKeys = [...syncKeys,...Array.from(phoneLists.keys(),phoneKey)]
const phoneRows = new Map()
for (const name of ['Facebook','Threads',...linkPlatforms.keys(),'Web','Lokal']) {
  sourceFilter.add(new Option(name,name))
}

function showSchedules(open,focus=true) {
  for (const row of panel.querySelectorAll('.sync')) row.hidden = open
  schedules.hidden = !open
  $('openSchedules').hidden = open
  $('openSchedules').setAttribute('aria-expanded',String(open))
  panel.scrollTop = 0
  if (focus) $(open ? 'backToChecks' : 'openSchedules').focus()
}
$('openSchedules').onclick = ()=>showSchedules(true)
$('backToChecks').onclick = ()=>showSchedules(false)

function showSync(open) {
  panel.hidden = !open
  toggle.setAttribute('aria-expanded',String(open))
  if (open) {
    showSchedules(false,false)
    showNativeStatus(activeTab)
  }
  else clearTimeout(nativeTimer)
}

toggle.onclick = ()=>showSync(panel.hidden)
function closeOutside(event) {
  if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) showSync(false)
}
document.addEventListener('focusin',closeOutside)
document.addEventListener('click',closeOutside)
document.addEventListener('keydown',event=>{
  if (event.key === 'Escape' && !panel.hidden) {
    event.preventDefault()
    if (!schedules.hidden) return showSchedules(false)
    showSync(false)
    toggle.focus()
  }
  if (event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey && event.target !== $('search')) {
    event.preventDefault()
    $('search').focus()
  }
})

function add(parent, tag, value) {
  const element = document.createElement(tag)
  element.textContent = value
  parent.append(element)
  return element
}

function addPreview(parent, video, thumbnail, linked, cover) {
  const frame = add(parent, 'div', '')
  frame.className = video ? 'video-preview' : 'photo-preview'
  if (storedPreview(thumbnail)) {
    const image = add(frame, 'img', '')
    image.alt = video ? 'Pratinjau video' : cover ? 'Pratinjau halaman' : 'Gambar postingan'
    image.onerror = ()=>{
      if (video) image.remove()
      else frame.remove()
    }
    showStoredImage(image,thumbnail)
  }
  if (!video) return
  if (linked) {
    const play = add(frame, 'span', '')
    play.className = 'play'
    play.setAttribute('aria-label', 'Buka video')
  } else {
    add(frame, 'span', 'Video').className = 'missing-link'
  }
  if (video.seconds) add(frame,'span',mediaTime(video.seconds)).className = 'duration'
}

function renderDetails(parent, item) {
  const {author, group, headline, title} = cardHeading(item)
  let text = title
  if (headline && headline !== author && headline !== group) {
    add(parent, 'strong', headline).className = 'post-title'
    if (text === headline) text = ''
  }
  const tags = item.tags || []
  if (author || group || tags.length) {
    const line = add(parent, 'div', '')
    line.className = 'byline'
    if (author) add(line, 'strong', author).className = 'author'
    if (author && group) add(line, 'span', ' di ').className = 'in-group'
    if (group) add(line, 'strong', group).className = 'group'
    for (const tag of tags) {
      if (line.childNodes.length) add(line, 'span', ' · ').className = 'in-group'
      add(line, 'strong', tag).className = 'group'
    }
    line.title = [[author, group].filter(Boolean).join(' di '), ...tags].filter(Boolean).join(' · ')
  }
  if (text && text !== author && text !== group) {
    const excerpt = add(parent, 'div', '')
    excerpt.className = 'excerpt'
    excerpt.title = text
    if (item.source === 'Facebook' && !headline && !author && !group) {
      // Keep the original caption searchable and show its opening only once.
      const lead = text.match(/^.{10,65}?[.!?,](?=\s)/)?.[0]
      const cut = lead?.length || (text.length <= 65 ? text.length : text.lastIndexOf(' ', 65))
      const end = cut > 0 ? cut : text.length
      add(excerpt, 'strong', text.slice(0, end)).className = 'post-title'
      excerpt.append(text.slice(end))
    } else excerpt.textContent = text
  } else if (!author && !group && !headline) {
    add(parent, 'strong', 'Postingan ' + item.source).className = 'post-title'
  }
}

let pickedKey
const batchSize=30
let appendBatch
function loadMoreMatches(event) {
  if(!appendBatch) return
  const list=$('list')
  const nearEnd=event.type==='scroll'
    ? list.scrollHeight-list.scrollTop-list.clientHeight<240
    : list.lastElementChild?.contains(event.target)
  if(nearEnd) appendBatch()
}
$('list').addEventListener('scroll',loadMoreMatches)
$('list').addEventListener('focusin',loadMoreMatches)
function updateList() {
  for (const option of sourceFilter.options) {
    if (option.value) option.hidden = !linkPlatforms.has(option.value) && !store.hasSource(option.value)
  }
  if (sourceFilter.selectedOptions[0]?.hidden) sourceFilter.value = ''
  const list = $('list')
  const scroll = list.scrollTop
  const focused = list.contains(document.activeElement) && document.activeElement.href
  renderList(false,list.childElementCount)
  list.scrollTop = scroll
  if (focused) {
    const next = [...list.querySelectorAll('a')].find(entry=>entry.href === focused)
    if (next) next.focus()
    else $('search').focus()
  }
}

function renderList(shuffle = false,retain = 0) {
  appendBatch=undefined
  const query = $('search').value.toLowerCase().trim()
  const source = sourceFilter.value
  const filtered = Boolean(query || source)
  const operators = collectionQuery(query)
  const parsed = memoryQuery(operators.text)
  const scores = meaningSearch(searchIndex,parsed)
  const found = searchCards(searchIndex,parsed,source,'',undefined,scores)
  const matches = groupSources(operators.filtered ? found.filter(operators.matches) : found,pairs)
  const highlight = memoryHighlighter(parsed)
  const total = items.length - pairs.size / 2
  $('total').textContent = total + ' simpanan'
  document.body.classList.toggle('few',total < 4)
  if (shuffle) pickedKey = drawLoot(matches,pickedKey)?.item.key
  const picked = matches.find(({item})=>item.key === pickedKey)
  if (!picked) pickedKey = undefined
  const visible = picked ? [picked] : filtered ? matches : matches.slice(0,10)
  $('quickRandom').disabled = !matches.length || Boolean(picked && matches.length === 1)
  $('randomLabel').textContent = picked ? 'Acak lagi' : 'Acak'
  $('list').classList.toggle('picked',Boolean(picked))
  $('back').hidden = !picked
  sourceFilter.hidden = Boolean(picked)
  $('listLabel').textContent = picked ? ['Pilihan acak',source].filter(Boolean).join(' · ') : filtered ? matches.length + ' hasil' :
    total > 10 ? '10 simpanan terbaru' : 'Simpanan terbaru'
  $('list').scrollTop = 0
  missingCovers?.disconnect()
  $('list').replaceChildren()
  if (!matches.length) {
    const busy = $('semanticToggle').getAttribute('aria-busy') === 'true'
    if (!busy && !query && !items.length && !source) {
      const intro=document.createElement('div')
      intro.className='first-save'
      add(intro,'strong','Simpan halaman pertamamu')
      add(intro,'div','Klik + Simpan di atas. Untuk menyimpan otomatis dari media sosial, pilih situs yang ingin kamu hubungkan.')
      const link=document.createElement('a')
      link.href='library.html#sources'
      link.target='_blank'
      link.rel='noopener'
      link.textContent='Pilih sumber'
      intro.append(link)
      $('list').append(intro)
    } else add($('list'), 'p', busy ? 'Mencari berdasarkan makna…' :
      !query && linkPlatforms.has(source) && !store.hasSource(source) ? nativeSaveHint(source) :
      items.length ? 'Tidak ada yang cocok.' : 'Belum ada postingan tersimpan.')
  }
  let offset=0
  function append(count=batchSize) {
    const end=Math.min(visible.length,offset+count)
    while(offset<end) appendMatch(visible[offset++])
    appendBatch=offset<visible.length ? append : undefined
  }
  append(Math.max(batchSize,retain))
  function appendMatch({item,pair,semantic,ocrPart,labels:topics}) {
    const link = parsePost(item.url, item.source)
    const entry = add($('list'), link && !pair ? 'a' : 'article', '')
    watchMissingCover(entry,item)
    const text = add(entry, 'div', '')
    const primary = pair ? add(text,'a','') : entry
    if (pair) primary.className = 'primary-source'
    const report = message=>{ $('error').textContent = message }
    if (link) {
      primary.target = '_blank'
      primary.rel = 'noreferrer'
      bindSourceLink(primary,item,link,report)
    }
    const copy = add(pair ? primary : text, 'div', '')
    copy.className = 'copy'
    const meta = add(text, 'div', '')
    meta.className = 'meta'
    const video = item.video || (isFacebookVideo(link) ? {} : null)
    const type = item.clip === 'quote' ? ' · Kutipan' : video ? ' · Video' : item.extraPhotos?.length ? ' · '+imageParts(item).length+' foto' : hasPostImage(item) ? ' · Gambar' : ''
    const source = item.source === 'Web' && link ? new URL(link.url).hostname.replace(/^www\./,'') : item.source
    const site = add(meta, 'span', source + type + (link || item.source==='Lokal' ? '' : ' · Cuplikan saja'))
    if (item.source === 'Web' && !item.clip) addSiteIcon(site,link)
    if (item.offlinePost || (item.source === 'Web' && item.article && link?.key === item.key)) {
      const size = item.offlinePost ? postSize(item.offlinePost) : articleSize(item.article)
      const offline = add(meta,'span','Offline · ' + formatBytes(size))
      offline.title = 'Pilih Baca offline di Koleksi untuk membuka salinan lokal.'
    }
    const start = sourcePosition(item,link)
    if (start != null) add(meta,'span','· Mulai ' + mediaTime(start))
    if (item.source==='Lokal') bindLocalPhoto(entry,item)
    if (pair) meta.append(otherSourceLink(pair,report))
    if (semantic) add(meta,'span','Makna serupa').className = 'semantic-match'
    const date = new Date(item.at)
    if (Number.isFinite(date.getTime())) {
      add(meta, 'time', date.toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'})).dateTime = date.toISOString()
    }
    if (video || storedPreview(item.image) || storedPreview(item.cover)) {
      addPreview(entry, video, video?.thumbnail || item.image || item.cover, Boolean(link), item.cover)
    }
    if (item.clip === 'quote') {
      add(copy,'div',item.quote).className = 'excerpt'
      if (item.customTitle || item.title) add(copy,'div',item.customTitle || item.title).className = 'byline'
    } else if (item.source === 'Web' && item.description && !item.clip && !item.quote) {
      add(copy,'strong',item.customTitle || item.title || item.url).className = 'post-title'
      add(copy,'div',item.description).className = 'excerpt'
    } else {
      const repeatsHost = item.source === 'Web' && link && item.author === new URL(link.url).hostname
      renderDetails(copy, item.clip === 'image' || repeatsHost ? {...item,author:''} : item)
      if (item.quote) add(copy,'div',item.quote).className = 'excerpt quote'
      if (item.description) add(copy,'div',item.description).className = 'excerpt'
    }
    if (parsed.raw && item.note?.toLowerCase().includes(parsed.raw)) add(copy,'div',item.note).className = 'excerpt quote'
    const labels = [...(topics || item.topics || [])]
    if (item.source === 'Web') labels.push('Web')
    if (hasPostImage(item)) labels.push('Foto')
    if (!query && item.source==='Lokal' && item.ocrText) add(copy,'div',item.ocrText.slice(0,90)).className = 'excerpt'
    const position = highlight?.([copy,meta.firstElementChild],copy,item,labels,ocrPart)
    if (position && !video) {
      const photo = entry.querySelector('.photo-preview img')
      const matched = imageParts(item)[position]
      if (photo && storedPreview(matched?.image)) showStoredImage(photo,matched.image)
    }
    if (video && !link) {
      add(entry, 'small', item.source + ' belum menampilkan tautan video saat disimpan.')
    }
  }
}

async function previewStatus(source,prefs,running) {
  const threads = source === 'Threads'
  const button = $(threads ? 'threadsImages' : 'facebookImages')
  const status = $(threads ? 'threadsStatus' : 'status')
  button.hidden = true
  const report = prefs.previewReport
  if (!report || running) return
  if (report.checked) status.textContent += ' · ' + report.restored + '/' + report.checked + ' pratinjau dipulihkan'
  const origins = posterDomains().filter(domain=>report.blocked?.includes(domain)).map(domain=>'https://*.'+domain+'/*')
  if (!origins.length || !items.some(item=>item.source === source && needsPreview(item,parsePost(item.url,source)))) return
  if (await chrome.permissions.contains({origins}).catch(()=>true)) return
  button.hidden = false
  button.title = 'Izinkan Loot membaca gambar dari ' + origins.join(', ') + ' lalu cek ulang ' + source
  button.onclick = async ()=>{
    try {
      if (!await chrome.permissions.request({origins})) return
      button.hidden = true
      await syncAction({action:'syncNow',source,retryPreviews:true})
    } catch { $('syncError').textContent = 'Izin gambar belum tersedia. Periksa izin situs Loot.' }
  }
}

const store = createCollectionStore()
let loading = false
let popupRev = 0
let syncRev = 0
let activeTab
let nativeTimer
let checkedTikTok
function repairCurrentTikTok(tab) {
  if (tab?.incognito || !Number.isInteger(tab?.id) || nativePlatform(tab.url) !== 'TikTok') return
  const link = readTikTok(tab.url)
  if (!link?.url.includes('/video/') || checkedTikTok === link.key) return
  const item = store.getActiveCard(link.key)?.item
  if (!item || sourceAction(item,link) !== 'openNativePost') return
  checkedTikTok = link.key
  chrome.runtime.sendMessage({action:'refreshTikTokPreview',key:link.key,at:item.at,tabId:tab.id}).catch(()=>{})
}
async function showNativeStatus(tab) {
  clearTimeout(nativeTimer)
  const source = nativePlatform(tab?.url)
  const section = $('nativeSync')
  section.hidden = true
  if (!['YouTube','X','TikTok'].includes(source) || tab.incognito || !Number.isInteger(tab.id)) return
  phoneRows.get(source).row.append(section)
  const action = linkPlatforms.get(source).action
  $('nativeSource').textContent = source + ' · ' + action
  let result
  try {
    result = await chrome.tabs.sendMessage(tab.id,{action:'nativeCaptureStatus'},{frameId:0})
  } catch { /* The tab may predate this version or lack site access. */ }
  if (tab !== activeTab || panel.hidden) return
  const messages = {
    ready:'Belum ada klik ' + action + ' yang terdeteksi di tab ini.',
    menu:'Menu terdeteksi. Pilihan Tonton Nanti belum terbaca.',
    missing:'Klik terdeteksi, tetapi tautan postingan belum bisa dipastikan.',
    identifying:'Favorit terdeteksi. Mencocokkan video TikTok…',
    noVideoId:'Favorit terkonfirmasi, tetapi ID video belum terbaca. Buka video dan simpan tautannya lewat klik kanan.',
    waiting:'Klik terdeteksi. Menunggu konfirmasi dari ' + source + '…',
    timeout:'Klik terdeteksi, tetapi konfirmasi dari ' + source + ' belum terbaca.',
    changed:'Postingan atau halaman berubah sebelum konfirmasi.',
    cancelled:'Simpan dibatalkan atau dihapus di ' + source + '.',
    sending:'Terkonfirmasi. Menyimpan ke Loot…',
    failed:'Terkonfirmasi, tetapi Loot gagal menyimpan kartu.',
    saved:'Tersimpan di Loot.'
  }
  const stage = result?.source === source ? result.stage : ''
  section.hidden = !stage || ['saved','ready','cancelled'].includes(stage)
  const time = result?.at ? new Date(result.at).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit',second:'2-digit'}) + ' · ' : ''
  $('nativeStatus').textContent = time + (messages[stage] || 'Loot tidak terhubung. Periksa izin situs dan muat ulang tab.')
  if (['waiting','identifying','sending'].includes(stage) && Date.now()-result.at < 8000) {
    nativeTimer = setTimeout(()=>showNativeStatus(tab),500)
  }
}
let localPrefs = {}
let sessionState = {}

let savingArticle = false
let activeArticleKey
function showArticleAction(tab) {
  const page = parsePost(tab?.url,'Web')
  const button = $('saveArticle')
  activeArticleKey = page?.key
  $('articleCapture').hidden = !page || Boolean(identify(page.url)) || tab.incognito || tab.id == null
  if ($('articleCapture').hidden || savingArticle) return
  const article = store.getActiveCard(page.key)?.item.article
  button.disabled = false
  button.textContent = article ? 'Perbarui salinan offline' : 'Simpan artikel offline'
  $('articleStatus').classList.remove('error')
  $('articleStatus').textContent = article ? 'Offline · ' + formatBytes(articleSize(article)) : ''
}

$('saveArticle').onclick = async ()=>{
  const tab = activeTab
  const status = $('articleStatus')
  const button = $('saveArticle')
  savingArticle = button.disabled = true
  status.classList.remove('error')
  try {
    status.textContent = 'Membaca artikel…'
    const result = await chrome.runtime.sendMessage({action:'saveArticle',tabId:tab.id,url:tab.url})
    if (result.error) {
      status.classList.add('error')
      status.textContent = result.error
      return
    }
    status.textContent = 'Tersimpan · ' + formatBytes(result.bytes)
    button.textContent = 'Perbarui salinan offline'
  } catch {
    status.classList.add('error')
    status.textContent = 'Gagal menyimpan. Buka ulang Loot dan coba lagi.'
  } finally { savingArticle = button.disabled = false }
}

function renderPhoneSync() {
  let busy = false, attention = false
  for (const [source,controls] of phoneRows) {
    const key = phoneKey(source)
    const state = localPrefs[key] || {}
    const checking = Boolean(sessionState[key]?.started)
    controls.button.disabled = checking
    controls.select.value = state.enabled ? String(syncMinutes(state)) : 'off'
    busy ||= checking
    attention ||= Boolean(!checking && state.enabled && state.error)
    const time = checkTime(state.checkedAt)
    const result = state.baseline ? 'Penanda awal dibuat' :
      state.count===0 ? 'Daftar kosong' : state.added + ' baru'
    const progress = source==='TikTok' ? (sessionState[key]?.discovering ? 'Mencari profil…' : 'Membaca Favorit…') : 'Mengecek…'
    controls.status.textContent = checking ? progress : shortError(state.error) ||
      (time ? time + ' · ' + result + (state.partial ? ' · Sebagian' : '') : '')
    controls.status.title = checking ? '' : state.error || (state.partial ? 'Playlist belum dimuat penuh.' : '')
  }
  return {busy,attention}
}

function checkTime(at) {
  if (!at) return ''
  const date = new Date(at)
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})
    : date.toLocaleDateString('id-ID',{day:'numeric',month:'short'})
}

function shortError(message) {
  if (!message) return ''
  if (/^Klik Cek |^Daftar Threads belum terbaca di latar/i.test(message)) return 'Perlu cek manual'
  if (/^Buka .*di browser ini/i.test(message)) return 'Tab daftar belum terbuka'
  if (/^Profil belum terbaca|^Periksa akun/i.test(message)) return 'Periksa akun'
  if (/^Daftar belum lengkap/i.test(message)) return 'Daftar belum lengkap'
  if (/^Buka Favorit|^Daftar belum terbaca/i.test(message)) return 'Daftar belum terbaca'
  return message.split('. ')[0]
}

async function renderSync(tab, savedSnapshot) {
  const current = ++syncRev
  const source = nativePlatform(tab?.url) || identify(tab?.url)
  const firstSyncRow = phoneRows.get(source)?.row || $(source === 'Threads' ? 'threadsSync' : 'sync')
  if (panel.firstElementChild !== firstSyncRow) panel.prepend(firstSyncRow)
  const phone = renderPhoneSync()
  const prefs = localPrefs[facebookSyncKey] || {}
  const running = Boolean(sessionState[facebookSyncKey]?.started)
  $('facebookSavedTab').hidden = running || !prefs.needsPage
  $('check').hidden = !$('facebookSavedTab').hidden
  $('facebookSavedTab').disabled = running
  $('startup').value = prefs.enabled === false ? 'off' : String(syncMinutes(prefs))
  $('check').disabled = running
  const date = checkTime(prefs.checkedAt)
  const result = prefs.repairOnly
    ? (prefs.repaired ? prefs.repaired + ' tautan ditemukan' : 'Tautan belum ditemukan')
    : [prefs.added + ' baru', prefs.repaired && prefs.repaired + ' diperbaiki',
        prefs.baseline && 'Penanda awal dibuat']
      .filter(Boolean).join(' · ')
  $('status').textContent = running ? 'Mengecek…' : shortError(prefs.error) ||
    (date && prefs.undated != null ? date + ' · ' + result : '')
  $('status').title = prefs.error || (prefs.baseline
    ? 'Simpanan sebelumnya belum ditemukan. Simpanan tanpa tanggal di atas penanda akan masuk pada pengecekan berikutnya.'
    : 'Loot mengecek postingan di atas simpanan terakhir yang dikenali di Facebook.')
  const threads = localPrefs[threadsSyncKey] || {}
  const run = sessionState[threadsSyncKey]
  const checking = Boolean(run?.started)
  const progress = run?.temporary && run.tabId != null ? 'Membaca Tersimpan di tab sementara…' : 'Mengecek simpanan Threads…'
  const top = sessionState[threadsTopKey]
  let topExists = false
  if (top && !checking && Date.now()-top.record.at <= 15*60000) {
    if (savedSnapshot) topExists = Boolean(savedSnapshot[top.record.key])
    else if (store.hasActive(top.record.key)) topExists = true
    else {
      const record = await chrome.storage.local.get(top.record.key)
      if (current !== syncRev) return
      topExists = Boolean(record[top.record.key])
    }
  }
  const canRecover = top && !checking && !topExists && Date.now()-top.record.at <= 15*60000
  $('threadsTop').hidden = !canRecover
  if (canRecover) {
    $('threadsTop').textContent = 'Ambil 1 teratas dari ' + top.record.author
    $('threadsTop').title = top.record.title || top.record.url
    $('threadsTop').onclick = ()=>syncAction({action:'acceptThreadsTop',source:'Threads',id:top.id})
  }
  $('threadsStartup').value = threads.enabled === false ? 'off' : String(syncMinutes(threads))
  $('threadsCheck').disabled = checking
  const checked = checkTime(threads.checkedAt)
  const summary = canRecover ? 'Waktu simpan tidak tersedia.' : threads.baseline ? 'Penanda awal dibuat' :
    threads.empty ? 'Belum ada simpanan' : threads.added + ' baru' + (threads.count ? ' dari ' + threads.count : '') +
    (threads.existingTab ? ' · dari tab terbuka' : '')
  const lastError = shortError(threads.error)
  $('threadsStatus').textContent = checking ? progress : lastError ||
    (checked ? checked + ' · ' + summary : '')
  $('threadsStatus').title = threads.error || (threads.baseline
    ? 'Simpan di aplikasi Threads, lalu cek lagi untuk mengambil postingan baru.'
    : 'Loot membaca hingga 50 postingan teratas di Tersimpan Threads.')
  const busy = running || checking || phone.busy
  toggle.setAttribute('aria-busy',String(busy))
  $('syncLabel').textContent = busy ? 'Mengecek…' : 'Sync'
  await Promise.all([previewStatus('Facebook',prefs,running),previewStatus('Threads',threads,checking)])
  if (current !== syncRev) return
  const attention = phone.attention || !running && (prefs.error || prefs.needsPage || !$('facebookImages').hidden) ||
    !checking && (lastError || canRecover || !$('threadsImages').hidden)
  $('syncNotice').hidden = !attention
  const label = busy ? 'Sync sedang berjalan' : 'Sync simpanan media sosial'
  toggle.title = label + (attention ? ' · Perlu perhatian' : '')
  toggle.setAttribute('aria-label',toggle.title)
}

async function render() {
  const current = ++popupRev
  loading = true
  const [[tab], saved, session] = await Promise.all([
    chrome.tabs.query({active:true, currentWindow:true}),
    chrome.storage.local.get(null), chrome.storage.session.get([...popupSyncKeys,threadsTopKey])
  ])
  if (current !== popupRev) return
  loading = false
  activeTab = tab
  if (!panel.hidden) showNativeStatus(tab)
  localPrefs = Object.fromEntries(popupSyncKeys.map(key=>[key,saved[key]]))
  sessionState = {...session}
  store.replace(saved)
  items = store.activeItems
  searchIndex = store.activeIndex
  pairs = store.pairs
  updateList()
  repairCurrentTikTok(tab)
  showArticleAction(tab)
  updateCaptureMenu()
  await renderSync(tab, saved)
  if (tab?.id != null && await chrome.action?.getBadgeText({tabId:tab.id}).catch(()=>'') === '!') {
    const reason = await chrome.action.getTitle({tabId:tab.id}).catch(()=>'')
    if (reason && current === popupRev) $('error').textContent = reason
  }
}

$('quickRandom').onclick = ()=>renderList(true)
sourceFilter.onchange = ()=>{
  pickedKey = undefined
  renderList()
}
$('back').onclick = ()=>{
  pickedKey = undefined
  renderList()
  $('quickRandom').focus()
}
async function syncAction(message) {
  const button = phoneRows.get(message.source)?.button ||
    $(message.source === 'Threads' ? 'threadsCheck' : message.action === 'syncWithTab' ? 'facebookSavedTab' : 'check')
  button.disabled = true
  try {
    if (chrome.scripting?.registerContentScripts && lootSites[message.source] &&
        (message.action==='syncNow' || message.action==='syncWithTab' || message.enabled)) {
      if (!await sourceAccess.enable(message.source)) {
        $('syncError').textContent='Izinkan situs ini untuk membaca simpanannya.'
        button.disabled=false
        return
      }
    }
    const result = await chrome.runtime.sendMessage(message)
    $('syncError').textContent = result.error || ''
  } catch {
    $('syncError').textContent = 'Buka ulang Loot lalu coba lagi.'
  }
  await render()
}
function bindSchedule(select,source) {
  for (const minutes of syncIntervals) {
    select.add(new Option(minutes ? 'Setiap ' + minutes + ' menit' : 'Saat browser dibuka',String(minutes)))
  }
  select.add(new Option('Nonaktif','off'))
  select.onchange = ()=>syncAction({action:'syncPreference',source,enabled:select.value !== 'off',
    intervalMinutes:select.value === 'off' ? undefined : Number(select.value)})
}
bindSchedule($('startup'),'Facebook')
bindSchedule($('threadsStartup'),'Threads')
for (const [source,list] of phoneLists) {
  const row = document.createElement('section')
  row.className = 'sync'
  row.id = source.toLowerCase() + 'Sync'
  row.setAttribute('aria-label',source)
  const head = add(row,'div','')
  head.className = 'platform'
  const meta = add(head,'div','')
  add(meta,'strong',source)
  const button = add(head,'button','Cek')
  add(button,'span',' ' + source).className = 'sr-only'
  button.id = source.toLowerCase() + 'Check'
  button.title = 'Cek ' + list + ' lewat tab sementara tanpa memindahkan fokus.'
  const status = add(meta,'span','')
  status.setAttribute('role','status')
  if (source==='TikTok') button.title = 'Cek Favorit TikTok. Loot membuka tab aktif sementara jika perlu.'
  button.onclick = ()=>syncAction({action:'syncNow',source,tabId:source==='TikTok' ? activeTab?.id : undefined})
  const select = add(add(schedules,'label',source),'select','')
  select.id = source.toLowerCase() + 'Startup'
  select.setAttribute('aria-label','Jadwal sync ' + source)
  bindSchedule(select,source)
  select.value = 'off'
  phoneRows.set(source,{row,button,status,select})
  $('syncError').before(row)
}
for (const row of panel.querySelectorAll('.sync')) {
  row.querySelector('.platform').prepend(sourceIcon(row.getAttribute('aria-label')))
}
$('check').onclick = () => syncAction({action:'syncNow', source:'Facebook'})
$('threadsCheck').onclick = () => syncAction({action:'syncNow', source:'Threads', allowTemporaryTab:true})
$('facebookSavedTab').onclick = () => syncAction({action:'syncWithTab', source:'Facebook'})
meaningSearch.bindInput($('search'),()=>searchIndex.length,()=>{ pickedKey = undefined; renderList() })
chrome.storage.onChanged.addListener((changes,area)=>{
  if (!store.loaded || loading) {
    if (area==='session' && [...popupSyncKeys,threadsTopKey].some(key=>Object.hasOwn(changes,key))) render()
    else if (area==='local' && Object.keys(changes).some(key=>popupSyncKeys.includes(key) || !key.startsWith('loot:'))) render()
    return
  }
  if (area==='session') {
    let relevant = false
    for (const key of [...popupSyncKeys,threadsTopKey]) {
      if (!Object.hasOwn(changes,key)) continue
      relevant = true
      if (changes[key].newValue === undefined) delete sessionState[key]
      else sessionState[key] = changes[key].newValue
    }
    if (relevant) renderSync(activeTab)
    return
  }
  if (area==='local') {
    let syncChanged = false
    for (const key of popupSyncKeys) {
      if (!Object.hasOwn(changes,key)) continue
      syncChanged = true
      localPrefs[key] = changes[key].newValue
    }
    const diff = store.apply(changes)
    if (activeArticleKey && Object.hasOwn(changes,activeArticleKey)) showArticleAction(activeTab)
    if (diff.activeChanged) {
      updateCaptureMenu()
      items = store.activeItems
      searchIndex = store.activeIndex
      pairs = store.pairs
      updateList()
    }
    const topKey = sessionState[threadsTopKey]?.record?.key
    if (syncChanged || diff.activeChanged || (topKey && Object.hasOwn(changes,topKey))) renderSync(activeTab)
  }
})
const updateCaptureMenu = bindCaptureMenu()
render()
