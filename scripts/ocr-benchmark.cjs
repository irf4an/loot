// Windows, Node 25. A separate offline Edge instance, never the everyday profile.
const {spawn} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {once} = require('node:events')
const {createInterface} = require('node:readline')
const sleep = ms=>new Promise(resolve=>setTimeout(resolve,ms))
const edge = path.join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe')
const smoke = process.argv[2] === '--smoke'
const root = smoke ? path.resolve(process.argv[3]) : path.resolve(__dirname,'..')
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'loot-perf-'))
const browser = spawn(edge,['--headless=new','--no-first-run','--no-default-browser-check',
  '--disable-background-networking','--disable-sync','--disable-features=msEdgeFirstRunExperience',
  '--host-resolver-rules=MAP * ~NOTFOUND','--remote-debugging-pipe','--user-data-dir='+profile,
  '--load-extension='+root,'--disable-extensions-except='+root,'about:blank'],
  {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']})
const pending = new Map()
const events = new (require('node:events').EventEmitter)()
let seq=0,buffer='',page,worker
browser.stdio[4].setEncoding('utf8').on('data',chunk=>{
  const lines=(buffer+chunk).split('\0')
  buffer=lines.pop()
  for(const line of lines) {
    const data=JSON.parse(line)
    if (data.method) events.emit(data.method,data)
    else pending.get(data.id)?.(data)
  }
})
function call(method,params={},sessionId) {
  return new Promise((resolve,reject)=>{
    const id=++seq
    const timeout=method==='Runtime.evaluate' && process.argv.includes('--collection') ? 120000 : 30000
    const timer=setTimeout(()=>reject(Error('Timeout '+method)),timeout)
    pending.set(id,data=>{
      clearTimeout(timer)
      pending.delete(id)
      if(data.error) reject(Error(data.error.message))
      else resolve(data.result)
    })
    browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
}
async function run(fn,...args) {
  const expression='('+fn+')(...'+JSON.stringify(args)+')'
  const data=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},page)
  if(data.exceptionDetails) throw Error(data.exceptionDetails.exception?.description || data.exceptionDetails.text)
  return data.result.value
}
async function wait(fn,attempts=200) {
  for(let i=0;i<attempts;i++) {
    const result=await fn()
    if(result) return result
    await sleep(100)
  }
  throw Error('Edge did not load the unpacked extension.')
}

// Query only PIDs reported by this instance. Sum private committed bytes separately
// from the working set (which can count shared pages multiple times).
const helper=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',`while ($null -ne ($line=[Console]::ReadLine())) {
  $mem=0L; $ws=0L
  foreach ($num in $line.Split(",")) {
    try {
      $p=[Diagnostics.Process]::GetProcessById([int]$num)
      $mem += $p.PrivateMemorySize64; $ws += $p.WorkingSet64; $p.Dispose()
    } catch {}
  }
  [Console]::WriteLine("$mem,$ws")
}`],{windowsHide:true})
const mem=createInterface({input:helper.stdout})
const cores=os.cpus().length
const round=n=>Math.round(n*10)/10
async function sample() {
  const {processInfo}=await call('SystemInfo.getProcessInfo')
  const t=performance.now()
  const cpu=new Map(processInfo.map(p=>[p.id,p.cpuTime]))
  const next=once(mem,'line',{signal:AbortSignal.timeout(10000)})
  helper.stdin.write([...cpu.keys()].join(',')+'\n')
  const [priv,ws]=(await next)[0].split(',').map(v=>Number(v)/1048576)
  if(!priv || !ws) throw Error('No process metrics')
  return {cpu,t,priv,ws}
}

async function seed(kind,count) {
  const db=chrome.storage.local
  await db.set({'loot:visionEnabled':kind==='vision' || kind.startsWith('both-')})
  const keys=Object.keys(await db.get(null)).filter(k=>k.startsWith('th:Bench')||k.startsWith('shot:'))
  if(keys.length) await db.remove(keys)
  const records={}
  for(let i=0;i<count;i++) {
    const c=document.createElement('canvas')
    c.width=1280
    c.height=840
    const ctx=c.getContext('2d')
    ctx.fillStyle='#f3f1ee'
    ctx.fillRect(0,0,c.width,c.height)
    ctx.fillStyle='#125643'
    ctx.fillRect(0,0,c.width,160)
    ctx.fillStyle='white'
    ctx.font='bold 64px Arial'
    ctx.fillText('JAKARTA  /  '+(100+i),60,107)
    ctx.fillStyle='#202022'
    ctx.font='44px Arial'
    for(const [line,s] of ['Kedai Ramen Nusantara','Daftar menu hari ini','Chicken ramen     Rp 45.000',
      'Es teh lemon        Rp 15.000','Buka setiap hari pukul 10.00','Near the train station'].entries())
      ctx.fillText(s,60,250+94*line)
    const image=encodeScreenshot(c,true)
    const shot=kind.endsWith('screenshot')
    const snapshot=shot && encodeScreenshot(c,false)
    const key=shot?'shot:'+(await mediaKey(snapshot)).split(':').at(-1):'th:Bench'+i
    records[key]={key,at:Date.now()-i,title:'Benchmark',image,hasImage:true,
      ...(shot?{snapshot,source:'Lokal',url:''}:
        {source:'Threads',url:'https://www.threads.com/@example/post/Bench'+i}),
      ...(kind==='vision'?{ocrText:'Already scanned'}:{})}
  }
  await db.set(records)
  window.benchKeys=Object.keys(records)
  return await db.getBytesInUse(benchKeys)
}
async function migrateFixtures(kind,count) {
  const before=await run(seed,kind,count)
  const result=await call('Runtime.evaluate',{expression:'serialize(local.migrate)',awaitPromise:true},worker)
  if(result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || 'Migration failed')
  const bytes=await run(()=>chrome.storage.local.getBytesInUse(benchKeys))
  if(count) console.log({kind,count,inlineBytes:before,metadataBytes:bytes,imageBytes:await run(()=>mediaUsage())})
  return bytes
}
async function measure(kind,count) {
  const bytes=await migrateFixtures(kind,count)
  await sleep(1800)
  const baseline=await sample()
  const samples=[baseline]
  await run(async n=>{
    window.readTimes=[]
    window.lags=[]
    window.scanFailure=null
    const listener=(changes,area)=>{
      const state=area==='session' && changes['loot:photoScan']?.newValue
      if(state?.failed) window.scanFailure=state
      if(area!=='local') return
      for(const key of benchKeys) {
        const item=changes[key]?.newValue
        if(item && (typeof item.ocrText==='string' || item.visualLabels)) readTimes.push(performance.now()-t0)
      }
    }
    window.benchListener=listener
    chrome.storage.onChanged.addListener(listener)
    window.t0=performance.now()
    let last=t0
    window.ticker=setInterval(()=>{
      const now=performance.now()
      lags.push(now-last-50)
      last=now
    },50)
    if(n) {
      const result=await request({action:'startImageScan'})
      if(result.total!==n) throw Error(JSON.stringify(result))
    }
  },count)
  for(;;) {
    await sleep(180)
    const s=await sample()
    samples.push(s)
    if(count?await run(()=>{
      if(window.scanFailure) throw Error('Scan failed: '+JSON.stringify(window.scanFailure))
      return readTimes.length===benchKeys.length
    }):s.t-baseline.t>=4000) break
    const perImage=kind.startsWith('both-')?41000:21000
    if(s.t-baseline.t>count*perImage+15000) throw Error('Scan incomplete: '+JSON.stringify(await run(()=>request({action:'imageScanStatus'}))))
  }
  const result=await run(async()=>{
    clearInterval(ticker)
    chrome.storage.onChanged.removeListener(benchListener)
    const db=chrome.storage.local
    const items=Object.values(await db.get(benchKeys))
    return {bytes:await db.getBytesInUse(benchKeys),times:readTimes,
      labels:items.filter(x=>Array.isArray(x.visualLabels)).length,
      header:items.filter(x=>/jakarta/i.test(x.ocrText)).length,
      body:items.filter(x=>/ramen/i.test(x.ocrText)).length,maxLag:Math.max(0,...lags)}
  })
  if(result.labels!==((kind==='vision'||kind.startsWith('both-'))?count:0)) throw Error('Unexpected classification count')
  let cpu=0,peak=0
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i]
    let delta=0
    for(const [id,value] of b.cpu) delta+=Math.max(0,value-(a.cpu.get(id)||0))
    cpu+=delta
    peak=Math.max(peak,delta*100000/(b.t-a.t)/cores)
  }
  const end=samples.at(-1)
  const times=result.times
  const gaps=times.slice(1).map((v,i)=>v-times[i]).sort((a,b)=>a-b)
  const middle=(gaps.length-1)/2
  const median=(gaps[Math.floor(middle)]+gaps[Math.ceil(middle)])/2
  await sleep(3000)
  const after=await sample()
  console.log(JSON.stringify({kind,count,samples:samples.length,avgCpuPct:round(cpu*100000/(end.t-baseline.t)/cores),
    peakCpuPct:round(peak),privateMiB:[baseline.priv,Math.max(...samples.map(s=>s.priv)),after.priv].map(round),
    workingSetMiB:[baseline.ws,Math.max(...samples.map(s=>s.ws)),after.ws].map(round),maxTimerLagMs:round(result.maxLag),
    ...(count?{firstMs:round(times[0]),medianNextMs:round(median),totalMs:round(times.at(-1)),
      ...(kind==='vision'?{}:{headerHits:result.header,bodyHits:result.body}),
      bytesPerCard:round(bytes/count),addedBytesPerCard:round((result.bytes-bytes)/count)}:{})}))
}

async function main() {
  const target=await wait(async()=>(await call('Target.getTargets')).targetInfos.find(t=>t.type==='service_worker'&&t.url.endsWith('/worker.js')))
  const ux = process.argv[2] === '--ux'
  if(smoke || ux || process.argv.includes('--collection')) {
    const scenario = smoke ? require('./extension-smoke.cjs') :
      ux ? require('./ux-benchmark.cjs') : require('./collection-benchmark.cjs')
    return scenario({
      base:target.url.replace(/worker\.js$/,''),call,run,wait,sample,sleep,events,
      attach:async targetId=>{ page=(await call('Target.attachToTarget',{targetId,flatten:true})).sessionId; return page }
    })
  }
  const {targetId}=await call('Target.createTarget',{url:target.url.replace('worker.js','library.html')})
  worker=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId
  page=(await call('Target.attachToTarget',{targetId,flatten:true})).sessionId
  await wait(()=>run(()=>document.readyState==='complete' && typeof encodeScreenshot==='function'))
  console.log((await call('Browser.getVersion')).product,await run(()=>chrome.runtime.getManifest().version),os.cpus()[0].model,cores)
  const quick=process.argv.includes('--quick')
  if(process.argv.includes('--storage')) {
    for(const kind of ['thumbnail','screenshot']) await migrateFixtures(kind,100)
    return
  }
  await sleep(6000)
  const phases=process.argv.includes('--combined')?['idle','both-thumbnail','both-screenshot','idle']:
    quick?['idle','thumbnail','screenshot','idle']:
    ['idle','thumbnail','screenshot','vision','both-thumbnail','both-screenshot','idle']
  for(const kind of phases) await measure(kind,kind==='idle'?0:quick?3:12)
}

main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
  helper.stdin.end()
  await call('Browser.close').catch(()=>{})
  for(let i=0;i<60 && browser.exitCode===null;i++) await sleep(150)
  if(browser.exitCode===null) browser.kill()
  await sleep(1200)
  if(path.dirname(profile)===os.tmpdir() && path.basename(profile).startsWith('loot-perf-')){
    try { fs.rmSync(profile,{recursive:true,force:true,maxRetries:5}) }
    catch { console.warn('Temporary profile still in use:',profile) }
  }
})
