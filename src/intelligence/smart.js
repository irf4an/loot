// Smart collections are derived from active cards. No second copy of a post is stored.
const smartSubjects = [
  ['Ramen','Kuliner',/\bramen\b/],
  ['Kafe','Tempat',/\b(cafe|cafes|kafe|warkop|kedai kopi|coffee shop)\b/],
  ['Resep','Kuliner',/\b(resep|recipes?)\b/],
  ['Desain UI/UX','Desain',/\b(ui|ux|uiux|figma|wireframe|design system)\b/],
  ['Setup meja','Teknologi',/\b(desk setup|setup meja|meja kerja|workspace setup|battlestation)\b/],
  ['Laptop','Teknologi',/\b(laptop|notebook|thinkpad|macbook)\b/],
  ['AI','Teknologi',/\b(ai|chatgpt|claude|gemini|codex|llm|artificial intelligence)\b/],
  ['Frontend','Pemrograman',/\b(front ?end|react|vue|css|html|nextjs|svelte)\b/],
  ['Game indie','Game',/\b(indie games?|game indie|gim indie)\b/],
  ['Manga & manhwa','Anime',/\b(manga|manhwa|manhua)\b/]
]
const smartCities = new Map([
  ['jakarta','Jakarta'],['jkt','Jakarta'],['bandung','Bandung'],['bdg','Bandung'],
  ['jogja','Yogyakarta'],['yogyakarta','Yogyakarta'],['surabaya','Surabaya'],['bali','Bali'],
  ['semarang','Semarang'],['malang','Malang'],['medan','Medan'],['bogor','Bogor'],
  ['tangerang','Tangerang'],['depok','Depok'],['bekasi','Bekasi'],['makassar','Makassar'],
  ['tokyo','Tokyo'],['osaka','Osaka'],['singapura','Singapura'],['singapore','Singapura']
])

const anySmartSubject = new RegExp(smartSubjects.map(([, , pattern]) => pattern.source).join('|'))
const smartHashtagRe = /(?:^|\s)#([\p{L}\p{N}_]+)/gu
const smartLetterRe = /\p{L}/u
const smartTagPrefixRe = /^#/
const smartCatRe = /\b(kucing|cats?|kitten)\b/
const smartIdCache = new Map()
function smartGroupId(name) {
  let id = smartIdCache.get(name)
  if (id === undefined) {
    id = normalizeText(name)
    if (smartIdCache.size < 512) smartIdCache.set(name, id)
  }
  return id
}

function cardSmartEntries({item, labels}, hint) {
  // An explicit topic edit takes precedence over inferred subjects and source tags.
  const edited = Array.isArray(item.topics)
  if (edited && !labels.length) return []
  const raw = hint ? hint.raw : [item.title,item.headline,item.description,item.quote,item.group,...(item.tags || []),imageText(item),...imageLabels(item)].filter(Boolean).join(' ')
  const text = hint ? hint.norm : normalizeText(raw)
  const entries = new Map()
  function include(name, priority) {
    const id = smartGroupId(name)
    const current = entries.get(id)
    if (!current) entries.set(id, {id, name, priority})
    else if (priority > current.priority) {
      current.name = name
      current.priority = priority
    }
  }
  for (const label of labels) include(label,1)
  if (!edited) {
    if (item.tags?.length) {
      for (const tag of item.tags) {
        const name = tag.replace(smartTagPrefixRe,'').trim()
        if (name.length >= 2 && name.length <= 40 && smartLetterRe.test(name)) include(name,2)
      }
    }
    if (raw.includes('#')) {
      smartHashtagRe.lastIndex = 0
      let match
      while ((match = smartHashtagRe.exec(raw)) !== null) {
        const name = match[1].trim()
        if (name.length >= 2 && name.length <= 40 && smartLetterRe.test(name)) include(name,2)
      }
    }
  }
  const subjects = new Set()
  if (anySmartSubject.test(text)) {
    for (const [name,parent,pattern] of smartSubjects) {
      if ((!edited || labels.includes(parent)) && pattern.test(text)) {
        subjects.add(name)
        include(name,3)
      }
    }
  }
  if (labels.includes('Anime') && subjects.has('Kafe')) include('Kafe anime',4)
  if (labels.includes('Humor') && smartCatRe.test(text)) include('Humor kucing',4)
  if (labels.includes('Belajar')) {
    for (const topic of ['Pemrograman','Desain','Musik']) {
      if (labels.includes(topic)) include('Belajar ' + topic.toLowerCase(),3)
    }
  }
  const local = ['Ramen','Kafe'].filter(name=>subjects.has(name))
  if (!local.length && labels.includes('Kuliner')) local.push('Kuliner')
  if (!local.length && labels.includes('Tempat')) local.push('Tempat')
  if (local.length) {
    const words = hint ? hint.words : text.split(' ')
    for (const word of words) {
      const city = smartCities.get(word)
      if (city) for (const subject of local) include(subject + ' di ' + city,4)
    }
  }
  return [...entries.values()]
}

