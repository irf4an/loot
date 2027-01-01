const $ = id => document.getElementById(id)
const cards = $('cards')
const cardWindow = createCardWindow(cards,entry=>makeCard(entry),node=>{
  missingCovers?.unobserve(node)
  if (nearbyImages) for (const img of node.querySelectorAll('img')) nearbyImages.unobserve(img)
},sameCard)

const store = createCollectionStore({withTrash:true,withSmartHints:true})
const webFilter = $('filters').querySelector('[data-source="Web"]')
for (const name of linkPlatforms.keys()) {
  const button = document.createElement('button')
  button.dataset.source = name
  button.textContent = name
  button.hidden = true
  webFilter.before(button)
}
for (const button of $('filters').children) button.prepend(sourceIcon(button.dataset.source))
const smartIndex = createSmartIndex()
let smartDirty = false
let loading = false
let changeSeq = 0
const keySeq = new Map()

function sameCard(a,b) {
  if (a.transcriptMatch !== b.transcriptMatch || a.otherTranscriptMatch !== b.otherTranscriptMatch) return false
  if(a.semantic!==b.semantic || a.ocrPart!==b.ocrPart || !sameValue(a.labels,b.labels) || !sameValue(a.pair,b.pair)) return false
  if(a.item===b.item) return true
  const {lastOpenedAt:oldTime,sortAt:oldOrder,...oldItem}=a.item
  const {lastOpenedAt:newTime,sortAt:newOrder,...newItem}=b.item
  return sameValue(oldItem,newItem)
}
const dateFormat = new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric'})
let items = []
let source = ''
let revision = 0
let index = []
let results = []
let smartGroups = []
let activeGroup
let previousPick
let highlight
const meaningSearch = createSemanticSearch($('semanticToggle'),render)
const transcriptSearch = createTranscriptSearch(render)

function feedback(text, error = false) {
  $('status').classList.toggle('error',error)
  $('status').textContent = text
}

async function request(message) {
  const result = await chrome.runtime.sendMessage(message)
  if (result.error) throw Error(result.error)
  return result
}

let confirmationPending = false
function confirmAction(title, detail, action, danger = false) {
  // close() clears .open synchronously but dispatches 'close' on a later frame.
  // Reusing the same dialog earlier could deliver one answer to two operations.
  if (confirmationPending) return Promise.resolve(false)
  const dialog = $('prompt')
  $('promptTitle').textContent = title
  $('promptText').textContent = detail
  $('confirm').textContent = action
  $('confirm').classList.toggle('danger',danger)
  dialog.returnValue = 'cancel'
  return new Promise(resolve=>{
    dialog.showModal()
    confirmationPending = true
    dialog.addEventListener('close',()=>{
      confirmationPending = false
      resolve(dialog.returnValue === 'confirm')
    },{once:true})
  })
}

let activeItems = []
let pairs = new Map()
let trashItems = []
let trashView = false
let selecting = false
const selection = new Set()
let visibleSelection = 0
const updateBulkSummary = createSelectionSummaryDialog(chosen)
const collectionTools = createCollectionTools()
const explorer = createExplorer()
const postLibrary = createPostLibrary()

function updateSelection() {
  $('selection').hidden = !selecting
  $('selectMode').hidden = selecting
  $('selectMode').disabled = !results.length
  $('random').hidden = selecting || trashView
  $('bulkRestore').hidden = !trashView
  const hidden = selection.size - visibleSelection
  $('bulkCollect').hidden = trashView
  $('bulkOffline').hidden = trashView
  $('bulkOffline').disabled = postLibrary.busy || !selection.size || hidden > 0
  $('exploreActions').hidden = selecting || trashView
  $('bulkCollect').disabled = !selection.size || hidden > 0
  $('checkLinks').disabled = selecting && (!selection.size || hidden > 0)
  $('bulkRestore').disabled = $('bulkRemove').disabled = !selection.size || hidden > 0
  $('bulkRemove').textContent = trashView ? 'Hapus permanen' : 'Pindahkan ke Sampah'
  $('selectedCount').textContent = selection.size + ' dipilih'
  $('hiddenSelection').hidden = !hidden
  $('hiddenCount').textContent = hidden + ' di luar filter.'
  $('selectionHint').textContent = hidden
    ? trashView ? 'Tampilkan semua pilihan sebelum memulihkan atau menghapus.' :
      'Poin mencakup semua pilihan. Tampilkan semua sebelum memindahkan ke Sampah.'
    : trashView ? '' : selection.size ? 'Poin diambil dari teks simpanan tanpa catatan pribadi.' :
      'Pilih simpanan untuk mengambil poin penting beserta sumbernya.'
  $('bulkSummarize').textContent = selection.size ? 'Ambil poin (' + selection.size + ')' : 'Ambil poin'
  $('selectLabel').textContent = 'Pilih semua hasil (' + results.length + ')'
  $('selectAll').disabled = !results.length
  $('selectAll').checked = Boolean(results.length && visibleSelection === results.length)
  $('selectAll').indeterminate = Boolean(visibleSelection && visibleSelection < results.length)
  updateBulkSummary(selecting && !trashView, selection.size)
}

async function manage(action, targets, card) {
  const count = targets.length
  if (!count) return
  const first = targets[0]
  const name = count === 1 ? '“' + (first.customTitle || first.headline || first.title || first.author || first.source).slice(0,100) + '”' : count + ' simpanan'
  const position = Number(card?.dataset.position || 0)
  const scope = action === 'clear' ? '' : count === 1 ? ' dari ' + first.source : source ? ' dari ' + source : ''
  if (action === 'purgeItems') {
    if (!await confirmAction('Hapus permanen?',name + scope + ' akan dihapus dari Loot. Tindakan ini tidak bisa dibatalkan.', 'Hapus permanen',true)) return
  } else if (action === 'clear') {
    if (!await confirmAction('Hapus semua simpanan?', 'Seluruh ' + count + ' simpanan dari semua sumber akan masuk Sampah selama 30 hari. File cadangan hanya tersedia jika kamu sudah mengunduhnya.', 'Pindahkan semua',true)) return
  } else if (action === 'trashItems') {
    if (!await confirmAction('Pindahkan ke Sampah?',name + scope + ' bisa dipulihkan selama 30 hari. Simpanan di sumber asli tetap ada.', 'Pindahkan',true)) return
  }
  try {
    const result = await request({action,keys:targets.map(item=>item.key)})
    selecting = false
    selection.clear()
    await (action === 'clear' ? refresh() : refresh(targets.map(item=>item.key)))
    feedback(result.count + ' simpanan ' + (action === 'purgeItems' ? 'dihapus permanen.' :
      action === 'restoreItems' ? 'kembali ke Koleksi.' : 'dipindahkan ke Sampah.'))
    const next = cardWindow.at(position) || cards.lastElementChild
    const focus = next?.querySelector('a[href],summary') || $('trashToggle')
    focus.focus({preventScroll:true})
  } catch (error) { await refresh(); feedback(error.message,true) }
}

function toggleSelection(enabled) {
  selecting = enabled
  selection.clear()
  render()
  $(enabled ? 'selectAll' : $('selectMode').disabled ? 'query' : 'selectMode').focus()
}

$('selectMode').onclick = ()=>toggleSelection(true)
$('cancelSelect').onclick = ()=>toggleSelection(false)
$('revealSelection').onclick = ()=>{
  resetFilters()
  rebuildSmartGroups()
  render()
  $('selectAll').focus()
}
$('selectAll').onchange = ()=>{
  const checked = $('selectAll').checked
  for (const {item} of results) {
    if (checked) selection.add(item.key)
    else selection.delete(item.key)
  }
  visibleSelection = checked ? results.length : 0
  for (const box of cards.querySelectorAll('.choose input')) box.checked = checked
  updateSelection()
}
function chosen() {
  return items.filter(item=>selection.has(item.key))
}
$('bulkRemove').onclick = ()=>!$('bulkRemove').disabled && manage(trashView ? 'purgeItems' : 'trashItems',chosen())
$('bulkRestore').onclick = ()=>!$('bulkRestore').disabled && manage('restoreItems',chosen())

$('trashToggle').onclick = ()=>{
  trashView = !trashView
  selecting = false
  selection.clear()
  resetFilters()
  feedback('')
  displayItems()
}

async function storageUsage() {
  postLibrary.settings()
  function showSize(id,label,size) {
    const amount = document.createElement('strong')
    amount.textContent = size
    $(id).replaceChildren(label+' ',amount)
  }
  const local = chrome.storage.local
  const limit = local.QUOTA_BYTES
  try {
    const bytes = await local.getBytesInUse(null)
    $('quota').hidden = !limit
    if (limit) {
      $('quota').max = limit
      $('quota').value = bytes
    }
    showSize('usage','Data ekstensi',formatBytes(bytes) + (limit ? ' dari ' + formatBytes(limit) : ''))
  } catch {
    $('quota').hidden = true
    $('usage').textContent = 'Ukuran penyimpanan belum terbaca.'
  }
  try {
    showSize('mediaUsage','Gambar termasuk Sampah',formatBytes(await mediaUsage()))
  } catch {
    $('mediaUsage').textContent = 'Ukuran gambar lokal belum terbaca.'
  }
  // A copy belongs to exactly one Web URL. Count live references even if
  // the worker is still pruning the old payload after a replacement.
  const sum = (bytes,item)=>item.article ? bytes + articleSize(item.article) : bytes
  const bytes = activeItems.reduce(sum,0) + trashItems.reduce(sum,0)
  showSize('articleUsage','Artikel offline termasuk Sampah',formatBytes(bytes))
  // Identical subtitles share one payload even across active and trashed videos.
  const refs = new Set()
  let subtitleBytes = 0
  for (const items of [activeItems,trashItems]) {
    for (const {transcript} of items) {
      if (!isTranscriptRef(transcript) || refs.has(transcript)) continue
      refs.add(transcript)
      subtitleBytes += Number(transcript.split(':')[1])
    }
  }
  showSize('transcriptUsage','Transkrip termasuk Sampah',formatBytes(subtitleBytes))
}

