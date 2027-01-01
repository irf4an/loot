// Local vocabulary. The source caption, platform tags and topic edits are independent.
const topicRules = {
  'Kuliner': 'food foods makanan makan kuliner resep masak restaurant restoran recipe cooking nasi bakso ayam ramen mie noodle noodles sushi cafe kafe coffee kopi',
  'Tempat': 'wisata restoran restaurant cafe kafe warkop hotel pantai gunung hiking camping jalanjalan travel trip holiday liburan museum beach coffee',
  'Anime': 'anime manga manhwa cosplay otaku ghibli shonen isekai',
  'Game': 'game games gaming gamer steam ps2 playstation nintendo switch xbox esport esports valorant',
  'Desain': 'design desain designer ui ux uiux figma typography font branding logo ilustrasi illustration dashboard wireframe dribbble',
  'Pemrograman': 'coding kode code programmer developer programming javascript typescript python react vue html css frontend backend github nodejs pemrograman ngoding',
  'Teknologi': 'teknologi gadget tech technology laptop komputer computer desktop smartphone hardware ai android iphone windows linux keyboard monitor pc',
  'Humor': 'humor comedy komedi meme memes lucu kocak funny ngakak jokes joke',
  'Musik': 'musik music gitar guitar album band lagu konser concert piano playlist',
  'Film': 'film films movie movies cinema bioskop serial netflix drakor drama',
  'Belajar': 'belajar tutorial tutorials panduan guide guides tips course kelas learning lesson edukasi beasiswa',
  'Olahraga': 'sport sports olahraga lari running gym workout sepakbola football badminton sepeda cycling'
}
const topics = Object.keys(topicRules)
const vocabulary = Object.entries(topicRules).map(([name,words])=>[name,words.split(' ')])
const equivalents = new Map()
for (const words of [
  'design desain', 'coffee kopi ngopi', 'cafe kafe kedai', 'restoran restaurant resto',
  'makanan food kuliner', 'masak memasak cooking cook', 'resep recipe', 'mie mi noodle noodles',
  'kucing cat cats kitten kitty', 'anjing dog dogs puppy', 'helm helmet hardhat', 'proyek konstruksi construction',
  'rambut hair', 'putih white', 'hitam black', 'merah red', 'kayu wood wooden woodworking',
  'meja desk table', 'komputer computer pc', 'jepang japan japanese', 'jakarta jkt',
  'stasiun station', 'laptop notebook', 'situs website web', 'cara tutorial panduan guide',
  'animasi animation animated', 'lucu funny humor kocak ngakak', 'game games gaming gim',
  'kode code ngoding coding programming pemrograman', 'foto gambar image photo', 'video reel reels',
  'musik music', 'film movie movies', 'meme memes', 'wisata liburan trip holiday travel'
]) {
  const group=words.split(' ')
  for (const word of group) equivalents.set(word,group[0])
}
const filler = new Set(('gw gue saya aku lu yang dulu waktu pernah kayaknya tentang lagi deket dekat sekitar itu ini dan di ke dari ada buat bikin pakai pake orang cari cariin pengen mau save simpan disimpan tersimpan nyimpen postingan post tempatnya nya sebuah the a an my i saved with on of for near about that was in').split(' '))

const nonAscii = /[^\x00-\x7f]/
const combiningMarksRe = /\p{M}/gu
const multiNonAsciiRe = /[^\p{L}\p{N}]+/gu
const multiAsciiNonAlnumRe = /[^a-z0-9]+/g
const wordTopicMask = new Map()
for (let i=0;i<vocabulary.length;i++) {
  const bit = 1 << i
  for (const term of vocabulary[i][1]) wordTopicMask.set(term,(wordTopicMask.get(term) || 0) | bit)
}

function normalizeText(value) {
  const lower = value.toLowerCase()
  return (nonAscii.test(lower)
    ? lower.normalize('NFKD').replace(combiningMarksRe,'').replace(multiNonAsciiRe,' ')
    : lower.replace(multiAsciiNonAlnumRe,' ')).trim()
}

function topicsFromWords(words, extraText) {
  let mask = 0
  for (const word of words) mask |= wordTopicMask.get(word) || 0
  if (extraText) for (const word of normalizeText(extraText).split(' ')) mask |= wordTopicMask.get(word) || 0
  if (!mask) return []
  const labels = []
  for (let i=0;i<topics.length;i++) if (mask & (1 << i)) labels.push(topics[i])
  return labels
}

function automaticTopics(item) {
  const text = [item.title,item.headline,item.description,item.quote,item.group,...(item.tags || []),item.source === 'Web' ? item.author : '',
    imageText(item),...imageLabels(item)].join(' ')
  const normalized = normalizeText(text)
  return normalized ? topicsFromWords(normalized.split(' ')) : []
}

function validTopics(value) {
  return Array.isArray(value) && value.length <= topics.length && value.every(name=>topics.includes(name))
}

// Storage returns fresh objects. Compare values structurally, guarding arrays vs plain objects.
function sameValue(a,b) {
  if(a===b) return true
  if(!a || !b || typeof a!=='object' || typeof b!=='object') return false
  if(Array.isArray(a)!==Array.isArray(b)) return false
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length && keys.every(key=>Object.hasOwn(b,key) && sameValue(a[key],b[key]))
}

