// PERF-11 through PERF-15. One fresh offline Edge process per size.
const {execFileSync}=require('node:child_process')
const sizes=[1000,2500,5000,10000]
if(require.main===module) {
  for(const size of sizes) {
    execFileSync(process.execPath,[require.resolve('./ocr-benchmark.cjs'),'--collection',String(size)],{stdio:'inherit'})
  }
}

async function seedCards(count) {
  const records={},images=[],pending=[]
  const canvas=document.createElement('canvas')
  canvas.width=320
  canvas.height=180
  const ctx=canvas.getContext('2d')
  ctx.font='22px sans-serif'
  const now=Date.now()
  for(let i=0;i<count;i++){
    const threads=i%4<2
    const key=threads?'th:Bench'+i:'fb:'+(100000+i)
    const url=threads?'https://www.threads.com/@example/post/Bench'+i:'https://www.facebook.com/example/posts/'+(100000+i)
    const title=['Menu sarapan pagi di Jakarta','Panduan desain aplikasi web','Rute kereta ke Bandung','Ide dekorasi rumah','Foto liburan di Bali'][i%5]
    const item=records[key]={key,url,source:threads?'Threads':'Facebook',at:now-i*3600000,
      author:'Kreator'+(i%97),title:title+' arsip'+i+'x. Catatan dari perjalanan dan inspirasi hari ini.'}
    if(i%2===0){
      ctx.fillStyle='teal'
      ctx.fillRect(0,0,320,180)
      ctx.fillStyle='white'
      ctx.fillText('Loot '+i,12,80)
      const pixels=canvas.toDataURL('image/webp',0.7)
      pending.push(mediaKey(pixels).then(key=>{
        item.image=key
        images.push([key,encodeMedia(pixels)])
      }))
      if(pending.length===64) await Promise.all(pending.splice(0))
      item.hasImage=true
      item.ocrText='Katalog foto '+i
    }
  }
  await Promise.all(pending)
  await mediaTransaction('readwrite',store=>{for(const [id,data] of images)store.put(data,id)})
  await chrome.storage.local.set(records)
  return {metadata:await chrome.storage.local.getBytesInUse(Object.keys(records)),media:await mediaUsage()}
}

async function exercise(query,expected) {
  const input=document.getElementById('query')
  const start=performance.now()
  input.value=query
  // These measurements submit the complete query at once, as in PERF-11.
  input.dispatchEvent(new InputEvent('input',{inputType:'insertFromPaste'}))
  const sync=performance.now()-start
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
  const count=Number(document.getElementById('cards').dataset.total)
  if(count!==expected) throw Error(query+' expected '+expected+' cards, got '+count)
  return {sync,frame:performance.now()-start}
}

// Count changes to the result label while a short prefix is typed quickly.
async function typingBurst(expected,popup) {
  const input=document.getElementById(popup?'search':'query')
  const label=document.getElementById(popup?'listLabel':'count')
  const list=document.getElementById(popup?'list':'cards')
  let updates=0
  const observer=new MutationObserver(()=>updates++)
  observer.observe(label,{childList:true})
  let last
  for(const value of ['m','me','men']){
    if(last) await new Promise(resolve=>setTimeout(resolve,30))
    input.value=value
    last=performance.now()
    input.dispatchEvent(new InputEvent('input',{inputType:'insertText'}))
  }
  while(label.textContent!==expected+' hasil'){
    if(performance.now()-last>5000) throw Error('Unexpected results: '+label.textContent)
    await new Promise(resolve=>requestAnimationFrame(resolve))
  }
  await new Promise(resolve=>requestAnimationFrame(resolve))
  observer.disconnect()
  const ms=Math.round(performance.now()-last)
  if(updates!==1 || !list.querySelector('mark')) throw Error('Unexpected render count: '+updates)
  if(popup && expected>30){
    if(list.children.length!==30) throw Error('Popup batch size')
    list.scrollTop=list.scrollHeight
    await new Promise(resolve=>setTimeout(resolve,250))
    if(list.children.length!==Math.min(60,expected)) throw Error('Cannot load more results')
  }
  return {updates,ms,expected}
}

async function scrollFrames(){
  const cards=document.getElementById('cards')
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  window.scrollTo(0,cards.getBoundingClientRect().top+scrollY)
  await frame()
  let previous=await frame(),maxMounted=0
  const intervals=[]
  for(let i=0;i<60;i++){
    window.scrollBy(0,180)
    const now=await frame()
    intervals.push(now-previous)
    previous=now
    maxMounted=Math.max(maxMounted,cards.childElementCount)
    if(!cards.children.length || cards.firstChild.getBoundingClientRect().top>=innerHeight ||
        cards.lastChild.getBoundingClientRect().bottom<=0) throw Error('Empty scroll window')
  }
  intervals.sort((a,b)=>a-b)
  return {medianMs:+intervals[29].toFixed(1),p95Ms:+intervals[56].toFixed(1),
    over50:intervals.filter(ms=>ms>50).length,maxMounted}
}

async function semanticQuery(query){
  const input=document.getElementById('query')
  const toggle=document.getElementById('semanticToggle')
  const begin=performance.now()
  input.value=query
  input.dispatchEvent(new InputEvent('input',{inputType:'insertFromPaste'}))
  if(toggle.getAttribute('aria-busy')!=='true') throw Error('AI did not start')
  while(toggle.getAttribute('aria-busy')==='true'){
    if(performance.now()-begin>30000) throw Error('Semantic search timeout')
    await new Promise(resolve=>requestAnimationFrame(resolve))
  }
  if(toggle.getAttribute('aria-pressed')!=='true') throw Error('AI unavailable')
  await new Promise(resolve=>requestAnimationFrame(resolve))
  return Math.round(performance.now()-begin)
}

