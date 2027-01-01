// End-to-end checks against the extracted QA archive. The caller owns a
// fresh, offline Edge profile and deletes it after the browser has closed.
const assert = require('node:assert/strict')

module.exports = async function smoke({base,call,run,wait,attach,events}) {
  const {targetId}=await call('Target.createTarget',{url:'about:blank'})
  const page=await attach(targetId)
  await call('Page.enable',{},page)
  await call('Page.addScriptToEvaluateOnNewDocument',{source:
    "window.qaErrors=[]; window.addEventListener('error',e=>qaErrors.push(e.error?.stack || e.message));"+
    "window.addEventListener('unhandledrejection',e=>qaErrors.push(e.reason?.stack || String(e.reason)))"
  },page)
  async function checkErrors() {
    assert.deepEqual(await run(()=>window.qaErrors),[])
  }
  async function open(name) {
    const navigation=await call('Page.navigate',{url:base+name},page)
    assert.equal(navigation.errorText,undefined)
    await wait(async()=>{
      try {
        return await run(file=>location.pathname==='/'+file && document.readyState==='complete',name)
      } catch (error) {
        if (!/context (?:was destroyed|with specified id)|Inspected target navigated/i.test(error.message)) throw error
      }
    })
    if(name==='library.html') await wait(()=>run(()=>typeof encodeScreenshot==='function'))
    await checkErrors()
  }
  async function until(fn,attempts) {
    try { await wait(()=>run(fn),attempts) }
    catch (error) {
      await checkErrors()
      const status=await run(()=>[...document.querySelectorAll('[role=status]')].map(el=>el.textContent).filter(Boolean))
      throw Error('Page condition failed: '+fn+' / '+status.join(' / '),{cause:error})
    }
  }
  async function viewport(width) {
    await call('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:false},page)
  }
  async function keypress(key,code,windowsVirtualKeyCode,modifiers=0) {
    for (const type of ['keyDown','keyUp']) {
      // Native buttons activate on the carriage return from an unmodified Enter.
      const text=type==='keyDown' && key==='Enter' && !modifiers ? '\r' : undefined
      await call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode,modifiers,text},page)
    }
  }

  await viewport(1366)
  await open('index.html')
  await until(()=>!!document.querySelector('.first-save a'))
  assert.equal(await run(()=>document.querySelector('.first-save a').getAttribute('href')),'library.html#sources')
  assert.equal(await run(async()=> (await chrome.scripting.getRegisteredContentScripts()).length),0)
  await open('library.html')
  await until(()=>!document.getElementById('chooseSources').hidden)
  await run(()=>document.getElementById('chooseSources').click())
  await until(()=>document.querySelectorAll('#siteChoices input:enabled').length===7 &&
    document.getElementById('bookmarkState').textContent==='Nonaktif')
  assert.equal(await run(()=>!!document.querySelector('#siteChoices input:checked, #loginGoogle, #logout')),false)
  await checkErrors()
  if (process.argv.includes('--self-hosted')) {
    await until(()=>!document.getElementById('cloudLogin').disabled)
    assert.equal(await run(()=>document.getElementById('cloudEnable').hidden),true)
    assert.notEqual(await run(()=>chrome.runtime.id),'jehkeelkcfeajlbdnpfmjpgbgcgkobif')
  } else {
    assert.equal(await run(()=>!!document.querySelector('#cloudPanel, #cloudLogin')),false)
    if (process.argv.includes('--source')) {
      assert.equal(await run(()=>!!chrome.runtime.getManifest().key),false)
      assert.match(await run(()=>chrome.runtime.id),/^[a-p]{32}$/)
    } else {
      assert.equal(await run(()=>chrome.runtime.id),'jehkeelkcfeajlbdnpfmjpgbgcgkobif')
    }
    assert.equal(await run(()=>chrome.runtime.getManifest().optional_permissions.includes('identity')),false)
  }
  await run(()=>document.getElementById('closeSettings').click())
  console.log('Loot install, empty state, local library and optional sources OK')
  console.log((await call('Browser.getVersion')).product,await run(()=>chrome.runtime.getManifest().version))
  const key='yt:LootTest001'
  const url='https://www.youtube.com/watch?v=LootTest001'
  const now=Date.now()
  const article='https://example.org/cerita'
  const image=await run(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=480
    canvas.height=280
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle='#184b3b'
    ctx.font='bold 52px Arial'
    ctx.fillText('JAKARTA',45,120)
    ctx.fillText('MENU RAMEN',45,200)
    return encodeScreenshot(canvas,true)
  })
  const items=[
    {key,source:'YouTube',url,at:now,title:'Belajar membuat video desain Figma untuk pemula.',video:{},positionSeconds:91},
    {key:'web:'+article,source:'Web',url:article,at:now,title:'Cerita perjalanan dari Bandung.',
      article:{url:article,title:'Cerita',savedAt:now,blocks:[{type:'paragraph',text:'Cerita offline'}]}},
    {key:'th:QA',source:'Threads',url:'https://www.threads.com/@dev/post/QA',at:now,
      title:'Kopi hangat di Jakarta sebelum belajar desain Figma.',note:'Catatan rahasia',hasImage:true,image}
  ]
  const restore=records=>run(items=>request({action:'restoreCollection',backup:{format:'loot',version:1,items}}),records)
  assert.equal((await restore(items)).added,3)
  await until(()=>document.querySelectorAll('#cards .tile').length===3)
  await until(()=>document.querySelector('#cards img')?.naturalWidth>0)
  if (process.argv.includes('--quick')) {
    await open('index.html')
    await until(()=>document.querySelector('#list')?.textContent.includes('Kopi hangat'))
    await open('wrapped.html')
    await until(()=>!document.documentElement.hidden)
    await open('library.html')
    await until(()=>document.querySelectorAll('#cards .tile').length===3)
    await checkErrors()
    console.log('Loot offline import, preview, popup, recap and persistence OK')
    return
  }
  // Check geometry in the actual extension. The two rails should not add
  // rows before the first card, even when a source reveals the reset action.
  await run(()=>{
    $('filters').querySelector('[data-source=Threads]').click()
    $('period').value='7'
    $('period').onchange()
  })
  for (const mode of ['gallery','compact']) {
    const before=await run(mode=>{
      $(mode).click()
      $('toggleBrowse').focus()
      return {width:$('cards').clientWidth,top:$('cards').getBoundingClientRect().top,
        left:$('toggleBrowse').getBoundingClientRect().left,right:$('showFilters').getBoundingClientRect().right}
    },mode)
    await keypress('Enter','Enter',13)
    await until(()=>$('browse').hidden)
    const layout=await run(()=>{
      const box=selector=>document.querySelector(selector).getBoundingClientRect()
      return {
        width:$('cards').clientWidth,top:box('#cards').top,left:box('#toggleBrowse').left,
        aligned:box('main').left===box('#cards').left && box('.tools').left===box('#cards').left,
        fits:box('#cards').right<box('#advanced').left && box('#toggleBrowse').right<box('#heading').left,
        source:$('browseScope').textContent,results:$('cards').children.length
      }
    })
    assert.ok(layout.width>before.width+180 && layout.left===before.left && layout.aligned && layout.fits,JSON.stringify(layout))
    assert.equal(layout.top,before.top)
    assert.equal(layout.source,'Threads')
    assert.equal(layout.results,1)
    await run(()=>$('showFilters').focus())
    await keypress('Enter','Enter',13)
    await until(()=>$('advanced').hidden && $('browse').hidden)
    const full=await run(()=>{
      const box=selector=>document.querySelector(selector).getBoundingClientRect()
      return {
        full:box('#cards').width===box('main').width && box('.tools').width===box('main').width,
        top:box('#cards').top,right:box('#showFilters').right,
        reset:box('#reset').width>0 && box('#reset').right<box('#showFilters').left,
        scope:$('browseScope').textContent
      }
    })
    assert.ok(full.full && full.reset,JSON.stringify(full))
    assert.equal(full.top,before.top)
    assert.equal(full.right,before.right)
    assert.equal(full.scope,'Threads · 7 hari terakhir')
    await run(()=>$('toggleBrowse').focus())
    await keypress('Enter','Enter',13)
    await until(()=>!$('browse').hidden && $('advanced').hidden && $('browseScope').textContent==='7 hari terakhir')
    assert.ok(await run(()=>$('cards').clientWidth)>before.width+180)
    await run(()=>$('showFilters').click())
    await until(()=>!$('advanced').hidden && !$('browseScope').textContent && $('period').value==='7')
    assert.equal(await run(()=>$('cards').clientWidth),before.width)
  }
  await run(async ()=>{ await $('toggleBrowse').onclick(); await $('showFilters').onclick() })
  await open('library.html')
  await until(()=>$('cards').children.length===3 && $('advanced').hidden && $('browse').hidden)
  await run(async ()=>{
    await $('showFilters').onclick()
    await $('toggleBrowse').onclick()
    $('filters').querySelector('[data-source=Threads]').click()
  })
  for (const width of [1285,1120,1024,820,768,390,320]) {
    await viewport(width)
    // The source row moves independently of the Filter button at 820 px.
    await until(()=>$('advanced').hidden===!matchMedia('(min-width: 1120px)').matches &&
      $('browse').contains($('smart'))===matchMedia('(min-width: 820px)').matches)
    const layout=await run(()=>{
      const box=id=>$(id).getBoundingClientRect()
      const first=$('cards').querySelector('.tile').getBoundingClientRect()
      return {
        fits:document.documentElement.scrollWidth<=document.documentElement.clientWidth,
        top:first.top,left:box('filters').right<=first.left,right:box('advanced').left>=first.right,
        reset:box('reset').width>0
      }
    })
    assert.ok(layout.fits && layout.reset && layout.top<300,JSON.stringify({width,layout}))
    if (width>=820) assert.ok(layout.left)
    if (width>=1120) assert.ok(layout.right)
  }
  await run(()=>{ $('showFilters').click(); $('period').value='custom'; $('period').onchange() })
  await until(()=>!$('dates').hidden && document.documentElement.scrollWidth<=document.documentElement.clientWidth)
  await run(()=>$('favorites').focus())
  await keypress('Escape','Escape',27)
  await until(()=>$('advanced').hidden && document.activeElement===$('showFilters'))
  await viewport(1140)
  await until(()=>!$('advanced').hidden && $('period').value==='custom')
  await run(()=>{ $('reset').click(); $('gallery').click() })
  await until(()=>getComputedStyle($('cards')).gridTemplateColumns.split(' ').length>=2)
  await run(()=>$('compact').click())
  await viewport(1366)
  await checkErrors()
  console.log('Collection rails, responsive filters, reset, keyboard and gallery OK')
  await run(()=>{ $('kind').value='offline'; $('kind').onchange(); document.querySelector('.read-article').click() })
  await until(()=>$('articleBody').textContent.includes('Cerita offline'))
  assert.equal(await run(()=>$('cards').children.length),1)
  await run(()=>$('summarizeArticle').click())
  await until(()=>$('summaryPoints').textContent.includes('Cerita offline'))
  await keypress('Escape','Escape',27)
  await until(()=>$('articleDialog').open && document.activeElement.id==='summarizeArticle')
  await run(()=>$('summarizeArticle').click())
  await until(()=>!$('saveSummaryNote').disabled)
  await run(()=>$('saveSummaryNote').click())
  await until(()=>$('noteDialog').open && $('personalNote').value.includes('Cerita offline'))
  await keypress('Escape','Escape',27)
  await until(()=>$('prompt').open)
  await keypress('Escape','Escape',27)
  await until(()=>!$('prompt').open && $('noteDialog').open && $('articleDialog').open && !$('closeNote').disabled)
  assert.ok(await run(()=>$('personalNote').value.includes('Cerita offline')))
  await run(()=>$('closeNote').click())
  await until(()=>$('prompt').open)
  await run(()=>$('confirm').click())
  await until(()=>!$('noteDialog').open && document.activeElement.id==='summarizeArticle')
  await checkErrors()
  await run(()=>{ $('closeArticle').click(); $('reset').click(); $('settings').click() })
  assert.ok(await run(()=>!$('showPlaces') && !$('placesEnabled') && !$('placesDialog') && !$('importPhotos')))
  await run(()=>{ $('closeSettings').click(); $('period').value='7'; $('period').onchange() })
  await until(()=>$('smartInsight').textContent.includes('2 dari 3'))
  assert.equal(await run(()=>$('openWrapped').closest('nav')?.getAttribute('aria-label')),'Navigasi Loot')
  await run(()=>$('selectMode').click())
  await keypress('a','KeyA',65,2)
  await run(()=>$('filters').querySelector('[data-source=Threads]').click())
  assert.equal(await run(()=>$('bulkRemove').disabled && $('hiddenCount').textContent),'2 di luar filter.')
  for (const width of [320,390,820,1366]) {
    await viewport(width)
    assert.equal(await run(()=>document.documentElement.scrollWidth <= document.documentElement.clientWidth),true)
  }
  await run(()=>$('selectAll').focus())
  await keypress('Enter','Enter',13,2)
  await until(()=>$('bulkSummaryDialog').open && $('bulkSummaryResults').querySelectorAll('a').length===3)
  assert.match(await run(()=>$('bulkSummaryResults').textContent),/Desain UI\/UX.*2 simpanan/)
  assert.match(await run(()=>$('bulkSummaryResults').textContent),/Cerita offline/)
  assert.doesNotMatch(await run(()=>$('bulkSummaryResults').textContent),/Catatan rahasia/)
  assert.equal(await run(()=>$('bulkSummaryRetry').hidden && !$('bulkSummaryEdit').hidden),true)
  await viewport(320)
  assert.equal(await run(()=>['bulkSummaryDialog','bulkSummaryResults'].every(id=>$(id).scrollWidth <= $(id).clientWidth)),true)
  await run(()=>$('bulkSummaryEdit').click())
  assert.equal(await run(()=>document.activeElement.id),'selectAll')
  await run(()=>$('revealSelection').click())
  assert.equal(await run(()=>document.querySelectorAll('.choose input:checked').length),3)
  await viewport(1366)
  await run(()=>$('cancelSelect').click())
  console.log('Offline and bulk summary OK')

  await run(()=>{
    const edit=document.querySelector('#cards .edit-transcript')
    edit.closest('details').querySelector('summary').click()
    const input=$('transcriptFile')
    input.addEventListener('click',e=>e.preventDefault(),{once:true})
    edit.click()
    const text='WEBVTT\n\n00:12.000 --> 00:14.000\nAnggrek ungu\n\n00:32.000 --> 00:34.000\nAnggrek putih'
    const transfer=new DataTransfer()
    transfer.items.add(new File([text],'example.vtt',{type:'text/vtt'}))
    input.files=transfer.files
    input.dispatchEvent(new Event('change'))
  })
  await until(()=>Boolean(document.querySelector('#cards .transcript-label')))
  await run(()=>{
    $('gallery').click()
    $('query').value='anggrek'
    $('query').dispatchEvent(new InputEvent('input',{inputType:'insertFromPaste'}))
  })
  await until(()=>Boolean(document.querySelector('.transcript-match mark')))
  assert.equal(await run(()=>document.querySelector('.transcript-match a').href),url+'&t=12s')
  await run(()=>document.querySelector('.transcript-match button').click())
  await until(()=>document.querySelector('.transcript-match a').href.endsWith('t=32s'))
  assert.equal(await run(()=>document.querySelector('#cards .content').href),url+'&t=91s')
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},page)
  await run(()=>{ $('selectMode').click(); $('selectAll').click(); $('bulkSummarize').click() })
  await until(()=>$('bulkSummaryResults').textContent.includes('Anggrek ungu'))
  assert.equal(await run(()=>getComputedStyle($('bulkSummaryDialog')).animationName),'none')
  await keypress('Escape','Escape',27)
  await until(()=>!$('bulkSummaryDialog').open && document.activeElement.id==='bulkSummarize')
  await keypress('Escape','Escape',27)
  await until(()=>$('selection').hidden)
  await call('Emulation.setEmulatedMedia',{features:[]},page)
  await run(()=>$('compact').click())
  await until(()=>Boolean(document.querySelector('.transcript-match mark')))
  const backup=await run(()=>exportCollection(chrome.storage.local))
  assert.equal(backup.items.find(x=>x.key===key).transcript.length,2)
  assert.equal(backup.items.find(x=>x.source==='Threads').image,image)
  assert.equal(backup.items.find(x=>x.source==='Web').article.url,article)
  assert.equal((await restore(backup.items)).added,0)
  await run(key=>request({action:'trashItems',keys:[key]}),key)
  await until(()=>$('cards').children.length===0)
  await run(key=>request({action:'restoreItems',keys:[key]}),key)
  await until(()=>Boolean(document.querySelector('.transcript-match a')))
  await run(()=>{ $('settings').click(); $('theme').value='dark'; $('theme').dispatchEvent(new Event('change')) })
  await until(()=>$('transcriptUsage').textContent.includes('Transkrip'))
  await checkErrors()
  console.log('Video search, Trash, backup and settings OK')

  await run(()=>$('visionEnabled').click())
  await until(()=>$('visionEnabled').checked && !$('visionEnabled').disabled && !$('scanImages').disabled)
  await run(()=>$('scanImages').click())
  await until(async()=>{
    const state=await request({action:'imageScanStatus'})
    if(state.failed) throw Error('Image analysis failed')
    return state.done===1 && !state.running
  },500)
  const analysis=await run(async()=>{
    const item=(await chrome.storage.local.get('th:QA'))['th:QA']
    return {text:item.ocrText,labels:item.visualLabels}
  })
  assert.match(analysis.text,/jakarta/i)
  assert.ok(Array.isArray(analysis.labels))
  await checkErrors()
  console.log('Local OCR and object model OK')

  await viewport(390)
  await open('wrapped.html')
  await until(()=>document.getElementById('wrappedCount').textContent==='3')
  assert.ok(await run(()=>document.getElementById('wrappedStory').textContent.length>0))
  await run(()=>document.getElementById('storyTopic').click())
  await until(()=>document.getElementById('wrappedSaves').open && document.querySelectorAll('#relatedSaves li').length===2)
  await keypress('Escape','Escape',27)
  await until(()=>document.activeElement.id==='storyTopic')
  await run(()=>document.getElementById('showUnopened').click())
  await until(()=>document.getElementById('wrappedSaves').open && document.querySelectorAll('#relatedSaves li').length===3)
  await keypress('Escape','Escape',27)
  await until(()=>document.activeElement.id==='showUnopened')
  assert.equal(await run(()=>document.querySelector('.library-nav a').getAttribute('href')),'library.html')
  await until(()=>document.documentElement.dataset.theme==='dark')
  await run(at=>{
    const month=document.getElementById('wrappedMonth')
    month.value=String(new Date(at).getMonth())
    month.dispatchEvent(new Event('change'))
  },now)
  assert.equal(await run(()=>document.getElementById('wrappedCount').textContent),'3')
  await run(()=>document.getElementById('showSaves').click())
  assert.equal(await run(()=>document.querySelectorAll('#relatedSaves li').length),3)
  assert.equal(await run(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await keypress('Escape','Escape',27)
  await until(()=>!document.getElementById('wrappedSaves').open && document.activeElement.id==='showSaves')
  await run(()=>{
    const year=document.getElementById('wrappedYear')
    year.value=String(new Date().getFullYear()-1)
    year.dispatchEvent(new Event('change'))
  })
  await until(()=>!document.getElementById('wrappedEmpty').hidden)
  await checkErrors()
  await open('index.html')
  await until(()=>document.getElementById('list').childElementCount===3)
  await until(()=>document.querySelector('#list img')?.naturalWidth>0)
  assert.ok(await run(()=>document.getElementById('list').textContent.includes('Offline')))
  await run(()=>{
    const source=document.getElementById('sourceFilter')
    source.value='YouTube'
    source.dispatchEvent(new Event('change'))
  })
  await until(()=>document.getElementById('list').childElementCount===1)
  assert.equal(await run(()=>document.querySelector('#list a').href),url+'&t=91s')
  await run(()=>{
    const filter=$('sourceFilter')
    filter.value='TikTok'
    filter.dispatchEvent(new Event('change'))
  })
  await until(()=>!$('sourceFilter').selectedOptions[0].hidden && $('list').textContent.includes('Favorit'))
  await checkErrors()
  console.log('Dark theme, narrow Wrapped, empty period and filtered popup OK')

  await open('wrapped.html')
  await run(async()=>{
    const items={}
    for(let i=0;i<16;i++) {
      const key='th:recap'+i
      items[key]={source:'Threads',key,url:'https://www.threads.com/@test/post/recap'+i,author:'@test',
        topics:[i<6?'Desain':i<11?'Musik':'Film'],title:'Referensi '+i,
        at:+new Date(2025,i<11?0:11,1+i)}
    }
    await chrome.storage.local.set(items)
  })
  await until(()=>document.querySelector('#wrappedYear option[value="2025"]') &&
    document.getElementById('wrappedYear').disabled===false)
  await run(()=>{
    const year=document.getElementById('wrappedYear'),month=document.getElementById('wrappedMonth')
    year.value='2025'
    month.value='0'
    month.dispatchEvent(new Event('change'))
  })
  await until(()=>document.getElementById('wrappedCount').textContent==='11')
  await run(async()=>{
    const items={}
    for(let i=0;i<3;i++) {
      const key='th:last'+i
      items[key]={source:'Threads',key,url:'https://www.threads.com/@test/post/last'+i,
        title:'Desain sebelumnya',topics:['Desain'],at:+new Date(2024,11,10+i)}
    }
    await chrome.storage.local.set(items)
  })
  await until(()=>document.getElementById('interestChanges').textContent.includes('Baru'))
  assert.match(await run(()=>document.getElementById('periodComparison').textContent),/Desember 2024/)
  for(const width of [320,390,820,1366]) {
    await viewport(width)
    assert.equal(await run(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true)
  }
  await run(()=>document.querySelector('#wrappedChart button:enabled').focus())
  await keypress('End','End',35)
  assert.equal(await run(()=>document.activeElement===Array.from(document.querySelectorAll('#wrappedChart button:enabled')).at(-1)),true)
  await checkErrors()
  console.log('Topic groups, transcripts, keyboard, reduced motion and personal recap OK')

  // Exercise the shipped encoder on real pixels and the worker's IndexedDB
  // writer. Native context menus and permission prompts still need a profile.
  await open('library.html')
  await until(()=>document.querySelector('#cards .tile'))
  const worker=(await call('Target.getTargets')).targetInfos.find(t=>t.url===base+'worker.js')
  const session=(await call('Target.attachToTarget',{targetId:worker.targetId,flatten:true})).sessionId
  async function evaluate(target,expression) {
    const data=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},target)
    if(data.exceptionDetails) throw Error(data.exceptionDetails.exception?.description || data.exceptionDetails.text)
    return data.result.value
  }
  const encoder=await evaluate(session,'readWebImage.toString()')
  await run(async src=>{
    const img=new Image()
    img.alt='Web capture example'
    img.src=src
    document.body.prepend(img)
    await img.decode()
  },image)
  const pixels=await evaluate(page,'('+encoder+')(location.href,document.images[0].src)')
  await run(()=>document.images[0].remove())
  assert.equal(pixels.alt,'Web capture example')
  assert.ok(await run(p=>isThumbnail(p.image) && isPhotoInput(p.snapshot),pixels))
  const photo={source:'Web',url:article,author:'example.org',title:pixels.alt,clip:'image',
    image:pixels.image,snapshot:pixels.snapshot,hasImage:true}
  await evaluate(session,'serialize(()=>saveWebClip('+JSON.stringify(photo)+'))')
  await evaluate(session,'handleWebCapture({menuItemId:"loot-quote",pageUrl:"https://example.org/cerita",selectionText:"Baca lagi besok. "+"Catatan ini tetap utuh. ".repeat(30)},{title:"Cerita"})')
  await until(()=>document.querySelector('.passage')?.textContent.startsWith('Baca lagi besok.') &&
    document.querySelector('.expand-quote:not([hidden])') &&
    document.querySelector('.view-clip'))
  assert.match(await run(()=>document.querySelector('.passage').closest('a').href),/#:~:text=Baca%20lagi%20besok/)
  await run(()=>document.querySelector('.expand-quote').click())
  assert.ok(await run(()=>{
    const block=document.querySelector('.passage')
    return block.scrollHeight<=block.clientHeight+1
  }))
  await run(()=>document.querySelector('.expand-quote').click())
  await run(()=>document.querySelector('.view-clip').click())
  await until(()=>document.querySelector('.photo-viewer img')?.naturalWidth===480)
  await keypress('Escape','Escape',27)
  const clips=await run(async()=>(await exportCollection(chrome.storage.local)).items.filter(x=>x.clip))
  assert.equal(clips.length,2)
  assert.equal(clips.find(x=>x.clip==='image').snapshot,pixels.snapshot)
  assert.equal((await restore(clips)).skipped,2)
  await run(()=>{ $('kind').value='quote'; $('kind').onchange() })
  assert.equal(await run(()=>$('cards').children.length),1)
  await run(()=>$('gallery').click())
  for (const width of [320,390,1366]) {
    await viewport(width)
    assert.ok(await run(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth))
  }
  await checkErrors()
  await open('index.html')
  await until(()=>$('list').textContent.includes('Baca lagi besok.') && $('list').textContent.includes('Web capture example'))
  await checkErrors()
  console.log('Web image encoding, quote navigation, popup, local preview and browser backup OK')

  // Synthetic clipboard and file drops in the disposable profile only.
  await open('library.html')
  await until(()=>document.querySelector('#cards .tile'))
  await run(async()=>{
    await request({action:'ocrPreference',enabled:false})
    await request({action:'visionPreference',enabled:false})
  })
  async function importImages(type,colors) {
    const accepted=await run(async(type,colors)=>{
      const transfer=new DataTransfer()
      const canvas=document.createElement('canvas')
      const ctx=canvas.getContext('2d')
      for (const color of colors) {
        ctx.fillStyle=color
        ctx.fillRect(0,0,canvas.width,canvas.height)
        const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
        transfer.items.add(new File([png],color+'.png',{type:'image/png'}))
      }
      const opts={bubbles:true,cancelable:true}
      if (type==='drop') {
        document.body.dispatchEvent(new DragEvent('dragover',{...opts,dataTransfer:transfer}))
        if (!document.body.classList.contains('drop-active')) return false
      }
      const event=type==='paste' ? new ClipboardEvent(type,{...opts,clipboardData:transfer})
        : new DragEvent(type,{...opts,dataTransfer:transfer})
      document.body.dispatchEvent(event)
      return event.defaultPrevented && !document.body.classList.contains('drop-active')
    },type,colors)
    assert.ok(accepted)
    await until(()=>!importingPhotos)
  }
  await importImages('paste',['navy'])
  await until(()=>!document.querySelector('[data-source="Lokal"]').hidden)
  await importImages('drop',['navy','orange','purple'])
  await run(()=>document.querySelector('[data-source="Lokal"]').click())
  await until(()=>document.querySelectorAll('#cards .tile').length===3)
  const photos=await run(async()=>(await exportCollection(chrome.storage.local)).items.filter(x=>x.source==='Lokal'))
  assert.equal(photos.length,3)
  assert.ok(photos.every(x=>!x.url && x.title==='Tangkapan layar' && x.snapshot && x.image))
  await run(()=>document.querySelector('#cards .content').click())
  await until(()=>document.querySelector('.photo-viewer img')?.naturalWidth===300)
  await checkErrors()
  console.log('Paste, multiple image files, duplicate detection and local preview OK')

  // Real bookmarks API, with an entirely synthetic HTTPS tab. Network stays blocked.
  const sampleUrl='https://bookmark.example/story'
  const sample=await call('Target.createTarget',{url:'about:blank'})
  const {sessionId}=await call('Target.attachToTarget',{targetId:sample.targetId,flatten:true})
  await call('Fetch.enable',{patterns:[{urlPattern:sampleUrl}]},sessionId)
  const paused=require('node:events').once(events,'Fetch.requestPaused')
  const navigating=call('Page.navigate',{url:sampleUrl},sessionId)
  const [request]=await Promise.race([paused,navigating.then(()=>{throw Error('Synthetic bookmark page missed interception')})])
  assert.equal(request.sessionId,sessionId)
  const html='<title>Page title</title><meta name="description" content="Bookmark preview fixture">'+
    '<article><img src="'+image+'"></article>'
  await call('Fetch.fulfillRequest',{requestId:request.params.requestId,responseCode:200,
    responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from(html).toString('base64')},sessionId)
  await navigating
  await call('Target.activateTarget',{targetId:sample.targetId})
  await wait(async()=>(await call('Runtime.evaluate',{expression:
    'document.visibilityState==="visible" && document.images[0]?.naturalWidth>0'},sessionId)).result.value)
  const bookmark=await run(url=>chrome.bookmarks.create({title:'My bookmark',url}),sampleUrl)
  const saved=()=>run(async key=>(await chrome.storage.local.get(key))[key],'web:'+sampleUrl)
  await wait(async()=>(await saved())?.cover,80)
  const savedItem=await saved()
  assert.equal(savedItem.description,'Bookmark preview fixture')
  assert.match(savedItem.cover,/^loot-img:/)
  await run(id=>chrome.bookmarks.update(id,{title:'Renamed bookmark'}),bookmark.id)
  await wait(async()=>(await saved()).title==='Renamed bookmark')
  await call('Target.closeTarget',{targetId:sample.targetId})
  await open('index.html')
  await until(()=>$('list').textContent.includes('Renamed bookmark') &&
    $('list').textContent.includes('Bookmark preview fixture') && $('list').querySelector('.site-icon'))
  await checkErrors()
  await open('library.html')
  await until(()=>$('cards').textContent.includes('Bookmark preview fixture'))
  await run(()=>$('settings').click())
  await until(()=>$('bookmarkState').textContent==='Aktif')
  await run(()=>$('importBookmarks').click())
  await until(()=>$('bookmarkStatus').textContent.includes('diperbarui'))
  await run(id=>chrome.bookmarks.remove(id),bookmark.id)
  await wait(async()=>!(await saved())?.bookmarkIds?.length)
  assert.equal((await saved()).cover,savedItem.cover)
  await checkErrors()
  console.log('Browser bookmark capture, active-page cover, popup, edits, manual import and independent deletion OK')

  // Guided import starts behind one settings button, with one platform visible at a time.
  await run(()=>{ if (!$('settingsDialog').open) $('settings').click() })
  await until(()=>$('settingsDialog').open)
  const toggleIds=['igSyncToggle','ttSyncToggle','ytSyncToggle','xSyncToggle']
  assert.ok(await run(()=>$('platformSources').hidden && $('socialImport').offsetWidth>0))
  for (const mode of ['light','dark']) {
    await run(mode=>{ $('theme').value=mode; $('theme').onchange() },mode)
    for (const width of [390,320]) {
      await viewport(width)
      await run(()=>$('socialImport').click())
      for (const id of toggleIds) {
        const check=await run(id=>{
          const btn=$(id)
          const panel=$(btn.getAttribute('aria-controls'))
          if (panel.hidden) btn.click()
          const api=panel.querySelector('.api-toggle')
          if (api) api.click()
          if (id==='ttSyncToggle' && $('ttSyncLinksPanel').hidden) $('ttSyncLinksToggle').click()
          const dlg=$('settingsDialog')
          const res={
            id,
            selected:btn.getAttribute('aria-selected'),
            hidden:panel.hidden,
            visible:[...document.querySelectorAll('#platformSources [role=tabpanel]')].filter(p=>p.offsetWidth).length,
            steps:panel.querySelectorAll('ol li').length,
            apiVisible:!api || $(api.getAttribute('aria-controls')).offsetWidth>0,
            docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
            dlgOverflow:dlg.scrollWidth-dlg.clientWidth
          }
          if (id==='ttSyncToggle') {
            res.ttLinksExpanded=$('ttSyncLinksToggle').getAttribute('aria-expanded')
            res.ttLinksHidden=$('ttSyncLinksPanel').hidden
            $('ttSyncLinksToggle').click()
          }
          if (api) api.click()
          return res
        },id)
        assert.equal(check.selected,'true',JSON.stringify({mode,width,check}))
        assert.equal(check.hidden,false,JSON.stringify({mode,width,check}))
        assert.equal(check.visible,1)
        assert.equal(check.steps,3)
        assert.ok(check.apiVisible)
        if (id==='ttSyncToggle') {
          assert.equal(check.ttLinksExpanded,'true')
          assert.equal(check.ttLinksHidden,false)
        }
        assert.ok(check.docOverflow<=1 && check.dlgOverflow<=1,JSON.stringify({mode,width,check}))
      }
      await run(()=>$('backToSettings').click())
      assert.ok(await run(()=>$('platformSources').hidden && document.activeElement===$('socialImport')))
      await checkErrors()
    }
  }
  await run(()=>{ $('theme').value='system'; $('theme').onchange() })
  await viewport(1366)

  // Real local imports through UI (TikTok links) and worker handlers (all 4 sources) + dedup re-import.
  await run(()=>{ $('socialImport').click(); $('ttSyncToggle').click(); $('ttSyncLinksToggle').click() })
  await run(()=>{
    $('ttSyncLinksInput').value='https://www.tiktok.com/@smoke/video/777777777777777777'
    $('ttSyncImportLinks').click()
  })
  await until(()=>$('ttSyncStatus').textContent.includes('1 baru'))
  const w3=await run(async()=>{
    const igEntries=[{url:'https://www.instagram.com/p/SmokeIG1/',title:'Smoke IG post'}]
    const ig1=await request({action:'igSyncImport',mode:'export',entries:igEntries})
    const ig2=await request({action:'igSyncImport',mode:'export',entries:igEntries})
    const ttDup=await request({
      action:'ttSyncImport',mode:'links',
      candidates:[{href:'https://www.tiktok.com/@smoke/video/777777777777777777'}],
      stats:{totalRows:1,invalidCount:0,shortLinkCount:0,duplicateInFile:0}
    })
    const csv='Video ID,Playlist Video Creation Timestamp,Title\nSmokeYT0001,2026-12-01T08:00:00+00:00,"Smoke YT video"\n'
    const yt1=await request({action:'ytSyncImportCsv',fileName:'Watch later-videos.csv',text:csv})
    const yt2=await request({action:'ytSyncImportCsv',fileName:'Watch later-videos.csv',text:csv})
    const xText=JSON.stringify([{id_str:'1890000000000000001',text:'Smoke X post',screen_name:'smoke_x'}])
    const x1=await request({action:'xSyncImportFile',fileName:'bookmarks.json',text:xText})
    const x2=await request({action:'xSyncImportFile',fileName:'bookmarks.json',text:xText})
    return {ig1,ig2,ttDup,yt1,yt2,x1,x2}
  })
  assert.equal(w3.ig1.added,1); assert.equal(w3.ig2.added,0); assert.equal(w3.ig2.existing,1)
  assert.equal(w3.ttDup.added,0); assert.equal(w3.ttDup.skippedExisting,1)
  assert.equal(w3.yt1.added,1); assert.equal(w3.yt2.added,0); assert.equal(w3.yt2.skippedExisting,1)
  assert.equal(w3.x1.added,1); assert.equal(w3.x2.added,0)
  await run(()=>$('closeSettings').click())
  for (const [source,expected] of [['Instagram','Smoke IG post'],['TikTok','777777777777777777'],['YouTube','Smoke YT video'],['X','Smoke X post']]) {
    await run(s=>$('filters').querySelector('[data-source="'+s+'"]').click(),source)
    await until(()=>document.querySelectorAll('#cards .tile').length>=1 &&
      [...document.querySelectorAll('#cards .tile')].some(el=>el.textContent.includes('smoke') || el.textContent.includes('Smoke') || el.textContent.includes('777777777777777777')))
    const text=await run(()=>$('cards').textContent)
    assert.ok(text.includes(expected),source+': '+text)
  }
  await checkErrors()
  console.log('Wave 3 platform settings, responsive layout, light/dark parity and local re-imports OK')

  // Real top-frame permissions, isolated worlds, trusted mouse events and
  // worker messages. Fulfill each navigation locally before it hits the wire.
  // Simulate image CDNs in this disposable offline worker. Keep
  // the real image decoder, WebP encoder, IndexedDB and view code.
  await evaluate(session,'globalThis.qaOriginalFetch=fetch; globalThis.fetch=async (url,options)=>{'+
    'if(!["i.ytimg.com","pbs.twimg.com","p16.tiktokcdn.com"].includes(new URL(url).hostname))return qaOriginalFetch(url,options);'+
    'if(options.credentials!=="omit" || options.referrerPolicy!=="no-referrer")throw Error("Unexpected credentials");'+
    'if(url==="https://p16.tiktokcdn.com/tos-test/stale.jpeg")return new Response("",{status:403});'+
    'return new Response(Uint8Array.from(atob('+JSON.stringify(image.split(',')[1])+'),c=>c.charCodeAt(0)),{headers:{"Content-Type":"image/webp"}})}')
  const tab=await call('Target.createTarget',{url:'about:blank'})
  const native=(await call('Target.attachToTarget',{targetId:tab.targetId,flatten:true})).sessionId
  await call('Fetch.enable',{patterns:[{urlPattern:'*',resourceType:'Document'},
    {urlPattern:'https://tiktok.com/api/item/collect/*'}]},native)
  const fixtures=[
    ['https://www.instagram.com/','ig:Native_123','Album',
      '<article><span dir="auto"><a href="/contoh/">contoh</a> dan 2 lainnya</span>'+
      '<a href="/p/Native_123/?img_index=2"></a><div dir="auto">Album</div>'+
      '<button aria-label="Save" onclick="this.setAttribute(\'aria-label\',\'Remove\')">Save</button></article>'],
    ['https://x.com/home','x:81234123','Kabar',
      '<div data-testid="cellInnerDiv"><article><a href="/contoh/status/81234123"></a><div lang="id" dir="auto">Kabar</div>'+
      '<div data-testid="videoComponent"><video data-poster="https://pbs.twimg.com/ext_tw_video_thumb/123/pu/img/sample.jpg"></video></div>'+
      '<button data-testid="bookmark" onpointerup="this.dataset.testid=\'removeBookmark\'" onclick="const a=this.closest(\'article\'),b=a.cloneNode(true);'+
      'b.querySelector(\'button\').dataset.testid=\'removeBookmark\';a.replaceWith(b)">Bookmark</button></article></div>'],
    ['https://www.youtube.com/','yt:example_123','Latihan',
      '<ytd-rich-item-renderer><yt-lockup-view-model><h3><a href="/watch?v=example_123">Latihan</a></h3></yt-lockup-view-model>'+
      '<button aria-label="Menu lainnya" aria-haspopup="menu" onclick="document.querySelector(\'#option\').hidden=false">...</button></ytd-rich-item-renderer>'+
      '<yt-list-item-view-model id="option" hidden><button role="menuitem" onpointerup="this.innerText=\'Hapus dari Tonton Nanti\'" onclick="this.parentElement.remove();'+
      'document.querySelector(\'.yt-core-attributed-string\').textContent=\'Telah Disimpan ke Tonton Nanti\'">'+
      'Simpan ke Tonton Nanti</button></yt-list-item-view-model><yt-snackbar-view-model>'+
      '<span class="yt-core-attributed-string"></span><span>Buka playlist</span></yt-snackbar-view-model>'],
    ['https://www.tiktok.com/@contoh/video/123412341234','tt:123412341234','Koleksi',
      '<article data-e2e="recommend-list-item-container"><video data-video-id="7312345678901234888"></video></article>'+
      '<div role="dialog"><article><div data-e2e="browse-video"><video id="primary"></video></div>'+
      '<div data-e2e="browse-video-desc">Koleksi</div>'+
      '<button onclick="this.querySelector(\'svg\').style.color=\'rgb(250,206,21)\';'+
      'document.querySelector(\'#primary\').replaceWith(document.createElement(\'video\'));'+
      'setTimeout(()=>document.querySelector(\'article [data-e2e=browse-video] video\').dataset.poster=\'https://p16.tiktokcdn.com/tos-test/cover.jpg\',900)">'+
      '<span data-e2e="browse-favorite-icon"><svg width="24" height="24" fill="currentColor"><path d="M0 0H24V24Z"/></svg></span>123</button>'+
      '</article><aside><article data-e2e="comment-item">Komentar</article></aside></div>'],
    ['https://www.tiktok.com/@studio/video/7312345678901234999','tt:7312345678901234999','Kelas siang',
      '<main><video></video><video></video>'+
      '<div id="mark" style="position:fixed;top:0;left:0"><span><svg aria-hidden="true" width="32" height="32" fill="currentColor">'+
      '<path d="M0 0H32V32Z"/></svg></span><strong>28.9K</strong></div></main>'+
      '<aside><button hidden>Menu</button><a href="/@other/video/7312345678901234888"><video></video></a></aside>'+
      '<script>document.querySelector("#mark").__reactFiber$test={memoizedProps:{itemInfo:{itemStruct:{'+
      'id:"7312345678901234999",author:{uniqueId:"studio"},desc:"Kelas siang",video:{'+
      'cover:"https://p16.tiktokcdn.com/tos-test/stale.jpeg",originCover:"https://p16.tiktokcdn.com/tos-test/detail.jpeg"}}}}};'+
      'document.querySelector("#mark").onpointerup=()=>{document.querySelector("svg").style.color="rgb(250,206,21)";'+
      'document.body.insertAdjacentHTML("beforeend","<div><span>Ditambahkan ke Favorit</span><span>Kelola</span></div>")}</script>'],
    ['https://www.tiktok.com/','tt:7312345678901234567','Kelas pagi',
      '<article id="one-column-item-6"><div id="xgwrapper-6"><video></video></div>'+
      '<button data-e2e="favorite-icon" onclick="this.querySelector(\'svg\').style.color=\'rgb(250,206,21)\'">'+
      '<svg width="24" height="24" fill="currentColor"><path d="M0 0H24V24Z"/></svg>33.5K</button></article>'+
      '<script>document.querySelector("button").__reactFiber$test={return:{memoizedProps:{item:{'+
      'id:"7312345678901234567",desc:"Kelas pagi",author:{uniqueId:"studio"},'+
      'video:{cover:"https://p16.tiktokcdn.com/tos-test/pagi.image"}}}}}</script>'],
    ['https://tiktok.com/','tt:7312345678901234555','Latihan sore',
      '<article id="one-column-item-7"><div id="xgwrapper-7"><video data-poster="https://p16.tiktokcdn.com/tos-test/sore.jpeg"></video></div>'+
      '<a href="/@studio" data-e2e="video-author-uniqueid">studio</a><div data-e2e="video-desc">Latihan sore</div>'+
      '<button><svg aria-hidden="true" width="24" height="24" fill="currentColor"><path d="M0 0H24V24Z"/></svg>535</button></article>'+
      '<script>document.querySelector("button").onpointerup=()=>{document.querySelector("svg").style.color="rgb(250,206,21)";'+
      'document.body.insertAdjacentHTML("beforeend","<div><span>Ditambahkan ke Favorit</span><span>Kelola</span></div>");'+
      'fetch("/api/item/collect/?action=1&itemId=7312345678901234555",{method:"POST",credentials:"omit"})}</script>'],
    ['https://www.tiktok.com/foryou','tt:7289123401234567899','Film sore',
      '<article data-e2e="recommend-list-item-container"><div data-e2e="feed-video-container">'+
      '<div id="xgwrapper-2-7289123401234567899"><video></video></div></div>'+
      '<a href="/@studio" data-e2e="video-author-uniqueid">studio</a><div data-e2e="video-desc">Film sore</div>'+
      '<button onpointerup="this.querySelector(\'svg\').style.color=\'rgb(250,206,21)\'">'+
      '<span data-e2e="favorite-icon"><svg width="24" height="24" fill="currentColor"><path d="M0 0H24V24Z"/></svg></span>16.2K</button>'+
      '</article><article><a href="/@lain/video/7289123401234567810">Lain</a></article>']
  ]
  const nativeActions={yt:'YouTube · Tonton Nanti',x:'X · Bookmark',tt:'TikTok · Favorit'}
  for (const [url,key,title,body] of fixtures) {
    const action=nativeActions[key.split(':')[0]]
    const paused=require('node:events').once(events,'Fetch.requestPaused')
    const navigation=call('Page.navigate',{url},native)
    const [request]=await Promise.race([paused,navigation.then(()=>{throw Error('Missed interception for '+url)})])
    assert.equal(request.sessionId,native)
    assert.equal(request.params.request.url,url)
    await call('Fetch.fulfillRequest',{requestId:request.params.requestId,responseCode:200,
      responseHeaders:[{name:'Content-Type',value:'text/html'}],
      body:Buffer.from('<style>button{position:fixed;top:0;left:0;width:170px;height:50px}</style>'+body).toString('base64')},native)
    await navigation
    await wait(async()=>(await call('Runtime.evaluate',{expression:
      'location.href==='+JSON.stringify(url)+' && document.readyState==="complete" && !!document.querySelector("button")'},native)).result.value)
    await call('Target.activateTarget',{targetId:tab.targetId})
    if (action) {
      const connected = await evaluate(session,'(async()=>{await reconnectNativeTabs();'+
        'const [tab]=await chrome.tabs.query({url:'+JSON.stringify(new URL(url).origin+'/*')+'});'+
        'return chrome.tabs.sendMessage(tab.id,{action:"nativeCaptureReady"},{frameId:0})})()')
      assert.equal(connected,action.split(' · ')[0])
    }
    // A cross-origin navigation can finish loading before the compositor
    // presents the new document. Verify input delivery separately from storage.
    await call('Runtime.evaluate',{expression:
      'window.hitCount=0; document.addEventListener("click",e=>{if(e.isTrusted)hitCount++},true)'},native)
    const readCard=()=>run(async key=>(await chrome.storage.local.get(key))[key],key)
    assert.equal(await readCard(),undefined)
    let clicks=0
    async function clickControl() {
      await call('Runtime.evaluate',{expression:'new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))',awaitPromise:true},native)
      for (const type of ['mousePressed','mouseReleased']) {
        await call('Input.dispatchMouseEvent',{type,x:20,y:20,button:'left',clickCount:1},native)
      }
      assert.equal((await call('Runtime.evaluate',{expression:'window.hitCount'},native)).result.value,++clicks,'Input missed on '+key)
    }
    // Fulfill the simulated site's own Favorite locally, after its button
    // has settled. The extension has no permalink or React props to read.
    const favorite=url==='https://tiktok.com/' && require('node:events').once(events,'Fetch.requestPaused')
    await clickControl()
    if (favorite) {
      const [event]=await favorite
      assert.equal(event.sessionId,native)
      assert.equal(event.params.request.url,url+'api/item/collect/?action=1&itemId='+key.slice(3))
      await new Promise(resolve=>setTimeout(resolve,650))
      assert.equal(await readCard(),undefined)
      await call('Fetch.fulfillRequest',{requestId:event.params.requestId,responseCode:200,
        body:Buffer.from('{}').toString('base64')},native)
    }
    if (key.startsWith('yt:')) {
      assert.equal(await readCard(),undefined)
      await clickControl()
    }
    if (key.startsWith('tt:')) {
      assert.equal((await call('Runtime.evaluate',{expression:'getComputedStyle(document.querySelector("path")).fill'},native)).result.value,'rgb(250, 206, 21)')
    }
    await wait(readCard,80).catch(()=>{throw Error('No native capture for '+key)})
    if (key.startsWith('tt:')) await wait(async()=>(await readCard())?.title===title,60)
      .catch(()=>{throw Error('Missing TikTok caption for '+key)})
    assert.equal((await readCard()).title,title)
    if (favorite) assert.equal((await readCard()).url,'https://www.tiktok.com/@studio/video/'+key.slice(3))
    if (/^(?:yt|x|tt):/.test(key) && !url.endsWith('/foryou')) {
      await wait(async()=>(await readCard())?.video?.thumbnail?.startsWith('loot-img:'),50)
        .catch(()=>{throw Error('Missing local poster for '+key)})
    }
    if (action) {
      // Keep the source tab active, as when the toolbar opens its popup.
      await open('index.html')
      await until(()=>$('list').childElementCount>0)
      await run(()=>$('syncToggle').click())
      await until(()=>$('nativeStatus').textContent.includes('Tersimpan di Loot'))
      assert.equal(await run(()=>$('nativeSource').textContent),action)
      if (url.endsWith('/foryou')) {
        assert.equal((await readCard()).url,'https://www.tiktok.com/@studio/video/7289123401234567899')
        await run(()=>{
          $('syncToggle').click()
          $('sourceFilter').value='TikTok'
          $('sourceFilter').dispatchEvent(new Event('change'))
        })
        await until(()=>$('list').textContent.includes('Film sore') && $('list').textContent.includes('Koleksi'))
      }
      await checkErrors()
    }
  }
  await call('Target.closeTarget',{targetId:tab.targetId})
  await call('Target.activateTarget',{targetId})
  await open('library.html')
  await run(()=>chrome.storage.local.set({'yt:older000001':{key:'yt:older000001',source:'YouTube',
    url:'https://www.youtube.com/watch?v=older000001',at:Date.now(),video:{},title:'Old cover'}}))
  await until(async()=>Boolean((await chrome.storage.local.get('yt:older000001'))['yt:older000001'].video.thumbnail))
  // Disable even the simulated CDN before remounting cards and the popup.
  await evaluate(session,'globalThis.fetch=qaOriginalFetch; delete globalThis.qaOriginalFetch')
  // Scroll each fixture into view so offscreen cards exercise lazy local reads.
  const posterIds=['older000001',...fixtures.filter(([url,key])=>
    /^(?:yt|x|tt):/.test(key) && !url.endsWith('/foryou')).map(([,key])=>key.split(':')[1])]
  async function checkPosters(root,frame,view) {
    for (const id of posterIds) {
      const selector=root+' a[href*="'+id+'"] '+frame+' img'
      await wait(()=>run(selector=>{
        const img=document.querySelector(selector)
        img?.scrollIntoView({block:'nearest',behavior:'instant'})
        return img?.naturalWidth>0
      },selector),50).catch(error=>{throw Error('Missing local preview in '+view+' for '+id,{cause:error})})
    }
  }
  for (const mode of ['compact','gallery']) {
    await run(mode=>$(mode).click(),mode)
    await checkPosters('#cards','.media',mode)
  }
  await open('index.html')
  await checkPosters('#list','.video-preview','popup')
  await checkErrors()
  console.log('Native saves, TikTok home feed and detail, source filters, Sync status, TikTok, X and YouTube thumbnails and legacy recovery OK')

  // Exercise the actual isolated-world reader and popup schedules. Only
  // the fixture changes its list. Loot must leave the open tab intact.
  const savedTab=await call('Target.createTarget',{url:'about:blank'})
  await call('Emulation.setDeviceMetricsOverride',{width:400,height:460,deviceScaleFactor:1,mobile:false},page)
  const savedPage=(await call('Target.attachToTarget',{targetId:savedTab.targetId,flatten:true})).sessionId
  await call('Fetch.enable',{patterns:[{urlPattern:'*',resourceType:'Document'}]},savedPage)
  const lists=[
    ['Instagram','https://www.instagram.com/studio/saved/all-posts/','ig:PhoneIG2',
      '<main id="rows"></main>',i=>'<a href="/p/PhoneIG'+i+'/"><img alt="Photo by Studio '+i+'™ on December 25, 2026. Mungkin meme satu orang dan teks."></a>'],
    ['X','https://x.com/i/bookmarks','x:887722',
      '<main id="rows"></main>',i=>'<article><a href="/test/status/88772'+i+'"><time></time></a><div data-testid="tweetText">Phone '+i+'</div></article>'],
    ['TikTok','https://www.tiktok.com/@studio','tt:77222',
      '<button data-e2e="edit-profile-entrance">Edit profil</button><button role="tab" aria-selected="true">Favorit</button><div id="rows" data-e2e="user-post-item-list"></div>',
      i=>'<a href="/@example/video/7722'+i+'"><img alt="Phone '+i+'"></a>'],
    ['YouTube','https://www.youtube.com/playlist?list=WL','yt:PhoneTest02',
      '<ytd-playlist-video-list-renderer id="rows"></ytd-playlist-video-list-renderer>',
      i=>'<ytd-playlist-video-renderer><h3><a href="/watch?v=PhoneTest0'+i+'">Phone '+i+'</a></h3><div id="channel-name">Channel Channel</div></ytd-playlist-video-renderer>']
  ]
  for (const [name,href,key,html,row] of lists) {
    const paused=require('node:events').once(events,'Fetch.requestPaused')
    const navigation=call('Page.navigate',{url:href},savedPage)
    const [event]=await paused
    assert.equal(event.sessionId,savedPage)
    await call('Fetch.fulfillRequest',{requestId:event.params.requestId,responseCode:200,
      responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from(html).toString('base64')},savedPage)
    await navigation
    await wait(()=>evaluate(savedPage,'document.readyState==="complete" && !!document.getElementById("rows")'))
    const setRows=body=>evaluate(savedPage,'document.getElementById("rows").innerHTML='+JSON.stringify(body))
    await setRows(row(1))
    await open('index.html')
    await until(()=>$('list').childElementCount>0)
    const change=value=>run((id,v)=>{const select=$(id);select.value=v;return select.onchange()},name.toLowerCase()+'Startup',value)
    await run(()=>$('syncToggle').click())
    const layout=await run(()=>{
      const panel=$('syncPanel')
      const count=selector=>[...panel.querySelectorAll(selector)].filter(node=>node.checkVisibility()).length
      const checks=count('.platform button')
      const fits=panel.scrollHeight<=panel.clientHeight && panel.scrollWidth<=panel.clientWidth
      const initial=count('select')
      $('openSchedules').click()
      return {checks,fits,initial,selects:count('select'),remaining:count('.platform button')}
    })
    assert.deepEqual(layout,{checks:6,fits:true,initial:0,selects:6,remaining:0})
    await change('15')
    const stateKey='loot:phone:'+name
    await wait(()=>run(async id=>(await chrome.storage.local.get(id))[id]?.baseline,stateKey))
    await setRows(name==='YouTube' ? row(1)+row(2) : row(2)+row(1))
    await evaluate(session,'serialize(()=>phoneSync.check('+JSON.stringify(name)+'))')
    await wait(()=>run(async key=>{
      const item=(await chrome.storage.local.get(key))[key]
      return item?.source==='Instagram' ? item.author==='Studio 2™' && !item.title : item?.title==='Phone 2'
    },key))
    await change('off')
    await run(()=>$('backToChecks').click())
    assert.ok(await run(()=>document.activeElement===$('openSchedules')))
    assert.equal(await evaluate(savedPage,'location.href'),href)
    if (name==='TikTok') {
      // Now initiate Cek from the signed-in profile. Start with a plain
      // Indonesian tab strip where the first click precedes hydration.
      await call('Target.activateTarget',{targetId:savedTab.targetId})
      await wait(()=>evaluate(savedPage,'!document.hidden'))
      await evaluate(savedPage,`document.body.innerHTML='<div><span>Edit profil</span></div>'+
        '<section><p class="active">Video</p><p>Postingan ulang</p><p id="fav"><svg></svg>Favorit</p><p>Disukai</p></section>'+
        '<div id="rows" data-e2e="user-post-item-list"><a href="/@studio/video/77229">Upload</a></div>';
        window.switches=0
        document.querySelector('#fav').onclick=()=>{
          if (++window.switches<2) return
          document.querySelector('.active').className=''
          document.querySelector('#fav').className='active'
          document.querySelector('#rows').innerHTML=${JSON.stringify(row(3)+row(2)+row(1))}
        }; true`)
      await open('index.html')
      await until(()=>$('list').childElementCount>0)
      await run(async()=>{ $('syncToggle').click(); await $('tiktokCheck').onclick() })
      await wait(()=>run(async()=>Boolean((await chrome.storage.local.get('tt:77223'))['tt:77223'])))
      await until(()=>$('tiktokSync').textContent.includes('1 baru') && !$('tiktokCheck').disabled,120)
      assert.equal(await evaluate(savedPage,'window.switches'),2)
      assert.equal(await run(()=>Boolean(document.querySelector('#tiktokSync input'))),false)
      assert.deepEqual(await run(async()=>{
        const data=await chrome.storage.local.get(['tt:77223','tt:77229'])
        return [data['tt:77223']?.title,Boolean(data['tt:77229'])]
      }),['Phone 3',false])
      assert.equal(await evaluate(savedPage,'location.href'),href)
      console.log('Manual TikTok Favorites in the active profile without a username or duplicate tab OK')
      // Recreate a new profile visit. The grid changes structure and the
      // newest tile has only a rendered component instead of an anchor.
      await evaluate(savedPage,`document.querySelector('#fav').className=''
        document.querySelector('section p').className='active'
        document.querySelector('#rows').innerHTML='<a href="/@studio/video/77229">Upload</a>'
        document.querySelector('#fav').onclick=()=>{
          document.querySelector('.active').className=''
          document.querySelector('#fav').className='active'
          document.querySelector('#rows').outerHTML='<section role="tabpanel"><div data-e2e="user-post-item" id="tile">'+
            '<img alt="Mobile"></div>'+${JSON.stringify(row(3)+row(2))}+'</section>'
          document.querySelector('#tile')['__reactFiber$fixture']={memoizedProps:{item:{
            id:'7100000000000000010',author:{uniqueId:'sample'},desc:'Mobile favorite',video:{}}}}
        }; true`)
      await run(()=>$('tiktokCheck').onclick())
      await wait(()=>run(async()=>Boolean((await chrome.storage.local.get('tt:7100000000000000010'))['tt:7100000000000000010'])))
      assert.deepEqual(await run(async()=>{
        const data=await chrome.storage.local.get(['tt:7100000000000000010','tt:77229'])
        return [data['tt:7100000000000000010']?.title,Boolean(data['tt:77229'])]
      }),['Mobile favorite',false])
      assert.equal(await evaluate(savedPage,'document.querySelectorAll("[data-loot-tiktok-target]").length'),0)
      console.log('Manual TikTok Favorites with a replaced grid and linkless mobile tile OK')
    }
    await checkErrors()
  }
  await call('Target.closeTarget',{targetId:savedTab.targetId})
  console.log('Open-tab mobile lists, schedule controls and incremental cards OK')
  async function checkHeadings() {
    await until(()=>document.querySelector('a[href*="PhoneIG2"] .copy') && !!document.querySelector('a[href*="PhoneTest02"] .copy'))
    assert.deepEqual(await run(()=>['PhoneIG2','PhoneTest02'].map(id=>
      document.querySelector('a[href*="'+id+'"] .copy').textContent)),['Studio 2™','Phone 2'])
    await checkErrors()
  }
  await open('index.html')
  await checkHeadings()
  await viewport(1366)
  await open('library.html')
  for (const mode of ['compact','gallery']) {
    await run(mode=>$(mode).click(),mode)
    await checkHeadings()
  }
  console.log('Instagram account and YouTube title in popup, list and gallery OK')

  // No TikTok tab is open. Both Explore and Favorites require visibility,
  // so a background check would stall before it could even find the profile.
  await call('Target.activateTarget',{targetId})
  await run(()=>chrome.storage.local.set({'loot:phone:TikTok':{
    target:'https://www.tiktok.com/@studio',recent:['tt:8891'],error:'retry'
  }}))
  const paths=[]
  let latest=8892
  const serve=async({params:{requestId,request}})=>{
    const path=new URL(request.url).pathname
    paths.push(path)
    const rows=[latest,latest-1].map(id=>'<a href="/@creator/video/'+id+'"><img alt="Mobile '+id+'"></a>').join('')
    const html=path==='/explore' ? `<nav></nav><script>
      setTimeout(()=>{ if (!document.hidden) document.querySelector('nav').innerHTML='<a href="/@studio">Profil</a>' },250)
      </script>` : `<button>Edit profil</button><button role="tab" id="fav" aria-selected="false">Favorit</button>
      <div id="rows" data-e2e="user-post-item-list"><a href="/@studio/video/8899">Upload</a></div>
      <script>document.getElementById('fav').onclick=function(){
        if (document.hidden) return
        this.setAttribute('aria-selected','true')
        document.getElementById('rows').innerHTML=${JSON.stringify(rows)}
      }</script>`
    await call('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[
      {name:'Content-Type',value:'text/html; charset=utf-8'}],body:Buffer.from(html).toString('base64')})
  }
  events.on('Fetch.requestPaused',serve)
  try {
    await call('Fetch.enable',{patterns:[{urlPattern:'https://www.tiktok.com/*',resourceType:'Document'}]})
    for (;latest<=8893;latest++) {
      await open('index.html')
      await until(()=>activeTab?.id && !document.hidden)
      await run(async()=>{ $('syncToggle').click(); await $('tiktokCheck').onclick() })
      await wait(()=>run(async key=>!document.hidden &&
        Boolean((await chrome.storage.local.get(key))[key]) &&
        !(await chrome.tabs.query({url:'https://www.tiktok.com/*'})).length,'tt:'+latest))
      await checkErrors()
    }
    assert.deepEqual(paths,['/explore','/@studio','/@studio'])
    assert.equal(await run(async()=>Boolean((await chrome.storage.local.get('tt:8899'))['tt:8899'])),false)
  } finally {
    events.off('Fetch.requestPaused',serve)
    await call('Fetch.disable')
  }
  console.log('Single-click TikTok discovery, visible Favorites and return to original tab OK')
}