function sameSmartEntries(a, b) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id || a[i].name !== b[i].name || a[i].priority !== b[i].priority) return false
  }
  return true
}

function sameKeys(a, b) {
  if (a.size !== b.size) return false
  for (const key of a) if (!b.has(key)) return false
  return true
}

function rankSmartGroups(groups, selected) {
  // Prefer the most descriptive label when two suggestions contain exactly the same posts.
  // Keep a selected filter even if a sync or deletion leaves fewer than two matches.
  const candidates = [...groups.values()].filter(g=>g.keys.size >= 2 || g.id === selected?.id)
  if (selected && !groups.has(selected.id)) candidates.push({...selected,keys:new Set(),members:new Set()})
  candidates.sort((a,b)=>Number(b.id===selected?.id)-Number(a.id===selected?.id) || b.priority-a.priority)
  const bySize = new Map()
  const distinct = candidates.filter(group=>{
    let seen = bySize.get(group.keys.size)
    if (!seen) { seen = []; bySize.set(group.keys.size, seen) }
    if (seen.some(keys=>sameKeys(keys, group.keys))) return false
    seen.push(group.keys)
    return true
  }).sort((a,b)=>b.priority-a.priority || b.keys.size-a.keys.size)
  // Use the three visible slots for different interests before showing broader matches.
  const featured = []
  const covered = new Set()
  for (const group of distinct) {
    let overlaps = false
    for (const key of group.keys) {
      if (covered.has(key)) { overlaps = true; break }
    }
    if (overlaps) continue
    featured.push(group)
    for (const key of group.keys) covered.add(key)
    if (featured.length === 3) break
  }
  return featured.concat(distinct.filter(group=>!featured.includes(group)))
}