function prepareCard(item, link, smartHints) {
  const needTopics = item.topics == null
  const needHints = Boolean(smartHints && (!Array.isArray(item.topics) || item.topics.length > 0))
  let labels = item.topics
  if (needTopics || needHints) {
    const rawSmart = [item.title,item.headline,item.description,item.quote,item.group,...(item.tags || []),
      imageText(item),...imageLabels(item)].filter(Boolean).join(' ')
    const normSmart = normalizeText(rawSmart)
    const words = normSmart ? normSmart.split(' ') : []
    if (needHints) smartHints.set(item.key,{raw:rawSmart,norm:normSmart,words})
    if (needTopics) labels = topicsFromWords(words,item.source === 'Web' ? item.author : '')
  }
  const resolvedLink = link !== undefined ? link : parsePost(item.url,item.source)
  const video = Boolean(item.video || isFacebookVideo(resolvedLink))
  const kind = item.clip === 'quote' ? 'quote' : video ? 'video' : hasPostImage(item) ? 'image' : item.source === 'Web' ? 'web' : 'text'
  return {item,labels,text:null,terms:null,hasLink:Boolean(resolvedLink),kind}
}

function ensureCardText(card) {
  if (card.text !== null && card.text !== undefined) return card.text
  const {item,labels,kind} = card
  const text = [item.customTitle,item.title,item.headline,item.description,item.author,item.group,...(item.tags || []),...labels,item.source,
    item.url,item.quote,item.note,imageText(item),...imageLabels(item),hasPostImage(item) && 'foto gambar', kind === 'video' && 'video']
    .filter(Boolean).join(' ').toLowerCase()
  card.text = text
  return text
}

function ensureCardTerms(card) {
  if (card.terms) return card.terms
  const text = ensureCardText(card)
  const terms = new Set(normalizeText(text).split(' ').map(word=>equivalents.get(word) || word))
  card.terms = terms
  return terms
}

function indexCard(item) {
  const card = prepareCard(item)
  ensureCardText(card)
  ensureCardTerms(card)
  return card
}

function matchesKind(card,kind) {
  if (!kind) return true
  // Offline filtering needs only the stored references, never the payloads.
  const {item} = card
  if (kind === 'offline') return Boolean(item.article || item.offlinePost)
  if (kind === 'quote') return Boolean(item.quote)
  if (card.kind) return kind === card.kind
  if (item.video || isFacebookVideo(parsePost(item.url,item.source))) return kind === 'video'
  if (hasPostImage(item)) return kind === 'image'
  return kind === (item.source === 'Web' ? 'web' : 'text')
}

// Small, explicit Indonesian phrases. Leave quoted operators, URLs and ordinary
// keyword searches alone. Show the inferred filters so they can be inspected.
function naturalFilters(input,now) {
  const inferred = []
  const prefix = /^(?:(?:tolong )?(?:cari(?:kan|in)?|tampilkan|lihat|tunjukkan)\s+)/i
  const command = prefix.test(input)
  const body = input.replace(prefix,'')
  const phrases = [
    /(?:^|\s)-?\w+:(?:"[^"]*"|\S+)/, /"[^"]*"/, /\b(?:di|dalam)\s+koleksi\s+"[^"]+"/,
    /\b(?:dari|di)\s+(?:facebook|threads|instagram|tiktok|youtube|twitter|x|web)\b/,
    /\b(?:belum|sudah|pernah|udah|belum pernah|nggak pernah)\s+(?:(?:gue|gw|aku|saya)\s+)?(?:dibuka|buka)\b/,
    /\b(?:disematkan|difavoritkan|minggu (?:ini|lalu)|\d{1,3} hari terakhir)\b/,
    /\b(?:video|gambar|foto|kutipan|artikel offline|favorit)\b/
  ]
  const text = body.replace(new RegExp(phrases.map(re=>re.source).join('|'),'gi'),
    (match,pos)=>{
      const phrase = match.toLowerCase().replace(/\s+/g,' ')
      if (match.startsWith('"') || /:/.test(match)) return match
      if (pos && !/\s/.test(body[pos-1])) return match
      if (/^(di|dalam) koleksi /.test(phrase)) inferred.push('collection:'+match.slice(match.indexOf('"')))
      else if (/^(di|dari) /.test(phrase)) inferred.push('source:'+phrase.split(' ')[1].replace(/^twitter$/,'x'))
      else if (/ (?:dibuka|buka)$/.test(phrase)) inferred.push((/^(belum|nggak)/.test(phrase) ? '-' : '')+'is:opened')
      else if (phrase.endsWith('disematkan')) inferred.push('is:pinned')
      else if (phrase.endsWith('difavoritkan')) inferred.push('is:favorite')
      else if (/hari terakhir|minggu /.test(phrase)) {
        const days = parseInt(phrase,10)
        if (days === 0) return match
        const day = new Date(now.getFullYear(),now.getMonth(),now.getDate())
        const format = d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
        if (days) day.setDate(day.getDate()-days+1)
        else {
          day.setDate(day.getDate()-(day.getDay()+6)%7)
          if (phrase === 'minggu lalu') {
            inferred.push('before:'+format(day))
            day.setDate(day.getDate()-7)
          }
        }
        inferred.push('after:'+format(day))
      } else {
        const filterPhrase = /\s(?:dari|di|yang|favorit|minggu|bulan|kemarin|hari ini|\d+ hari)\b/i.test(body)
        if (!command && !(filterPhrase && (pos === 0 || phrase === 'favorit'))) return match
        const type = new Map([['foto','image'],['gambar','image'],['video','video'],['kutipan','quote'],['artikel offline','offline']])
        inferred.push(phrase === 'favorit' ? 'is:favorite' : 'type:'+type.get(phrase))
      }
      return ' '
    })
  if (!inferred.length) return {input,inferred}
  const remainder = text.replace(/(?:-?\w+:)?"[^"]*"|\S+/g,word=>/^(?:yang|tentang|postingan|simpanan|konten|saya|aku|gue|gw|dan)$/i.test(word) ? '' : word).trim()
  return {input:[...inferred,remainder].join(' '),inferred}
}