function settingsState() {
  $('storageInfo').textContent = activeItems.length + ' simpanan aktif · ' + trashItems.length +
    ' di Sampah. Cadangan JSON hanya berisi simpanan aktif.'
  $('clear').disabled = $('backupFirst').disabled = !activeItems.length
  if ($('settingsDialog').open) renderImageScan()
}
$('batterySaver').onchange = $('visionEnabled').onchange = $('ocrEnabled').onchange = async event=>{
  const box = event.target
  box.disabled = true
  $('ocrStatus').textContent = ''
  try {
    const action = {ocrEnabled:'ocrPreference',visionEnabled:'visionPreference',batterySaver:'batteryPreference'}[box.id]
    await request({action,enabled:box.checked})
  } catch {
    box.checked = !box.checked
    $('ocrStatus').textContent = 'Pengaturan gambar gagal disimpan. Coba lagi.'
  } finally { box.disabled = false; renderImageScan() }
}

$('settings').onclick = ()=>{
  setImportView(false)
  settingsState()
  sourceAccess.render()
  showBookmarkSettings()
  storageUsage()
  $('backupStatus').textContent = ''
  $('settingsDialog').showModal()
  refreshIdleScan()
  updateImageScan('imageScanStatus')
}
$('closeSettings').onclick = ()=>$('settingsDialog').close()
$('settingsDialog').addEventListener('close',()=>{ $('postManager').open = false })
const importTabs = [...$('importTabs').querySelectorAll('[role=tab]')]
let settingsScroll = 0
function selectImportTab(tab) {
  for (const button of importTabs) {
    const selected = button === tab
    button.setAttribute('aria-selected',String(selected))
    button.tabIndex = selected ? 0 : -1
    $(button.getAttribute('aria-controls')).hidden = !selected
  }
  $('settingsDialog').scrollTop = 0
  tab.focus({preventScroll:true})
  $(tab.getAttribute('aria-controls')).dispatchEvent(new Event('showimport'))
}
function setImportView(open) {
  $('settingsMain').hidden = open
  $('backToSettings').hidden = $('platformSources').hidden = !open
  $('settingsTitle').textContent = open ? 'Impor media sosial' : 'Pengaturan'
  if (open) selectImportTab(importTabs.find(tab=>tab.tabIndex===0))
  else {
    for (const tab of importTabs) $(tab.getAttribute('aria-controls')).hidden = true
    for (const button of $('platformSources').querySelectorAll('.api-toggle')) {
      button.setAttribute('aria-expanded','false')
      $(button.getAttribute('aria-controls')).hidden = true
    }
  }
}
$('socialImport').onclick = ()=>{
  settingsScroll = $('settingsDialog').scrollTop
  setImportView(true)
}
$('backToSettings').onclick = ()=>{
  setImportView(false)
  $('settingsDialog').scrollTop = settingsScroll
  $('socialImport').focus({preventScroll:true})
}
$('settingsDialog').addEventListener('cancel',event=>{
  if ($('platformSources').hidden) return
  event.preventDefault()
  $('backToSettings').click()
})
$('importTabs').onclick = event=>{
  const tab = event.target.closest('[role=tab]')
  if (tab && tab.tabIndex!==0) selectImportTab(tab)
}
$('importTabs').onkeydown = event=>{
  const index = importTabs.indexOf(event.target)
  const last = importTabs.length - 1
  const next = {ArrowLeft:index===0 ? last : index-1,ArrowRight:index===last ? 0 : index+1,Home:0,End:last}
  if (index<0 || !Object.hasOwn(next,event.key)) return
  event.preventDefault()
  selectImportTab(importTabs[next[event.key]])
}
$('platformSources').addEventListener('click',event=>{
  const button = event.target.closest('.api-toggle')
  if (!button) return
  const panel = $(button.getAttribute('aria-controls'))
  panel.hidden = !panel.hidden
  button.setAttribute('aria-expanded',String(!panel.hidden))
})
$('clear').onclick = ()=>{
  $('settingsDialog').close()
  manage('clear',activeItems)
}

function add(parent, tag, text, className) {
  const element = document.createElement(tag)
  element.textContent = text
  if (className) element.className = className
  parent.append(element)
  return element
}

// Both layouts reuse the same cards, including current selection and search marks.
const viewKey = 'loot:collectionView'
function applyView(value) {
  cards.dataset.view = value === 'gallery' ? 'gallery' : 'compact'
  cardWindow.schedule()
  for (const button of $('views').children) {
    button.setAttribute('aria-pressed',String(button.id === cards.dataset.view))
  }
}
for (const button of $('views').children) {
  button.onclick = async ()=>{
    applyView(button.id)
    try { await chrome.storage.local.set({[viewKey]:button.id}) }
    catch { feedback('Pilihan tampilan belum tersimpan. Cek ruang penyimpanan.',true) }
  }
}

// Reuse the same controls across breakpoints, including any active selection.
const wideLibrary = window.matchMedia?.('(min-width: 1120px)')
const sideNavigation = window.matchMedia?.('(min-width: 820px)')
const browseKey = 'loot:browseCollapsed'
const filtersKey = 'loot:filtersCollapsed'
const collapsedPanels = {[browseKey]:false,[filtersKey]:false}
let inlineFiltersOpen = false
function setPanel(toggle,panel,hidden,label) {
  panel.hidden = hidden
  toggle.setAttribute('aria-expanded',String(!hidden))
  toggle.title = (hidden ? 'Buka ' : 'Tutup ') + label
  toggle.setAttribute('aria-label',toggle.title)
}
function arrangeLibrary() {
  const focused = document.activeElement
  const tools = document.querySelector('.tools')
  const side = sideNavigation?.matches ?? true
  const wide = wideLibrary?.matches
  const right = $('showFilters')
  const moved = focused === right || $('browse').contains(focused) || $('advanced').contains(focused) || tools.contains(focused)
  if (side && !$('browse').contains($('smart'))) {
    tools.before($('browse'))
    $('browse').append($('manual'),$('smart'))
  } else if (!side && !$('advanced').contains($('smart'))) {
    tools.after($('browse'))
    $('advanced').append($('manual'),$('smart'))
  }
  $('toggleBrowse').hidden = !side
  setPanel($('toggleBrowse'),$('browse'),side && collapsedPanels[browseKey],'filter sumber')
  setPanel(right,$('advanced'),wide ? collapsedPanels[filtersKey] : !inlineFiltersOpen,'filter')
  if (wide) {
    if (tools.contains(right)) $('advanced').before(right)
    const resetParent = $('advanced').hidden ? $('views').parentElement : $('filterHeading')
    if ($('reset').parentElement !== resetParent) resetParent.append($('reset'))
  } else {
    if (!tools.contains(right)) $('views').before(right)
    if (!side) $('browse').append($('reset'))
    else right.before($('reset'))
  }
  updateFilterLabel()
  cardWindow.schedule()
  if (focused === $('toggleBrowse') && !side) {
    $('filters').querySelector('[aria-pressed=true]').focus({preventScroll:true})
  } else if (moved) {
    if ($('browse').hidden && $('browse').contains(focused)) $('toggleBrowse').focus({preventScroll:true})
    else if (focused.closest('[hidden]')) right.focus({preventScroll:true})
    else focused.focus({preventScroll:true})
  }
}
for (const breakpoint of [wideLibrary,sideNavigation]) {
  breakpoint?.addEventListener?.('change',arrangeLibrary)
}
arrangeLibrary()
function applyPanel(key,value) {
  if (collapsedPanels[key] === (value === true)) return
  collapsedPanels[key] = value === true
  arrangeLibrary()
}
async function togglePanel(key) {
  applyPanel(key,!collapsedPanels[key])
  try { await chrome.storage.local.set({[key]:collapsedPanels[key]}) }
  catch { feedback('Pilihan panel belum tersimpan. Cek ruang penyimpanan.',true) }
}
$('toggleBrowse').onclick = ()=>togglePanel(browseKey)
$('showFilters').onclick = ()=>{
  if (wideLibrary?.matches) return togglePanel(filtersKey)
  inlineFiltersOpen = !inlineFiltersOpen
  arrangeLibrary()
}

function updateFilterLabel() {
  const selected = ['orderBy','topic','kind','period'].map($).filter(el=>el.value)
    .map(el=>el.id === 'period' && el.value === 'custom' ?
      [$('from').value || 'Awal',$('until').value || 'Sekarang'].join(' – ') :
      el.selectedOptions[0].textContent)
  if ($('favorites').getAttribute('aria-pressed') === 'true') selected.unshift('Favorit')
  for (const id of ['opens','deadLinks']) {
    if ($(id).getAttribute('aria-pressed') === 'true') selected.unshift($(id).textContent)
  }
  if (collectionTools.active && $('advanced').contains($('manual'))) selected.unshift(collectionTools.active)
  if (!trashView && $('gems').getAttribute('aria-pressed') === 'true') selected.unshift('Lama tak dibuka')
  if (activeGroup && $('advanced').contains($('smart'))) selected.unshift(activeGroup.name)
  $('filterCount').textContent = selected.length || ''
  const hiddenFilters = $('advanced').hidden ? selected : []
  $('applied').textContent = wideLibrary?.matches ? '' : hiddenFilters.join(' · ')
  const context = $('browse').hidden ? [source,collectionTools.active,activeGroup?.name] : []
  if (wideLibrary?.matches) context.push(...hiddenFilters)
  const scope = context.filter(Boolean).join(' · ')
  $('browseScope').textContent = scope
  $('browseScope').title = scope
}