function createSmartIndex() {
  const cards = new Map()
  const groups = new Map()
  function pickLabel(group) {
    let bestPriority = -1, bestName = ''
    for (const [priority, names] of group.votes) {
      if (priority > bestPriority && names.size) {
        bestPriority = priority
        bestName = names.keys().next().value
      }
    }
    group.priority = bestPriority
    group.name = bestName
  }
  function addEntry(entry, memberKey, identity) {
    let group = groups.get(entry.id)
    if (!group) {
      group = {id:entry.id,name:entry.name,priority:entry.priority,
        keys:new Set(),keyCounts:new Map(),members:new Set(),votes:new Map()}
      groups.set(entry.id, group)
    }
    group.members.add(memberKey)
    group.keys.add(identity)
    group.keyCounts.set(identity, (group.keyCounts.get(identity) || 0) + 1)
    let names = group.votes.get(entry.priority)
    if (!names) { names = new Map(); group.votes.set(entry.priority, names) }
    names.set(entry.name, (names.get(entry.name) || 0) + 1)
    if (entry.priority > group.priority) {
      group.priority = entry.priority
      group.name = entry.name
    }
  }
  function removeEntry(entry, memberKey, identity) {
    const group = groups.get(entry.id)
    if (!group) return
    group.members.delete(memberKey)
    const count = (group.keyCounts.get(identity) || 1) - 1
    if (count > 0) group.keyCounts.set(identity, count)
    else {
      group.keyCounts.delete(identity)
      group.keys.delete(identity)
    }
    const names = group.votes.get(entry.priority)
    let labelRemoved = false
    if (names) {
      const next = (names.get(entry.name) || 1) - 1
      if (next > 0) names.set(entry.name, next)
      else {
        names.delete(entry.name)
        if (!names.size) group.votes.delete(entry.priority)
        if (entry.priority === group.priority && entry.name === group.name) labelRemoved = true
      }
    }
    if (!group.members.size) groups.delete(entry.id)
    else if (labelRemoved) pickLabel(group)
  }
  function update(key, card, identity, hint) {
    const prev = cards.get(key)
    const nextEntries = card ? cardSmartEntries(card, hint) : null
    if (!prev && (!nextEntries || !nextEntries.length)) return false
    if (prev && nextEntries && prev.identity === identity && sameSmartEntries(prev.entries, nextEntries)) return false
    if (prev) {
      for (const entry of prev.entries) removeEntry(entry, key, prev.identity)
      cards.delete(key)
    }
    if (nextEntries?.length) {
      for (const entry of nextEntries) addEntry(entry, key, identity)
      cards.set(key, {identity, entries:nextEntries})
    }
    return true
  }
  function reset(index, pairs = new Map(), hints) {
    cards.clear()
    groups.clear()
    for (const card of index) {
      const key = card.item.key
      const identity = pairs.get(key)?.id ?? key
      const entries = cardSmartEntries(card, hints?.get(key))
      if (!entries.length) continue
      for (const entry of entries) addEntry(entry, key, identity)
      cards.set(key, {identity, entries})
    }
  }
  function rank(selected) {
    return rankSmartGroups(groups, selected)
  }
  return {update, reset, rank}
}

function smartCollections(index, selected, pairs = new Map()) {
  const store = createSmartIndex()
  store.reset(index, pairs)
  return store.rank(selected)
}

// The chart and the date filter must agree across month boundaries and DST.
function recentDates(days,date = new Date()) {
  const midnight = offset=>+new Date(date.getFullYear(),date.getMonth(),date.getDate()+offset)
  return {previousFrom:midnight(1-2*days),from:midnight(1-days),until:midnight(1)}
}

function currentObsessions(index,groups,days,date = new Date(),pairs = new Map()) {
  const {previousFrom,from,until} = recentDates(days,date)
  const recent = new Map()
  const prior = new Set()
  for (const {item} of index) {
    if (item.at >= from && item.at < until) recent.set(item.key,item.at)
    else if (item.at >= previousFrom && item.at < from) prior.add(item.key)
  }

  const identity = key=>pairs.get(key)?.id ?? key
  const distinct = keys=>new Set(Array.from(keys,identity)).size
  let candidates = []
  const counts = new Map()
  for (const group of groups) {
    const current = new Set()
    const earlier = new Set()
    let latest = 0
    for (const key of group.members || group.keys) {
      if (recent.has(key)) {
        current.add(identity(key))
        latest = Math.max(latest,recent.get(key))
      } else if (prior.has(key)) earlier.add(identity(key))
    }
    counts.set(group.id,{count:current.size,previous:earlier.size})
    if (current.size >= 2) candidates.push({group,keys:[...current],count:current.size,previous:earlier.size,latest})
  }
  const rank = (a,b)=>b.count-a.count || a.previous-b.previous ||
    b.group.priority-a.group.priority || b.latest-a.latest || a.group.id.localeCompare(b.group.id,'id')
  candidates.sort(rank)
  const rows = []
  while (candidates.length && rows.length < 3) {
    // Give nested topics one slot when at least 75% of the larger set is the same.
    // Use the chosen topic's actual counts for both periods and its drill-down.
    const lead = candidates[0]
    let best = lead
    candidates = candidates.filter(row=>{
      if (row.count < lead.count * .75 || !row.keys.every(key=>lead.group.keys.has(key))) return true
      if (row.group.priority > best.group.priority) best = row
      return false
    })
    rows.push(best)
  }
  return {total:distinct(recent.keys()),previousTotal:distinct(prior),counts,rows:rows.sort(rank)}
}