// Keep operators out of the free-text, transcript and semantic queries.
function collectionQuery(input,now = new Date()) {
  const natural = naturalFilters(input,now)
  const tests = []
  const text = natural.input.replace(/(^|\s)(-?)(source|type|from|tag|site|collection|is|after|before):(?:"([^"]+)"|([^\s"]+))(?=\s|$)/gi,
    (raw,space,minus,key,quoted,word)=>{
      const value = (quoted || word).trim().toLowerCase()
      if (!value) return raw
      const same = entry=>entry.toLowerCase() === value
      let test
      switch (key.toLowerCase()) {
        case 'source': test = ({item})=>same(item.source); break
        case 'type': test = card=>matchesKind(card,value); break
        case 'from': test = ({item})=>Boolean(item.author) &&
          item.author.toLowerCase().replace(/^@/,'') === value.replace(/^@/,''); break
        case 'tag': test = ({item,labels})=>labels.some(same) || item.tags?.some(same); break
        case 'collection': test = ({item})=>item.collections?.some(same); break
        case 'site':
          test = ({item})=>{
            if (!item.url) return false
            try {
              const host = new URL(item.url).hostname
              return host === value || host.endsWith('.'+value)
            } catch { return false }
          }
          break
        case 'is':
          if (!['favorite','pinned','offline','opened','dead','unknown','ok','unchecked'].includes(value)) return raw
          test = ({item})=>{
            if (value === 'opened') return item.lastOpenedAt
            if (value === 'offline') return item.article || item.offlinePost
            if (value === 'favorite' || value === 'pinned') return item[value]
            if (value === 'unchecked') return item.url && !item.linkCheck
            return item.linkCheck?.status === value
          }
          break
        default: {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return raw
          const date = new Date(value+'T00:00')
          if (!Number.isFinite(+date) || date.getDate() !== Number(value.slice(-2))) return raw
          test = key.toLowerCase() === 'after' ? ({item})=>item.at >= +date : ({item})=>item.at < +date
        }
      }
      tests.push(minus ? card=>!test(card) : test)
      return space
    })
  return {text:text.trim().replace(/\s+/g,' '),matches:card=>tests.every(test=>test(card)),filtered:tests.length > 0,inferred:natural.inferred}
}

function memoryQuery(input, now = new Date()) {
  const raw = input.toLowerCase().trim()
  let text = normalizeText(raw)
  let from = -Infinity, until = Infinity
  const year = now.getFullYear(), month = now.getMonth(), day = now.getDate()
  const periods = [
    [/\b(bulan lalu|last month)\b/,new Date(year,month-1,1),new Date(year,month,1)],
    [/\b(bulan ini|this month)\b/,new Date(year,month,1),new Date(year,month+1,1)],
    [/\b(kemarin|yesterday)\b/,new Date(year,month,day-1),new Date(year,month,day)],
    [/\b(hari ini|today)\b/,new Date(year,month,day),new Date(year,month,day+1)]
  ]
  for (const [pattern,start,end] of periods) {
    if (!pattern.test(text)) continue
    text = text.replace(pattern,'')
    from = +start
    until = +end
    break
  }
  const words = text.split(' ').filter(word=>word && !filler.has(word))
  return {raw, from, until, words, terms:[...new Set(words.map(word=>equivalents.get(word) || word))],
    identifiers:words.filter(word=>/\d/.test(word))}
}

function searchCards(index, input, source='', topic='', now, similarities, transcriptMatches) {
  const query = typeof input === 'string' ? memoryQuery(input,now) : input
  const results = []
  const needed = Math.ceil(query.terms.length / 2)
  for (const card of index) {
    const {item,labels} = card
    if (source && item.source !== source) continue
    if (topic && !labels.includes(topic)) continue
    if (item.at < query.from || item.at >= query.until) continue
    let score = 0
    if (query.raw) {
      const transcriptMatch = transcriptMatches?.get(item.transcript)
      if (transcriptMatch) {
        results.push({card:{...card,transcriptMatch},score:100})
        continue
      }
      const text = ensureCardText(card)
      if (text.includes(query.raw)) score = 100
      else if (query.terms.length) {
        let mayMatch = true
        if (!card.terms && !nonAscii.test(text)) {
          if (query.identifiers.some(id=>!text.includes(id))) continue
          let possible = 0
          for (const term of query.terms) {
            if (equivalents.has(term) || text.includes(term)) possible++
          }
          mayMatch = possible >= needed
        }
        if (mayMatch) {
          const terms = ensureCardTerms(card)
          if (query.identifiers.some(id=>!terms.has(id))) continue
          for (const term of query.terms) {
            if (terms.has(term)) score++
          }
        }
        if (score < needed) {
          const match = similarities?.get(item.key)
          const similarity = match?.score ?? match
          // Short queries have less context, so require a closer match.
          if (similarity >= (query.words.length > 1 ? 0.38 : 0.43)) {
            results.push({card:{...card,semantic:true,ocrPart:match.ocrPart},score:similarity})
          }
          continue
        }
      } else if (query.from === -Infinity) continue
    }
    results.push({card,score})
  }
  if (query.raw) results.sort((a,b)=>b.score-a.score)
  return results.map(result=>result.card)
}

