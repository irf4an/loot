// Pass groupSources(store.activeIndex, store.pairs) or normalized items.
// Only explicit pairs are collapsed. All returned keys refer to real saves.
// Bounds are Dates or epoch milliseconds, inclusive from and exclusive until.
function buildRecap(items, from, until, history) {
  const time = value => typeof value === 'number' ? value : value?.getTime?.()
  from = time(from)
  until = time(until)
  const first = new Date(from)
  if (+first !== from || +new Date(until) !== until || from >= until) {
    throw new RangeError('Rentang waktu rekap tidak valid.')
  }

  // Advance by local calendar boundaries, including short and long days.
  const last = new Date(until - 1)
  const unit = first.getFullYear() === last.getFullYear() && first.getMonth() === last.getMonth()
    ? 'day' : 'month'
  const trend = []
  for (let start = from; start < until;) {
    const next = new Date(start)
    if (unit === 'day') next.setDate(next.getDate() + 1)
    else next.setMonth(next.getMonth() + 1, 1)
    next.setHours(0, 0, 0, 0)
    const end = next < until ? +next : until
    trend.push({from:start, until:end, count:0, keys:[]})
    start = end
  }

  const keys = []
  const unopened = []
  const seen = new Set()
  const sources = new Map()
  const topics = new Map()
  const creators = new Map()

  function eligible(item) {
    if (!item || item.removed || item.removedAt != null || item.trash || item.replaced) return false
    const {key, source, at} = item
    if (!Number.isSafeInteger(at) || at < 0 || at < from || at >= until) return false
    if (typeof key !== 'string' || !key.trim() || typeof source !== 'string' || !source.trim()) return false
    return typeof isLootItem === 'function' ? isLootItem(key, item) : !key.startsWith('loot:')
  }

  function add(rows, name, key, source) {
    const id = source ? source + ':' + name.toLowerCase() : name
    let row = rows.get(id)
    if (!row) {
      row = {name, count:0, keys:[]}
      if (source) row.source = source
      rows.set(id, row)
    }
    row.count++
    row.keys.push(key)
  }

  function addTopics(item, labels, included) {
    const names = item.topics ?? labels ?? (typeof automaticTopics === 'function' ? automaticTopics(item) : [])
    if (!Array.isArray(names)) return
    for (const name of names) {
      if (typeof name !== 'string' || !name.trim() || included.has(name)) continue
      included.add(name)
      add(topics, name, item.key)
    }
  }

  for (const card of items) {
    const main = card?.item ?? card
    const other = card?.pair?.other
    const hasMain = eligible(main)
    const hasOther = eligible(other)
    if (!hasMain && !hasOther) continue
    if ((hasMain && seen.has(main.key)) || (hasOther && seen.has(other.key))) continue
    if (hasMain) seen.add(main.key)
    if (hasOther) seen.add(other.key)

    // Collection filters dates before grouping. Keep its first matching source
    // for the trend, source and creator, even when both saves are in range.
    const {key, at, source, author, url} = hasMain ? main : other
    keys.push(key)
    if (history && !main.lastOpenedAt && !other?.lastOpenedAt && !history.get(key)?.other?.lastOpenedAt) {
      const hasLink = hasMain ? card.hasLink : undefined
      if (hasLink ?? Boolean(parsePost(url,source))) unopened.push(key)
    }
    const period = trend.find(row => at < row.until)
    period.count++
    period.keys.push(key)
    add(sources, source, key)

    // src/background/capture.js uses a hostname as the default Web byline.
    const name = typeof author === 'string' ? author.trim().replace(/\s+/g, ' ').normalize('NFC') : ''
    const isHost = source === 'Web' && URL.canParse(url) && new URL(url).hostname === name.toLowerCase()
    if (name && !isHost) add(creators, name, key, source)

    // A topic exclusive to the second save should open that save.
    const included = new Set()
    if (hasMain) addTopics(main, card.labels, included)
    if (hasOther) addTopics(other, undefined, included)
  }

  const compare = new Intl.Collator('id').compare
  const rank = rows => [...rows.values()].sort((a,b) =>
    b.count - a.count || compare(a.name, b.name) || compare(a.source || '', b.source || ''))
  return {from, until, unit, total:keys.length, keys, trend, unopened,
    sources:rank(sources), topics:rank(topics), creators:rank(creators)}
}

// Filter before pairing, including when a pair straddles a calendar boundary.
// Only a last-open timestamp is retained. Never infer visit counts from it.
function personalRecap(cards,from,until,pairs = new Map()) {
  const start = new Date(from)
  const months = new Date(until-1).getMonth() === start.getMonth() ? 1 : 12
  const previousFrom = +new Date(start.getFullYear(),start.getMonth()-months,1)
  const current = [], prior = []
  for (const card of cards) {
    const {at} = card.item || card
    const other = card.pair?.other?.at
    if ((at>=from && at<until) || (other>=from && other<until)) current.push(card)
    if ((at>=previousFrom && at<from) || (other>=previousFrom && other<from)) prior.push(card)
  }
  const now = buildRecap(groupSources(current,pairs),from,until,pairs)
  const before = buildRecap(groupSources(prior,pairs),previousFrom,from)
  const counts = new Map(before.topics.map(row=>[row.name,row.count]))
  const changes = counts.size ? now.topics.map(row=>({...row,previous:counts.get(row.name) || 0}))
    .filter(row=>row.count!==row.previous).sort((a,b)=>
      Math.abs(b.count-b.previous)-Math.abs(a.count-a.previous) || b.count-a.count) : []
  return {...now,previousTotal:before.total,previousFrom,changes}
}
