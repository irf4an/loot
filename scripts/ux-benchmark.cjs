// Run only through ocr-benchmark.cjs, which owns a disposable offline Edge profile.
const assert = require('node:assert/strict')

module.exports = async function measureUX({base,call,run,wait,attach}) {
  const {targetId} = await call('Target.createTarget',{url:'about:blank'})
  const page = await attach(targetId)
  await call('Page.enable',{},page)
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    function measureLoad() {
      if (Number(document.getElementById('cards')?.dataset.total)===1000 ||
          document.getElementById('wrappedReport')?.hidden===false) {
        requestAnimationFrame(()=>window.readyTime=Math.round(performance.now()))
      } else requestAnimationFrame(measureLoad)
    }
    requestAnimationFrame(measureLoad)
  `},page)
  async function open(file) {
    await call('Page.navigate',{url:base+file},page)
    await wait(async()=>{
      try { return await run(name=>location.pathname.endsWith(name) && document.readyState==='complete',file) }
      catch (e) { if (!/context/i.test(e.message)) throw e }
    })
  }
  await call('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false},page)
  await open('library.html')
  await run(async()=>{
    const titles=['Belajar desain Figma dengan komponen untuk navigasi','Resep ramen kuah miso dengan tambahan telur',
      'Latihan Python untuk pemrograman data','Rekomendasi film pendek tentang alam','Tutorial membuat animasi CSS']
    const records={}
    const now=Date.now()
    for(let i=0;i<1000;i++) {
      const id='UX'+i,key='th:'+id
      records[key]={source:'Threads',key,url:'https://www.threads.com/@demo/post/'+id,
        at:now-(i%20)*3600000,author:'@demo',title:titles[i%titles.length]+' edisi '+i+'.'}
    }
    await chrome.storage.local.set(records)
  })
  await wait(()=>run(()=>Number($('cards').dataset.total)===1000))
  await open('library.html')
  await wait(()=>run(()=>window.readyTime))
  const results=await run(async()=>{
    const paint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now()))))
    const openMs=window.readyTime
    const filters=[],summary=[]
    for (let i=0;i<5;i++) {
      const t=performance.now()
      $('period').value=i%2?'30':'7'
      $('period').onchange()
      filters.push(Math.round(await paint()-t))
    }
    $('selectMode').click()
    $('selectAll').click()
    for (let i=0;i<5;i++) {
      const t=performance.now()
      await $('bulkSummarize').onclick()
      if (!$('bulkSummaryResults').querySelector('a') || $('bulkSummaryCopy').hidden) throw Error('Missing highlights')
      summary.push(Math.round(await paint()-t))
      $('bulkSummaryClose').click()
      await paint()
    }
    return {openMs,filters,summary}
  })
  await open('wrapped.html')
  await wait(()=>run(()=>window.readyTime))
  const recap=await run(async()=>{
    const initial=window.readyTime
    const times=[]
    const month=document.getElementById('wrappedMonth')
    for(let i=0;i<5;i++){
      const t=performance.now()
      month.value=i%2?'':String(new Date().getMonth())
      month.dispatchEvent(new Event('change'))
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      times.push(Math.round(performance.now()-t))
    }
    return {initial,times}
  })
  assert.equal(results.summary.length,5)
  const median=a=>[...a].sort((x,y)=>x-y)[2]
  console.log((await call('Browser.getVersion')).product,JSON.stringify({...results,recap,
    medianMs:{filters:median(results.filters),summary:median(results.summary),period:median(recap.times)}}))
}