// Only compare standalone URLs. Keep fragments and content-specific parameters.
function sharedArticle(text) {
  const page = parsePost(text,'Web')
  if (!page) return
  const url = new URL(page.url)
  for (const key of [...url.searchParams.keys()]) {
    if (/^(?:utm_(?:source|medium|campaign|term|content|id)|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key)
  }
  if (url.pathname !== '/' || url.search) return url.href
}

const dupHttpRe = /https?:\/\//i
const dupUrlOnlyRe = /^https?:\/\/\S+$/i
const dupTruncatedRe = /(?:…|\.{3})$/
const dupSpacesRe = /\s+/g
const dupWordCaseRe = /\S+/g
const dupStripHttpRe = /https?:\/\/\S+/gi
const dupUnicodeWordRe = /[\p{L}\p{N}]+/gu
const dupAsciiWordRe = /[a-z0-9]+/g

function duplicateSignature(item, link) {
  if (item.standalone || (item.source !== 'Facebook' && item.source !== 'Threads')) return
  const resolved = link !== undefined ? link : parsePost(item.url,item.source)
  if (!resolved || resolved.key !== item.key) return
  const raw0 = item.title || ''
  const raw = (nonAscii.test(raw0) ? raw0.normalize('NFC') : raw0).replace(dupSpacesRe,' ').trim()
  if (dupTruncatedRe.test(raw)) return
  const hasHttp = raw.includes('http') && dupHttpRe.test(raw)
  const kind = item.video || isFacebookVideo(resolved) ? 'video' : hasPostImage(item) ? 'photo' : 'text'
  if (kind === 'text' && hasHttp && dupUrlOnlyRe.test(raw)) {
    const url = sharedArticle(raw)
    if (!url) return
    return 'url:' + url
  }
  // Paths and query values in URLs can be case-sensitive.
  const text = hasHttp ? raw.replace(dupWordCaseRe,word=>dupHttpRe.test(word) ? word : word.toLowerCase()) : raw.toLowerCase()
  if (text.length >= 65) {
    const cleaned = hasHttp ? text.replace(dupStripHttpRe,'') : text
    const words = new Set()
    const pattern = nonAscii.test(cleaned) ? dupUnicodeWordRe : dupAsciiWordRe
    pattern.lastIndex = 0
    let match
    while ((match = pattern.exec(cleaned)) !== null) {
      words.add(match[0])
      if (words.size >= 8) return kind + ':' + text
    }
  }
  if (kind === 'photo' && storedPreview(item.image) &&
      (isMediaRef(item.image) ? Number(item.image.split(':')[1]) : item.image.length) >= 512) {
    return 'image:' + item.image + ':' + text
  }
}

// Match only complete, distinctive captions, standalone URLs or identical local photos.
// Use deterministic pair IDs so incremental updates match full recomputation.
function createDuplicateIndex() {
  const buckets = new Map()
  const signatures = new Map()
  const pairs = new Map()
  const pairReason = signature => signature.startsWith('image:') ? 'Pratinjau gambar identik' :
    signature.startsWith('url:') ? 'Tautan sama' : 'Teks postingan sama'
  function syncBucket(signature, affected) {
    const bucket = buckets.get(signature)
    if (!bucket) return false
    const members = [...bucket.values()]
    const beforeIds = new Map()
    for (const member of members) {
      beforeIds.set(member.key, pairs.get(member.key)?.id)
      pairs.delete(member.key)
    }
    if (bucket.size === 2) {
      const [a,b] = members
      if (a.source !== b.source && !(a.video?.seconds && b.video?.seconds && Math.abs(a.video.seconds-b.video.seconds)>2)) {
        const reason = pairReason(signature)
        const id = a.key < b.key ? a.key : b.key
        pairs.set(a.key,{other:b,reason,id})
        pairs.set(b.key,{other:a,reason,id})
      }
    }
    let changed = false
    for (const member of members) {
      if (beforeIds.get(member.key) !== pairs.get(member.key)?.id) {
        changed = true
        affected?.add(member.key)
      }
    }
    return changed
  }
  function update(key, item, link) {
    const oldSig = signatures.get(key)
    const nextSig = item ? duplicateSignature(item, link) : undefined
    const oldId = pairs.get(key)?.id
    const affected = new Set()
    let changed = false
    if (oldSig && oldSig !== nextSig) {
      signatures.delete(key)
      pairs.delete(key)
      const oldBucket = buckets.get(oldSig)
      oldBucket.delete(key)
      if (!oldBucket.size) buckets.delete(oldSig)
      else if (syncBucket(oldSig, affected)) changed = true
    }
    if (nextSig) {
      let bucket = buckets.get(nextSig)
      if (!bucket) { bucket = new Map(); buckets.set(nextSig, bucket) }
      bucket.set(key, item)
      signatures.set(key, nextSig)
      if (syncBucket(nextSig, affected)) changed = true
    }
    if (oldId !== pairs.get(key)?.id) {
      changed = true
      affected.add(key)
    }
    return {changed, affectedKeys:[...affected]}
  }
  function reset(items, links) {
    buckets.clear()
    signatures.clear()
    pairs.clear()
    for (const item of items) {
      const sig = duplicateSignature(item, links?.get(item.key))
      if (!sig) continue
      let bucket = buckets.get(sig)
      if (!bucket) { bucket = new Map(); buckets.set(sig, bucket) }
      bucket.set(item.key, item)
      signatures.set(item.key, sig)
    }
    for (const sig of buckets.keys()) syncBucket(sig)
  }
  return {pairs, update, reset}
}

function duplicateSources(items) {
  const index = createDuplicateIndex()
  index.reset(items)
  return index.pairs
}

// Track Facebook group names inferred from sibling posts sharing the same group ID.
function createGroupTracker() {
  const sources = new Map()
  const names = new Map()
  const dependents = new Map()
  const meta = new Map()
  function recompute(groupId, changed) {
    const prev = names.get(groupId)
    const contributors = sources.get(groupId)
    let next
    if (contributors?.size) {
      for (const value of contributors.values()) next = value
    }
    if (next) names.set(groupId, next)
    else names.delete(groupId)
    if (prev !== next) {
      const deps = dependents.get(groupId)
      if (deps) for (const dep of deps) changed.push(dep)
    }
  }
  function update(key, rawItem) {
    const prev = meta.get(key)
    const groupId = rawItem?.url ? facebookGroupId(rawItem.url) : ''
    const clean = groupId && rawItem.group ? cleanFacebookName(rawItem.group) : ''
    const hasOwn = Boolean(clean)
    if (prev && prev.groupId === groupId && prev.hasOwn === hasOwn &&
        (!hasOwn || sources.get(groupId)?.get(key) === clean)) return []
    const changed = []
    const affectedGroups = new Set()
    if (prev) {
      if (prev.hasOwn) {
        const contributors = sources.get(prev.groupId)
        if (contributors) {
          contributors.delete(key)
          if (!contributors.size) sources.delete(prev.groupId)
        }
        affectedGroups.add(prev.groupId)
      } else {
        const deps = dependents.get(prev.groupId)
        if (deps) {
          deps.delete(key)
          if (!deps.size) dependents.delete(prev.groupId)
        }
      }
      meta.delete(key)
    }
    if (groupId) {
      meta.set(key, {groupId, hasOwn})
      if (hasOwn) {
        let contributors = sources.get(groupId)
        if (!contributors) { contributors = new Map(); sources.set(groupId, contributors) }
        contributors.set(key, clean)
        affectedGroups.add(groupId)
      } else {
        let deps = dependents.get(groupId)
        if (!deps) { deps = new Set(); dependents.set(groupId, deps) }
        deps.add(key)
      }
    }
    for (const id of affectedGroups) recompute(id, changed)
    return changed
  }
  function clear() {
    sources.clear()
    names.clear()
    dependents.clear()
    meta.clear()
  }
  return {update, names, clear}
}

function sameRaw(oldRaw, newRaw) {
  return (!oldRaw && !newRaw) || Boolean(oldRaw && newRaw && oldRaw !== newRaw && sameValue(oldRaw, newRaw))
}

function insertSorted(list, card, compare) {
  let low = 0, high = list.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (compare(list[mid], card) <= 0) low = mid + 1
    else high = mid
  }
  list.splice(low, 0, card)
}