// Keep keyboard focus on the trigger when its action opens a dialog.
function dismissActions(restoreFocus) {
  const open = document.querySelector('details[open]')
  if (!open || !open.querySelector('.menu')) return
  open.open = false
  if (restoreFocus) open.querySelector('summary').focus({preventScroll:true})
}
document.addEventListener('click',event=>{
  const open = document.querySelector('details[open]')
  if (open && !open.contains(event.target)) dismissActions(false)
  else if (event.target.closest('.menu button')) dismissActions(true)
},true)
document.addEventListener('focusin',event=>{
  if (!event.target.closest('details')) dismissActions(false)
})
document.addEventListener('toggle',event=>{
  const actions = event.target
  if (!actions.matches('details[open]')) return
  const menu = actions.querySelector('.menu')
  if (!menu) return
  const trigger = actions.querySelector('summary').getBoundingClientRect()
  const below = window.innerHeight - trigger.bottom
  const above = trigger.top
  actions.classList.toggle('above',below < menu.scrollHeight + 12 && above > below)
  const offset = Math.max(0,menu.offsetWidth + 8 - trigger.right)
  menu.style.right = -offset + 'px'
},true)

function personalButton(button,item,field,description) {
  const active = Boolean(item[field])
  button.title = field === 'pinned' ? (active ? 'Lepas sematan' : 'Sematkan') :
    field === 'standalone' ? (active ? 'Kelompokkan otomatis' : 'Pisahkan sumber') :
    (active ? 'Hapus dari favorit' : 'Jadikan favorit')
  button.setAttribute('aria-label',button.title + ' · ' + description)
  button.setAttribute('aria-pressed',String(active))
  button.onclick = async ()=>{
    const keyboard = button.closest('details').querySelector('summary').matches(':focus-visible')
    button.disabled = true
    try {
      await request({action:'updatePersonal',key:item.key,field,value:!active})
      await refresh([item.key])
      if (keyboard) {
        const position = results.findIndex(card=>card.item.key === item.key)
        const next = cardWindow.at(position)?.querySelector('summary') || $('query')
        next.focus()
      }
    } catch (error) { feedback(error.message,true) }
    finally { button.disabled = false }
  }
}

function cardMenuLinks(item,pair) {
  const links = new Map()
  for (const card of pair ? [item,pair.other] : [item]) {
    const other = card === item ? pair?.other : item
    for (const {url,sources} of extractCardLinks(card)) {
      if (other && parsePost(url,other.source)?.key === other.key) continue
      const label = (pair ? card.source + ' · ' : '') + sources.join(', ')
      if (links.has(url)) links.get(url).label += ' · ' + label
      else links.set(url,{url,label,key:card.key,at:card.at})
    }
  }
  return links
}

function openCardLinks(originKey,links) {
  const dialog = $('linksDialog')
  const list = $('cardLinks')
  list.replaceChildren()
  for (const {url,label,key,at} of links.values()) {
    const row = add(list,'li','')
    add(row,'small',label)
    const address = add(row,'bdi',url)
    address.dir = 'ltr'
    address.id = 'linkUrl' + list.childElementCount
    const actions = add(row,'div','','actions')
    const status = add(actions,'span','')
    status.setAttribute('role','status')
    const copy = add(actions,'button','Salin')
    const post = parsePost(url,identify(url))
    const saved = store.hasActive(parsePost(url,'Web').key) || (post && store.hasActive(post.key))
    const save = add(actions,'button',saved ? 'Tersimpan' : 'Simpan sebagai Web','primary')
    save.disabled = Boolean(saved)
    for (const button of [copy,save]) button.setAttribute('aria-describedby',address.id)
    function report(text,error = false) {
      status.classList.toggle('error',error)
      status.textContent = text
    }
    copy.onclick = async ()=>{
      try {
        await navigator.clipboard.writeText(url)
        report('Tautan disalin.')
      } catch { report('Gagal menyalin. Pilih URL lalu salin secara manual.',true) }
    }
    save.onclick = async ()=>{
      save.disabled = true
      let result
      try {
        result = await request({action:'saveCardLink',key,at,url})
      } catch (error) {
        save.disabled = false
        report(error.message,true)
        return
      }
      if (result.inTrash) {
        save.textContent = 'Di Sampah'
        report('Tautan ada di Sampah. Pulihkan dari sana.')
        return
      }
      save.textContent = 'Tersimpan'
      report(result.duplicate ? 'Sudah ada di Koleksi.' : 'Kartu Web disimpan.')
      await refresh([result.key]).catch(()=>report('Tersimpan. Muat ulang Koleksi untuk melihatnya.'))
    }
  }
  dialog.onclose = ()=>{
    if (dialog.open) return
    list.replaceChildren()
    const position = results.findIndex(card=>card.item.key === originKey)
    const next = cardWindow.at(position)?.querySelector('summary') || $('query')
    next.focus({preventScroll:true})
  }
  dialog.showModal()
  list.scrollTop = 0
}
$('closeLinks').onclick = ()=>$('linksDialog').close()

const cardSummarizer = createCardSummarizer()
let summaryItem
let summaryOther
let summaryPointsText = []
let summaryController

async function openSummary(item, pair, includeNotes = false) {
  summaryController?.abort()
  const controller = new AbortController()
  summaryController = controller
  summaryItem = item
  summaryOther = pair?.other
  summaryPointsText = []
  const optIn = $('summaryIncludeNote')
  $('summaryNoteOption').hidden = !(item.note || pair?.other?.note)
  optIn.checked = includeNotes
  optIn.onchange = ()=>openSummary(item,pair,optIn.checked)
  $('summaryNotice').hidden = true
  $('summaryEngine').hidden = true
  $('summaryEngine').textContent = ''
  $('summaryMeta').textContent = item.source
  $('summaryStatus').textContent = 'Menyusun ringkasan lokal…'
  $('summaryPoints').replaceChildren()
  $('summaryFacts').hidden = true
  $('summaryFacts').textContent = ''
  $('copySummary').disabled = $('saveSummaryNote').disabled = true
  if (!$('summaryDialog').open) $('summaryDialog').showModal()
  try {
    const result = await cardSummarizer.summarize(item, pair, controller.signal, includeNotes)
    if (!result || controller.signal.aborted || summaryItem?.key !== item.key) return
    const notices = [...result.input.notices]
    if (result.input.skippedOCR) notices.push('Teks gambar yang kurang jelas dilewati.')
    if (result.input.sources.includes('Transkrip')) notices.push('Menggunakan transkrip yang dilampirkan ke video.')
    else if (item.video || isFacebookVideo(parsePost(item.url,item.source))) notices.push('Isi video tidak dianalisis.')
    $('summaryNotice').textContent = notices.join(' ')
    $('summaryNotice').hidden = !notices.length
    $('summaryEngine').textContent = result.engineLabel
    $('summaryEngine').hidden = false
    $('summaryMeta').textContent = [item.source, ...result.input.sources,
      result.input.charCount.toLocaleString('id-ID') + ' karakter'].join(' · ')
    $('summaryPoints').replaceChildren()
    for (const point of result.points) add($('summaryPoints'), 'li', point)
    const facts = []
    if (result.input.visualLabels.length) facts.push('Perkiraan objek: ' + result.input.visualLabels.join(', '))
    if (result.input.domains.length) facts.push('Tautan disebut: ' + result.input.domains.join(', '))
    $('summaryFacts').textContent = facts.join(' · ')
    $('summaryFacts').hidden = !facts.length
    $('summaryStatus').textContent = result.browserNote || (result.points.length ? '' :
      !includeNotes && !$('summaryNoteOption').hidden ? 'Belum ada teks lain yang cukup untuk diringkas.' :
        'Tidak ada poin yang bisa diringkas.')
    summaryPointsText = result.points
    $('copySummary').disabled = $('saveSummaryNote').disabled = !result.points.length
  } catch {
    if (!controller.signal.aborted && summaryItem?.key === item.key) {
      $('summaryStatus').textContent = 'Ringkasan belum bisa dibuat. Coba lagi.'
    }
  }
}

function closeSummary(restoreFocus = true) {
  summaryController?.abort()
  summaryController = null
  cardSummarizer.dispose()
  const key = summaryItem?.key
  summaryItem = null
  summaryOther = null
  $('summaryIncludeNote').onchange = null
  $('summaryIncludeNote').checked = false
  summaryPointsText = []
  if ($('summaryDialog').open) $('summaryDialog').close()
  if (restoreFocus && $('articleDialog').open) return $('summarizeArticle').focus({preventScroll:true})
  if (restoreFocus && key) {
    const position = results.findIndex(card=>card.item.key === key)
    const next = cardWindow.at(position)?.querySelector('summary') || $('query')
    next.focus({preventScroll:true})
  }
}