module.exports=async function({base,call,run,wait,sample,sleep,attach}) {
  const size=Number(process.argv.at(-1))
  if(!sizes.includes(size)) throw Error('Invalid benchmark size')
  console.log('PERF-15',size,(await call('Browser.getVersion')).product)
  const {targetId}=await call('Target.createTarget',{url:base+'index.html'})
  const id=await attach(targetId)
  await wait(()=>run(()=>document.readyState==='complete' && typeof mediaKey==='function'))
  const storage=await run(seedCards,size)
  await sleep(500)
  await call('Page.navigate',{url:'about:blank'},id)
  await sleep(500)
  const baseline=(await sample()).priv
  await call('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false},id)
  await call('Page.enable',{},id)
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    const observer=new MutationObserver(()=>{
      if(Number(document.getElementById('cards')?.dataset.total)===${size} && document.querySelector('#cards article')){
        observer.disconnect()
        requestAnimationFrame(()=>requestAnimationFrame(()=>window.readyMs=performance.now()))
      }
    })
    observer.observe(document,{subtree:true,childList:true})
  `},id)
  await call('Page.navigate',{url:base+'library.html'},id)
  await sleep(250)
  const open=await wait(()=>run(n=>{
    const count=Number(document.getElementById('cards')?.dataset.total)
    if(count && count!==n)throw Error('Unexpected library size '+count)
    if(performance.now()>20000 && !window.readyMs)throw Error('No frame timing: '+count+' '+document.title)
    return window.readyMs
  },size))
  await wait(()=>run(()=>!!document.querySelector('#cards img')?.naturalWidth))
  const loaded=await sample()
  const nodes=await run(()=>document.querySelectorAll('#cards *').length)
  const times={specific:[],common:[],clear:[]}
  for(let i=0;i<3;i++){
    for(const [phase,q,n] of [['specific','arsip99x',1],['common','men',size/5],['clear','',size]]){
      times[phase].push(await run(exercise,q,n))
    }
  }
  const median=values=>Math.round(values.sort((a,b)=>a-b)[1])
  const report={size,storage,openMs:Math.round(open),nodes,baselineMiB:Math.round(baseline),
    loadedMiB:Math.round(loaded.priv),afterMiB:Math.round((await sample()).priv)}
  for(const [phase,values] of Object.entries(times)){
    report[phase]={syncMs:median(values.map(v=>v.sync)),frameMs:median(values.map(v=>v.frame))}
  }
  console.log(JSON.stringify(report))
  // Exercise distant rows after taking measurements so scrolling cannot
  // warm up the search benchmark or influence its memory samples.
  for(const view of ['compact','gallery']) {
    await run(value=>document.getElementById(value).click(),view)
    await sleep(180)
    console.log(view+' frames',JSON.stringify(await run(scrollFrames)))
    for(const fraction of [0.5,1,0]){
      await run(f=>window.scrollTo(0,document.documentElement.scrollHeight*f),fraction)
      await sleep(350)
      const state=await run(()=>{
        const cards=document.getElementById('cards')
        const visible=Array.from(cards.children).some(el=>{
          const rect=el.getBoundingClientRect()
          return rect.top<innerHeight && rect.bottom>0
        })
        return {first:+cards.firstChild.dataset.position,last:+cards.lastChild.dataset.position,
          mounted:cards.children.length,visible}
      })
      if(!state.visible || state.mounted>100 || (!fraction && state.first!==0) ||
        (fraction===1 && state.last!==size-1) || (fraction===0.5 && state.first===0))
        throw Error(view+' at '+fraction+': '+JSON.stringify(state))
    }
    const reuse=await run(async mode=>{
      const cards=document.getElementById('cards')
      const nodes=Array.from(cards.children)
      const img=cards.querySelector('img')
      const trigger=nodes[0].querySelector('summary')
      trigger.focus({preventScroll:true})
      const key='th:Bench1'
      const note='PERF-13 '+mode
      const saved=await chrome.storage.local.get(key)
      const begin=performance.now()
      await chrome.storage.local.set({[key]:{...saved[key],note}})
      while(!cards.textContent.includes(note)){
        if(performance.now()-begin>10000)throw Error('Missing note update')
        await new Promise(resolve=>requestAnimationFrame(resolve))
      }
      const replaced=nodes.filter(node=>!node.isConnected)
      if(replaced.length!==1 || replaced[0]!==nodes[1] || !img?.isConnected || document.activeElement!==trigger)
        throw Error('Card reuse regression in '+mode+' ('+replaced.length+' removed)')
      return {mounted:nodes.length,replaced:replaced.length,editMs:Math.round(performance.now()-begin)}
    },view)
    console.log(view+' edit',reuse)
    console.log(view+' scroll OK')
  }
  console.log('Gallery typing',await run(typingBurst,size/5,false))
  const beforeAI=await sample()
  const firstMs=await run(semanticQuery,'sarapan')
  const nextMs=await run(semanticQuery,'kereta')
  const afterAI=await sample()
  console.log('Semantic',JSON.stringify({firstMs,nextMs,beforeMiB:Math.round(beforeAI.priv),afterMiB:Math.round(afterAI.priv)}))
  await call('Page.navigate',{url:base+'index.html'},id)
  await sleep(300)
  await wait(()=>run(()=>document.getElementById('list')?.childElementCount===10))
  await sleep(200)
  console.log('Popup typing',await run(typingBurst,size/5,true))
}