function rebuildPositions(list) {
  const positions = new Map()
  const items = new Array(list.length)
  for (let i = 0; i < list.length; i++) {
    positions.set(list[i].item.key, i)
    items[i] = list[i].item
  }
  return {positions, items}
}

function patchList(list, items, positions, cards, touched, compare, orderChanged) {
  if (!orderChanged && touched.size <= 32) {
    const nextList = list.slice()
    const nextItems = items.slice()
    for (const key of touched) {
      const pos = positions.get(key)
      const card = cards.get(key)
      if (pos !== undefined && card) {
        nextList[pos] = card
        nextItems[pos] = card.item
      }
    }
    return {list:nextList, items:nextItems, positions}
  }
  if (touched.size <= 32) {
    const nextList = list.slice()
    const removeAt = []
    for (const key of touched) {
      const pos = positions.get(key)
      if (pos !== undefined) removeAt.push(pos)
    }
    removeAt.sort((a,b)=>b-a)
    for (const pos of removeAt) nextList.splice(pos, 1)
    for (const key of touched) {
      const card = cards.get(key)
      if (card) insertSorted(nextList, card, compare)
    }
    return {list:nextList, ...rebuildPositions(nextList)}
  }
  const nextList = [...cards.values()].sort(compare)
  return {list:nextList, ...rebuildPositions(nextList)}
}

function updateTopicMembers(members, key, oldLabels, nextLabels) {
  let changed = false
  const oldSet = oldLabels ? new Set(oldLabels) : null
  const nextSet = nextLabels ? new Set(nextLabels) : null
  if (oldSet) {
    for (const label of oldSet) {
      if (nextSet?.has(label)) continue
      const bucket = members.get(label)
      if (bucket) {
        bucket.delete(key)
        if (!bucket.size) members.delete(label)
      }
      changed = true
    }
  }
  if (nextSet) {
    for (const label of nextSet) {
      if (oldSet?.has(label)) continue
      let bucket = members.get(label)
      if (!bucket) { bucket = new Set(); members.set(label, bucket) }
      bucket.add(key)
      changed = true
    }
  }
  return changed
}