$('closeSummary').onclick = ()=>closeSummary(true)
$('summaryDialog').oncancel = event=>{ event.preventDefault(); closeSummary(true) }
$('copySummary').onclick = async ()=>{
  if (!summaryPointsText.length) return
  try {
    await navigator.clipboard.writeText(summaryPointsText.map(point=>'• ' + point).join('\n'))
    $('summaryStatus').textContent = 'Ringkasan disalin.'
  } catch {
    $('summaryStatus').textContent = 'Ringkasan gagal disalin.'
  }
}
$('saveSummaryNote').onclick = ()=>{
  if (!summaryItem || !summaryPointsText.length) return
  const target = store.getActiveCard(summaryItem.key)?.item || summaryItem
  const formatted = summaryPointsText.map(point=>'• ' + point).join('\n')
  closeSummary(false)
  editNote(target)
  $('personalNote').value = (target.note ? target.note + '\n\n' + formatted : formatted).slice(0, 4000)
  $('personalNote').oninput()
}

let articleItem
$('summarizeArticle').onclick = ()=>{
  const current = articleItem && store.getActiveCard(articleItem.key)
  if (current) openSummary(current.item)
}
function closeArticle() {
  articleItem = null
  $('articleDialog').close()
  $('articleBody').replaceChildren()
  $('articleTitle').textContent = $('articleStatus').textContent = $('articleMeta').textContent = ''
  $('articleSource').replaceChildren()
  $('summarizeArticle').disabled = true
}

async function openArticle(item,link) {
  const reading = {...item}
  articleItem = reading
  const dialog = $('articleDialog')
  $('articleTitle').textContent = item.title || link.url
  const sourceLink = add($('articleSource'),'a','Buka di ' + new URL(link.url).hostname)
  sourceLink.target = '_blank'
  sourceLink.rel = 'noopener noreferrer'
  bindSourceLink(sourceLink,item,link)
  $('articleMeta').textContent = formatBytes(articleSize(item.article))
  $('articleStatus').textContent = 'Membaca salinan lokal…'
  $('removeArticle').disabled = false
  dialog.showModal()
  dialog.scrollTop = 0
  try {
    const article = await readArticle(item)
    if (articleItem !== reading) return
    request({action:'markOpened',key:item.key,at:item.at}).catch(()=>{})
    $('articleTitle').textContent = article.title || item.title || link.url
    $('summarizeArticle').disabled = false
    $('articleMeta').textContent += ' · Disimpan ' + dateFormat.format(article.savedAt)
    const body = document.createDocumentFragment()
    for (const block of article.blocks) {
      if (block.type === 'list') {
        const list = add(body,block.ordered ? 'ol' : 'ul','')
        for (const line of block.items) add(list,'li',line)
      } else if (block.type === 'heading') {
        add(body,'h' + Math.min(6,Math.max(3,block.level + 1)),block.text)
      } else if (block.type === 'code') add(add(body,'pre',''),'code',block.text)
      else add(body,block.type === 'quote' ? 'blockquote' : 'p',block.text)
    }
    $('articleBody').replaceChildren(body)
    $('articleStatus').textContent = ''
  } catch {
    if (articleItem === reading) $('articleStatus').textContent = 'Salinan tidak bisa dibaca. Simpan ulang dari tab sumber.'
  }
}

$('closeArticle').onclick = closeArticle
$('articleDialog').oncancel = event=>{ event.preventDefault(); closeArticle() }
$('removeArticle').onclick = async ()=>{
  const item = articleItem
  if (!await confirmAction('Hapus salinan offline?', 'Teks artikel akan dihapus permanen. Kartu, tautan, dan catatan tetap ada.', 'Hapus salinan',true)) return
  if (articleItem !== item) return
  $('removeArticle').disabled = true
  try {
    await request({action:'removeArticle',key:item.key,at:item.at,ref:articleRevision(item.article)})
    if (articleItem === item) closeArticle()
    await refresh([item.key])
    feedback('Salinan offline dihapus.')
    const position = results.findIndex(card=>card.item.key === item.key)
    const next = cardWindow.at(position)?.querySelector('summary') || $('query')
    next.focus({preventScroll:true})
  } catch (error) {
    if (articleItem === item) {
      $('articleStatus').textContent = error.message
      $('removeArticle').disabled = false
    } else feedback(error.message,true)
  }
}

let noteItem
function editNote(item) {
  noteItem = item
  $('personalNote').value = item.note || ''
  $('noteStatus').textContent = ''
  $('saveNote').disabled = true
  $('noteDialog').showModal()
}
function dirtyNote() {
  return $('personalNote').value !== (noteItem?.note || '')
}
$('personalNote').oninput = ()=>{
  $('saveNote').disabled = !dirtyNote()
  $('noteStatus').textContent = dirtyNote() ? 'Belum disimpan' : ''
}
$('saveNote').onclick = async ()=>{
  const input = $('personalNote')
  const value = input.value.trim()
  input.readOnly = $('saveNote').disabled = true
  try {
    await request({action:'updatePersonal',key:noteItem.key,field:'note',value,previous:noteItem.note || ''})
    noteItem = {...noteItem,note:value}
    input.value = value
    await refresh([noteItem.key])
    finishNote()
    feedback(value ? 'Catatan tersimpan.' : 'Catatan dihapus.')
  } catch (error) {
    $('noteStatus').textContent = error.message
    $('saveNote').disabled = false
  } finally { input.readOnly = false }
}
function finishNote() {
  $('noteDialog').close()
  $('personalNote').value = ''
  const position = results.findIndex(card=>card.item.key === noteItem.key)
  const next = $('articleDialog').open ? $('summarizeArticle') :
    cardWindow.at(position)?.querySelector('summary') || $('query')
  next.focus({preventScroll:true})
  noteItem = null
}
async function closeNote() {
  if (!noteItem || $('personalNote').readOnly || confirmationPending) return
  if (dirtyNote()) {
    const draft = noteItem
    $('closeNote').disabled = true
    try {
      if (!await confirmAction('Buang perubahan?', 'Catatan ini belum disimpan.', 'Buang',true) || noteItem !== draft) return
    } finally {
      $('closeNote').disabled = false
      if ($('noteDialog').open) $('personalNote').focus()
    }
  }
  finishNote()
}
$('closeNote').onclick = closeNote
$('noteDialog').oncancel = event=>{ event.preventDefault(); closeNote() }

