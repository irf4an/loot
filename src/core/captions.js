// WebVTT or SRT source -> [{startMs, endMs, text}]. Times are integer
// milliseconds. Render text with textContent, including escaped literals.
function parseCaptions(text) {
  // Reject oversized imports as a whole instead of returning a partial file.
  const maxLength = 2 * 1024 * 1024
  const maxCues = 50000
  if (typeof text !== 'string' || text.length > maxLength || text.includes('\0')) return []

  function milliseconds(value) {
    const parts = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)([.,])(\d{3})$/.exec(value)
    if (!parts || (!parts[1] && parts[4] === ',')) return
    const seconds = Number(parts[1] || 0) * 3600 + Number(parts[2]) * 60 + Number(parts[3])
    const ms = seconds * 1000 + Number(parts[5])
    if (Number.isSafeInteger(ms)) return ms
  }

  const entities = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',lrm:'\u200e',rlm:'\u200f'}
  function decodeEntity(match, name) {
    if (name[0] !== '#') return entities[name]
    const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2),16) : Number(name.slice(1))
    if (code < 1 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\ufffd'
    return String.fromCodePoint(code)
  }

  // Never parse user input into a document. Strip markup before decoding
  // entities so that literal comparisons and escaped tags stay readable.
  function plainText(body) {
    return body
      .replace(/<!--[\s\S]*?(?:-->|$)/g,' ')
      .replace(/<(script|style|iframe|object|svg|template)\b[^<>]*?(?:\/>|>[\s\S]*?(?:<\/\1\s*>|$))/gi,' ')
      .replace(/<br\b[^<>]*>/gi,'\n')
      .replace(/<\/?[a-z][^<>]*>|<\d+:[\d:.]+>|\{\\[^{}]*\}/gi,'')
      .replace(/&(amp|lt|gt|quot|apos|nbsp|lrm|rlm|#\d+|#[xX][\da-fA-F]+);/g,decodeEntity)
      .replace(/[^\S\n]+/g,' ')
      .replace(/ ?\n(?: ?\n)* ?/g,'\n')
      .trim()
  }

  const source = text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
    .replace(/^WEBVTT(?:[ \t][^\n]*)?(?:\n|$)/,'')
  const cues = []
  // A block contains an optional identifier, a timing line (possibly with
  // positioning settings), and one or more lines of dialogue.
  const cue = /^(?:[^\n]*\n)?[ \t]*([\d:.,]+)[ \t]*-->[ \t]*([\d:.,]+)(?:[ \t][^\n]*)?\n([\s\S]+)$/
  let offset = 0
  for (const boundary of source.matchAll(/\n(?:[ \t]*\n)+|$/g)) {
    const block = source.slice(offset,boundary.index).trim()
    offset = boundary.index + boundary[0].length
    if (!block || /^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block)) continue
    const match = cue.exec(block)
    if (!match || match[1].includes(',') !== match[2].includes(',')) continue
    const startMs = milliseconds(match[1])
    const endMs = milliseconds(match[2])
    if (!(endMs > startMs)) continue
    const content = plainText(match[3])
    if (!content) continue
    if (cues.length >= maxCues) return []
    cues.push({startMs,endMs,text:content})
  }
  cues.sort((a,b)=>a.startMs-b.startMs)

  // In rolling captions "A / B" followed by "B / C" extends only B.
  // Keep references to the visible lines so C still starts at its own cue.
  const groups = []
  let previous = []
  for (const {startMs,endMs,text} of cues) {
    // A change in line wrapping alone is not a change in dialogue.
    if (previous.length && previous.every(line=>line.endMs >= startMs) &&
        previous.map(line=>line.text).join(' ') === text.replace(/\n/g,' ')) {
      for (const line of previous) line.endMs = Math.max(line.endMs,endMs)
      continue
    }
    // Bound the suffix search on unusually long blocks without clipping text.
    let lines = text.split('\n',33)
    if (lines.length > 32) lines = [text.replace(/\n/g,' ')]
    let shared = Math.min(previous.length,lines.length)
    while (shared && !previous.slice(-shared).every((line,i)=>
      line.endMs >= startMs && line.text === lines[i])) shared--
    const carried = previous.slice(previous.length-shared)
    for (const line of carried) line.endMs = Math.max(line.endMs,endMs)
    const added = lines.slice(shared).map(text=>({startMs,endMs,text}))
    if (added.length) groups.push(added)
    previous = carried.concat(added)
  }

  // Rejoin lines from the same cue only if their final intervals still match.
  const segments = []
  for (const group of groups) {
    let last
    for (const line of group) {
      if (last && last.endMs === line.endMs) last.text += ' ' + line.text
      else {
        segments.push(line)
        last = line
      }
    }
  }
  return segments
}