// Maintain normalized items, search index entries, pair links, group inference and topic sets incrementally.
function createCollectionStore({withTrash = false, withSmartHints = false} = {}) {
  const compareActive = (a,b) => (b.item.sortAt ?? b.item.at) - (a.item.sortAt ?? a.item.at)
  const compareTrash = (a,b) => b.item.removedAt - a.item.removedAt
  const activeRaw = new Map()
  const activeCards = new Map()
  const activeGroups = createGroupTracker()
  const duplicates = createDuplicateIndex()
  const activeTopicMembers = new Map()
  let activeList = [], activeItems = [], activePositions = new Map()
  const activeSources = new Map()
  let pinnedCount = 0

  const trashRaw = new Map()
  const trashCards = new Map()
  const trashGroups = createGroupTracker()
  const trashTopicMembers = new Map()
  let trashList = [], trashItems = [], trashPositions = new Map()
  const trashSources = new Map()
  let loaded = false

  // Keep filter visibility independent of the current search. An edit to a
  // card in a large collection only touches the relevant source counts.
  function countSource(counts, next, previous) {
    if (next === previous) return
    if (previous) {
      const left = counts.get(previous) - 1
      if (left) counts.set(previous,left)
      else counts.delete(previous)
    }
    if (next) counts.set(next,(counts.get(next) || 0) + 1)
  }

  function apply(changes, now = Date.now()) {
    const activeTouched = new Set()
    const trashTouched = new Set()
    for (const [key, change] of Object.entries(changes)) {
      if (key.startsWith('loot:')) continue
      const newValue = change?.newValue
      const oldActive = activeRaw.get(key)
      const oldTrash = withTrash ? trashRaw.get(key) : undefined
      const nextActive = isLootItem(key, newValue) ? newValue : undefined
      const nextTrash = withTrash && !nextActive && inTrash(key, newValue, now) ? newValue : undefined
      if (!sameRaw(oldActive, nextActive)) {
        if (nextActive) activeRaw.set(key, nextActive)
        else activeRaw.delete(key)
        activeTouched.add(key)
        for (const dep of activeGroups.update(key, nextActive)) activeTouched.add(dep)
      }
      if (withTrash && !sameRaw(oldTrash, nextTrash)) {
        if (nextTrash) trashRaw.set(key, nextTrash)
        else trashRaw.delete(key)
        trashTouched.add(key)
        for (const dep of trashGroups.update(key, nextTrash?.trash)) trashTouched.add(dep)
      }
    }
    if (!activeTouched.size && !trashTouched.size) {
      return {changed:false, full:false, activeChanged:false, trashChanged:false, activeKeys:[],
        topicsChanged:false, trashTopicsChanged:false, pairChanged:false}
    }
    let activeTopicsChanged = false
    let pairChanged = false
    const pairAffectedKeys = new Set()
    if (activeTouched.size) {
      let orderChanged = false
      for (const key of activeTouched) {
        const oldCard = activeCards.get(key)
        const raw = activeRaw.get(key)
        const link = raw ? parsePost(raw.url, raw.source) : undefined
        const nextCard = raw ? prepareCard(normalizeCollectionItem(key, raw, activeGroups.names, link), link) : undefined
        const oldOrder = oldCard ? (oldCard.item.sortAt ?? oldCard.item.at) : undefined
        const nextOrder = nextCard ? (nextCard.item.sortAt ?? nextCard.item.at) : undefined
        if (oldOrder !== nextOrder) orderChanged = true
        if (nextCard) activeCards.set(key, nextCard)
        else activeCards.delete(key)
        countSource(activeSources,nextCard?.item.source,oldCard?.item.source)
        pinnedCount += (nextCard?.item.pinned ? 1 : 0) - (oldCard?.item.pinned ? 1 : 0)
        if (updateTopicMembers(activeTopicMembers, key, oldCard?.labels, nextCard?.labels)) activeTopicsChanged = true
        const dup = duplicates.update(key, nextCard?.item, link)
        if (dup.changed) pairChanged = true
        for (const affected of dup.affectedKeys) pairAffectedKeys.add(affected)
      }
      const patched = patchList(activeList, activeItems, activePositions, activeCards, activeTouched, compareActive, orderChanged)
      activeList = patched.list
      activeItems = patched.items
      activePositions = patched.positions
    }
    let trashTopicsChanged = false
    if (trashTouched.size) {
      let orderChanged = false
      for (const key of trashTouched) {
        const oldCard = trashCards.get(key)
        const raw = trashRaw.get(key)
        const link = raw ? parsePost(raw.trash.url, raw.trash.source) : undefined
        const nextCard = raw ? prepareCard({...normalizeCollectionItem(key, raw.trash, trashGroups.names, link), removedAt:raw.removedAt}, link) : undefined
        if (oldCard?.item.removedAt !== nextCard?.item.removedAt) orderChanged = true
        if (nextCard) trashCards.set(key, nextCard)
        else trashCards.delete(key)
        countSource(trashSources,nextCard?.item.source,oldCard?.item.source)
        if (updateTopicMembers(trashTopicMembers, key, oldCard?.labels, nextCard?.labels)) trashTopicsChanged = true
      }
      const patched = patchList(trashList, trashItems, trashPositions, trashCards, trashTouched, compareTrash, orderChanged)
      trashList = patched.list
      trashItems = patched.items
      trashPositions = patched.positions
    }
    return {
      changed:true,
      full:false,
      activeChanged:activeTouched.size > 0,
      trashChanged:trashTouched.size > 0,
      activeKeys:[...new Set([...activeTouched, ...pairAffectedKeys])],
      topicsChanged:activeTopicsChanged || pairChanged,
      trashTopicsChanged,
      pairChanged
    }
  }

  function replace(records, now = Date.now()) {
    if (!loaded) {
      activeRaw.clear(); activeCards.clear(); activeGroups.clear(); activeTopicMembers.clear()
      activeSources.clear()
      pinnedCount = 0
      trashRaw.clear(); trashCards.clear(); trashGroups.clear(); trashTopicMembers.clear()
      trashSources.clear()
      for (const [key, value] of Object.entries(records)) {
        if (key.startsWith('loot:')) continue
        if (isLootItem(key, value)) {
          activeRaw.set(key, value)
          activeGroups.update(key, value)
        } else if (withTrash && inTrash(key, value, now)) {
          trashRaw.set(key, value)
          trashGroups.update(key, value.trash)
        }
      }
      const links = new Map()
      const smartHints = withSmartHints ? new Map() : undefined
      for (const [key, raw] of activeRaw) {
        const link = parsePost(raw.url, raw.source)
        links.set(key, link)
        const card = prepareCard(normalizeCollectionItem(key, raw, activeGroups.names, link), link, smartHints)
        activeCards.set(key, card)
        countSource(activeSources,card.item.source)
        if (card.item.pinned) pinnedCount++
        for (const label of card.labels) {
          let bucket = activeTopicMembers.get(label)
          if (!bucket) { bucket = new Set(); activeTopicMembers.set(label, bucket) }
          bucket.add(key)
        }
      }
      activeList = [...activeCards.values()].sort(compareActive)
      ;({positions:activePositions, items:activeItems} = rebuildPositions(activeList))
      duplicates.reset(activeItems, links)
      if (withTrash) {
        for (const [key, raw] of trashRaw) {
          const link = parsePost(raw.trash.url, raw.trash.source)
          const card = prepareCard({...normalizeCollectionItem(key, raw.trash, trashGroups.names, link), removedAt:raw.removedAt}, link)
          trashCards.set(key, card)
          countSource(trashSources,card.item.source)
          for (const label of card.labels) {
            let bucket = trashTopicMembers.get(label)
            if (!bucket) { bucket = new Set(); trashTopicMembers.set(label, bucket) }
            bucket.add(key)
          }
        }
        trashList = [...trashCards.values()].sort(compareTrash)
        ;({positions:trashPositions, items:trashItems} = rebuildPositions(trashList))
      }
      loaded = true
      return {changed:true, full:true, activeChanged:true, trashChanged:withTrash,
        activeKeys:[...activeCards.keys()], topicsChanged:true, trashTopicsChanged:withTrash, pairChanged:true,
        ...(smartHints && {smartHints})}
    }
    const changes = {}
    for (const [key, value] of Object.entries(records)) {
      if (key.startsWith('loot:')) continue
      const old = activeRaw.get(key) || (withTrash ? trashRaw.get(key) : undefined)
      if (!old) {
        if (isLootItem(key, value) || (withTrash && inTrash(key, value, now))) changes[key] = {newValue:value}
      } else if (old === value || !sameValue(old, value) || (withTrash && trashRaw.has(key) && !inTrash(key, value, now))) {
        changes[key] = {newValue:value}
      }
    }
    for (const key of activeRaw.keys()) {
      if (!Object.hasOwn(records, key)) changes[key] = {}
    }
    if (withTrash) {
      for (const key of trashRaw.keys()) {
        if (!Object.hasOwn(records, key)) changes[key] = {}
      }
    }
    return apply(changes, now)
  }

  function pruneTrash(now = Date.now()) {
    if (!withTrash) return {changed:false, full:false, activeChanged:false, trashChanged:false, activeKeys:[],
      topicsChanged:false, trashTopicsChanged:false, pairChanged:false}
    const expired = {}
    for (const [key, raw] of trashRaw) {
      if (!inTrash(key, raw, now)) expired[key] = {}
    }
    return apply(expired, now)
  }

  function topicCounts(trashView = false) {
    const members = trashView ? trashTopicMembers : activeTopicMembers
    const cards = trashView ? trashCards : activeCards
    const counts = new Map()
    for (const [label, bucket] of members) counts.set(label, bucket.size)
    if (!trashView && duplicates.pairs.size) {
      for (const [key, pair] of duplicates.pairs) {
        if (key !== pair.id) continue
        const first = cards.get(key)
        const second = cards.get(pair.other.key)
        if (!first || !second) continue
        for (const label of first.labels) {
          if (second.labels.includes(label)) {
            const next = (counts.get(label) || 0) - 1
            if (next > 0) counts.set(label, next)
            else counts.delete(label)
          }
        }
      }
    }
    return counts
  }

  return {
    get activeItems() { return activeItems },
    get activeIndex() { return activeList },
    get trashItems() { return trashItems },
    get trashIndex() { return trashList },
    get pairs() { return duplicates.pairs },
    get loaded() { return loaded },
    apply, replace, pruneTrash, topicCounts,
    getActiveCard: key => activeCards.get(key),
    hasActive: key => activeRaw.has(key),
    hasSource: (source,trashView = false) => (trashView ? trashSources : activeSources).has(source),
    hasPinned: () => pinnedCount > 0
  }
}