function makeCard({item,labels,pair,semantic,ocrPart,transcriptMatch,otherTranscriptMatch}, preview = false) {
  const card = $('card').content.firstElementChild.cloneNode(true)
  if (!trashView && !preview) watchMissingCover(card,item)
  const content = card.querySelector('.content')
  const link = parsePost(item.url,item.source)
  if (link && !selecting) {
    if (trashView) content.href = sourceHref(item,link)
    else bindSourceLink(content,item,link,message=>feedback(message,true))
  } else {
    content.removeAttribute('target')
    content.removeAttribute('rel')
  }
  const video = item.video || (isFacebookVideo(link) && {})
  const image = video?.thumbnail || item.image || item.cover
  if (video || hasPostImage(item) || storedPreview(item.cover)) {
    const frame = add(content,'div','',video ? 'media video' : 'media photo')
    if (!video && !item.cover) {
      const label = add(frame,'span','Gambar','image-label')
      label.prepend($('photoIcon').content.cloneNode(true))
      label.title = 'Postingan berisi gambar. Pratinjau belum tersedia.'
    }
    if (storedPreview(image)) {
      const img = add(frame,'img','')
      img.alt = video ? 'Pratinjau video' : item.cover ? 'Pratinjau halaman' : item.clip === 'image' ? item.title : 'Gambar postingan'
      img.loading = preview ? 'eager' : 'lazy'
      img.decoding = 'async'
      img.onerror = ()=>img.remove()
      showStoredImage(img,image)
    }
    if (video) {
      const seconds = video.seconds
      add(frame,'span',seconds ? mediaTime(seconds) : 'Video','duration')
    }
  } else card.classList.add('text-only')
  const copy = add(content,'div','','copy')
  const passage = item.clip === 'quote' && item.quote
  if (passage) {
    add(copy,'blockquote',passage,'passage')
    content.title = 'Buka kutipan di halaman asal'
  }
  const heading = cardHeading(item)
  const author = [heading.author,heading.group].filter(Boolean).join(' di ')
  if (author) {
    const label = add(copy,'div',author,'author')
    if (item.source === 'Web' && !item.clip) addSiteIcon(label,link)
  }
  if (heading.headline && heading.headline !== author) add(copy,'h2',heading.headline)
  if (heading.title && ![heading.headline,heading.author,heading.group].includes(heading.title)) {
    if (passage) add(copy,'div',heading.title,'tags')
    else add(copy,'p',heading.title)
  }
  if (!copy.children.length) add(copy,'h2','Postingan ' + item.source)
  if (!preview && !video && !hasPostImage(item) && !storedPreview(item.cover)) {
    const lead = copy.querySelector('.passage') || (item.customTitle && copy.querySelector('h2')) ||
      copy.querySelector('p') || copy.querySelector('h2') || copy.firstElementChild
    const cover = add(copy,'div','','text-cover')
    cover.append(lead)
  }
  if (item.description) add(copy,'div',item.description,'bookmark-description')
  if (item.tags?.length) add(copy,'div',item.tags.join(' · '),'tags')
  if (!preview && copy.querySelector(':scope > .author') && item.tags?.length) {
    const byline = add(copy,'div','','byline')
    byline.append(copy.querySelector('.author'),copy.querySelector('.tags'))
    copy.prepend(byline)
  }
  if (item.quote && !passage) add(copy,'blockquote',item.quote,'quote')
  if (item.note) add(copy,'div',item.note,'personal')
  if (item.source === 'Lokal') {
    if (!selecting) bindLocalPhoto(content,item)
    if (!highlight && item.ocrText) add(copy,'div',item.ocrText.slice(0,125),'personal')
    else if (!highlight && item.visualLabels?.length) add(copy,'div','Perkiraan objek · '+item.visualLabels.join(' · '),'personal')
  } else if (!link) add(copy,'div','Cuplikan lokal','note')
  if (labels.length && !preview && !selecting) {
    const row = document.createElement('div')
    row.className = 'topics'
    card.querySelector('.origin').after(row)
    for (const label of labels) {
      const filter = add(row,'button',label)
      filter.onclick = ()=>{
        $('topic').value = label
        render()
        $($('advanced').hidden ? 'showFilters' : 'topic').focus()
      }
    }
  }
  card.querySelector('.site').textContent = passage ? 'Kutipan web' : item.source
  if (passage && !selecting && !preview && !trashView) {
    const block = copy.querySelector('.passage')
    const expand = add(card.querySelector('.origin'),'button','Baca lengkap','read-article expand-quote')
    expand.setAttribute('aria-expanded','false')
    if (typeof ResizeObserver !== 'undefined') {
      expand.hidden = true
      // Showing a control resizes the card. Defer that write until the
      // collection's row observer has finished measuring the current frame.
      new ResizeObserver(()=>{
        const hide = !block.classList.contains('expanded') && block.scrollHeight <= block.clientHeight + 1
        if (hide !== expand.hidden) requestAnimationFrame(()=>{
          if (block.isConnected) expand.hidden = hide
        })
      }).observe(block)
    }
    expand.onclick = ()=>{
      const expanded = block.classList.toggle('expanded')
      expand.setAttribute('aria-expanded',String(expanded))
      expand.textContent = expanded ? 'Ciutkan' : 'Baca lengkap'
    }
  }
  if (item.clip === 'image' && !selecting && !preview && !trashView) {
    const open = add(card.querySelector('.origin'),'button','Lihat gambar','read-article view-clip')
    open.onclick = ()=>openImages(item)
  }
  const start = sourcePosition(item,link)
  if (start != null) add(card.querySelector('.origin'),'span','· Mulai ' + mediaTime(start))
  if (item.source === 'Web' && item.article && link?.key === item.key) {
    const size = formatBytes(articleSize(item.article))
    const origin = card.querySelector('.origin')
    if (trashView || selecting || preview) add(origin,'span','Offline · ' + size)
    else {
      const read = add(origin,'button','Baca offline · ' + size,'read-article')
      read.setAttribute('aria-label','Baca offline · ' + (item.title || link.url) + ' · ' + size)
      read.onclick = ()=>openArticle(item,link)
    }
  }
  if (semantic) add(card.querySelector('.origin'),'span','Makna serupa','semantic-match')
  if (pair) {
    card.querySelector('.site').after(otherSourceLink(pair,message=>feedback(message,true)))
    content.title = 'Buka di ' + item.source
  }
  if (video) {
    const editable = !preview && !selecting && !trashView
    renderTranscript(card,item,link,transcriptMatch,editable,Boolean(pair))
    if (pair) renderTranscript(card,pair.other,parsePost(pair.other.url,pair.other.source),otherTranscriptMatch,editable,true)
  }
  let position = explorer.photo(item.key)
  if (highlight) {
    const hidden = preview || selecting ? [...labels] : []
    if (video) hidden.push('Video')
    if (hasPostImage(item)) hidden.push('Foto','Gambar')
    position = highlight(card.querySelectorAll('.copy > :not(.note),.topics button,.site,.photo:not(:has(img)) .image-label'),copy,item,hidden,ocrPart)
  }
  if (item.extraPhotos?.length && !video) {
    const photo = card.querySelector('.photo img')
    const photos = imageParts(item)
    if (!photos[position]) position = 0
    if (position && photo && storedPreview(photos[position]?.image)) showStoredImage(photo,photos[position].image)
    if (!selecting && !preview) {
      const album = add(card.firstElementChild,'button',(position+1)+' / '+photos.length,'album')
      album.title = 'Lihat semua foto'
      album.setAttribute('aria-label','Lihat '+photos.length+' foto, mulai dari foto '+(position+1))
      album.onclick = ()=>openImages(item,position)
    }
  }
  const time = card.querySelector('time')
  time.dateTime = new Date(item.at).toISOString()
  time.textContent = dateFormat.format(item.at)
  const remove = card.querySelector('.delete')
  const edit = card.querySelector('.edit')
  const description = (item.customTitle || author || heading.title || item.source).slice(0,70)
  const actions = card.querySelector('.card-actions')
  if (preview || selecting) actions.remove()
  if (preview) return card
  if (!trashView) collectionTools.decorate(card,item,actions)
  if (trashView) {
    add(copy,'div','Hapus permanen pada ' + dateFormat.format(item.removedAt + trashLifetime),'note expiry')
  }
  if (selecting) {
    const label = add(card.firstElementChild,'label','','choose')
    const box = add(label,'input','')
    box.type = 'checkbox'
    box.checked = selection.has(item.key)
    box.setAttribute('aria-label','Pilih ' + description)
    box.onchange = ()=>{
      if (box.checked === selection.has(item.key)) return
      if (box.checked) selection.add(item.key)
      else selection.delete(item.key)
      visibleSelection += box.checked ? 1 : -1
      updateSelection()
    }
    return card
  }
  actions.querySelector('summary').setAttribute('aria-label','Tindakan untuk ' + description)
  if (!trashView) explorer.decorate(actions,item)
  if (!trashView) postLibrary.decorate(card,actions,item,pair?.other)
  const copyQuote = actions.querySelector('.copy-quote')
  if (!item.quote || trashView) copyQuote.remove()
  else copyQuote.onclick = async ()=>{
    try {
      await navigator.clipboard.writeText(item.quote)
      feedback('Kutipan disalin.')
    } catch { feedback('Kutipan gagal disalin. Coba lagi.',true) }
  }
  const note = actions.querySelector('.edit-note')
  const showLinks = actions.querySelector('.card-links')
  const links = trashView ? null : cardMenuLinks(item,pair)
  if (!links?.size) showLinks.remove()
  else {
    showLinks.title = 'Tautan di kartu (' + links.size + ')'
    showLinks.onclick = ()=>openCardLinks(item.key,links)
  }
  const summarize = actions.querySelector('.summarize')
  const split = actions.querySelector('.standalone')
  if (trashView || (!pair && !item.standalone)) split.remove()
  if (trashView || !canSummarize(item, pair)) summarize.remove()
  else {
    summarize.title = 'Ringkas kartu'
    summarize.setAttribute('aria-label', 'Ringkas kartu · ' + description)
    summarize.onclick = ()=>openSummary(item, pair)
  }
  if (trashView) {
    note.remove()
    edit.replaceChildren()
    edit.title = 'Pulihkan'
    edit.onclick = ()=>manage('restoreItems',[item],card)
    remove.title = 'Hapus permanen'
    remove.onclick = ()=>manage('purgeItems',[item],card)
  } else {
    note.title = item.note ? 'Ubah catatan' : 'Tambah catatan'
    note.onclick = ()=>editNote(item)
    edit.onclick = ()=>editTopics(item,labels)
    remove.onclick = ()=>manage('trashItems',[item],card)
    if (pair || item.standalone) personalButton(split,item,'standalone',description)
    if (pair) remove.title = 'Pindahkan ' + item.source + ' ke Sampah'
  }
  for (const field of ['pinned','favorite']) {
    const button = actions.querySelector('.' + field)
    if (trashView) {
      button.remove()
      continue
    }
    personalButton(button,item,field,description)
    if (item[field]) {
      const icon = button.querySelector('svg').cloneNode(true)
      icon.classList.add(field + '-status')
      icon.removeAttribute('aria-hidden')
      icon.setAttribute('role','img')
      icon.setAttribute('aria-label',field === 'pinned' ? 'Disematkan' : 'Favorit')
      card.querySelector('.origin').prepend(icon)
    }
  }
  for (const button of actions.querySelectorAll('button')) button.append(button.title)
  return card
}

let smartRows = []
let lastSmartScope
const individualSources = new Map()

// Count the same source pairs as the list. Selection mode exposes each source separately.
function showSmartTopics(scope,period,now,compare) {
  if (!smartGroups.length) return
  const today = new Date(now)
  const date = today.toDateString()
  const identities = selecting ? individualSources : pairs
  const last = lastSmartScope
  if (last && last.scope === scope && last.period === period && last.date === date &&
      last.identities === identities && last.active === activeGroup) return
  lastSmartScope = scope === index ? {scope,period,date,identities,active:activeGroup} : null
  const insight = $('smartInsight')
  const recent = period === '7' || period === '30'
  let counts, featured = [], message = ''
  if (recent) {
    const days = Number(period)
    const {total,previousTotal,rows,counts:periodCounts} = currentObsessions(scope,smartGroups,days,today,identities)
    counts = periodCounts
    featured = rows.map(row=>row.group)
    const lead = activeGroup ? {group:activeGroup,...counts.get(activeGroup.id)} : rows[0]
    const {from,until} = recentDates(days,today)
    const dates = dateFormat.formatRange(from,until-1)
    if (lead) {
      message = dates + ' · ' + lead.count + ' dari ' + total + ' simpanan membahas ' + lead.group.name + '.'
      if (compare && previousTotal) message += ' ' + days + ' hari sebelumnya ada ' + lead.previous + '.'
    } else {
      message = dates + ' · Belum ada topik dengan dua simpanan.' +
        (period === '7' ? ' Coba 30 hari terakhir.' : ' Coba semua tanggal.')
    }
  } else if (scope !== index || selecting) {
    const keys = new Set(scope.map(card=>card.item.key))
    counts = new Map()
    for (const group of smartGroups) {
      const found = new Set()
      for (const key of group.members) if (keys.has(key)) found.add(identities.get(key)?.id ?? key)
      counts.set(group.id,{count:found.size})
    }
  }
  insight.textContent = message
  insight.hidden = !message
  smartRows = [...featured,...smartGroups.filter(group=>!featured.includes(group))]
    .map(group=>({group,count:counts?.get(group.id)?.count ?? group.keys.size}))
    .filter(row=>row.count || row.group === activeGroup)
  if (smartRows.length <= 3) $('smartMore').setAttribute('aria-expanded','false')
  updateSmartGroups()
}