// Only collapse results that both passed the current filters. Keep sort order,
// including pin and search relevance, and never mutate the underlying index.
function groupSources(cards,pairs,transcriptMatches) {
  if (!pairs.size) return cards
  const visible = new Set(cards.map(({item})=>item.key))
  const grouped = []
  for (const card of cards) {
    const key = card.item.key
    if (!visible.has(key)) continue
    const pair = pairs.get(key)
    if (pair && visible.delete(pair.other.key)) {
      const entry = {...card,pair}
      const match = transcriptMatches?.get(pair.other.transcript)
      if (match) entry.otherTranscriptMatch = match
      grouped.push(entry)
    } else grouped.push(card)
  }
  return grouped
}

function otherSourceLink({other,reason},report) {
  const anchor = document.createElement('a')
  anchor.className = 'other-source'
  anchor.target = '_blank'
  anchor.rel = 'noopener noreferrer'
  anchor.textContent = other.source + ' ↗'
  const byline = [other.author,other.group].filter(Boolean).join(' di ')
  anchor.title = [reason,byline,'Buka di ' + other.source].filter(Boolean).join(' · ')
  anchor.setAttribute('aria-label','Buka juga di ' + other.source)
  bindSourceLink(anchor,other,parsePost(other.url,other.source),report)
  return anchor
}

const gemAge = 30 * 86400000
function isForgotten(item, now = Date.now(), pairs, hasLink) {
  const other = pairs?.get(item.key)?.other
  const latest = Math.max(item.at,item.lastOpenedAt || 0,other?.at || 0,other?.lastOpenedAt || 0)
  return latest <= now-gemAge && (hasLink ?? Boolean(parsePost(item.url,item.source)))
}

// Local calendar days keep the choice stable through reloads and daylight saving changes.
function dailyGem(pool, date = new Date()) {
  const day = Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()) / 86400000
  if (pool.length) return pool[day % pool.length]
}

function mediaTime(seconds) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  const prefix = hours ? hours + ':' + String(minutes).padStart(2,'0') : minutes
  return prefix + ':' + String(seconds % 60).padStart(2,'0')
}

// Keep the canonical ID and backup URL independent of the playback offset.
function sourcePosition(item,link) {
  if (!['YouTube','Web'].includes(item.source) || !link || link.key !== item.key) return
  const seconds = item.positionSeconds ?? link.positionSeconds
  if (Number.isSafeInteger(seconds) && seconds >= 0) return seconds
}

function sourceHref(item,link) {
  if (item.clip === 'quote' && item.quote && item.source === 'Web') {
    const url = new URL(link.url)
    const lines = item.quote.trim().split(/\s*[\r\n]+\s*/)
    const words = lines[0].split(/\s+/)
    const encode = text=>encodeURIComponent(text.toWellFormed()).replace(/-/g,'%2D')
    // Long or multi-paragraph quotes use a text range. A missing match still
    // opens the original page, including an existing section anchor.
    const range = words.length > 24 || lines.length > 1
    const fragment = range ? encode(words.slice(0,8).join(' '))+','+encode(lines.at(-1).split(/\s+/).slice(-8).join(' ')) :
      encode(words.join(' '))
    if (fragment.length <= 1500) url.hash = url.hash.split(':~:')[0]+':~:text='+fragment
    return url.href
  }
  const seconds = sourcePosition(item,link)
  if (seconds == null || item.source!=='YouTube') return link.url
  const url = new URL(link.url)
  url.searchParams.set('t',seconds + 's')
  return url.href
}

// Ordinary links keep browser navigation. For metadata recovery the worker opens
// the tab and records the timestamp only after tabs.create succeeds.
function bindSourceLink(anchor,item,link,report) {
  anchor.href = sourceHref(item,link)
  if (linkPlatforms.has(item.source)) anchor.title = 'Buka di ' + item.source + ' · ' + anchor.href
  // Read-only views such as Wrapped have no recovery UI. Keep their links
  // direct while still recording explicit opens for Forgotten Gems.
  const action = report && sourceAction(item,link)
  const record = ()=>chrome.runtime.sendMessage({action:'markOpened',key:item.key,at:item.at}).catch(()=>{})
  anchor.addEventListener('auxclick',event=>{
    if (event.button === 1 && !event.defaultPrevented) record()
  })
  anchor.addEventListener('click',async event=>{
    if (event.defaultPrevented || event.altKey) return
    if (!action || event.ctrlKey || event.metaKey || event.shiftKey) return record()
    event.preventDefault()
    try {
      const result = await chrome.runtime.sendMessage({action,key:item.key})
      report(result.error || '')
    } catch { report('Buka ulang Loot lalu coba lagi.') }
  })
}

function drawLoot(cards, previous, random=Math.random) {
  if (cards.length < 2) return cards[0]
  const pool = cards.filter(card=>card.item.key !== previous)
  const older = pool.filter(card=>card.item.at < Date.now()-30*86400000)
  const choices = older.length && random()<0.5 ? older : pool
  return choices[Math.floor(random()*choices.length)]
}