function updateSmartGroups() {
  const container = $('smartGroups')
  const more = $('smartMore')
  const expanded = more.getAttribute('aria-expanded') === 'true'
  const focused = container.contains(document.activeElement) ? document.activeElement.dataset.id : null
  $('smart').hidden = !smartRows.length
  const shown = expanded ? smartRows : smartRows.slice(0,3)
  const current = smartRows.find(row=>row.group === activeGroup)
  if (current && !shown.includes(current)) shown[2] = current
  container.replaceChildren()
  for (const {group,count} of shown) {
    const button = add(container,'button',group.name)
    button.dataset.id = group.id
    button.setAttribute('aria-pressed',String(group === activeGroup))
    button.setAttribute('aria-label',group.name + ', ' + count + ' simpanan')
    add(button,'span',count)
    button.onclick = ()=>{
      activeGroup = activeGroup === group ? undefined : group
      if (!activeGroup) rebuildSmartGroups()
      render()
      const next = [...container.children].find(el=>el.dataset.id===group.id)
      const target = next || container.firstElementChild || $('query')
      target.focus({preventScroll:true})
    }
  }
  if (focused) {
    const next = [...container.children].find(b=>b.dataset.id===focused)
    const target = next || container.firstElementChild || $('query')
    target.focus({preventScroll:true})
  }
  more.hidden = smartRows.length <= 3
  more.textContent = more.hidden ? '' : expanded ? 'Tampilkan lebih sedikit' : '+' + (smartRows.length-3) + ' lainnya'
}

function rebuildSmartGroups() {
  smartGroups = trashView ? [] : smartIndex.rank(activeGroup)
  activeGroup = smartGroups.find(g=>g.id===activeGroup?.id)
  lastSmartScope = null
  if (!smartGroups.length) {
    smartRows = []
    updateSmartGroups()
    $('smartInsight').textContent = ''
    $('smartInsight').hidden = true
  }
}

$('smartMore').onclick = ()=>{
  const more = $('smartMore')
  const opening = more.getAttribute('aria-expanded') !== 'true'
  const shown = new Set([...$('smartGroups').children].map(b=>b.dataset.id))
  more.setAttribute('aria-expanded',String(opening))
  updateSmartGroups()
  if (opening && more.matches(':focus-visible')) {
    const firstNew = [...$('smartGroups').children].find(b=>!shown.has(b.dataset.id))
    firstNew?.focus()
  }
}

function resetFilters() {
  explorer.reset()
  collectionTools.reset()
  source = ''
  activeGroup = undefined
  for (const id of ['query','topic','kind','period','from','until']) $(id).value = ''
  $('favorites').setAttribute('aria-pressed','false')
  $('gems').setAttribute('aria-pressed','false')
}

// Use calendar midnights in the local timezone, including the entire last day.
function dateRange() {
  const period = $('period').value
  $('dates').hidden = period !== 'custom'
  let from = -Infinity, until = Infinity
  if (period === 'custom') {
    if ($('from').value) from = +new Date($('from').value + 'T00:00')
    if ($('until').value) {
      const end = new Date($('until').value + 'T00:00')
      until = end.setDate(end.getDate()+1)
    }
  } else if (period) {
    const range = recentDates(Number(period))
    from = range.from
    until = range.until
  }
  $('dateError').textContent = from >= until ? 'Tanggal akhir harus sama atau setelah tanggal awal.' : ''
  return {from,until}
}

let gemPool = []
let gemIndex = 0
let renderedDay

document.addEventListener('visibilitychange',()=>{
  if (document.visibilityState === 'visible' && renderedDay && renderedDay !== new Date().toDateString()) render()
})

function showGem() {
  const {item} = gemPool[gemIndex]
  const link = parsePost(item.url,item.source)
  const anchor = document.createElement('a')
  anchor.target = '_blank'
  anchor.rel = 'noopener noreferrer'
  bindSourceLink(anchor,item,link,message=>feedback(message,true))
  const thumbnail = item.video?.thumbnail || item.image || item.cover
  if (storedPreview(thumbnail)) {
    const img = add(anchor,'img','')
    img.alt = ''
    img.onerror = ()=>img.remove()
    showStoredImage(img,thumbnail)
  }
  const copy = add(anchor,'div','','gem-copy')
  const label = add(copy,'div','','gem-label')
  label.append($('gems').querySelector('svg').cloneNode(true))
  add(label,'strong','Lama tak dibuka')
  add(label,'span','· ' + item.source + ' ·')
  const days = Math.floor((Date.now()-item.at)/86400000)
  const time = add(label,'time',days + ' hari lalu')
  time.dateTime = new Date(item.at).toISOString()
  time.title = 'Disimpan ' + dateFormat.format(item.at)
  const title = item.customTitle || item.headline || item.title || item.quote || item.author || link.url
  add(copy,'div',title,'gem-title').title = title
  $('gemPreview').replaceChildren(anchor)
}

function updateGems(filtered,now) {
  $('gems').hidden = trashView
  const spot = $('gemSpot')
  spot.hidden = true
  $('gemPreview').replaceChildren()
  gemPool = []
  if (filtered || trashView || selecting) return
  gemPool = results.filter(({item,hasLink})=>isForgotten(item,now,pairs,hasLink))
  if (!gemPool.length) return
  gemIndex = gemPool.indexOf(dailyGem(gemPool,new Date(now)))
  $('nextGem').hidden = gemPool.length === 1
  $('allGems').textContent = 'Lihat semua (' + gemPool.length + ')'
  showGem()
  spot.hidden = false
}

$('nextGem').onclick = ()=>{
  gemIndex = (gemIndex+1) % gemPool.length
  showGem()
}
$('allGems').onclick = ()=>{
  $('gems').setAttribute('aria-pressed','true')
  $('period').value = ''
  render()
  $('reset').focus({preventScroll:true})
}

function render() {
  const extra = collectionTools.filters($('query').value.trim())
  const query = extra.text.toLowerCase()
  const topic = $('topic').value
  const kind = $('kind').value
  const favorites = $('favorites').getAttribute('aria-pressed') === 'true'
  const forgotten = !trashView && $('gems').getAttribute('aria-pressed') === 'true'
  const now = Date.now()
  renderedDay = new Date(now).toDateString()
  const {from,until} = dateRange()
  const exploration = explorer.scope
  const filtered = Boolean(query || exploration || extra.filtered || collectionTools.order() || source || topic || kind || favorites || forgotten || $('period').value || activeGroup)
  const parsed = memoryQuery(query)
  const scores = meaningSearch(trashView ? [] : index,parsed)
  const period = $('period').value
  const recent = period === '7' || period === '30'
  const inPeriod = card=>card.item.at >= from && card.item.at < until
  const accepts = card=>
    (!exploration || exploration.has(card.item.key)) &&
    (!extra.filtered || extra.matches(card)) &&
    (!forgotten || isForgotten(card.item,now,pairs,card.hasLink)) &&
    (!favorites || card.item.favorite) && matchesKind(card,kind)
  const matches = transcriptSearch.search(index,parsed,card=>
    (!source || card.item.source === source) && (!topic || card.labels.includes(topic)) &&
    card.item.at >= parsed.from && card.item.at < parsed.until && inPeriod(card) && accepts(card))
  // Count sibling topics before narrowing to the active group, so another topic is always reachable.
  let scope = !query && !source && !topic && !scores ? index : searchCards(index,parsed,source,topic,undefined,scores,matches)
  if (forgotten || favorites || kind || exploration || extra.filtered) scope = scope.filter(accepts)
  if (period && !recent) scope = scope.filter(inPeriod)
  showSmartTopics(scope,period,now,!query)
  results = recent ? scope.filter(inPeriod) : scope.slice()
  if (activeGroup) results = results.filter(card=>activeGroup.members.has(card.item.key))
  if (!trashView && (scores || store.hasPinned())) {
    results.sort((a,b)=>Number(Boolean(a.semantic))-Number(Boolean(b.semantic)) ||
      Number(Boolean(b.item.pinned))-Number(Boolean(a.item.pinned)))
  }
  if (exploration && !query) results.sort((a,b)=>exploration.get(a.item.key)-exploration.get(b.item.key))
  if (!trashView && collectionTools.order()) collectionTools.sort(results)
  if (!trashView && !selecting) results = groupSources(results,pairs,matches)
  highlight = memoryHighlighter(parsed)
  $('count').textContent = results.length + (filtered ? ' hasil' : ' simpanan')
  $('random').disabled = !results.length
  if ($('pick').open) {
    const picked = results.find(card=>card.item.key === previousPick)
    if (picked) showPick(picked)
    else $('pick').close()
  }
  $('export').disabled = !activeItems.length && !collectionTools.size
  collectionTools.update()
  visibleSelection = 0
  if (selecting && selection.size) {
    // Filtering changes visibility only. A removed or expired item leaves the selection.
    const live = trashView ? new Set(items.map(item=>item.key)) : null
    for (const key of selection) if (!(live ? live.has(key) : store.hasActive(key))) selection.delete(key)
    for (const {item} of results) if (selection.has(item.key)) visibleSelection++
  }
  updateSelection()
  for (const filter of $('filters').children) {
    filter.setAttribute('aria-pressed',String(filter.dataset.source === source))
  }
  updateFilterLabel()
  updateGems(filtered,now)
  cardWindow.render(results,JSON.stringify([selecting,trashView,parsed.raw,parsed.terms,collectionTools.order(),$('opens').getAttribute('aria-pressed'),explorer.revision]))
  $('empty').hidden = Boolean(results.length || transcriptSearch.pending)
  $('chooseSources').hidden = Boolean(items.length || trashView || query)
  $('emptyTitle').textContent = items.length ? 'Tidak ada yang cocok' : 'Koleksi masih kosong'
  $('emptyText').textContent = items.length ? 'Coba kata kunci atau sumber lain.' :
    'Klik + Simpan di popup untuk menyimpan halaman pertama. Pilih sumber jika ingin menyalin simpanan media sosial secara otomatis.'
  if (!trashView && !query && linkPlatforms.has(source) && !store.hasSource(source)) {
    $('emptyTitle').textContent = 'Belum ada simpanan ' + source
    $('emptyText').textContent = nativeSaveHint(source)
  }
  if (kind === 'offline' && !trashView && !results.length && !activeItems.some(item=>item.article || item.offlinePost)) {
    $('emptyTitle').textContent = 'Belum ada salinan offline'
    $('emptyText').textContent = 'Pilih ⋯ → Simpan offline di kartu postingan atau Simpan artikel offline di popup Loot.'
  }
  if (forgotten && !results.length) {
    $('emptyTitle').textContent = 'Tidak ada simpanan lama yang cocok'
    $('emptyText').textContent = 'Tautan muncul di sini setelah 30 hari sejak disimpan atau terakhir dibuka lewat Loot.'
  }
  if (!results.length && $('semanticToggle').getAttribute('aria-busy') === 'true') {
    $('emptyTitle').textContent = 'Mencari berdasarkan makna…'
    $('emptyText').textContent = ''
  }
  if (!results.length && $('deadLinks').getAttribute('aria-pressed') === 'true') {
    $('emptyTitle').textContent = 'Tidak ada tautan yang ditandai mati'
    $('emptyText').textContent = 'Matikan filter Tautan mati, lalu pilih Kelola → Periksa tautan untuk memeriksa hasil.'
  } else if (!results.length && $('opens').getAttribute('aria-pressed') === 'true') {
    $('emptyTitle').textContent = 'Tidak ada riwayat yang cocok'
    $('emptyText').textContent = 'Buka kartu lewat Loot untuk melihatnya di sini atau periksa filter lain.'
  } else if (!results.length && collectionTools.active) {
    $('emptyTitle').textContent = 'Tidak ada hasil di ' + collectionTools.active
    $('emptyText').textContent = 'Klik lagi nama koleksi untuk keluar, lalu seret kartu ke koleksi atau pilih Atur koleksi di menu kartu.'
  }
  if (!items.length && trashView) {
    $('emptyTitle').textContent = 'Sampah kosong'
    $('emptyText').textContent = 'Kartu yang kamu hapus bisa dipulihkan di sini selama 30 hari.'
  }
  $('reset').hidden = !filtered
}

function updateTopicOptions() {
  const counts = store.topicCounts(trashView)
  const selected = $('topic').value
  $('topic').replaceChildren(new Option('Semua topik',''))
  for (const label of topics) {
    const count = counts.get(label) || 0
    if (count || selected === label) $('topic').add(new Option(label + ' (' + count + ')',label))
  }
  $('topic').value = selected
}

function applyDiff(diff, viewSwitched = false) {
  activeItems = store.activeItems
  if (diff.full || diff.activeChanged) collectionTools.refreshList()
  trashItems = store.trashItems
  postLibrary.reconcile()
  if ($('settingsDialog').open) postLibrary.settings()
  if (summaryItem && (diff.full || diff.activeChanged)) {
    const changed = item=>{
      const current = store.getActiveCard(item.key)
      return !current || !sameCard({item},{item:current.item})
    }
    if (changed(summaryItem) || summaryOther && changed(summaryOther)) closeSummary(false)
  }
  if (articleItem) {
    const current = store.getActiveCard(articleItem.key)?.item
    if (!current || current.at !== articleItem.at || !sameValue(current.article,articleItem.article)) closeArticle()
  }
  pairs = store.pairs
  if (diff.full) {
    smartIndex.reset(store.activeIndex, pairs, diff.smartHints)
    smartDirty = true
  } else {
    for (const key of diff.activeKeys) {
      if (smartIndex.update(key, store.getActiveCard(key), pairs.get(key)?.id ?? key)) smartDirty = true
    }
  }
  settingsState()
  items = trashView ? trashItems : activeItems
  index = trashView ? store.trashIndex : store.activeIndex
  for (const button of $('filters').children) {
    const name = button.dataset.source
    if (name !== 'Lokal' && !linkPlatforms.has(name)) continue
    button.hidden = (trashView || name === 'Lokal') && !store.hasSource(name,trashView)
    if (button.hidden && source === name) source = ''
  }
  if (viewSwitched || diff.full || diff.trashChanged) {
    $('trashToggle').textContent = trashView ? '← Kembali ke koleksi' : 'Sampah (' + trashItems.length + ')'
  }
  if (viewSwitched) {
    $('heading').textContent = trashView ? 'Sampah' : 'Koleksi'
    $('trashInfo').hidden = !trashView
    if (trashView) $('trashInfo').prepend($('trashToggle'))
    else $('manage').querySelector('.menu').append($('trashToggle'))
    $('query').placeholder = trashView ? 'Cari di Sampah' : 'Cari di koleksi dan catatan'
    $('query').setAttribute('aria-label',trashView ? 'Cari di Sampah' : 'Cari di koleksi')
    rebuildSmartGroups()
    smartDirty = false
    updateTopicOptions()
    render()
    return
  }
  if (trashView) {
    if (!diff.full && !diff.trashChanged) return
    if (diff.full || diff.trashTopicsChanged) updateTopicOptions()
    render()
    return
  }
  if (!diff.full && !diff.activeChanged) return
  if (smartDirty) {
    rebuildSmartGroups()
    smartDirty = false
  } else lastSmartScope = null
  if (diff.full || diff.topicsChanged) updateTopicOptions()
  render()
}

async function refresh(keys) {
  if (Array.isArray(keys) && store.loaded && !loading) {
    if (!keys.length) return
    const startRev = revision
    const unique = [...new Set(keys)]
    const before = new Map(unique.map(key=>[key,keySeq.get(key) || 0]))
    const fetched = await chrome.storage.local.get(unique)
    if (revision !== startRev || loading) return
    const changes = {}
    let any = false
    for (const key of unique) {
      if ((keySeq.get(key) || 0) !== before.get(key)) continue
      changes[key] = Object.hasOwn(fetched,key) ? {newValue:fetched[key]} : {}
      any = true
    }
    if (!any) return
    const diff = store.apply(changes)
    if (diff.changed) applyDiff(diff)
    return
  }
  const current = ++revision
  loading = true
  const records = await chrome.storage.local.get(null)
  if (current !== revision) return
  loading = false
  collectionTools.refreshList(records[manualCollectionsKey] || [])
  applyView(records[viewKey])
  for (const key of Object.keys(collapsedPanels)) applyPanel(key,records[key])
  $('ocrEnabled').checked = records[ocrKey] !== false
  $('visionEnabled').checked = records[visionKey] === true
  $('batterySaver').checked = records[batteryKey] === true
  const wasLoaded = store.loaded
  const diff = store.replace(records)
  if (!wasLoaded || diff.changed) applyDiff(diff, !wasLoaded)
}

function displayItems() {
  const pruned = trashView ? store.pruneTrash() : {changed:false, full:false, activeChanged:false,
    trashChanged:false, activeKeys:[], topicsChanged:false, trashTopicsChanged:false, pairChanged:false}
  applyDiff(pruned, true)
}

function editTopics(item,labels) {
  const dialog = $('topicDialog')
  $('topicPost').textContent = (item.title || item.author || item.source).slice(0,100)
  $('choices').replaceChildren()
  for (const topic of topics) {
    const label = add($('choices'),'label','')
    const check = document.createElement('input')
    check.type = 'checkbox'
    check.value = topic
    check.checked = labels.includes(topic)
    label.append(check,topic)
  }
  dialog.returnValue = 'cancel'
  dialog.onclose = async ()=>{
    if (dialog.returnValue === 'cancel') return
    const values = [...$('choices').querySelectorAll(':checked')].map(input=>input.value)
    const override = dialog.returnValue === 'auto' ? null : values
    try {
      await request({action:'editTopics',key:item.key,topics:override})
      await refresh([item.key])
      feedback(override ? 'Topik disimpan.' : 'Topik otomatis dipulihkan.')
    } catch (error) { feedback(error.message,true) }
  }
  dialog.showModal()
}

function showPick(card) {
  previousPick = card.item.key
  $('pickCard').replaceChildren(makeCard(card,true))
  $('again').hidden = results.length < 2
}

function randomLoot() {
  const card = drawLoot(results,previousPick)
  if (!card) return
  showPick(card)
  if (!$('pick').open) $('pick').showModal()
}
$('pick').onclose = ()=>{
  if (!$('pick').open) $('pickCard').replaceChildren()
}
$('random').onclick = randomLoot
$('again').onclick = randomLoot
for (const id of ['topic','kind','from','until']) $(id).onchange = render
$('period').onchange = ()=>{
  const days = Number($('period').value)
  if (days && days <= 30) $('gems').setAttribute('aria-pressed','false')
  render()
}
for (const button of [$('favorites'),$('gems')]) {
  button.onclick = ()=>{
    button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed') !== 'true'))
    if (button.id === 'gems' && Number($('period').value) <= 30) $('period').value = ''
    render()
  }
}

$('chooseSources').onclick = ()=>$('settings').click()
$('toggleBookmarks').onclick = async event=>{
  const button=event.currentTarget
  button.disabled=true
  try {
    const action=button.dataset.active==='true' ? 'remove' : 'request'
    await chrome.permissions[action]({permissions:['bookmarks']})
    await showBookmarkSettings()
  } catch { $('bookmarkStatus').textContent='Izin bookmark belum berubah. Coba lagi.' }
  finally { button.disabled=false }
}

async function showBookmarkSettings() {
  const granted = await chrome.permissions?.contains({permissions:['bookmarks']}).catch(()=>false)
  const available = Boolean(granted)
  $('toggleBookmarks').dataset.active=String(available)
  $('toggleBookmarks').textContent=available?'Nonaktifkan bookmark':'Aktifkan bookmark'
  $('bookmarkState').textContent = available ? 'Aktif' : 'Nonaktif'
  $('importBookmarks').hidden = !available
  $('importBookmarks').disabled = !available
  if (!available) {
    $('bookmarkStatus').textContent = ''
    return
  }
  const saved = (await chrome.storage.local.get('loot:bookmarks'))['loot:bookmarks']
  $('bookmarkStatus').textContent = saved?.error || ''
}

$('importBookmarks').onclick = async ()=>{
  const button = $('importBookmarks'), status = $('bookmarkStatus')
  if (button.disabled) return
  button.disabled = true
  status.classList.remove('error')
  status.textContent = 'Membaca bookmark…'
  try {
    const result = await request({action:'importBookmarks'})
    status.textContent = result.added + ' baru · ' + result.changed + ' diperbarui.'
  } catch (error) {
    status.classList.add('error')
    status.textContent = error.message
  } finally { button.disabled = false }
}

$('backupFirst').onclick = $('export').onclick = async ()=>{
  const fromSettings = $('settingsDialog').open
  const report = (message,error=false)=>{
    if (fromSettings) $('backupStatus').textContent = message
    else feedback(message,error)
  }
  try {
    const backup = await exportCollection(chrome.storage.local)
    const file = new Blob([JSON.stringify(backup)],{type:'application/json'})
    if (file.size > 128*1024*1024) throw Error('Cadangan melebihi batas impor 128 MiB. Kurangi ukuran salinan offline sebelum mengekspor.')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = 'Loot-' + new Date().toISOString().slice(0,10) + '.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    report('Unduhan cadangan dimulai untuk ' + backup.items.length + ' simpanan.' +
      (fromSettings ? ' Periksa file sebelum menghapus.' : ''))
  } catch (error) { report(error.message,true) }
}

$('restore').onclick = ()=>$('file').click()
$('file').onchange = async ()=>{
  const file = $('file').files[0]
  if (!file) return
  $('file').value = ''
  $('restore').disabled = true
  try {
    if (file.size > 128 * 1024 * 1024) throw Error('Ukuran maksimum file cadangan 128 MiB.')
    const backup = JSON.parse(await file.text())
    if (backup?.format !== 'loot' || backup.version !== 1 || !Array.isArray(backup.items)) {
      throw Error('Pilih file cadangan JSON dari Loot.')
    }
    if (!await confirmAction('Pulihkan koleksi?', file.name + ' berisi ' + backup.items.length +
      ' simpanan. Loot melewati duplikat dan kartu yang pernah dihapus di profil ini.', 'Pulihkan')) return
    const result = await sendBackup(backup,file)
    await refresh()
    feedback(result.added + ' simpanan dipulihkan. ' + result.skipped + ' dilewati.')
  } catch (error) {
    feedback(error instanceof SyntaxError ? 'File JSON rusak. Pilih cadangan lain.' : error.message,true)
  } finally { $('restore').disabled = false }
}

meaningSearch.bindInput($('query'),()=>index.length,render)
$('filters').onclick = event=>{
  const button = event.target.closest('button[data-source]')
  if (button) { source = button.dataset.source; render() }
}
$('reset').onclick = ()=>{
  resetFilters()
  rebuildSmartGroups()
  render()
  $('query').focus()
}
function navigateButtons(event) {
  const {target,key} = event
  const vertical = key==='ArrowUp' || key==='ArrowDown'
  const edge = key==='Home' || key==='End'
  const menu = target.closest?.('details')
  let container
  if (menu && (vertical || edge && menu.open)) {
    menu.open = true
    container = menu.querySelector('.menu')
  } else if (vertical && sideNavigation?.matches) {
    container = target.closest?.('#filters,#smartGroups,#manualList')
  } else if (edge || key==='ArrowLeft' || key==='ArrowRight') {
    container = target.closest?.('#views,#filters,#smartGroups,#manualList')
  }
  if (!container) return
  const buttons = [...container.querySelectorAll('button:not(:disabled):not([hidden])')]
  if (!buttons.length) return
  event.preventDefault()
  const index = buttons.indexOf(target)
  const back = key==='ArrowUp' || key==='ArrowLeft'
  const to = key==='Home' ? 0 : key==='End' || index<0 && back ? buttons.length-1 :
    (index + (back ? -1 : 1) + buttons.length) % buttons.length
  const button = buttons[to]
  if (container === $('views') || container === $('filters')) button.click()
  button.focus()
}

document.addEventListener('keydown',event=>{
  if (event.defaultPrevented || event.isComposing) return
  if (document.querySelector('dialog[open]')) {
    // The browser may group nested dialogs into one non-cancelable Escape.
    // Leave the underlying reader (and any note draft) exactly where it was.
    if (event.key==='Escape' && document.querySelectorAll('dialog[open]').length>1) {
      const top = event.target.closest?.('dialog[open]')
      if (!top || !['summaryDialog','noteDialog','prompt'].includes(top.id)) return
      event.preventDefault()
      if (event.repeat) return
      if (top === $('summaryDialog')) closeSummary()
      else if (top === $('noteDialog')) closeNote()
      else top.close('cancel')
    }
    return
  }
  if (event.key === 'Escape' && document.querySelector('details[open]')) {
    event.preventDefault()
    dismissActions(true)
    return
  }
  if (event.key === 'Escape' && !$('advanced').hidden &&
      ($('advanced').contains(event.target) || event.target === $('showFilters'))) {
    event.preventDefault()
    $('showFilters').click()
    $('showFilters').focus()
    return
  }
  if (event.key === 'Escape' && selecting && !event.repeat) return toggleSelection(false)
  if (event.altKey || event.target.isContentEditable ||
      event.target.closest?.('input:not([type=checkbox]),textarea,select,[role=textbox]')) return
  if (event.ctrlKey || event.metaKey) {
    if (!selecting || event.shiftKey) return
    if (event.key.toLowerCase() === 'a' && !$('selectAll').disabled) {
      event.preventDefault()
      if (!$('selectAll').checked) $('selectAll').click()
    } else if (event.key === 'Enter' && !$('bulkSummarize').disabled && !event.repeat) {
      event.preventDefault()
      $('bulkSummarize').click()
    }
    return
  }
  if (event.key === '/') {
    event.preventDefault()
    $('query').focus()
  } else if (!event.shiftKey) {
    navigateButtons(event)
  }
})
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area !== 'local') return
  if (changes[manualCollectionsKey]) {
    collectionTools.refreshList(changes[manualCollectionsKey].newValue || [])
    if (store.loaded && !loading) render()
    else refresh()
  }
  if (changes[ocrKey]) $('ocrEnabled').checked = changes[ocrKey].newValue !== false
  if (changes[visionKey]) $('visionEnabled').checked = changes[visionKey].newValue === true
  if (changes[batteryKey]) $('batterySaver').checked = changes[batteryKey].newValue === true
  if (changes[viewKey]) applyView(changes[viewKey].newValue)
  for (const key of Object.keys(collapsedPanels)) {
    if (changes[key]) applyPanel(key,changes[key].newValue)
  }
  if ($('settingsDialog').open) storageUsage()
  let itemChanged = false
  for (const key of Object.keys(changes)) {
    if (key.startsWith('loot:')) continue
    keySeq.set(key, ++changeSeq)
    itemChanged = true
  }
  if (!itemChanged) return
  if (store.loaded && !loading) {
    const diff = store.apply(changes)
    if (diff.changed) applyDiff(diff)
  } else refresh()
})
refresh().catch(()=>feedback('Koleksi belum terbaca. Muat ulang halaman.',true))

if (location.hash==='#sources') {
  $('settings').click()
  history.replaceState(null,'',location.pathname)
}
