const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { JSDOM } = require('jsdom')

const read = file => fs.readFileSync(file, 'utf8')
const fb = 'https://web.facebook.com/'
const threads = 'https://www.threads.com/'
const popup = 'chrome-extension://loot/index.html'
const library = 'chrome-extension://loot/library.html'

test('DATA-01 backups round-trip photos, video, excerpts and tags without importing sync state',async ()=>{
  const app=extension()
  const image='data:image/jpeg;base64,YWJj'
  await app.send({action:'save',url:fb+'groups/dev/posts/30',title:'Studio',author:'Ayu',group:'Dev',image})
  await app.send({action:'save',url:fb+'reel/50',title:'Watching',video:{seconds:42,thumbnail:image}})
  await app.send({action:'save',title:'Cuplikan lokal'})
  await app.send({action:'save',...phonePost('A'),tags:['Design']},threads)
  app.records[threadsKey]={enabled:true,head:'th:A'}
  const backup=JSON.parse(JSON.stringify(await app.send({action:'exportCollection'},library)))
  assert.equal(backup.items.length,4)
  const other=extension()
  const restore=()=>other.send({action:'restoreCollection',backup},library)
  assert.equal((await restore()).added,4)
  assert.equal(other.records[threadsKey],undefined)
  for(const item of backup.items) assert.deepEqual(other.records[item.key],item)
  assert.equal(other.records['fb:30'].image,image)
  assert.equal(other.records['fb:50'].video.seconds,42)
  assert.deepEqual(other.records['th:A'].tags,['Design'])
  other.records['th:A'].title='Newer local text'
  assert.equal((await restore()).skipped,4)
  assert.equal(other.records['th:A'].title,'Newer local text')
})

test('DATA-01 validates the entire file and limits collection operations to extension pages',async ()=>{
  const app=extension()
  const valid={key:'th:A',source:'Threads',url:phonePost('A').url,title:'One',at:23}
  app.records[threadsKey]={enabled:true}
  await app.send({action:'save',...phonePost('X')},threads)
  const original=structuredClone(app.records)
  for(const fields of [{key:threadsKey},{at:'bad'},{url:'https://example.org/@dev/post/A'},
      {ocrText:'no attachment'},{image:photoA,ocrText:42},{image:photoA,ocrText:'x'.repeat(4001)},
      {image:'javascript:bad'},{tags:[{}]},{video:{thumbnail:'https://example.org/x'}}]){
    const backup={format:'loot',version:1,items:[valid,{...valid,...fields}]}
    assert.ok((await app.send({action:'restoreCollection',backup},library)).error)
    assert.deepEqual(app.records,original)
  }
  assert.ok((await app.send({action:'removeItem',key:threadsKey},library)).error)
  assert.ok((await app.send({action:'removeItem',key:'th:X'},threads)).error)
  assert.ok((await app.send({action:'exportCollection'},fb)).error)
  assert.deepEqual(app.records,original)
})

test('DATA-01 removed cards stay hidden during sync and restore until saved again',async ()=>{
  const app=startup()
  const card={action:'save',url:fb+'posts/42',title:'Example'}
  await app.send(card)
  await app.send({action:'save',...phonePost('A')},threads)
  const backup=await app.send({action:'exportCollection'},library)
  await app.launch()
  for (const key of ['fb:42','th:A']) {
    await app.send({action:'removeItem',key},library)
    assert.equal(app.records[key].removed,true)
    assert.equal(app.records[key].title,undefined)
  }
  await app.complete(app.requests[0],{items:[{...card,savedAt:Date.now()-3600000}]})
  await app.complete(app.requests[1],{items:[phonePost('A')]})
  assert.equal((await app.send({action:'restoreCollection',backup},library)).added,0)
  assert.equal((await app.send({action:'exportCollection'},library)).items.length,0)
  await app.send(card)
  await app.send({action:'save',...phonePost('A')},threads)
  assert.equal((await app.send({action:'exportCollection'},library)).items.length,2)
  await app.send({action:'removeItem',key:'th:A'},library)
  app.records['th:A'].removedAt=Date.now()-10000
  await app.send(checkThreads,popup)
  await app.complete(app.requests.at(-1),{items:[{...phonePost('A'),savedAt:Date.now()-1000}]})
  assert.equal(app.records['th:A'].source,'Threads')
})

test('trash batches are atomic, reversible for 30 days and never exported or revived by stale actions',async ()=>{
  let now=1700000000000
  const app=extension({now:()=>now})
  const act=(action,keys)=>app.send({action,keys},library)
  const card={action:'save',url:fb+'posts/88',title:'Test'}
  await app.send(card)
  await app.send({action:'save',...phonePost('A')},threads)
  const keys=['fb:88','th:A']
  const original=structuredClone(app.records)
  assert.ok((await act('clear',[keys[0]])).error)
  assert.ok((await act('trashItems',[keys[0],'bad'])).error)
  assert.deepEqual(app.records,original)
  await act('trashItems',keys)
  assert.equal((await act('exportCollection')).items.length,0)
  assert.deepEqual(app.records['fb:88'].trash,original['fb:88'])
  assert.ok((await app.send({action:'purgeItems',keys},popup)).error)
  await act('restoreItems',keys)
  assert.deepEqual(app.records,original)
  await act('clear')
  await act('purgeItems',['fb:88'])
  assert.deepEqual(app.records['fb:88'],{removed:true,removedAt:now})
  await app.send(card)
  assert.ok((await act('purgeItems',keys)).error)
  assert.equal(app.records['fb:88'].source,'Facebook')
  now+=30*86400000
  assert.ok((await act('restoreItems',['th:A'])).error)
  await app.chrome.alarms.onAlarm.fire({name:'lootTrashExpiry'})
  assert.deepEqual(app.records['th:A'],{removed:true,removedAt:now-30*86400000})
  assert.equal((await act('exportCollection')).items.length,1)
})

function loadView(window) {
  // This helper runs the unlocked view. The real startup gate is tested separately.
  window.document.documentElement.hidden=false
  const scripts=[...window.document.scripts].map(script=>read(script.getAttribute('src')))
  window.eval(scripts.join(';\n'))
}

test('P2 personal data survives repeat saves, Trash and JSON, and rejects stale or untrusted writes',async()=>{
  const app=extension()
  for (const [key,url,origin] of [['fb:42',fb+'posts/42',fb],['th:B',phonePost('B').url,threads]]) {
    const save=()=>app.send({action:'save',url,title:'Poster'},origin)
    await save()
    const change=(field,value,previous='',sender=library)=>app.send({action:'updatePersonal',key,field,value,previous},sender)
    for(const field of ['favorite','pinned']) await change(field,true)
    await change('note','<b>poster pilihan</b>')
    assert.ok((await change('note','stale draft')).error)
    assert.ok((await change('note','x'.repeat(4001),'<b>poster pilihan</b>')).error)
    assert.ok((await change('favorite',false,'',origin)).error)
    assert.ok((await change('pinned',1)).error)
    assert.ok((await change('url','https://other.example')).error)
    await save()
    await app.send({action:'trashItems',keys:[key]},library)
    assert.ok((await change('favorite',false)).error)
    await app.send({action:'restoreItems',keys:[key]},library)
    const backup=await app.send({action:'exportCollection'},library)
    const other=extension()
    await other.send({action:'restoreCollection',backup},library)
    const restored=other.records[key]
    assert.equal(restored.favorite,true)
    assert.equal(restored.pinned,true)
    assert.equal(restored.note,'<b>poster pilihan</b>')
    for (const invalid of [{note:42},{note:'x'.repeat(4001)},{pinned:'true'},{favorite:1}]) {
      const malformed={...backup,items:[{...restored,...invalid}]}
      assert.ok((await other.send({action:'restoreCollection',backup:malformed},library)).error)
    }
    await change('note','',restored.note)
    await change('pinned',false)
    assert.equal(app.records[key].note,undefined)
    assert.equal(app.records[key].pinned,undefined)
  }
})

test('collection opens sources directly, keeps notes separate and combines favorites, dates and media types',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  const doc=window.document
  const el=id=>doc.getElementById(id)
  const find=selector=>doc.querySelector('#cards '+selector)
  const change=(id,value)=>{el(id).value=value; return el(id).onchange()}
  const first=+new Date(2026,10,27)
  const last=+new Date(2026,10,28)-1
  await app.send({action:'save',...phonePost('A')},threads)
  await app.send({action:'save',url:fb+'posts/42',title:'Video',video:{seconds:24}})
  await app.send({action:'save',url:fb+'posts/43',title:'Foto',image:'data:image/jpeg;base64,YWJj'})
  app.records['th:A'].at=first
  app.records['fb:42'].at=last
  app.records['fb:43'].at=last+1
  app.chrome.runtime.sendMessage=msg=>app.send(msg,library)
  window.chrome=app.chrome
  window.ResizeObserver=class {observe(){} disconnect(){}}
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  window.HTMLDialogElement.prototype.close=function(){this.open=false}
  loadView(window)
  await window.refresh()
  change('period','custom')
  change('from','2026-11-27')
  change('until','2026-11-27')
  assert.equal(el('cards').children.length,2)
  change('until','2026-11-26')
  assert.ok(el('dateError').textContent)
  assert.equal(el('random').disabled,true)
  change('until','2026-11-27')
  change('kind','video')
  assert.equal(find('.duration').textContent,'0:24')
  change('kind','text')
  await find('.pinned').onclick()
  await find('.favorite').onclick()
  el('reset').click()
  assert.equal(find('.content').href,phonePost('A').url)
  el('favorites').click()
  assert.equal(el('cards').children.length,1)
  const anchor=find('.content')
  assert.equal(anchor.target,'_blank')
  assert.equal(anchor.href,phonePost('A').url)
  assert.equal(anchor.onclick,null)
  assert.equal(el('detail'),null)
  find('.edit-note').click()
  assert.equal(el('noteDialog').open,true)
  el('personalNote').value='<em>spesial</em>'
  el('personalNote').oninput()
  await window.refresh()
  await el('saveNote').onclick()
  assert.equal(el('noteDialog').open,false)
  el('query').value='spesial'
  el('query').oninput()
  assert.equal(find('.personal mark').textContent,'spesial')
  assert.equal(find('em'),null)
  assert.equal(window.matchesQuery(app.records['th:A'],'spesial'),true)
  await find('.favorite').onclick()
  assert.equal(el('empty').hidden,false)
  el('reset').click()
  change('kind','image')
  assert.equal(el('cards').children.length,1)
  assert.ok(find('img'))
  app.chrome.storage.local.getBytesInUse=async()=>4096
  app.chrome.storage.local.QUOTA_BYTES=10485760
  await window.storageUsage()
  assert.equal(el('quota').value,4096)
  assert.match(el('usage').textContent,/4 KiB dari 10 MiB/)
  await change('theme','dark')
  assert.equal(doc.documentElement.dataset.theme,'dark')
  assert.equal(app.records['loot:theme'],'dark')
  assert.equal((await app.send({action:'exportCollection'},library)).items.length,3)
})

test('P2 a repeat save identifying a video keeps the local cover until a video frame is available',async()=>{
  const app=extension()
  const image='data:image/webp;base64,QUJD'
  const thumbnail='data:image/jpeg;base64,YWJj'
  for (const [key,url,origin] of [['fb:42',fb+'posts/42',fb],['th:B',phonePost('B').url,threads]]) {
    const save=fields=>app.send({action:'save',url,title:'Poster',...fields},origin)
    await save({image})
    await save({video:{seconds:25}})
    assert.equal(app.records[key].video.thumbnail,image)
    await save({video:{thumbnail}})
    assert.equal(app.records[key].video.thumbnail,thumbnail)
    assert.equal(app.records[key].video.seconds,25)
  }
})

test('P2 thumbnails reduce resolution when the higher quality image exceeds the local limit',t=>{
  const {window}=new JSDOM('',{runScripts:'outside-only'})
  t.after(()=>window.close())
  const widths=[]
  window.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
  window.HTMLCanvasElement.prototype.toDataURL=function(){
    widths.push(this.width)
    return 'data:image/webp;base64,'+'A'.repeat(this.width>352 ? 24000 : 100)
  }
  window.eval(read('src/core/scan.js')+';\n'+read('src/content/video.js'))
  assert.ok(window.isThumbnail(window.videoThumbnail({videoWidth:1280,videoHeight:720})))
  assert.deepEqual(widths,[512,512,352])
})

test('LIB-01 platform filter, text search, keyboard and empty state share local records',async t=>{
  const app=extension()
  await app.send({action:'save',...phonePost('A'),tags:['UI Design']},threads)
  await app.send({action:'save',url:fb+'posts/56',title:'<em>Text</em>',image:'data:image/jpeg;base64,YWJj'})
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  window.ResizeObserver=class {observe(){} disconnect(){}}
  loadView(window)
  await window.refresh()
  const doc=window.document
  assert.equal(doc.querySelectorAll('.tile').length,2)
  assert.ok(doc.querySelector('.media img'))
  assert.equal(doc.querySelector('em'),null)
  doc.dispatchEvent(new window.KeyboardEvent('keydown',{key:'/'}))
  assert.equal(doc.activeElement.id,'query')
  doc.activeElement.value='design'
  doc.activeElement.oninput()
  assert.equal(doc.querySelectorAll('.tile').length,1)
  assert.equal(doc.querySelector('.content').href,phonePost('A').url)
  assert.equal(doc.querySelector('.tags mark')?.textContent,'Design')
  const pick=doc.getElementById('pick')
  pick.showModal=()=>{pick.open=true}
  pick.close=()=>{pick.open=false; pick.dispatchEvent(new window.Event('close'))}
  doc.getElementById('random').click()
  assert.equal(pick.querySelector('a').href,phonePost('A').url)
  assert.equal(pick.querySelector('.tags mark')?.textContent,'Design')
  assert.equal(doc.getElementById('again').hidden,true)
  pick.close()
  assert.equal(doc.querySelectorAll('.tile').length,1)
  doc.querySelector('[data-source="Facebook"]').click()
  assert.equal(doc.getElementById('empty').hidden,false)
  assert.equal(doc.getElementById('random').disabled,true)
  doc.getElementById('reset').click()
  assert.equal(doc.querySelectorAll('.tile').length,2)
})

test('Koleksi starts compact, remembers gallery and keeps filters, highlights and selections',async t=>{
  const app=extension()
  await app.send({action:'save',...phonePost('Photo'),title:'Langit pagi',image:'data:image/webp;base64,QUJD'},threads)
  await app.send({action:'save',...phonePost('Plain'),title:'Buku pagi'},threads)
  const open=async()=>{
    const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=app.chrome
    loadView(window)
    await window.refresh()
    return window.document
  }
  const doc=await open()
  const el=id=>doc.getElementById(id)
  assert.equal(el('cards').dataset.view,'compact')
  assert.equal(doc.querySelectorAll('#cards .card-actions').length,2)
  const menu=doc.querySelector('.card-actions')
  menu.querySelector('summary').click()
  assert.equal(menu.open,true)
  for (const action of ['pinned','favorite','edit-note','edit','delete']) assert.ok(menu.querySelector('button.'+action),action)
  doc.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown',{key:'Escape'}))
  assert.equal(menu.open,false)
  assert.equal(doc.activeElement,menu.querySelector('summary'))
  assert.equal(el('advanced').hidden,true)
  el('showFilters').click()
  assert.equal(el('advanced').hidden,false)
  el('kind').value='image'
  el('kind').onchange()
  el('query').value='pagi'
  el('query').oninput()
  el('showFilters').click()
  assert.equal(el('filterCount').textContent,'1')
  el('selectMode').click()
  el('selectAll').click()
  await el('toggleBrowse').onclick()
  assert.equal(el('browse').hidden,true)
  await el('gallery').onclick()
  assert.equal(el('cards').dataset.view,'gallery')
  assert.equal(el('cards').children.length,1)
  assert.equal(doc.querySelector('.choose input').checked,true)
  assert.equal(doc.querySelector('.card-actions'),null)
  el('cancelSelect').click()
  assert.equal(doc.querySelector('.content img').alt,'Gambar postingan')
  assert.equal(doc.querySelector('.copy mark').textContent,'pagi')
  assert.equal(doc.querySelector('.content').href,phonePost('Photo').url)
  const reopened=await open()
  assert.equal(reopened.getElementById('browse').hidden,true)
  await reopened.getElementById('toggleBrowse').onclick()
  assert.equal(reopened.getElementById('gallery').getAttribute('aria-pressed'),'true')
  assert.equal(reopened.querySelectorAll('#cards article').length,2)
  await reopened.getElementById('compact').onclick()
  const restored=await open()
  assert.equal(restored.getElementById('cards').dataset.view,'compact')
  assert.equal(restored.getElementById('browse').hidden,false)
})

test('Koleksi keeps one set of controls, filter values and keyboard access across widths',async t=>{
  const app=extension()
  for (let i=0;i<3;i++) await app.send({action:'save',url:fb+'posts/'+(300+i),title:'Belajar desain Figma '+i})
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const media=[]
  let width=1285
  window.matchMedia=query=>{
    const m=new window.EventTarget()
    Object.defineProperty(m,'matches',{get:()=>query.startsWith('(min-width:') && width>=parseInt(query.split(':')[1])})
    media.push(m)
    return m
  }
  const resize=w=>{width=w; for (const m of media) m.dispatchEvent(new window.Event('change'))}
  const el=id=>window.document.getElementById(id)
  loadView(window)
  await window.refresh()
  assert.equal(el('advanced').hidden,false)
  const right=el('showFilters')
  assert.equal(right.hidden,false)
  assert.equal(right.getAttribute('aria-expanded'),'true')
  assert.ok(el('browse').contains(el('filters')) && el('browse').contains(el('smart')))
  assert.ok(el('advanced').contains(el('period')) && el('advanced').contains(el('reset')))
  const source=el('filters').firstElementChild
  source.focus()
  source.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}))
  assert.equal(window.document.activeElement.dataset.source,'Facebook')
  assert.equal(el('reset').hidden,false)
  el('period').value='7'
  el('period').onchange()
  const toggle=el('toggleBrowse')
  await right.onclick()
  assert.equal(right.getAttribute('aria-expanded'),'false')
  assert.equal(el('advanced').hidden,true)
  assert.equal(el('browse').hidden,false)
  assert.equal(el('browseScope').textContent,'7 hari terakhir')
  assert.equal(el('applied').textContent,'')
  assert.ok(el('reset').closest('.tools'))
  assert.equal(el('reset').hidden,false)
  assert.equal(app.records['loot:filtersCollapsed'],true)
  assert.equal(toggle.getAttribute('aria-expanded'),'true')
  await toggle.onclick()
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
  assert.equal(el('browse').hidden,true)
  assert.equal(el('advanced').hidden,true)
  assert.equal(el('browseScope').textContent,'Facebook · 7 hari terakhir')
  assert.equal(el('cards').children.length,3)
  resize(980)
  assert.equal(el('browse').hidden,true)
  assert.equal(el('browseScope').textContent,'Facebook')
  assert.equal(el('applied').textContent,'7 hari terakhir')
  assert.equal(el('showFilters').hidden,false)
  assert.equal(el('advanced').hidden,true)
  assert.equal(el('filterCount').textContent,'1')
  assert.ok(el('reset').closest('.tools'))
  toggle.focus()
  resize(390)
  assert.equal(toggle.hidden,true)
  assert.equal(el('browse').hidden,false)
  assert.equal(window.document.activeElement.dataset.source,'Facebook')
  el('showFilters').click()
  assert.ok(el('browse').contains(el('reset')))
  assert.ok(el('advanced').contains(el('smart')))
  assert.equal(el('period').value,'7')
  el('smartGroups').firstElementChild.click()
  el('smartGroups').firstElementChild.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
  assert.equal(window.document.activeElement,el('showFilters'))
  assert.equal(el('filterCount').textContent,'2')
  resize(1285)
  assert.equal(toggle.hidden,false)
  assert.equal(el('browse').hidden,true)
  assert.equal(el('advanced').hidden,true)
  assert.equal(el('filterCount').textContent,'1')
  await right.onclick()
  assert.equal(el('advanced').hidden,false)
  assert.equal(el('browse').hidden,true)
  assert.ok(el('advanced').contains(el('reset')))
  assert.equal(app.records['loot:filtersCollapsed'],false)
  assert.match(el('browseScope').textContent,/^Facebook · .+/)
  await toggle.onclick()
  assert.equal(el('browseScope').textContent,'')
  assert.equal(el('browse').hidden,false)
  assert.equal(el('smartGroups').firstElementChild.getAttribute('aria-pressed'),'true')
  assert.ok(el('browse').contains(el('smart')))
  assert.equal(el('advanced').hidden,false)
  assert.equal(el('period').value,'7')
  assert.equal(window.document.querySelectorAll('#period').length,1)
  el('period').focus()
  el('period').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
  assert.equal(el('advanced').hidden,true)
  assert.equal(window.document.activeElement,right)
  el('reset').click()
  assert.equal(el('period').value,'')
  assert.equal(el('browseScope').textContent,'')
  assert.equal(el('advanced').hidden,true)
  assert.equal(el('reset').hidden,true)
  assert.equal(window.document.activeElement,el('query'))
})

test('search highlights every literal substring and clears it in Koleksi and popup',async t=>{
  const app=extension()
  const titles=['Crab Mentality?', 'menarik dan MENyenangkan', 'requirements', 'Tidak cocok']
  titles.forEach((title,i)=>{
    const url='https://example.org/'+i
    app.records['web:'+url]={source:'Web',url,title,at:10-i}
  })
  const url='https://example.org/path/cat?ref=unrelated'
  app.records['web:'+url]={source:'Web',url,title:'Cat with a helmet',quote:'<b>test</b> C++ [ok]',at:1}
  for (const page of ['library.html','index.html']) {
    const {window}=new JSDOM(read(page),{runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=app.chrome
    window.ResizeObserver=class {observe(){} disconnect(){}}
    const doc=window.document
    loadView(window)
    const collection=page==='library.html'
    if (collection) await window.refresh()
    else await window.render()
    const input=doc.querySelector('input[type=search]')
    const results=doc.querySelector(collection ? '#cards' : '#list')
    const search=value=>{
      input.value=value
      input.oninput()
      return [...results.querySelectorAll('mark')].map(mark=>mark.textContent)
    }
    assert.deepEqual(search(' mEn '),['Men','men','MEN','men'])
    assert.equal(results.children.length,3)
    assert.equal(results.querySelector('a').href,'https://example.org/0')
    assert.deepEqual(search('C++'),['C++'])
    assert.deepEqual(search('[ok]'),['[ok]'])
    assert.deepEqual(search('<b>'),['<b>'])
    assert.equal(results.querySelector('b'),null)
    assert.deepEqual(search('path'),['path'])
    assert.equal(results.querySelector('.match-note').textContent,'Tautan · path')
    if (collection) assert.deepEqual(search('kucing helm'),['Cat','helmet'])
    assert.deepEqual(search(''),[])
    assert.equal(results.children.length,5)
    assert.equal(results.querySelector(collection ? '.copy p' : '.excerpt').textContent,titles[0])
  }
})

test('quick access shows ten newest, searches and draws from all active saves',async t=>{
  const app=extension()
  for (let i=0;i<13;i++) {
    const url='https://example.org/'+i
    app.records['web:'+url]={url,source:'Web',title:'Kartu '+i,at:i+1}
  }
  await app.send({action:'trashItems',keys:['web:https://example.org/12']},library)
  const {window}=new JSDOM(read('index.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  loadView(window)
  await window.render()
  const doc=window.document
  const list=doc.getElementById('list')
  assert.equal(doc.getElementById('clear'),null)
  assert.equal(list.children.length,10)
  assert.equal(list.firstElementChild.href,'https://example.org/11')
  window.Math.random=()=>0.999
  doc.getElementById('quickRandom').click()
  assert.equal(list.children.length,1)
  assert.equal(list.firstElementChild.href,'https://example.org/0')
  doc.getElementById('quickRandom').click()
  assert.notEqual(list.firstElementChild.href,'https://example.org/0')
  doc.getElementById('back').click()
  assert.equal(list.children.length,10)
  const search=doc.getElementById('search')
  search.value='Kartu'
  search.oninput()
  assert.equal(list.children.length,12)
  search.value='Kartu 0'
  search.oninput()
  assert.equal(list.firstElementChild.href,'https://example.org/0')
  search.value='Kartu 12'
  search.oninput()
  assert.equal(doc.getElementById('quickRandom').disabled,true)
})

test('Koleksi selection survives filters and Sampah supports restore and permanent removal',async t=>{
  const app=extension()
  for (const id of [1,2]) await app.send({action:'save',url:fb+'posts/'+id,title:'Game '+id})
  await app.send({action:'save',...phonePost('A')},threads)
  const {window}=new JSDOM(read('library.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  app.chrome.runtime.sendMessage=msg=>app.send(msg,library)
  window.chrome=app.chrome
  window.ResizeObserver=class {observe(){} disconnect(){}}
  loadView(window)
  await window.refresh()
  const doc=window.document
  const el=id=>doc.getElementById(id)
  const click=id=>el(id).click()
  const flush=()=>new Promise(resolve=>setImmediate(resolve))
  const prompt=el('prompt')
  prompt.showModal=()=>{prompt.open=true}
  async function answer(value) {
    assert.equal(prompt.open,true)
    prompt.returnValue=value
    prompt.open=false
    prompt.dispatchEvent(new window.Event('close'))
    await flush()
  }
  click('selectMode')
  click('selectAll')
  doc.querySelector('[data-source=Facebook]').click()
  assert.equal(el('selectedCount').textContent,'3 dipilih')
  assert.equal(el('hiddenCount').textContent,'1 di luar filter.')
  assert.ok(el('bulkRemove').disabled)
  doc.querySelector('[data-source=Threads]').click()
  click('selectAll')
  doc.querySelector('[data-source=Facebook]').click()
  assert.equal(el('selectedCount').textContent,'2 dipilih')
  click('bulkRemove')
  await answer('cancel')
  assert.equal(el('cards').children.length,2)
  click('bulkRemove')
  await answer('confirm')
  assert.equal(el('cards').children.length,0)
  assert.equal(app.records['th:A'].source,'Threads')
  click('trashToggle')
  assert.equal(doc.querySelectorAll('.expiry').length,2)
  doc.querySelector('.edit').click()
  await flush()
  assert.equal(el('cards').children.length,1)
  doc.querySelector('.delete').click()
  await answer('confirm')
  assert.equal(el('cards').children.length,0)
  click('trashToggle')
  assert.equal(el('cards').children.length,2)
  el('settingsDialog').showModal=()=>{}
  el('settingsDialog').close=()=>{}
  click('settings')
  click('clear')
  await answer('confirm')
  assert.equal(el('cards').children.length,0)
  click('trashToggle')
  assert.equal(el('cards').children.length,2)
  click('selectMode')
  click('selectAll')
  click('bulkRestore')
  await flush()
  assert.equal(el('cards').children.length,0)
  assert.equal((await app.send({action:'exportCollection'},library)).items.length,2)
})

function extension(clock = Date, setup, database, overrides={}) {
  const records = {}
  const local = {
    get: async key => structuredClone(Array.isArray(key)
      ? Object.fromEntries(key.filter(k=>Object.hasOwn(records,k)).map(k=>[k,records[k]]))
      : key ? { [key]: records[key] } : records),
    set: async values => Object.assign(records, structuredClone(values)),
    remove: async keys => keys.forEach(key => delete records[key]),
    clear: async () => Object.keys(records).forEach(key => delete records[key])
  }
  const event = () => {
    const listeners = []
    return { addListener: fn => listeners.push(fn), fire: (...args) => Promise.all(listeners.map(fn => fn(...args))) }
  }
  const data = {}
  const session = {
    get: async () => data, set: async obj => Object.assign(data, obj), remove: async key => delete data[key]
  }
  let receive
  const scheduled = new Map()
  const chrome = {
    storage: { local, session, onChanged: { addListener() {} } },
    tabs: { query: async () => [{ url: fb }], onUpdated: event(), onRemoved: event(), onActivated: event() },
    windows: {onCreated: event(), getAll: async () => [{id: 1}]},
    alarms: {onAlarm: event(), get: async name=>scheduled.get(name),
      create: async (name,opts)=>scheduled.set(name,{name,...opts}),
      clear: async name=>scheduled.delete(name)},
    runtime: {onStartup: event(),onInstalled:event(),
      getManifest: () => JSON.parse(read('manifest.json')),
      getURL: file => 'chrome-extension://loot/' + file,
      onMessage: { addListener(fn) { receive = fn } }
    }
  }
  setup?.(chrome,event)
  const ctx = vm.createContext({ URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, crypto, chrome,
    setTimeout:(fn,ms)=>setTimeout(fn,ms).unref(), clearTimeout, Date:clock })
  if (database) Object.assign(ctx,{indexedDB:database,structuredClone,atob,btoa})
  ctx.importScripts = file => vm.runInContext(overrides[file] ?? read(file), ctx)
  vm.runInContext(overrides['worker.js'] ?? read('worker.js'), ctx)
  // Legacy platform fixtures represent sites already granted by the user.
  vm.runInContext('const originalSiteCheck=sourceAccess.enabled; sourceAccess.enabled=async()=>true',ctx)
  const send = (message, url = fb, tab) => new Promise(reply => receive(message, { url, frameId: 0, tab }, reply))
  return { chrome, send, records, ctx }
}

const phoneSources = [
  ['Instagram','https://www.instagram.com/studio/saved/all-posts/','https://www.instagram.com/p/Phone','ig:Phone'],
  ['TikTok','https://www.tiktok.com/@studio','https://www.tiktok.com/@video/video/880','tt:880'],
  ['YouTube','https://www.youtube.com/playlist?list=WL','https://www.youtube.com/watch?v=PhoneTest0','yt:PhoneTest0'],
  ['X','https://x.com/i/bookmarks','https://x.com/studio/status/990','x:990']
]

function phoneTabs(source,url) {
  const app=startup()
  const tab={url,id:55,windowId:1,status:'complete',active:true}
  const snapshots=[], reads=[]
  app.chrome.tabs.query=async()=>[tab]
  const get=app.chrome.tabs.get
  app.chrome.tabs.get=async id=>id===55 ? tab : get(id)
  if(source==='TikTok') {
    const create=app.chrome.tabs.create
    app.chrome.tabs.create=async opts=>{
      if (opts.active) tab.active=false
      return create(opts)
    }
    app.chrome.tabs.update=async(id,change)=>{
      const target=await app.chrome.tabs.get(id)
      if (change.active) for (const t of [tab,...app.created]) t.active=t===target
      return Object.assign(target,change,change.url?{status:'loading'}:{})
    }
  }
  app.chrome.scripting={executeScript:async options=>{
    reads.push(options)
    return [{frameId:0,result:await snapshots.shift()}]
  }}
  const prefs='loot:phone:'+source
  const schedule=enabled=>app.send({action:'syncPreference',source,enabled,intervalMinutes:15},popup)
  const tick=async()=>{
    if(app.records[prefs]) app.records[prefs].checkedAt=0
    await app.chrome.alarms.onAlarm.fire({name:'lootPeriodic'+source,periodInMinutes:15})
    await new Promise(resolve=>setImmediate(resolve))
  }
  return {...app,tab,reads,snapshots,schedule,tick,prefs}
}

for(const [source,url,post,prefix] of phoneSources) {
  test('Phone sync '+source+' reads existing saved tabs only and preserves Trash across repeated checks',async()=>{
    const app=phoneTabs(source,url)
    const snapshot=(...ids)=>({href:url,items:ids.map(id=>({url:post+id,title:'Kartu '+id}))})
    await app.tick()
    assert.equal(app.reads.length,0)
    assert.ok((await app.send({action:'syncPreference',source,enabled:true,intervalMinutes:1},popup)).error)
    assert.ok((await app.send({action:'syncNow',source},fb)).error)
    app.snapshots.push(snapshot(1))
    assert.ok(!(await app.schedule(true)).error)
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(app.records[app.prefs].baseline,true)
    assert.equal(app.records[prefix+1],undefined)
    assert.equal((await app.chrome.alarms.get('lootPeriodic'+source)).periodInMinutes,15)
    app.snapshots.push(source==='YouTube'?snapshot(1,2,2):snapshot(2,2,1))
    await app.tick()
    assert.equal(app.records[app.prefs].added,1)
    assert.equal(app.records[prefix+2].title,'Kartu 2')
    await app.send({action:'removeItem',key:prefix+2},library)
    app.snapshots.push(snapshot(3,2,1))
    await app.tick()
    assert.ok(app.records[prefix+2].removed)
    assert.ok(app.records[prefix+3])
    app.tab.incognito=true
    await app.tick()
    assert.equal(app.reads.length,3)
    assert.equal(app.created.length,0)
    assert.equal(app.closed.length,0)
    await app.schedule(false)
    assert.equal(await app.chrome.alarms.get('lootPeriodic'+source),undefined)
  })
}

test('Phone sync scans only real rows, never suggestions, quotes or a TikTok profile grid',async t=>{
  for(const [source,url,post] of phoneSources) {
    const anchor='<a href="'+post+'1">'
    const decoy='<a href="'+post+'2"><img alt="Other"><time></time></a>'
    const body={
      Instagram:'<main>'+anchor+'<img alt="Caption"></a><aside>'+decoy+'</aside></main>',
      TikTok:'<button data-e2e="edit-profile-entrance">Edit profil</button><button role="tab" aria-selected="true">Favorit</button><div data-e2e="user-post-item-list">'+anchor+'<img alt="Caption"></a></div>',
      YouTube:'<ytd-playlist-video-list-renderer><ytd-playlist-video-renderer><h3>'+anchor+'Caption</a></h3></ytd-playlist-video-renderer></ytd-playlist-video-list-renderer>'+decoy,
      X:'<main><article><blockquote>'+decoy+'</blockquote>'+anchor+'<time></time></a><div data-testid="tweetText">Caption</div></article></main>'
    }[source]
    const {window}=new JSDOM(body,{url,runScripts:'outside-only'})
    t.after(()=>window.close())
    let clock=0
    window.Date.now=()=>clock
    window.setTimeout=fn=>{clock+=1000;fn()}
    window.eval(read('src/background/phone-reader.js'))
    const result=await window.readPhoneList(source,url,false)
    assert.equal(result.items.length,1,source)
    assert.equal(result.items[0].title,'Caption')
    assert.equal(result.items[0].url,post+'1')
    if(source==='TikTok'){
      const control=window.document.querySelector('[role=tab]')
      control.setAttribute('aria-selected','false')
      let clicked=false
      control.onclick=()=>{clicked=true}
      assert.equal((await window.readPhoneList(source,url,false)).unreadable,true)
      assert.equal(clicked,false)
      control.setAttribute('aria-selected','true')
      window.document.querySelector('[data-e2e="edit-profile-entrance"]').remove()
      assert.equal((await window.readPhoneList(source,url,false)).unreadable,true)
    }
  }
})

test('Phone sync manual checks isolate temporary tabs, protect takeover and ignore cancelled replies',async()=>{
  const [source,url,post,prefix]=phoneSources[3]
  const app=phoneTabs(source,url)
  const check=()=>app.send({action:'syncNow',source},popup)
  app.snapshots.push({href:url,items:[{url:post+'1'}]})
  await check()
  await check()
  assert.equal(app.created.length,1)
  assert.equal(app.created[0].url,url)
  assert.equal(app.created[0].active,false)
  await app.loaded(app.created[0])
  assert.deepEqual(app.closed,[100])
  let finish
  app.snapshots.push(new Promise(resolve=>{finish=resolve}))
  await check()
  await app.loaded(app.created[1])
  await app.chrome.tabs.onActivated.fire({tabId:101})
  await app.send({action:'clear'},library)
  finish({href:url,items:[{url:post+'2'},{url:post+'1'}]})
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(app.closed,[100])
  assert.equal(app.records[prefix+2],undefined)
  assert.equal(await app.chrome.alarms.get('lootPhoneTimeoutX'),undefined)
})

test('Phone sync popup prioritizes current site and exposes independent schedules with no automatic tabs',async t=>{
  const [source,url]=phoneSources[2]
  const app=phoneTabs(source,url)
  const win=await threadsPopup(t,app)
  const el=id=>win.document.getElementById(id)
  assert.equal(el('syncPanel').firstElementChild,el('youtubeSync'))
  for(const [site] of phoneSources) {
    const id=site.toLowerCase()
    assert.equal(el(id+'Check').textContent,'Cek '+site)
    assert.equal(el(id+'Startup').value,'off')
  }
  app.tab.url='https://www.youtube.com/playlist?list=PLother'
  el('youtubeStartup').value='30'
  await el('youtubeStartup').onchange()
  assert.equal((await app.chrome.alarms.get('lootPeriodicYouTube')).periodInMinutes,30)
  assert.equal(app.created.length,0)
  assert.match(el('youtubeSync').textContent,/Tab daftar belum terbuka/)
  assert.match(el('youtubeSync').querySelector('[role=status]').title,/Buka Tonton Nanti/)
  await el('xCheck').onclick()
  assert.equal(app.created[0].url,'https://x.com/i/bookmarks')
  assert.equal(el('youtubeStartup').value,'30')
})

test('Phone sync starts only opted-in sources and skips missing lists, incognito and redirected tabs',async()=>{
  const app=startup()
  const key='loot:phone:Instagram'
  app.records[key]={enabled:true,intervalMinutes:0}
  app.chrome.tabs.query=async()=>[{id:2,url:'https://www.instagram.com/home/'},
    {id:3,url:'https://www.instagram.com/studio/saved/all-posts/',incognito:true}]
  await app.launch()
  assert.equal(app.created.length,0)
  assert.ok(app.records[key].error)
  assert.equal(app.records['loot:phone:X'],undefined)
  assert.equal(await app.chrome.alarms.get('lootPeriodicInstagram'),undefined)
  await app.send({action:'syncNow',source:'YouTube'},popup)
  app.created[0].url='https://www.youtube.com/playlist?list=PLother'
  await app.loaded(app.created[0])
  assert.deepEqual(app.closed,[])
  assert.ok(app.records['loot:phone:YouTube'].error)
})

test('Phone sync retries an open list restored just after startup without creating or reloading tabs',async()=>{
  const [source,url,post,prefix]=phoneSources[3]
  const app=phoneTabs(source,url)
  app.records[app.prefs]={target:url,recent:[prefix+1],enabled:true,intervalMinutes:0}
  app.tab.pendingUrl=url
  await app.launch()
  assert.ok(app.records[app.prefs].error)
  delete app.tab.pendingUrl
  app.snapshots.push({href:url,items:[{url:post+2},{url:post+1}]})
  await app.loaded(app.tab)
  assert.ok(app.records[prefix+2])
  assert.equal(app.created.length,0)
  assert.equal(app.closed.length,0)
})

test('Phone sync ignores off-site links and never advances a marker on an unreadable list',async()=>{
  const [source,url,post,prefix]=phoneSources[0]
  const app=phoneTabs(source,url)
  app.records[app.prefs]={target:url,recent:[prefix+1],enabled:true,intervalMinutes:15}
  app.snapshots.push({href:url,items:[{url:'https://evil.test/p/Phone2/'}]})
  await app.tick()
  assert.ok(app.records[app.prefs].error)
  assert.deepEqual(app.records[app.prefs].recent,[prefix+1])
  app.snapshots.push({href:url,items:[{url:post+2},{url:post+1}]})
  await app.tick()
  assert.ok(app.records[prefix+2])
  assert.equal(app.records[prefix+1],undefined)
})

test('Phone sync reads a confirmed empty list then its first phone save, preserving desktop notes',async()=>{
  const [source,url,post,prefix]=phoneSources[3]
  const app=phoneTabs(source,url)
  app.snapshots.push({href:url,empty:true,items:[]})
  await app.schedule(true)
  await new Promise(resolve=>setImmediate(resolve))
  app.records[prefix+1]={key:prefix+1,url:post+1,at:Date.now(),source,title:'Desktop',note:'Personal'}
  app.snapshots.push({href:url,items:[{url:post+1,title:'Short'},{url:post+2,title:'HP'}]})
  await app.tick()
  assert.equal(app.records[prefix+1].note,'Personal')
  assert.equal(app.records[prefix+1].title,'Desktop')
  assert.equal(app.records[prefix+2].title,'HP')
  assert.equal(app.records[app.prefs].added,1)
})

test('Phone sync stores only local Instagram thumbnails from trusted media links',async()=>{
  const [source,url,post,prefix]=phoneSources[0]
  const app=phoneTabs(source,url)
  const requests=previewLab(app)
  app.records[app.prefs]={enabled:true,intervalMinutes:15,recent:[prefix+1],target:url}
  const cover='https://media.cdninstagram.com/photos/clip.jpg'
  app.snapshots.push({href:url,items:[{url:post+3,previewUrl:'https://other.example/untrusted.jpg'},
    {url:post+2,previewUrl:cover},{url:post+1}]})
  await app.tick()
  await finishPreviews(app)
  assert.deepEqual(requests.map(req=>req.url),[cover])
  assert.equal(app.records[prefix+2].image,'data:image/webp;base64,QUJD')
  assert.equal(app.records[prefix+3].image,undefined)
  assert.ok(!JSON.stringify(app.records).includes('cdninstagram.com'))
})

test('Manual Sync opens a compact list of six checks and keeps schedules in a second view',async t=>{
  const app=startup()
  const win=await threadsPopup(t,app)
  const el=id=>win.document.getElementById(id)
  el('syncToggle').click()
  const panel=el('syncPanel')
  assert.equal(panel.querySelectorAll('.sync .platform button:not([hidden])').length,6)
  assert.equal(panel.querySelectorAll('.sync select').length,0)
  assert.equal(el('syncSchedules').hidden,true)
  for (const row of panel.querySelectorAll('.sync')) {
    assert.equal(row.querySelector('[role=status]').textContent,'')
    assert.equal(row.querySelector('.platform button').textContent,'Cek '+row.getAttribute('aria-label'))
  }
  el('openSchedules').click()
  assert.equal(el('syncSchedules').hidden,false)
  assert.equal(panel.querySelectorAll('#syncSchedules select').length,6)
  assert.ok([...panel.querySelectorAll('.sync')].every(row=>row.hidden))
  el('backToChecks').click()
  assert.equal(win.document.activeElement,el('openSchedules'))
  assert.ok([...panel.querySelectorAll('.sync')].every(row=>!row.hidden))
  el('openSchedules').click()
  el('syncToggle').click()
  el('syncToggle').click()
  assert.equal(el('syncSchedules').hidden,true)
})

for (const [source,url,post] of phoneSources.slice(0,1)) {
  test('Manual Sync '+source+' discovers the account and reaches Saved in one temporary tab',async()=>{
    const app=phoneTabs(source,url)
    app.chrome.tabs.query=async()=>[]
    const check=()=>app.send({action:'syncNow',source},popup)
    const changes=[]
    app.chrome.tabs.update=async(id,change)=>{
      changes.push({id,...change})
      return Object.assign(app.created[0],change,{status:'loading'})
    }
    app.snapshots.push({path:'/studio/'})
    await check()
    const tab=app.created[0]
    assert.equal(tab?.url,new URL(url).origin+'/')
    assert.equal(tab.active,false)
    await app.loaded(tab)
    assert.deepEqual(changes,[{id:tab.id,url}])
    app.snapshots.push({href:url,items:[{url:post+1}]})
    await app.loaded(tab)
    assert.equal(app.records[app.prefs].baseline,true)
    assert.deepEqual(app.closed,[tab.id])
    await check()
    assert.equal(app.created[1].url,url)
    assert.equal(app.created.length,2)
    app.snapshots.push({href:url,items:[{url:post+2},{url:post+1}]})
    await app.loaded(app.created[1])
    assert.equal(app.records[app.prefs].added,1)
    assert.equal(app.reads.at(-1).args[2],true)
  })
}

test('Manual Sync TikTok opens the account directly, matches a desktop anchor and remembers the verified profile',async()=>{
  const [source,url,post,prefix]=phoneSources[1]
  const app=phoneTabs(source,'https://www.tiktok.com/@other/video/987')
  app.chrome.tabs.query=async()=>[app.tab,{id:56,url:'https://www.tiktok.com/@other'},{id:57,url,incognito:true}]
  app.snapshots.push(undefined,{path:'/@studio'})
  app.records[prefix+1]={key:prefix+1,source,url:post+1,title:'Desktop',at:Date.now()}
  const check=()=>app.send({action:'syncNow',source},popup)
  await check()
  assert.deepEqual(app.reads.map(r=>r.target.tabId),[55,56])
  assert.equal(app.created[0]?.url,url)
  assert.equal(app.created[0].active,true)
  app.snapshots.push({href:url,items:[{url:post+2,title:'HP'},{url:post+1}],returnFocus:true})
  await app.loaded(app.created[0])
  assert.equal(app.records[prefix+2]?.title,'HP')
  assert.equal(app.records[app.prefs].target,url)
  app.tab.url='chrome://extensions/'
  app.chrome.tabs.query=async()=>[app.tab]
  await check()
  assert.equal(app.created[1].url,url)
  app.snapshots.push({href:url,items:[{url:post+2},{url:post+1}],returnFocus:true})
  await app.loaded(app.created[1])
  assert.equal(app.records[app.prefs].added,0)
  assert.deepEqual(app.closed,[100,101])
})

test('Manual Sync TikTok from chrome://extensions opens Explore active and keeps that tab active through Favorites',async t=>{
  const [source,url,post]=phoneSources[1]
  const app=phoneTabs(source,'chrome://extensions/')
  app.records[app.prefs]={needsProfile:true,error:'Favorit belum terbaca.'}
  const win=await threadsPopup(t,app)
  const el=id=>win.document.getElementById(id)
  el('syncToggle').click()
  const check=()=>el('tiktokCheck').onclick()
  assert.equal(el('tiktokSync').querySelector('input'),null)
  app.snapshots.push({path:'/@studio'})
  await check()
  assert.equal(app.created.length,1)
  assert.equal(app.created[0].url,'https://www.tiktok.com/explore')
  assert.equal(app.created[0].active,true)
  await app.chrome.tabs.onActivated.fire({tabId:100,windowId:1})
  await app.loaded(app.created[0])
  assert.equal(app.created[0].url,url)
  assert.equal(app.created[0].active,true)
  assert.equal(app.records[app.prefs]?.target,undefined)
  app.snapshots.push({href:url,items:[{url:post+1}],returnFocus:true})
  await app.loaded(app.created[0])
  assert.equal(app.reads.at(-1).args[3],'manualProfile')
  assert.equal(app.tab.active,true)
  assert.deepEqual(app.closed,[100])
  assert.equal(app.records[app.prefs].target,url)
  assert.equal(app.records[app.prefs].baseline,true)
})

test('Manual Sync TikTok from the active own profile can switch it in place, never closes it and ignores an old account',async t=>{
  const [source,url,post]=phoneSources[1]
  const app=phoneTabs(source,url)
  app.records[app.prefs]={target:'https://www.tiktok.com/@old',recent:['tt:8801']}
  app.snapshots.push({path:'/@studio'},{href:url,items:[{url:post+2},{url:post+1}]})
  const win=await threadsPopup(t,app)
  await win.document.getElementById('tiktokCheck').onclick()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(app.created.length,0)
  assert.equal(app.reads.at(-1).target.tabId,55)
  assert.equal(app.reads.at(-1).args[3],'activeProfile')
  assert.equal(app.records[app.prefs].target,url)
  assert.equal(app.records[app.prefs].baseline,true)
  assert.equal(app.records['tt:8802'],undefined)
  assert.deepEqual(app.closed,[])
})

test('Manual Sync TikTok checks a fresh list when the active Favorites tab predates a mobile save',async t=>{
  const [source,url,post]=phoneSources[1]
  const {window}=new JSDOM('<button>Edit profil</button><button role="tab" aria-selected="true">Favorit</button>'+
    '<div data-e2e="user-post-item-list"><a href="'+post+'1">Old</a></div>',{url,runScripts:'outside-only',pretendToBeVisual:true})
  t.after(()=>window.close())
  window.eval(read('src/background/phone-reader.js'))
  const profile=await window.readPhoneList(source,url,false,'discover')
  const app=phoneTabs(source,url)
  app.records[app.prefs]={target:url,recent:['tt:8801']}
  app.snapshots.push(profile,{href:url,items:[{url:post+2},{url:post+1}],returnFocus:true})
  await app.send({action:'syncNow',source,tabId:55},popup)
  assert.equal(app.created[0]?.url,url)
  await app.loaded(app.created[0])
  assert.ok(app.records['tt:8802'])
  assert.deepEqual(app.closed,[100])
  assert.equal(app.tab.url,url)
})

test('Manual Sync TikTok uses visible new Favorites instead of opening a second profile',async t=>{
  const [source,url,post]=phoneSources[1]
  const {window}=new JSDOM('<button>Edit profil</button><button role="tab" aria-selected="true">Favorit</button>'+
    '<div data-e2e="user-favorite-item-list"><a href="'+post+'2">New</a><a href="'+post+'1">Old</a></div>',
    {url,runScripts:'outside-only',pretendToBeVisual:true})
  t.after(()=>window.close())
  window.eval(read('src/background/phone-reader.js'))
  const app=phoneTabs(source,url)
  app.records[app.prefs]={target:url,recent:['tt:8801']}
  app.snapshots.push(await window.readPhoneList(source,url,false,'discover'),{href:url,items:[{url:post+2},{url:post+1}]})
  await app.send({action:'syncNow',source,tabId:55},popup)
  await new Promise(done=>setImmediate(done))
  assert.equal(app.created.length,0)
  assert.ok(app.records['tt:8802'])
  assert.deepEqual(app.closed,[])
})

test('Manual Sync TikTok keeps a tab the user interacted with, switched away from, or pinned',async()=>{
  const [source,url,post]=phoneSources[1]
  for (const variant of ['normal','interaction','moved','pinned','originClosed']) {
    const app=phoneTabs(source,'https://www.tiktok.com/')
    app.records[app.prefs]={target:url,recent:['tt:8801']}
    let complete
    app.snapshots.push({path:'/@studio'},new Promise(resolve=>{complete=resolve}))
    await app.send({action:'syncNow',source,tabId:55},popup)
    const tab=app.created[0]
    assert.equal(tab.active,true)
    await app.chrome.tabs.onActivated.fire({tabId:tab.id,windowId:1})
    await app.loaded(tab)
    if (variant==='moved') {
      await app.chrome.tabs.onActivated.fire({tabId:77,windowId:1})
      await app.chrome.tabs.onActivated.fire({tabId:tab.id,windowId:1})
    }
    if (variant==='pinned') tab.pinned=true
    if (variant==='originClosed') {
      const get=app.chrome.tabs.get
      app.chrome.tabs.get=async id=>{ if (id===55) throw Error('No such tab'); return get(id) }
      await app.chrome.tabs.onRemoved.fire(55)
    }
    complete({href:url,items:[{url:post+2},{url:post+1}],returnFocus:variant!=='interaction'})
    await new Promise(done=>setImmediate(done))
    assert.deepEqual(app.closed,variant==='normal'?[100]:[],variant)
    assert.equal(app.tab.active,variant==='normal',variant)
    assert.ok(app.records['tt:8802'])
  }
})

test('Manual Sync TikTok discovers a late profile in a visible tab and stops on interaction',async t=>{
  for (const interrupted of [false,true]) {
    const url='https://www.tiktok.com/explore'
    const {window}=new JSDOM('<nav></nav>',{url,runScripts:'outside-only',pretendToBeVisual:true})
    t.after(()=>window.close())
    window.eval(read('src/background/phone-reader.js'))
    let now=0
    window.Date.now=()=>now
    window.setTimeout=fn=>{
      now+=500
      if (interrupted) window.document.dispatchEvent(new window.Event('pointerdown'))
      if (now===1500) window.document.querySelector('nav').innerHTML='<a href="/@studio">Profil</a>'
      fn()
    }
    const result=await window.readPhoneList('TikTok',url,true,'discover')
    if (interrupted) assert.ok(result?.takenOver)
    else assert.equal(result?.path,'/@studio')
  }
})

test('Manual Sync TikTok stops discovery after a user tab switch',async()=>{
  const [source]=phoneSources[1]
  const app=phoneTabs(source,'chrome://extensions/')
  let resolve
  app.snapshots.push(new Promise(done=>{resolve=done}))
  await app.send({action:'syncNow',source,tabId:55},popup)
  const tab=app.created[0]
  await app.loaded(tab)
  await app.chrome.tabs.onActivated.fire({tabId:55,windowId:1})
  resolve({path:'/@studio'})
  await new Promise(done=>setImmediate(done))
  assert.equal(tab.url,'https://www.tiktok.com/explore')
  assert.deepEqual(app.closed,[])
  assert.ok(app.records[app.prefs].error)
})

test('Manual Sync TikTok recognizes the Video / Postingan ulang / Favorit / Disukai strip and waits for hydration',async t=>{
  const [source,url,post]=phoneSources[1]
  for(const variant of ['foreground','background','stale','takeover','other','scheduled']) {
    const foreground=variant==='foreground'
    const {window}=new JSDOM('<main>'+(variant==='other'?'<button>Ikuti</button>':'<div><span>Edit profil</span></div>')+
      '<div><p class="active">Video</p><p>Postingan ulang</p><p id="fav"><svg></svg>Favorit</p><p>Disukai</p></div>'+
      '<section id="results"></section><aside><a href="'+post+'4">Recommendation</a></aside></main>',
      {url,runScripts:'outside-only',pretendToBeVisual:foreground})
    t.after(()=>window.close())
    let clock=0,clicks=0
    const doc=window.document
    window.Date.now=()=>clock
    window.setTimeout=fn=>{clock+=500;fn()}
    window.eval(read('src/background/phone-reader.js'))
    doc.querySelector('#fav').onclick=()=>{
      clicks++
      if(variant==='takeover') doc.dispatchEvent(new window.Event('visibilitychange'))
      if(clicks===1) return
      if(variant!=='stale') {
        doc.querySelector('.active').className=''
        doc.querySelector('#fav').className='active'
      }
      doc.querySelector('#results').innerHTML='<div data-e2e="user-post-item-list"><a href="'+post+'2">HP</a></div>'
    }
    assert.equal((await window.readPhoneList(source,url,false,'discover'))?.path,variant==='other'?undefined:'/@studio')
    const result=await window.readPhoneList(source,url,!foreground && variant!=='scheduled',foreground?'activeProfile':'list')
    if(['foreground','background'].includes(variant)) {
      assert.deepEqual(Array.from(result.items||[],row=>row.url),[post+'2'],variant)
      assert.equal(clicks,2)
    } else {
      assert.ok(!result.items,variant)
      if(['other','scheduled'].includes(variant)) assert.equal(clicks,0)
      if(variant==='takeover') assert.equal(clicks,1)
    }
  }
})

test('Manual Sync TikTok waits for uploads to disappear even when Favorit looks active and the list has a new wrapper',async t=>{
  const [source,url,post]=phoneSources[1]
  const {window}=new JSDOM('<button>Edit profil</button><div role="tablist"><button>Video</button>'+
    '<button role="tab" aria-selected="false">Favorit</button></div>'+
    '<div data-e2e="user-post-item-list"><a href="/@studio/video/123">Upload</a></div>',{url,runScripts:'outside-only'})
  t.after(()=>window.close())
  let clock=0
  window.Date.now=()=>clock
  window.setTimeout=fn=>{
    clock+=500
    if(clock===2000) window.document.querySelector('[data-e2e]').outerHTML=
      '<div data-e2e="user-collection-item-list"><a href="'+post+'2"><img alt="HP"></a></div>'
    fn()
  }
  window.eval(read('src/background/phone-reader.js'))
  const control=window.document.querySelector('[role=tab]')
  control.onclick=()=>control.setAttribute('aria-selected','true')
  const result=await window.readPhoneList(source,url,true)
  assert.deepEqual(Array.from(result.items||[],row=>row.url),[post+'2'])
})

test('Manual Sync TikTok selects Favorit from an upload-free profile and rejects a late upload on Video',async t=>{
  const [source,url,post]=phoneSources[1]
  for (const stale of [true,false]) {
    const {window}=new JSDOM('<button>Edit profil</button><section><div>Video</div><div>Postingan ulang</div>'+
      '<div id="fav">Favorit</div><div>Disukai</div></section><main></main>',{url,runScripts:'outside-only'})
    t.after(()=>window.close())
    let clock=0
    window.Date.now=()=>clock
    window.setTimeout=fn=>{clock+=500;fn()}
    window.eval(read('src/background/phone-reader.js'))
    window.document.querySelector('#fav').onclick=()=>{
      window.document.querySelector('main').innerHTML='<div data-e2e="user-post-item-list">'+
        '<a href="'+(stale?'/@studio/video/777':post+'2')+'">Video</a></div>'
    }
    const result=await window.readPhoneList(source,url,true)
    if (stale) assert.ok(result.unreadable)
    else assert.equal(result.items?.[0]?.url,post+'2')
  }
})

test('Manual Sync TikTok only uses linkless Profile navigation in its own discovery tab',async t=>{
  const {window}=new JSDOM('<nav><button>Profil</button></nav>',{url:'https://www.tiktok.com/explore',runScripts:'outside-only'})
  t.after(()=>window.close())
  let clock=0,clicks=0
  window.Date.now=()=>clock
  window.setTimeout=fn=>{clock+=500;fn()}
  window.eval(read('src/background/phone-reader.js'))
  window.document.querySelector('button').onclick=()=>{
    clicks++
    window.history.pushState(null,'','/@studio')
    window.document.body.innerHTML='<button>Edit profil</button>'
  }
  const find=temporary=>window.readPhoneList('TikTok',window.location.href,temporary,'discover')
  assert.equal(await find(false),undefined)
  assert.equal(clicks,0)
  assert.equal((await find(true))?.path,'/@studio')
  assert.equal(clicks,1)
})

test('Manual Sync TikTok follows a sidebar profile navigation inside the discovery tab once',async()=>{
  const [source,url,post]=phoneSources[1]
  const app=phoneTabs(source,'chrome://extensions/')
  let resolve
  app.snapshots.push(new Promise(done=>{resolve=done}),{href:url,items:[{url:post+1}],returnFocus:true})
  await app.send({action:'syncNow',source},popup)
  const tab=app.created[0]
  await app.loaded(tab)
  tab.url=url
  await app.chrome.tabs.onUpdated.fire(tab.id,{url},tab)
  resolve({path:'/@studio'})
  await new Promise(done=>setImmediate(done))
  assert.equal(app.created.length,1)
  assert.equal(app.reads.length,2)
  assert.equal(app.records[app.prefs].target,url)
  assert.equal(app.records[app.prefs].baseline,true)
  assert.deepEqual(app.closed,[100])
})

test('Manual Sync TikTok finds profile controls and switches the verified account to Favorites without reading uploads',async t=>{
  const [source,url,post]=phoneSources[1]
  for (const variant of ['navigation','own','other','stale','taken']) {
    const html='<main><article><a href="/@other">Profil</a></article>'+
      (variant==='navigation'?'<nav><a href="/@studio"><img alt="Profil"></a></nav>':
        variant==='other'?'':'<button>Ubah profil</button>')+
      '<div role="tablist"><button>Video</button><button id="fav">Favorit</button></div>'+
      '<div data-e2e="user-post-item-list"><a href="'+post+'1">Upload</a></div></main>'
    const {window}=new JSDOM(html,{url,runScripts:'outside-only'})
    t.after(()=>window.close())
    let clock=0,clicks=0
    window.Date.now=()=>clock
    window.setTimeout=fn=>{clock+=1000;fn()}
    window.eval(read('src/background/phone-reader.js'))
    assert.equal((await window.readPhoneList(source,url,false,'discover'))?.path,variant==='other'?undefined:'/@studio')
    window.document.querySelector('#fav').onclick=()=>{
      clicks++
      if(variant!=='stale') window.document.querySelector('a[href*="/video/"]').href=post+'2'
    }
    const result=await window.readPhoneList(source,url,variant!=='taken')
    assert.equal(clicks,['other','taken'].includes(variant)?0:variant==='stale'?3:1,variant)
    if(['other','taken','stale'].includes(variant)) assert.ok(result.unreadable,variant)
    else assert.deepEqual(Array.from(result.items,row=>row.url),[post+'2'])
  }
})

test('Manual Sync never navigates a discovery tab taken over by its owner or trusts a foreign path',async()=>{
  for (const takeover of [true,false]) {
    const app=phoneTabs('Instagram','https://www.instagram.com/other/')
    app.chrome.tabs.query=async()=>[]
    let resolve
    app.snapshots.push(new Promise(done=>{resolve=done}))
    let updates=0
    app.chrome.tabs.update=async()=>{updates++}
    await app.send({action:'syncNow',source:'Instagram'},popup)
    assert.ok(app.created[0])
    await app.loaded(app.created[0])
    if (takeover) await app.chrome.tabs.onActivated.fire({tabId:100})
    resolve({path:takeover?'/studio/':'//other.example/studio'})
    await new Promise(done=>setImmediate(done))
    assert.equal(updates,0)
    assert.deepEqual(app.closed,takeover?[]:[100])
    assert.ok(app.records[app.prefs].error)
    assert.equal(app.records[app.prefs].target,undefined)
  }
})

test('Manual Sync discovers the signed-in navigation after hydration, never feed creators',async t=>{
  for (const [source,url] of phoneSources.slice(0,2)) {
    const {window}=new JSDOM('<article><a href="/@other">Profil</a><a href="/other/">Profil</a></article>',
      {url:new URL(url).origin,runScripts:'outside-only'})
    t.after(()=>window.close())
    window.eval(read('src/background/phone-reader.js'))
    const find=wait=>window.readPhoneList(source,window.location.href,wait,'discover')
    assert.equal(await find(false),undefined)
    window.setTimeout=fn=>{
      window.document.body.insertAdjacentHTML('beforeend',source==='TikTok'
        ? '<nav data-e2e="nav-profile"><a href="/@studio"></a></nav>'
        : '<nav><a href="/studio/"><svg aria-label="Profile"></svg></a></nav>')
      fn()
    }
    assert.equal((await find(true))?.path,source==='TikTok'?'/@studio':'/studio/')
  }
})

test('Manual Sync TikTok handles an empty uploads tab and a same-profile URL change, never another account',async t=>{
  const [source,url,post]=phoneSources[1]
  for(const path of ['/@studio?tab=favorites','/@other?tab=favorites']) {
    const {window}=new JSDOM('<button>Edit profile</button><div class="DivTabContainer">'+
      '<p>Videos</p><p id="fav">Favorites</p></div><div data-e2e="user-post-item-list">No videos</div>',
      {url,runScripts:'outside-only'})
    t.after(()=>window.close())
    let clock=0
    window.Date.now=()=>clock
    window.setTimeout=fn=>{clock+=1000;fn()}
    window.eval(read('src/background/phone-reader.js'))
    window.document.querySelector('#fav').onclick=()=>{
      window.history.pushState(null,'',path)
      window.document.querySelector('[data-e2e="user-post-item-list"]').innerHTML='<a href="'+post+'2">HP</a>'
    }
    const result=await window.readPhoneList(source,url,true)
    if(path.startsWith('/@other')) assert.ok(result.changed)
    else {
      assert.equal(result.href,window.location.href)
      assert.equal(result.items?.[0]?.url,post+'2')
    }
  }
})

test('Manual Sync TikTok refuses to open a foreground tab after the origin has changed',async()=>{
  const [source]=phoneSources[1]
  const app=phoneTabs(source,'https://www.tiktok.com/')
  app.chrome.scripting.executeScript=async()=>{
    app.tab.active=false
    return [{result:{path:'/@studio'}}]
  }
  await app.send({action:'syncNow',source,tabId:55},popup)
  assert.equal(app.created.length,0)
})

test('Manual Sync TikTok reads the new panel after a late switch without scanning old Video rows or recommendations',async t=>{
  const [source,url,post]=phoneSources[1]
  for (const variant of ['panel','unmarked','oldGrid','noChange','interrupted']) {
    const {window}=new JSDOM('<main><button>Edit profil</button><section role="tablist">'+
      '<button>Video</button><button>Postingan ulang</button><button id="fav" role="tab">Favorit</button>'+
      '<button>Disukai</button></section><div data-e2e="user-post-item-list"><a href="/@studio/video/9999">Upload</a></div>'+
      '<section id="cards"></section><aside><a href="'+post+'9"><img alt="Suggested"></a></aside>'+
      '<div data-e2e="recommend-list-item-container"><a href="'+post+'8"><img alt="Ad"></a></div></main>',
      {url,runScripts:'outside-only'})
    t.after(()=>window.close())
    const doc=window.document
    const fav=doc.querySelector('#fav')
    const cards=doc.querySelector('#cards')
    let now=0, clicks=0
    window.Date.now=()=>now
    window.setTimeout=fn=>{now+=500;fn()}
    window.eval(read('src/background/phone-reader.js'))
    fav.onclick=()=>{
      clicks++
      if (variant==='interrupted') doc.dispatchEvent(new window.Event('pointerdown'))
      if (now<5500 || variant==='noChange') return
      if (variant!=='unmarked') fav.setAttribute('aria-selected','true')
      if (variant==='panel') cards.setAttribute('role','tabpanel')
      if (variant!=='oldGrid') doc.querySelector('[data-e2e="user-post-item-list"]').remove()
      else doc.querySelector('[data-e2e="user-post-item-list"]').hidden=true
      cards.innerHTML='<div><div data-e2e="user-post-item"><a href="'+post+'2"><img alt="HP"></a></div>'+
        '<div data-e2e="user-post-item"><a href="'+post+'1"><img alt="Desktop"></a></div></div>'
      window.scrollY=205
    }
    const result=await window.readPhoneList(source,url,true,'manualProfile')
    if (['noChange','interrupted'].includes(variant)) {
      assert.ok(result.unreadable,variant)
      if (variant==='interrupted') assert.equal(clicks,1)
    } else assert.deepEqual(Array.from(result.items||[],item=>item.title),['HP','Desktop'],variant)
  }
})

test('Manual Sync TikTok reads one video grid inside Favorites even without a named list',async t=>{
  const [source,url,post]=phoneSources[1]
  const {window}=new JSDOM('<main><button>Edit profil</button><div role="tablist"><button>Video</button>'+
    '<button id="fav" role="tab" aria-selected="true">Favorit</button><button>Disukai</button></div>'+
    '<section><div role="tablist"><button id="videos" role="tab" aria-selected="false">Video</button>'+
    '<button role="tab" aria-selected="true">Koleksi</button></div><div id="rows"></div></section>'+
    '<aside><a href="'+post+'9"><img alt="Suggested"></a></aside></main>',{url,runScripts:'outside-only'})
  t.after(()=>window.close())
  let now=0,clicks=0
  window.Date.now=()=>now
  window.setTimeout=fn=>{now+=500;fn()}
  window.eval(read('src/background/phone-reader.js'))
  const button=window.document.querySelector('#videos')
  button.onclick=()=>{
    clicks++
    button.setAttribute('aria-selected','true')
    button.nextElementSibling.setAttribute('aria-selected','false')
    window.document.querySelector('#rows').innerHTML='<div><a href="'+post+'1"><img alt="HP"></a></div>'
  }
  assert.ok((await window.readPhoneList(source,url,false)).unreadable)
  assert.equal(clicks,0)
  const result=await window.readPhoneList(source,url,true)
  assert.deepEqual(Array.from(result.items||[],item=>item.title),['HP'])
  assert.equal(clicks,1)
})

test('Manual Sync TikTok ignores a pre-mounted blank Favorites shell and waits for a slow replacement',async t=>{
  const [source,url,post]=phoneSources[1]
  const {window}=new JSDOM('<button>Edit profil</button><div role="tablist"><button>Video</button>'+
    '<button role="tab" id="fav">Favorit</button></div><div data-e2e="user-favorite-item-list"></div>'+
    '<div id="grid" data-e2e="user-post-item-list"><a href="/@studio/video/9999">Upload</a></div>',
    {url,runScripts:'outside-only'})
  t.after(()=>window.close())
  let now=0,clicks=0
  const doc=window.document
  window.eval(read('src/background/phone-reader.js'))
  window.Date.now=()=>now
  window.setTimeout=fn=>{
    now+=500
    if (now===12500 && clicks) doc.querySelector('#grid').innerHTML='<a href="'+post+'2"><img alt="New"></a>'
    fn()
  }
  doc.querySelector('#fav').onclick=()=>{
    clicks++
    doc.querySelector('#fav').setAttribute('aria-selected','true')
  }
  const result=await window.readPhoneList(source,url,true,'manualProfile')
  assert.equal(clicks,1)
  assert.deepEqual(Array.from(result.items||[],item=>item.url),[post+'2'])
})

test('Manual Sync TikTok reads displayed Favorites without anchor tags and never resolves suggested tiles',async t=>{
  const [source,url]=phoneSources[1]
  const {window}=new JSDOM('<main><button>Edit profil</button><button role="tab" aria-selected="true">Favorit</button>'+
    '<div data-e2e="user-favorite-item-list">'+
    '<div data-e2e="user-post-item" data-video-id="7100000000000000011"><img alt="New"></div>'+
    '<div data-e2e="user-post-item"><img alt="Other"></div>'+
    '<div data-e2e="user-post-item"><a href="/@sample/video/7100000000000000009"><img alt="Old"></a></div>'+
    '<aside><div data-e2e="user-post-item"><img alt="Ad"></div></aside></div></main>',{url,runScripts:'outside-only'})
  t.after(()=>window.close())
  let now=0
  window.Date.now=()=>now
  window.setTimeout=fn=>{now+=500;fn()}
  const requests=[]
  window.chrome={runtime:{sendMessage:async({action,marker})=>{
    const target=window.document.querySelector('[data-loot-tiktok-target="'+marker+'"]')
    requests.push([action,target.querySelector('img').alt])
    return {id:'7100000000000000010',author:'sample',title:'Second'}
  }}}
  window.eval(read('src/background/phone-reader.js'))
  const result=await window.readPhoneList(source,url,true,'manualProfile')
  assert.deepEqual(Array.from(result.items||[],item=>item.url),[
    'https://www.tiktok.com/share/video/7100000000000000011',
    'https://www.tiktok.com/@sample/video/7100000000000000010',
    'https://www.tiktok.com/@sample/video/7100000000000000009'
  ])
  assert.deepEqual(requests,[['tikTokTarget','Other']])
  assert.equal(window.document.querySelector('[data-loot-tiktok-target]'),null)
})

test('Manual Sync switches to TikTok Favorites only in its own untouched temporary tab',async t=>{
  const [source,url,post]=phoneSources[1]
  const {window}=new JSDOM('<button data-e2e="edit-profile-entrance">Edit profil</button>'+
    '<button role="tab" aria-selected="false">Favorit</button>'+
    '<div data-e2e="user-post-item-list"><a href="'+post+'1">Upload</a></div>',{url,runScripts:'outside-only'})
  t.after(()=>window.close())
  let clock=0,clicks=0
  window.Date.now=()=>clock
  window.setTimeout=fn=>{clock+=1000;fn()}
  window.eval(read('src/background/phone-reader.js'))
  const control=window.document.querySelector('[role=tab]')
  control.onclick=()=>{
    clicks++
    control.setAttribute('aria-selected','true')
    window.document.querySelector('a').href=post+'2'
  }
  const result=await window.readPhoneList(source,url,true)
  assert.equal(clicks,1)
  assert.equal(result.items.length,1)
  assert.equal(result.items[0].url,post+'2')
  control.setAttribute('aria-selected','false')
  Object.defineProperty(window.document,'hidden',{value:false})
  assert.ok((await window.readPhoneList(source,url,true)).unreadable)
  assert.equal(clicks,1)
})

test('Card titles show the Instagram name and only the YouTube video title on existing cards',async t=>{
  const app=extension()
  const oldTitle='Photo by CATATANFILM™ on December 25, 2026. Mungkin meme satu orang dan teks.'
  const ig={key:'ig:Film',source:'Instagram',url:'https://www.instagram.com/p/Film/',title:oldTitle,at:2000}
  const yt={...qaVideo,title:'Menyusuri Sungai Amazon',author:'Kanal Alam Kanal Alam'}
  app.records[ig.key]=ig
  app.records[yt.key]=yt
  const {window,el}=await waveView(t,app)
  const popupWindow=await threadsPopup(t,app)
  for (const list of [el('cards'),popupWindow.document.getElementById('list')]) {
    const [photo,video]=list.querySelectorAll('.copy')
    assert.equal(photo.querySelector('.author')?.textContent,'CATATANFILM™')
    assert.equal(photo.textContent,'CATATANFILM™')
    assert.equal(video.textContent,yt.title)
    assert.equal(video.querySelector('.author'),null)
  }
  el('query').value='kanal alam'
  window.render()
  assert.equal(el('cards').children.length,1)
  assert.equal(el('cards').querySelector('.copy').textContent,yt.title)
  assert.equal(app.records[ig.key].title,oldTitle)
  assert.equal(app.records[yt.key].author,yt.author)
})

test('Card titles parse Instagram Saved media credits without replacing captions or real handles',async()=>{
  const [source,url,post,prefix]=phoneSources[0]
  const app=phoneTabs(source,url)
  app.records[app.prefs]={enabled:true,intervalMinutes:15,recent:[prefix+1],target:url}
  app.snapshots.push({href:url,items:[
    {url:post+4,title:'Foto oleh Ruang Seni ✨ pada 28 Desember 2026. Mungkin gambar teks.'},
    {url:post+3,title:'Photo by Nia on the road. Pameran akhir pekan.'},
    {url:post.replace('/p/','/studio.foto/p/')+2,title:'Video by Studio Foto on April 3, 2026. May be an image of art.'},
    {url:post+1}
  ]})
  await app.tick()
  const photo=app.records[prefix+4],video=app.records[prefix+2]
  assert.equal(photo.author,'Ruang Seni ✨')
  assert.equal(photo.title,'')
  assert.equal(video.author,'@studio.foto')
  assert.equal(video.title,'')
  assert.equal(app.records[prefix+3].title,'Photo by Nia on the road. Pameran akhir pekan.')
  assert.equal(app.ctx.missingNativeCaption(photo),true)
  assert.equal(app.ctx.missingNativeCaption({source,title:'Photo by Studio on April 3, 2026. May be an image of art.'}),true)
})

test('Card titles keep the Instagram credit when a later caption arrives without a handle',async()=>{
  const app=extension()
  const key='ig:Stored',url='https://www.instagram.com/p/Stored/'
  const target=app.ctx.parsePost(url,'Instagram')
  const legacy={key,url,source:'Instagram',at:123,note:'Keep',title:'Photo by Studio Film on October 1, 2026. May be an image of text.'}
  app.records[key]={...legacy}
  await app.ctx.saveExplicitLink(target,'Caption asli',{native:{}})
  assert.equal(app.records[key].author,'Studio Film')
  assert.equal(app.records[key].title,'Caption asli')
  app.records[key]={...legacy}
  app.chrome.tabs.sendMessage=async()=>({key,url,title:'Cerita dari studio'})
  const request=app.ctx.trackNativeTab(99,legacy)
  await app.ctx.recoverNativeDetails(99,request)
  assert.equal(app.records[key].author,'Studio Film')
  assert.equal(app.records[key].title,'Cerita dari studio')
  assert.equal(app.records[key].note,'Keep')
})

// Drive the isolated content scripts with a deterministic clock. The browser
// smoke test separately exercises real trusted input and Chrome's sender.
function nativePage(t,url,html,app=extension()) {
  const {window}=new JSDOM(html,{url,runScripts:'outside-only'})
  t.after(()=>window.close())
  const {document}=window
  const entry=Object.values(require('../src/core/site-scripts.js')).find(script=>
    script.matches.includes(window.location.origin+'/*'))
  assert.ok(entry,'Missing content script for '+url)
  let click, press, receive, now=10000, id=0
  const timers=new Map(), sent=[], writes=[]
  window.Date.now=()=>now
  window.setTimeout=(fn,ms)=>{ timers.set(++id,{fn,at:now+ms}); return id }
  window.clearTimeout=id=>timers.delete(id)
  const listen=document.addEventListener.bind(document)
  document.addEventListener=(type,fn,...args)=>{
    if(type==='click') click=fn
    if(type==='pointerdown') press=fn
    listen(type,fn,...args)
  }
  window.chrome={runtime:{id:'loot',onMessage:{addListener(fn){ receive=fn }},sendMessage:message=>{
    if(message.action!=='tikTokTarget') sent.push(message)
    const task=app.ctx.serialize(()=>app.ctx.handle(message,{frameId:0,tab:{id:3},url}))
    writes.push(task)
    return task
  }}}
  window.eval(entry.js.map(read).join(';\n'))
  const find=s=>document.querySelector(s)
  return {find,sent,window,records:app.records,
    readDetails(message) { return new Promise(resolve=>receive(message,{id:'loot'},resolve)) },
    press(selector) { press?.({target:find(selector),button:0,isTrusted:true}) },
    hit(selector) { click({target:find(selector),button:0,isTrusted:true}) },
    async tick(ms=6000) {
      const end=now+ms
      while(timers.size) {
        const [key,next]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0]
        if(next.at>end) break
        timers.delete(key)
        now=next.at
        next.fn()
      }
      now=end
      do {
        await Promise.all(writes.splice(0))
        await new Promise(resolve=>setImmediate(resolve))
      } while(writes.length)
    }
  }
}

test('IG-03 feed separates collaborator headers, verification icons and real caption on re-save',async t=>{
  const p=nativePage(t,'https://www.instagram.com/',
    '<article><div><span dir="auto"><a href="/studio.contoh/">studio.contoh</a><svg><title>Sudah Diverifikasi</title></svg> dan 2 lainnya</span></div>'+
    '<a href="/reel/Example/"><time>2 jam</time></a><video></video><button aria-label="Simpan"></button>'+
    '<span dir="auto">123 suka</span><div><a href="/studio.contoh/">studio.contoh</a>'+
    '<span dir="auto">Latihan <a href="/explore/tags/keramik/">#keramik</a> hari ini <button>selengkapnya</button></span></div>'+
    '<div data-comment-id="3"><span dir="auto">Jangan simpan komentar panjang ini</span></div></article>')
  p.records['ig:Example']={key:'ig:Example',source:'Instagram',url:'https://www.instagram.com/reel/Example/',
    at:12,note:'Teruskan',title:'studio.contohSudah Diverifikasi dan akun.dua'}
  p.hit('button')
  p.find('button').setAttribute('aria-label','Hapus')
  await p.tick()
  const item=p.records['ig:Example']
  assert.equal(item.author,'@studio.contoh')
  assert.equal(item.title,'Latihan #keramik hari ini')
  assert.equal(item.note,'Teruskan')
})

test('IG-03 feed preserves the handle in a permalink and skips engagement before a caption',async t=>{
  const p=nativePage(t,'https://www.instagram.com/',
    '<article><a href="/ayu/p/Foto/"><time>2h</time></a><span dir="auto">ayu dan 2 lainnya</span>'+
    '<button aria-label="Save"></button><span dir="auto">Liked by someone and others</span>'+
    '<div dir="auto">Hari pertama di studio</div></article>')
  p.hit('button')
  p.find('button').setAttribute('aria-label','Unsave')
  await p.tick()
  assert.equal(p.records['ig:Foto'].author,'@ayu')
  assert.equal(p.records['ig:Foto'].title,'Hari pertama di studio')
})

test('X-03 feed saves language-marked text and emoji outside of quoted cards',async t=>{
  const p=nativePage(t,'https://x.com/home',
    '<article data-testid="tweet"><div data-testid="User-Name"><span lang="id">Nama</span></div>'+
    '<a href="/ayu/status/321"><time></time></a><div role="link"><div data-testid="tweetText">Kutipan</div></div>'+
    '<div lang="id" dir="auto">Ada <span>kabar</span> <img alt="🎉"><br>baru</div>'+
    '<button data-testid="bookmark"></button></article>')
  p.hit('button')
  p.find('button').dataset.testid='removeBookmark'
  await p.tick()
  assert.equal(p.records['x:321'].title,'Ada kabar 🎉 baru')
  assert.equal(p.records['x:321'].author,'@ayu')
})

test('X-03 feed uses descriptive image alt on a textless post and re-reads late captions',async t=>{
  const p=nativePage(t,'https://x.com/home',
    '<article><a href="/ayu/status/456"><time></time></a><div data-testid="tweetPhoto"><img alt="Dua pohon di bukit"></div>'+
    '<button data-testid="bookmark"></button></article>')
  p.hit('button')
  p.find('button').dataset.testid='removeBookmark'
  await p.tick()
  assert.equal(p.records['x:456'].title,'Dua pohon di bukit')
  p.find('a').href='/ayu/status/457'
  p.find('button').dataset.testid='bookmark'
  p.hit('button')
  p.find('button').dataset.testid='removeBookmark'
  p.find('article').insertAdjacentHTML('beforeend','<div data-testid="tweetText">Teks utama</div>')
  await p.tick()
  assert.equal(p.records['x:457'].title,'Teks utama')
})

function previewLab(app,respond) {
  const requests=[]
  Object.assign(app.ctx,{
    Blob,btoa,atob,
    fetch:async (url,options)=>{
      requests.push({url,options})
      return respond ? respond(url) : new Response('pixels',{headers:{'Content-Type':'image/jpeg'}})
    },
    createImageBitmap:async()=>({width:640,height:360,close(){}}),
    OffscreenCanvas:class {
      getContext(){return {drawImage(){},fillRect(){}}}
      async convertToBlob(){return new Blob(['ABC'],{type:'image/webp'})}
    }
  })
  return requests
}

async function finishPreviews(app) {
  await new Promise(resolve=>setImmediate(resolve))
  await app.ctx.serialize(async()=>{})
}

test('native preview YT saves a local cover with no loaded image and retries a smaller cover on failure',async t=>{
  const app=extension()
  const requests=previewLab(app,url=>url.endsWith('/hqdefault.jpg') ? new Response('',{status:404}) :
    new Response('pixels',{headers:{'Content-Type':'image/jpeg'}}))
  const p=nativePage(t,'https://www.youtube.com/',
    '<ytd-video-renderer><a href="/watch?v=example_123">Belajar</a><button aria-pressed="false">Tonton nanti</button></ytd-video-renderer>',app)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await finishPreviews(app)
  const item=p.records['yt:example_123']
  assert.equal(item.video.thumbnail,'data:image/webp;base64,QUJD')
  assert.deepEqual(requests.map(x=>x.url),['https://i.ytimg.com/vi/example_123/hqdefault.jpg','https://i.ytimg.com/vi/example_123/mqdefault.jpg'])
  assert.equal(requests[0].options.credentials,'omit')
  assert.equal(requests[0].options.referrerPolicy,'no-referrer')
  assert.equal(requests[0].options.redirect,'error')
  assert.ok(!JSON.stringify(item).includes('ytimg'))
})

test('native preview YT verifies a recycled tile image and strips temporary parameters',async()=>{
  const app=extension()
  const requests=previewLab(app)
  const sender={url:'https://www.youtube.com/',frameId:0,tab:{id:2}}
  const save=(id,previewUrl)=>app.ctx.handle({action:'nativePlatformSave',key:'yt:'+id,
    url:'https://www.youtube.com/watch?v='+id,previewUrl},sender)
  await save('example_123','https://i.ytimg.com/vi_webp/example_123/hq720.webp?temp=value')
  await save('example_456','https://i.ytimg.com/vi/example_123/stale.jpg')
  await finishPreviews(app)
  assert.deepEqual(requests.map(x=>x.url),['https://i.ytimg.com/vi_webp/example_123/hq720.webp',
    'https://i.ytimg.com/vi/example_456/hqdefault.jpg'])
})

test('native preview X takes only the original video poster, even before playback',async t=>{
  const app=extension(), requests=previewLab(app)
  const p=nativePage(t,'https://x.com/home',
    '<article data-testid="tweet"><a href="/ayu/status/1234"><time></time></a><div data-testid="tweetText">Belajar</div>'+
    '<div role="link"><video poster="https://pbs.twimg.com/ext_tw_video_thumb/333/pu/img/other.jpg"></video></div>'+
    '<div data-testid="videoComponent"><video poster="https://pbs.twimg.com/ext_tw_video_thumb/456/pu/img/poster.jpg?name=large&tracking=abc"></video></div>'+
    '<button data-testid="bookmark"></button></article>',app)
  p.hit('button')
  p.find('button').dataset.testid='removeBookmark'
  await p.tick()
  await finishPreviews(app)
  const item=p.records['x:1234']
  assert.equal(item.video?.thumbnail,'data:image/webp;base64,QUJD')
  assert.equal(item.image,undefined)
  assert.equal(requests.length,1)
  assert.equal(new URL(requests[0].url).pathname,'/ext_tw_video_thumb/456/pu/img/poster.jpg')
  assert.ok(!requests[0].url.includes('tracking'))
  assert.ok(!JSON.stringify(item).includes('twimg'))
  assert.equal(item.title,'Belajar')
})

test('native preview X reads a lazy photo as an image and skips avatars and quoted photos',async t=>{
  const app=extension(), requests=previewLab(app)
  const p=nativePage(t,'https://x.com/home',
    '<article><a href="/ayu/status/2345"><time></time></a>'+
    '<img src="https://pbs.twimg.com/profile_images/123/avatar.jpg">'+
    '<blockquote><img src="https://pbs.twimg.com/media/other?format=png"></blockquote>'+
    '<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/sample?format=jpg&amp;name=orig"></div>'+
    '<button data-testid="bookmark"></button></article>',app)
  p.hit('button')
  p.find('button').dataset.testid='removeBookmark'
  await p.tick()
  await finishPreviews(app)
  const item=p.records['x:2345']
  assert.equal(item.image,'data:image/webp;base64,QUJD')
  assert.equal(item.video,undefined)
  assert.deepEqual(requests.map(x=>x.url),['https://pbs.twimg.com/media/sample?format=jpg&name=small'])
})

test('native preview X reopens older complete text cards for media without altering captions',async t=>{
  const app=extension(),requests=previewLab(app)
  const key='x:3456',url='https://x.com/ayu/status/3456'
  const item=app.records[key]={key,url,source:'X',title:'Teks lama',author:'@ayu',note:'Lihat lagi',at:2}
  const p=nativePage(t,url,'<article><a href="/ayu/status/3456"><time></time></a><div data-testid="tweetText">Baru</div>'+
    '<div data-testid="videoPlayer"><div aria-hidden="true" style="background-image:url(https://pbs.twimg.com/amplify_video_thumb/789/img/frame.jpg)"></div></div></article>',app)
  const action=app.ctx.sourceAction(item,app.ctx.parsePost(url,'X'))
  assert.equal(action,'openNativePost')
  app.chrome.tabs.create=async()=>({id:22,status:'loading'})
  app.chrome.tabs.sendMessage=async(id,message)=>p.readDetails(message)
  await app.send({action,key},library)
  await app.chrome.tabs.onUpdated.fire(22,{status:'complete'})
  await p.tick()
  await finishPreviews(app)
  const saved=p.records[key]
  assert.equal(requests.length,1)
  assert.equal(saved.video?.thumbnail,'data:image/webp;base64,QUJD')
  assert.equal(saved.title,'Teks lama')
  assert.equal(saved.note,'Lihat lagi')
  assert.equal(app.ctx.sourceAction(saved,app.ctx.parsePost(url,'X')),undefined)
})

test('native preview rejects non-CDN images and skips arbitrary view requests, redirects and large payloads',async()=>{
  const app=extension()
  for (const url of ['https://pbs.twimg.com.example/media/photo.jpg','https://pbs.twimg.com/profile_images/1/a.jpg',
    'https://pbs.twimg.com@elsewhere.example/media/a.jpg','http://pbs.twimg.com/media/a.jpg',
    'https://pbs.twimg.com:9443/media/a.jpg','https://video.twimg.com/clip.mp4','data:image/jpeg;base64,QUJD']) {
    assert.equal(app.ctx.xPostPreview(url),undefined)
  }
  const key='yt:test_123456',url='https://www.youtube.com/watch?v=test_123456'
  app.records[key]={key,url,at:1,source:'YouTube',video:{}}
  const requests=previewLab(app,src=>src.endsWith('hqdefault.jpg') ?
    new Response('no',{headers:{'Content-Type':'image/jpeg','Content-Length':'4000000'}}) :
    new Response('no',{headers:{'Content-Type':'text/html'}}))
  const request={action:'loadYouTubePreview',key,at:1,previewUrl:'https://example.com/'}
  await app.send(request,fb)
  await app.send({...request,at:2},library)
  assert.equal(requests.length,0)
  await app.send(request,popup)
  await finishPreviews(app)
  assert.equal(requests.length,2)
  assert.ok(requests.every(x=>new URL(x.url).hostname==='i.ytimg.com' && x.options.redirect==='error'))
  assert.equal(app.records[key].video.thumbnail,undefined)
})

test('native preview coalesces duplicate requests and cannot overwrite edits, a newer cover or Trash',async()=>{
  for(const change of ['note','cover','trash']) {
    const app=extension()
    const key='yt:test_123456',url='https://www.youtube.com/watch?v=test_123456'
    const item=app.records[key]={key,url,at:1,source:'YouTube',video:{seconds:88}}
    const gate=Promise.withResolvers()
    const requests=previewLab(app,()=>gate.promise)
    const request={action:'loadYouTubePreview',key,at:1}
    await app.send(request,library)
    await app.send(request,popup)
    assert.equal(requests.length,1)
    if(change==='trash') app.records[key]={removed:true,trash:item}
    if(change==='note') item.note='Baru saja diedit'
    if(change==='cover') item.video.thumbnail='data:image/jpeg;base64,QUJD'
    gate.resolve(new Response('pixels',{headers:{'Content-Type':'image/jpeg'}}))
    await finishPreviews(app)
    const saved=app.records[key]
    if(change==='trash') {
      assert.equal(saved.removed,true)
      assert.equal(saved.trash.video.thumbnail,undefined)
    } else {
      assert.equal(saved.video.seconds,88)
      if(change==='cover') assert.equal(saved.video.thumbnail,'data:image/jpeg;base64,QUJD')
      if(change==='note') {
        assert.ok(saved.video.thumbnail)
        assert.equal(saved.note,item.note)
      }
    }
  }
})

test('X-03 and YT-03 keep the intent when the control toggles before click, ignoring removal and press alone',async t=>{
  for (const [url,key,card,save,remove] of [
    ['https://x.com/home','x:987','<article><a href="/ita/status/987"><time></time></a><button></button></article>','Bookmark','Remove bookmark'],
    ['https://www.youtube.com/','yt:example_567','<ytd-video-renderer><a href="/watch?v=example_567">Latihan</a><button></button></ytd-video-renderer>','Simpan ke Tonton Nanti','Hapus dari Tonton Nanti']
  ]) {
    const p=nativePage(t,url,card)
    const label=value=>p.find('button').setAttribute('aria-label',value)
    label(save)
    p.press('button')
    label(remove)
    await p.tick()
    assert.equal(p.sent.length,0)
    p.press('button')
    label(save)
    p.hit('button')
    await p.tick()
    assert.equal(p.sent.length,0)
    p.press('button')
    label(remove)
    p.hit('button')
    await p.tick()
    assert.ok(p.records[key],key)
  }
})

test('X-03 uses the bookmark wrapper and the matching status analytics link on detail pages with replies',async t=>{
  const p=nativePage(t,'https://x.com/eka/status/654',
    '<article><div data-testid="tweetText">Cerita</div><a href="/eka/status/654/analytics">Views</a>'+
    '<div data-testid="bookmark"><button aria-label="3 Bookmarks. Bookmark"><svg><path/></svg></button></div></article>'+
    '<article><a href="/ani/status/123"><time></time></a><button data-testid="bookmark"></button></article>')
  p.hit('path')
  p.find('[data-testid=bookmark]').dataset.testid='removeBookmark'
  await p.tick()
  assert.equal(p.records['x:654']?.title,'Cerita')
  assert.equal(p.records['x:123'],undefined)
})

test('YT-03 handles a menu icon, accessible nested option and labelled confirmation',async t=>{
  const p=nativePage(t,'https://www.youtube.com/',
    '<ytd-rich-item-renderer><a href="/watch?v=example_890">Video</a><yt-icon-button aria-haspopup="menu"></yt-icon-button></ytd-rich-item-renderer>'+
    '<yt-list-item-view-model><button aria-label="Simpan ke Tonton Nanti"><svg><path/></svg></button></yt-list-item-view-model>'+
    '<yt-notification-action-view-model></yt-notification-action-view-model>')
  p.hit('yt-icon-button')
  p.hit('path')
  p.find('yt-list-item-view-model').remove()
  p.find('yt-notification-action-view-model').setAttribute('aria-label','Telah Disimpan ke Tonton Nanti')
  await p.tick()
  assert.equal(p.records['yt:example_890']?.title,'Video')
})

test('X-03 popup checks the active tab and shows only its last capture stage',async t=>{
  const app=extension()
  const p=nativePage(t,'https://x.com/home',
    '<article><button data-testid="bookmark"></button></article>',app)
  app.chrome.tabs.query=async()=>[{id:3,url:'https://x.com/home'}]
  app.chrome.tabs.sendMessage=async(id,message)=>p.readDetails(message)
  const {window}=new JSDOM(read('index.html'),{url:popup,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  loadView(window)
  await window.render()
  const toggle=window.document.getElementById('syncToggle')
  const status=async()=>{
    toggle.click()
    await new Promise(resolve=>setImmediate(resolve))
    const message=window.document.getElementById('nativeStatus').textContent
    toggle.click()
    return message
  }
  assert.match(await status(),/Belum ada klik/)
  p.hit('button')
  assert.match(await status(),/tautan/i)
  p.find('article').insertAdjacentHTML('afterbegin','<a href="/eka/status/489">Rahasia</a>')
  p.hit('button')
  await p.tick()
  assert.match(await status(),/konfirmasi/i)
  p.hit('button')
  p.find('button').dataset.testid='removeBookmark'
  await p.tick()
  assert.match(await status(),/Tersimpan di Loot/)
  const info=await p.readDetails({action:'nativeCaptureStatus'})
  assert.deepEqual(Object.keys(info).sort(),['at','source','stage'])
  assert.doesNotMatch(JSON.stringify(info),/489|eka|Rahasia/)
  app.chrome.tabs.sendMessage=async()=>{throw Error('No listener')}
  assert.match(await status(),/tidak terhubung/i)
})

test('native reload reconnects existing YouTube, TikTok and X tabs without refreshing or injecting twice',async t=>{
  const app=extension()
  const {chrome}=app
  const active=nativePage(t,'https://www.youtube.com/','',app)
  const injected=[]
  const pinged=[]
  chrome.tabs.query=async()=>[
    {id:1,url:'https://www.youtube.com/'},{id:2,url:'https://x.com/home'},
    {id:3,url:'https://m.youtube.com/feed/subscriptions'},{id:4,url:'https://x.com/',incognito:true},
    {id:5,url:'https://example.org/'},{id:6,url:'https://x.com/home',discarded:true},
    {id:7,url:'https://www.youtube.com/',status:'loading'},{id:8,url:'https://www.tiktok.com/foryou'}]
  chrome.tabs.sendMessage=async(id,message,options)=>{
    pinged.push([id,options.frameId])
    if (id===1) return active.readDetails(message)
    throw Error('Receiving end does not exist')
  }
  const scripts = Object.values(require('../src/core/site-scripts.js'))
  const updates = []
  chrome.scripting={
    getRegisteredContentScripts:async()=>scripts.map(site=>site.id==='loot-x'
      ? {...site,js:site.js.map(file=>file.split('/').pop())} : site),
    updateContentScripts:async entries=>updates.push(...entries),
    executeScript:async({target,files})=>injected.push([target.tabId,...files])}
  await chrome.runtime.onInstalled.fire({reason:'update'})
  assert.deepEqual(updates.map(item=>item.id),['loot-x'])
  assert.deepEqual([...updates[0].js],scripts.find(site=>site.id==='loot-x').js)
  assert.deepEqual(pinged,[[1,0],[2,0],[3,0],[8,0]])
  assert.deepEqual(injected,[[2,'src/platforms/x/x-post.js','src/core/scan.js','src/content/video.js','src/content/native-capture.js'],
    [3,'src/platforms/youtube/youtube.js','src/core/scan.js','src/content/video.js','src/content/native-capture.js'],
    [8,'src/platforms/tiktok/tiktok.js','src/core/scan.js','src/content/video.js','src/content/native-capture.js']])
  assert.deepEqual(Object.keys(app.records).filter(k=>/^(yt|x|tt):/.test(k)),[])
})

test('YT-03 keeps the video when the overflow menu is a sibling of the nested lockup',async t=>{
  const p=nativePage(t,'https://www.youtube.com/',
    '<ytd-rich-item-renderer><yt-lockup-view-model><h3><a href="/watch?v=example_123">Latihan</a></h3>'+
    '</yt-lockup-view-model><button aria-haspopup="menu">...</button></ytd-rich-item-renderer>'+
    '<yt-list-item-view-model><div role="menuitem">Simpan ke Tonton Nanti</div></yt-list-item-view-model>'+
    '<yt-notification-action-view-model></yt-notification-action-view-model>')
  p.hit('button')
  p.hit('[role=menuitem]')
  p.find('yt-list-item-view-model').remove()
  p.find('yt-notification-action-view-model').textContent='Telah Disimpan ke Tonton Nanti'
  await p.tick()
  assert.equal(p.records['yt:example_123']?.title,'Latihan')
})

test('YT-03 recognizes the message of a rich notification without using its other text',async t=>{
  const p=nativePage(t,'https://www.youtube.com/',
    '<ytd-video-renderer><a href="/watch?v=example_456">Video</a><button aria-label="More actions"></button></ytd-video-renderer>'+
    '<div role="menuitem">Simpan ke Tonton Nanti</div><yt-snackbar-view-model></yt-snackbar-view-model>')
  p.hit('button')
  p.hit('[role=menuitem]')
  p.find('[role=menuitem]').remove()
  p.find('yt-snackbar-view-model').innerHTML='<span aria-hidden="true">Video</span>'+
    '<span class="yt-core-attributed-string">Telah Disimpan ke Tonton Nanti</span><button>Buka playlist</button>'
  await p.tick()
  assert.equal(p.records['yt:example_456']?.title,'Video')
})

test('X-03 confirms a remounted bookmark only on the same timeline post',async t=>{
  const row=(id,action)=>'<article data-testid="tweet"><a href="/eka/status/'+id+'"><time></time></a>'+
    '<div data-testid="tweetText">Cerita</div><button data-testid="'+action+'"></button></article>'
  for (const id of ['123','456']) {
    const p=nativePage(t,'https://x.com/home','<div data-testid="cellInnerDiv">'+row('123','bookmark')+'</div>')
    p.hit('button')
    p.find('article').outerHTML=row(id,'removeBookmark')
    await p.tick()
    assert.deepEqual(Object.keys(p.records),id==='123' ? ['x:123'] : [])
  }
})

test('X-03 preview exceptions cannot suppress an otherwise confirmed bookmark',async t=>{
  const p=nativePage(t,'https://x.com/home',
    '<article><a href="/eka/status/9876"><time></time></a><div data-testid="tweetText">Cerita</div>'+
    '<video poster="https://pbs.twimg.com/ext_tw_video_thumb/123/pu/img/sample.jpg"></video>'+
    '<button data-testid="bookmark"></button></article>')
  Object.defineProperty(p.find('video'),'poster',{get(){ throw Error('Media unavailable') }})
  p.hit('button')
  p.find('button').dataset.testid='removeBookmark'
  await p.tick()
  assert.equal(p.records['x:9876']?.title,'Cerita')
})

test('native preview storage failure still commits the confirmed YouTube and X links once',async()=>{
  const app=extension()
  const store=app.chrome.storage.local.set
  let failures=0
  app.chrome.storage.local.set=async values=>{
    if (Object.values(values).some(item=>item.video?.thumbnail)) {
      failures++
      throw Error('Image write failed')
    }
    await store(values)
  }
  for (const [source,key,url] of [['YouTube','yt:example_456','https://www.youtube.com/watch?v=example_456'],
      ['X','x:111','https://x.com/eka/status/111']]) {
    await app.ctx.handle({action:'nativePlatformSave',key,url,title:'Latihan',video:true,
      thumbnail:'data:image/webp;base64,QUJD'},{frameId:0,tab:{id:2},url})
    await finishPreviews(app)
    assert.equal(app.records[key]?.source,source)
    assert.equal(app.records[key]?.title,'Latihan')
    assert.equal(app.records[key].video?.thumbnail,undefined)
  }
  assert.equal(failures,2)
  assert.equal(Object.keys(app.records).length,2)
})

test('YT-03 feed accepts the Indonesian Watch Later confirmation after the menu is removed',async t=>{
  const p=nativePage(t,'https://www.youtube.com/',
    '<yt-lockup-view-model><a href="/watch?v=example_123"></a><h3><a href="/watch?v=example_123">Video satu</a></h3>'+
    '<button aria-haspopup="menu" aria-label="Menu lainnya"></button></yt-lockup-view-model>'+
    '<yt-list-item-view-model><div role="menuitem"><span>Simpan ke Tonton Nanti</span></div></yt-list-item-view-model>')
  p.hit('button')
  p.hit('[role=menuitem]')
  p.find('yt-list-item-view-model').remove()
  p.find('body').insertAdjacentHTML('beforeend','<yt-notification-action-view-model><img><span>Telah Disimpan ke Tonton Nanti</span></yt-notification-action-view-model>')
  await p.tick()
  assert.equal(p.records['yt:example_123']?.title,'Video satu')
})

function tikTokFeedTiming(p) {
  const observers=new Set()
  p.window.PerformanceObserver=class {
    constructor(callback) { this.read=callback }
    observe(options) {
      assert.equal(options.type,'resource')
      assert.ok(!options.buffered)
      observers.add(this)
    }
    disconnect() { observers.delete(this) }
  }
  return {observers,emit(id,options={}) {
    const entry={name:'https://www.tiktok.com/api/item/collect/?itemId='+id+'&action=1&other=discard-me',
      initiatorType:'fetch',startTime:p.window.performance.now(),responseStatus:200,...options}
    for (const observer of observers) observer.read({getEntries:()=>[entry]})
  }}
}

test('TT-03 Beranda accepts a fresh Favorit + Kelola portal on an icon-only toolbar, including pointerup',async t=>{
  for (const tag of ['button','div']) {
    const app=extension()
    previewLab(app)
    const p=nativePage(t,'https://www.tiktok.com/',
      '<main role="feed"><article><a href="/@other/video/7312345678901234999"></a><video></video></article>'+
      '<article id="one-column-item-3"><video data-poster="https://p16.tiktokcdn.com/tos-test/frame.jpeg"></video>'+
      '<a href="/@studio" data-e2e="video-author-uniqueid">Studio</a><div data-e2e="video-desc">Diagram alir</div>'+
      '<'+tag+' id="save"><span><svg aria-hidden="true"><path/></svg></span><strong>535</strong></'+tag+'></article></main>',app)
    const timing=tikTokFeedTiming(p)
    const notify=()=>p.find('body').insertAdjacentHTML('beforeend','<div><span>Ditambahkan ke Favorit</span><button>Kelola</button></div>')
    p.press('#save path')
    if (tag==='div') {
      notify()
      timing.emit('7312345678901234555')
    }
    p.hit('#save path')
    if (tag==='button') notify()
    await p.tick(650)
    if (tag==='button') timing.emit('7312345678901234555')
    await p.tick()
    await finishPreviews(app)
    assert.equal(p.sent.length,1,tag)
    assert.deepEqual(Object.keys(p.records),['tt:7312345678901234555'])
    const item=p.records['tt:7312345678901234555']
    assert.equal(item.url,'https://www.tiktok.com/@studio/video/7312345678901234555')
    assert.equal(item.title,'Diagram alir')
    assert.ok(item.video.thumbnail)
    assert.equal(timing.observers.size,0)
  }
})

test('TT-03 Saran recognizes a transient confirmation on a named button without a color or label change',async t=>{
  const p=nativePage(t,'https://tiktok.com/',
    '<article><video data-video-id="7312345678901234555"></video><button aria-label="Favorit">535</button></article>')
  p.hit('button')
  p.find('body').insertAdjacentHTML('beforeend','<div>Ditambahkan ke Favorit<span>Kelola</span></div>')
  p.find('body').lastElementChild.remove()
  await p.tick()
  assert.equal(p.sent.length,1)
  assert.equal(p.sent[0].key,'tt:7312345678901234555')
})

test('TT-03 Beranda rejects stale, unrelated, reversed and ambiguous Favorite confirmations',async t=>{
  for (const scenario of ['stale','caption','like','undo','late-undo','navigate','conflict','no-id','press-only']) {
    const toast='<div><span>Ditambahkan ke Favorit</span><span>Kelola</span></div>'
    const p=nativePage(t,'https://www.tiktok.com/',
      '<article><video></video><div data-e2e="video-desc"></div><button><svg></svg>535</button></article>'+toast)
    const timing=tikTokFeedTiming(p)
    if (scenario==='like') p.find('button').dataset.e2e='like-icon'
    p.press('svg')
    if (scenario!=='press-only') p.hit('svg')
    if (scenario!=='stale') p.find(scenario==='caption'?'[data-e2e="video-desc"]':'body').insertAdjacentHTML('beforeend',toast)
    if (scenario==='late-undo') {
      await p.tick(600)
      p.find('body').insertAdjacentHTML('beforeend','<div>Dihapus dari Favorit</div>')
    }
    if (scenario!=='no-id') timing.emit('7312345678901234555')
    if (scenario==='conflict') timing.emit('7312345678901234556')
    if (scenario==='navigate') p.window.history.pushState(null,'','/@other/video/7312345678901234556')
    if (scenario==='undo') p.find('body').insertAdjacentHTML('beforeend','<div>Dihapus dari Favorit</div>')
    await p.tick()
    assert.equal(p.sent.length,0,scenario)
    assert.equal(timing.observers.size,0,scenario)
  }
})

test('TT-03 Saran recovers a late Favorite ID without a permalink, player ID or component data',async t=>{
  const app=extension()
  previewLab(app)
  const p=nativePage(t,'https://www.tiktok.com/',
    '<article id="one-column-item-2"><a href="/@studio" data-e2e="video-author-uniqueid">Studio</a>'+
    '<div data-e2e="video-desc">Latihan <span>#sore</span></div>'+
    '<div id="xgwrapper-2"><video data-poster="https://p16.tiktokcdn.com/tos-test/frame.jpeg"></video></div>'+
    '<button data-e2e="favorite-icon"><svg fill="white"></svg>11.7K</button></article>',app)
  const timing=tikTokFeedTiming(p)
  p.hit('svg')
  p.find('svg').setAttribute('fill','#face15')
  await p.tick(800)
  assert.equal(p.sent.length,0)
  timing.emit('7312345678901234555',{initiatorType:'xmlhttprequest'})
  await p.tick()
  await finishPreviews(app)
  assert.equal(timing.observers.size,0)
  assert.equal(p.sent.length,1)
  const saved=p.records['tt:7312345678901234555']
  assert.equal(saved.url,'https://www.tiktok.com/@studio/video/7312345678901234555')
  assert.equal(saved.author,'@studio')
  assert.equal(saved.title,'Latihan #sore')
  assert.ok(saved.video.thumbnail)
  assert.doesNotMatch(JSON.stringify([p.sent,p.records]),/collect\/\?|discard-me/)
})

test('TT-03 Saran needs a stable positive UI signal and an unambiguous, fresh Favorite for the same click',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/','<article><video></video><button aria-label="Favorit"></button></article>')
  const timing=tikTokFeedTiming(p)
  const toggle=saved=>p.find('button').setAttribute('aria-pressed',saved)
  const id='7312345678901234555'
  for(const scenario of ['invalid','no-confirmation','undo','recycled','conflict','cancel','ok']) {
    toggle('false')
    p.hit('button')
    if(scenario!=='no-confirmation') toggle('true')
    if(scenario==='invalid') {
      for(const options of [{startTime:-1},{responseStatus:403},{initiatorType:'img'},
          {name:'https://www.tiktok.com/api/item/collect/?itemId='+id+'&action=2'},
          {name:'https://www.tiktok.com/api/commit/item/digg/?itemId='+id+'&action=1'},
          {name:'https://www.tiktok.com.invalid.test/api/item/collect/?itemId='+id+'&action=1'}]) timing.emit(id,options)
      timing.emit('19')
    } else timing.emit(id)
    if(scenario==='conflict') timing.emit('7312345678901234556')
    if(scenario==='cancel') p.hit('button')
    if(scenario==='undo') { await p.tick(100); toggle('false') }
    if(scenario==='recycled') p.find('video').remove()
    await p.tick()
    assert.equal(timing.observers.size,0,scenario)
    assert.equal(p.sent.length,scenario==='ok'?1:0,scenario)
  }
})

test('TT-03 Saran never assigns a late Favorite to an overlapping click, an undo or a different page',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/',
    '<article><button id="first" aria-label="Favorit"></button></article>'+
    '<article><button id="second" aria-label="Favorit"></button></article>')
  const timing=tikTokFeedTiming(p)
  const activate=selector=>{
    p.find(selector).setAttribute('aria-pressed','false')
    p.hit(selector)
    p.find(selector).setAttribute('aria-pressed','true')
  }
  for(const action of ['two','undo','navigate','hide']) {
    activate('#first')
    await p.tick(700)
    assert.equal((await p.readDetails({action:'nativeCaptureStatus'})).stage,'identifying')
    assert.equal(timing.observers.size,1)
    if(action==='two') activate('#second')
    if(action==='undo') p.hit('#first')
    if(action==='navigate') p.window.history.pushState(null,'','/following')
    if(action==='hide') p.window.dispatchEvent(new p.window.Event('pagehide'))
    timing.emit('7312345678901234555')
    await p.tick()
    assert.equal(p.sent.length,0,action)
    assert.equal(timing.observers.size,0,action)
  }
})

test('TT-03 Saran discards the timing if the button, video and Favorite have conflicting identities',async t=>{
  const app=extension()
  const p=nativePage(t,'https://www.tiktok.com/','<article><video></video><button aria-label="Favorit"></button></article>',app)
  const timing=tikTokFeedTiming(p)
  app.chrome.scripting={executeScript:async()=>[{result:{id:'7312345678901234555'}}]}
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  timing.emit('7312345678901234556')
  await p.tick()
  assert.equal(p.sent.length,0)
  assert.equal(timing.observers.size,0)
  assert.equal((await p.readDetails({action:'nativeCaptureStatus'})).stage,'changed')
})

test('TT-03 Saran can use the player component when the adjacent action bar has no item data',async t=>{
  const app=extension()
  const p=nativePage(t,'https://www.tiktok.com/',
    '<article><div><video></video></div><section><button aria-label="Favorit"></button></section></article>',app)
  const item={id:'7312345678901234555',desc:'Satu video',author:{uniqueId:'studio'},video:{}}
  p.find('video').parentElement['__reactFiber$fixture']={memoizedProps:{value:{itemInfo:{itemStruct:item}}}}
  app.chrome.scripting={executeScript:async({func,args})=>[{result:p.window.eval('('+func.toString()+')')(...args)}]}
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  assert.equal(p.records['tt:7312345678901234555']?.title,'Satu video')
})

test('TT-03 Saran uses the clicked video when the page URL and player wrapper have no post ID',async t=>{
  const app=extension(),requests=previewLab(app)
  const p=nativePage(t,'https://www.tiktok.com/',
    '<article><video></video><a href="/@other/video/7312345678901234568"></a></article>'+
    '<article id="one-column-item-21"><div id="xgwrapper-21"><video></video></div>'+
    '<button data-e2e="undefined-icon" aria-label="Favorit"><svg fill="white"></svg>33.5K</button></article>',app)
  const cover='https://p16.tiktokcdn.com/tos-test/studio.jpg'
  const itemStruct={id:'7312345678901234567',desc:'Kelas pagi',author:{uniqueId:'studio'},video:{cover}}
  p.find('button')['__reactFiber$fixture']={return:{memoizedProps:{itemInfo:{itemStruct}}}}
  let calls=0
  app.chrome.scripting={executeScript:async({func,args,world,target})=>{
    calls++
    assert.equal(world,'MAIN')
    assert.equal(target.tabId,3)
    return [{result:p.window.eval('('+func.toString()+')')(...args)}]
  }}
  p.hit('svg')
  p.find('svg').setAttribute('fill','#face15')
  await p.tick()
  await finishPreviews(app)
  assert.equal(calls,1)
  assert.deepEqual(Object.keys(p.records),['tt:7312345678901234567'])
  const saved=p.records['tt:7312345678901234567']
  assert.equal(saved.url,'https://www.tiktok.com/@studio/video/7312345678901234567')
  assert.equal(saved.title,'Kelas pagi')
  assert.ok(saved.video.thumbnail)
  assert.deepEqual(requests.map(r=>r.url),[cover])
  assert.ok(!p.find('[data-loot-tiktok-target]'))
})

test('TT-03 a detached Saran toolbar uses its own item, never an unrelated visible video or a rounded ID',async t=>{
  const app=extension(),requests=previewLab(app)
  const p=nativePage(t,'https://tiktok.com/',
    '<article><video poster="https://p16.tiktokcdn.com/tos-test/other.jpg"></video></article>'+
    '<section><button data-e2e="favorite-icon" aria-pressed="false">33.5K</button></section>',app)
  const button=p.find('button'), item={id:7312345678901234567,author:{uniqueId:'studio'},video:{},desc:'Sore'}
  button['__reactFiber$fixture']={memoizedProps:{item}}
  app.chrome.scripting={executeScript:async({func,args})=>[{result:p.window.eval('('+func.toString()+')')(...args)}]}
  const save=async()=>{
    button.setAttribute('aria-pressed','false')
    p.hit('button')
    button.setAttribute('aria-pressed','true')
    await p.tick()
  }
  await save()
  assert.equal(p.sent.length,0)
  item.id='7312345678901234567'
  await save()
  await finishPreviews(app)
  assert.equal(p.records['tt:7312345678901234567']?.title,'Sore')
  assert.equal(requests.length,0)
})

test('TT-03 Saran discards a recycled player and refuses frame, private or cross-site lookups',async t=>{
  const app=extension(),url='https://www.tiktok.com/'
  const p=nativePage(t,url,'<article><video src="/clip"></video><button aria-label="Favorit"></button></article>',app)
  let calls=0
  app.chrome.scripting={executeScript:async()=>{ calls++; return [{result:{id:'7312345678901234567'}}] }}
  for(const bad of [{frameId:1},{url:'https://www.instagram.com/'},{tab:{id:3,incognito:true}}]) {
    await app.ctx.handle({action:'tikTokTarget',marker:crypto.randomUUID()},{url,frameId:0,tab:{id:3},...bad})
  }
  assert.equal(calls,0)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  p.find('video').src='/other'
  await p.tick()
  assert.equal(p.sent.length,0)
  assert.deepEqual(Object.keys(p.records),[])
})

test('TT-03 detail accepts the new Favorite confirmation on an unlabeled action with only a count',async t=>{
  const url='https://www.tiktok.com/@studio/video/7312345678901234567'
  for(const tag of ['button','div']) {
    const app=extension(), requests=previewLab(app)
    const p=nativePage(t,url+'?lang=id',
      '<main><video data-poster="https://p16.tiktokcdn.com/tos-test/detail.jpeg"></video>'+
      '<div data-e2e="browse-video-desc">Kelas pagi</div>'+
      '<'+tag+' id="save"><span><svg aria-hidden="true"><path/></svg></span><strong>28.9K</strong></'+tag+'></main>'+
      '<aside><a href="/@other/video/7312345678901234568"><video></video></a></aside>',app)
    p.press('#save path')
    p.hit('#save path')
    p.find('#save').remove()
    p.find('body').insertAdjacentHTML('beforeend','<div><span>Ditambahkan ke Favorit</span><button>Kelola</button></div>')
    await p.tick()
    await finishPreviews(app)
    assert.equal(p.sent.length,1,tag)
    assert.equal(p.sent[0].detail,true)
    assert.deepEqual(Object.keys(p.records),['tt:7312345678901234567'])
    const saved=p.records['tt:7312345678901234567']
    assert.equal(saved.url,url)
    assert.equal(saved.title,'Kelas pagi')
    assert.ok(saved.video.thumbnail)
    assert.equal(requests.length,1)
  }
})

test('TT-03 detail ignores recommendation links next to the primary player and handles a decorative SVG',async t=>{
  const url='https://www.tiktok.com/@studio/video/7312345678901234567'
  const p=nativePage(t,url,'<article><div data-e2e="browse-video"><video></video>'+
    '<span><svg data-e2e="browse-favorite-icon" aria-hidden="true"><path/></svg></span></div>'+
    '<div data-e2e="related-videos"><a href="/@other/video/7312345678901234568">Video lain</a>'+
    '<a href="/@another/video/7312345678901234569">Video berikut</a></div></article>')
  p.press('path')
  p.find('body').insertAdjacentHTML('beforeend','<div><span>Ditambahkan ke Favorit</span><a>Kelola</a></div>')
  p.hit('path')
  await p.tick()
  assert.equal(p.sent.length,1)
  assert.equal(p.sent[0].url,url)
})

test('TT-03 detail recognizes a fresh toast even if the player keeps the same Favorite label',async t=>{
  for (const role of ['role="status"','']) {
    const p=nativePage(t,'https://www.tiktok.com/@studio/video/7312345678901234567',
      '<video></video><button aria-label="Favorit"></button><div '+role+'><span>...</span><a>Kelola</a></div>')
    p.hit('button')
    p.find('span').firstChild.data='Ditambahkan ke Favorit'
    await p.tick()
    assert.equal(p.sent.length,1,role)
    assert.equal((await p.readDetails({action:'nativeCaptureStatus'})).stage,'saved')
  }
})

test('TT-03 detail never infers a Favorite from stale notices, unrelated actions, text, rollback or another URL',async t=>{
  const url='https://www.tiktok.com/@studio/video/7312345678901234567'
  const toast='<div><span>Ditambahkan ke Favorit</span><button>Kelola</button></div>'
  for (const scenario of ['stale','caption','comment','like','removed','next','expired','hidden','press','pagehide']) {
    const p=nativePage(t,url,'<video></video><div data-e2e="browse-video-desc"></div><div data-e2e="comment-item"></div>'+
      '<button id="save"><svg></svg>608</button><button id="like" aria-label="Suka"><svg></svg>30</button>'+toast)
    const target=scenario==='like'?'#like':'#save'
    p.press(target)
    if(scenario!=='press') p.hit(target)
    if(scenario==='pagehide') p.window.dispatchEvent(new p.window.Event('pagehide'))
    if(scenario==='expired') await p.tick()
    if(scenario!=='stale') {
      const root=scenario==='comment'?'[data-e2e="comment-item"]':scenario==='caption'?'[data-e2e="browse-video-desc"]':'body'
      p.find(root).insertAdjacentHTML('beforeend',scenario==='hidden'?'<div hidden>'+toast+'</div>':toast)
    }
    await p.tick(100)
    if(scenario==='removed') p.find('body').insertAdjacentHTML('beforeend','<div>Dihapus dari Favorit</div>')
    if(scenario==='next') p.window.history.pushState(null,'',url.slice(0,-1)+'9')
    await p.tick()
    assert.equal(p.sent.length,0,scenario)
  }
})

test('TT-03 detail over an existing feed saves the address bar video despite comments and background tiles',async t=>{
  const app=extension(), requests=previewLab(app)
  const url='https://www.tiktok.com/@studio/video/7312345678901234567'
  const cover='https://p16.tiktokcdn.com/tos-test/detail.jpeg'
  const p=nativePage(t,url+'?from=feed',
    '<article data-e2e="recommend-list-item-container"><video data-video-id="7312345678901234568"></video></article>'+
    '<div role="dialog"><article><div data-e2e="browse-video"><video data-poster="'+cover+'"></video></div>'+
    '<div data-e2e="browse-video-desc">Kelas bahasa <button>lainnya</button></div>'+
    '<button id="fav"><span data-e2e="browse-collect-icon"><svg fill="white"><path/></svg></span>37.2K</button></article>'+
    '<aside><article data-e2e="comment-item"><a href="/@reply/video/7312345678901234569">Balasan</a></article></aside></div>',app)
  p.press('#fav path')
  p.hit('#fav path')
  p.find('#fav svg').setAttribute('fill','#face15')
  await p.tick()
  await finishPreviews(app)
  assert.deepEqual(Object.keys(p.records),['tt:7312345678901234567'])
  const saved=p.records['tt:7312345678901234567']
  assert.equal(saved.url,url)
  assert.equal(saved.author,'@studio')
  assert.equal(saved.title,'Kelas bahasa')
  assert.ok(saved.video.thumbnail)
  assert.deepEqual(requests.map(r=>r.url),[cover])
})

test('TT-03 detail keeps a confirmed permalink when the player reloads, disappears or changes tracking parameters',async t=>{
  const url='https://www.tiktok.com/@studio/video/7312345678901234567'
  for(const change of ['video','remove','tracking','other-post','other-kind']) {
    const p=nativePage(t,url+'?from=profile',
      '<div data-e2e="browse-video"><video src="/before"></video></div>'+
      '<div data-e2e="browse-video-desc">Kelas siang</div><button aria-label="Favorit"></button>')
    p.hit('button')
    p.find('button').setAttribute('aria-pressed','true')
    await p.tick(100)
    if(change==='video') p.find('video').src='/after'
    if(change==='remove') p.find('video').remove()
    if(change==='tracking') p.window.history.replaceState(null,'',url+'#komentar')
    if(change==='other-post') p.window.history.pushState(null,'',url.slice(0,-1)+'8')
    if(change==='other-kind') p.window.history.pushState(null,'',url.replace('/video/','/photo/'))
    await p.tick()
    assert.equal(p.sent.length,change.startsWith('other-')?0:1,change)
    if(p.sent.length) assert.equal(p.records['tt:7312345678901234567'].url,url)
  }
})

test('TT-03 detail confirms a reused For You toolbar only for the video in the address bar',async t=>{
  const id='7312345678901234567'
  const url='https://www.tiktok.com/@studio/video/'+id
  for (const actionId of [null,'7312345678901234568',id]) {
    const p=nativePage(t,url,'<div role="dialog"><article data-e2e="recommend-list-item-container">'+
      '<video></video><div data-e2e="video-desc">Sesi sore</div>'+
      '<button data-e2e="favorite-icon"><svg fill="white"></svg>37.2K</button></article></div>')
    const timing=tikTokFeedTiming(p)
    p.hit('svg')
    p.find('svg').setAttribute('fill','#face15')
    await p.tick(650)
    assert.equal(p.sent.length,0)
    if(actionId) timing.emit(actionId)
    await p.tick()
    assert.equal(timing.observers.size,0)
    assert.equal(p.sent.length,actionId===id?1:0)
    if(actionId===id) assert.equal(p.records['tt:'+id].url,url)
  }
})

test('TT-03 detail fills the committed link from the clicked component and retries a different cover',async t=>{
  const app=extension()
  const id='7312345678901234567', key='tt:'+id, url='https://www.tiktok.com/@studio/video/'+id
  const expired='https://p16-sign-sg.tiktokcdn.com/tos-test/stale.image?x-expires=1'
  const cover='https://p16.tiktokcdn.com/tos-test/original.webp?x-expires=2'
  const requests=previewLab(app,src=>src===expired ? new Response('',{status:403}) :
    new Response('image',{headers:{'Content-Type':'image/webp'}}))
  const p=nativePage(t,url,'<link rel="canonical" href="https://www.tiktok.com/">'+
    '<video></video><video></video><button aria-label="Favorit"></button>',app)
  const item={id,desc:'Kelas di taman',author:{uniqueId:'studio'},video:{cover:expired,originCover:{urlList:[cover]}}}
  p.find('button')['__reactFiber$fixture']={memoizedProps:{itemInfo:{itemStruct:item}}}
  let committed
  app.chrome.scripting={executeScript:async({func,args})=>{
    committed=p.records[key]?.url
    return [{result:p.window.eval('('+func.toString()+')')(...args)}]
  }}
  app.chrome.tabs.sendMessage=async(_,message)=>p.readDetails(message)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await p.tick()
  await finishPreviews(app)
  assert.equal(committed,url)
  assert.equal(p.sent.length,1)
  assert.equal(p.records[key].title,item.desc)
  assert.ok(p.records[key].video.thumbnail)
  assert.deepEqual(requests.map(r=>r.url),[expired,cover])
  assert.equal(JSON.stringify(p.records).includes('x-expires'),false)
  assert.ok(!p.find('[data-loot-tiktok-target]'))
})

test('TT-03 detail selects the current dialog over a preloaded player even with stale head metadata',async t=>{
  const app=extension(), requests=previewLab(app)
  const id='7312345678901234567', key='tt:'+id, url='https://www.tiktok.com/@studio/video/'+id
  const cover='https://p16.tiktokcdn.com/tos-test/detail.jpeg'
  const wrong='https://p16.tiktokcdn.com/tos-test/wrong.jpg'
  const p=nativePage(t,url,'<meta property="og:url" content="/@other/video/7312345678901234568">'+
    '<meta property="og:image" content="'+wrong+'"><meta name="description" content="Lama">'+
    '<video poster="'+wrong+'"></video><div data-e2e="video-desc">Di belakang</div>'+
    '<div role="dialog"><div class="xgplayer"><video></video><xg-poster><img data-src="'+cover+'"></xg-poster></div>'+
    '<div data-e2e="browse-video-desc">Kelas baru</div><button aria-label="Favorit"></button></div>',app)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await finishPreviews(app)
  assert.deepEqual(requests.map(r=>r.url),[cover])
  assert.equal(p.records[key].title,'Kelas baru')
  assert.ok(p.records[key].video.thumbnail)
})

test('TT-03 detail recovers an older URL-only card from the matching player and ignores a different component ID',async t=>{
  for (const matches of [true,false]) {
    const app=extension(), requests=previewLab(app)
    const id='7312345678901234567', key='tt:'+id, url='https://www.tiktok.com/@studio/video/'+id
    const cover='https://p16.tiktokcdn.com/tos-test/studio.webp'
    const p=nativePage(t,url,'<div data-e2e="browse-video"><video></video></div>',app)
    const item={id:matches?id:'7312345678901234568',desc:'Pemutar',video:{cover}}
    p.find('video')['__reactFiber$fixture']={memoizedProps:{item}}
    app.chrome.scripting={executeScript:async({func,args})=>[{result:p.window.eval('('+func.toString()+')')(...args)}]}
    app.records[key]={key,url,source:'TikTok',title:url,author:'@studio',video:{},at:1,note:'Jangan hilang'}
    app.chrome.tabs.create=async()=>({id:34,status:'complete'})
    app.chrome.tabs.sendMessage=async(_,message)=>p.readDetails(message)
    await app.send({action:'openNativePost',key},library)
    await p.tick()
    await p.tick()
    await finishPreviews(app)
    assert.equal(p.records[key].title,matches?'Pemutar':url)
    assert.equal(p.records[key].note,'Jangan hilang')
    assert.equal(Boolean(p.records[key].video.thumbnail),matches)
    assert.deepEqual(requests.map(r=>r.url),matches?[cover]:[])
  }
})

test('TT-03 popup repairs the saved video already in the active tab without another Favorite or a new tab',async t=>{
  const app=extension(), requests=previewLab(app)
  const key='tt:7312345678901234567', url='https://www.tiktok.com/@studio/video/7312345678901234567'
  const cover='https://p16.tiktokcdn.com/tos-test/repair.jpeg'
  app.records[key]={key,url,source:'TikTok',title:url,author:'@studio',video:{},at:5,note:'Tetap'}
  const p=nativePage(t,url,'<video data-poster="'+cover+'"></video><div data-e2e="browse-video-desc">Video sore</div>',app)
  const tab={id:7,active:true,url}
  let reads=0
  app.chrome.tabs.query=async()=>[tab]
  app.chrome.tabs.get=async id=>id===tab.id?tab:null
  app.chrome.tabs.sendMessage=async(id,message)=>{reads++;return p.readDetails(message)}
  app.chrome.runtime.sendMessage=message=>app.send(message,popup)
  const {window}=new JSDOM(read('index.html'),{url:popup,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  loadView(window)
  await window.render()
  await p.tick()
  await finishPreviews(app)
  await window.render()
  assert.equal(reads,1)
  assert.deepEqual(requests.map(r=>r.url),[cover])
  assert.equal(app.records[key].note,'Tetap')
  assert.equal(app.records[key].lastOpenedAt,undefined)
  assert.ok(app.records[key].video.thumbnail)
  assert.match(window.document.getElementById('list').textContent,/Video sore/)
  assert.deepEqual(Object.keys(p.records),[key])
})

test('TT-03 detail recovers from a stale poster in flight without duplicating the request',async t=>{
  const app=extension(), gate=Promise.withResolvers()
  const id='7312345678901234567', key='tt:'+id, url='https://www.tiktok.com/@studio/video/'+id
  const cover='https://p16.tiktokcdn.com/tos-test/fresh.jpeg'
  const old='https://p16.tiktokcdn.com/tos-test/stale.jpeg'
  const requests=previewLab(app,src=>src===old ? gate.promise : new Response('ok',{headers:{'Content-Type':'image/jpeg'}}))
  const p=nativePage(t,url,'<video poster="'+old+'"></video><button aria-label="Favorit"></button>',app)
  app.chrome.scripting={executeScript:async()=>[{result:{id,title:'Kelas alam',covers:[old,cover]}}]}
  app.chrome.tabs.sendMessage=async(_,message)=>p.readDetails(message)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await finishPreviews(app)
  assert.equal(p.records[key].title,'Kelas alam')
  assert.deepEqual(requests.map(r=>r.url),[old])
  gate.resolve(new Response('',{status:403}))
  await finishPreviews(app)
  assert.deepEqual(requests.map(r=>r.url),[old,cover])
  assert.ok(p.records[key].video.thumbnail)
})

test('TT-03 detail prefers the keyed player over a preload and keeps a distinct matching metadata cover as backup',async t=>{
  const app=extension(), id='7312345678901234567', key='tt:'+id, url='https://www.tiktok.com/@studio/video/'+id
  const stale='https://p16.tiktokcdn.com/tos-test/stale.jpeg', cover='https://p16.tiktokcdn.com/tos-test/backup.jpeg'
  const requests=previewLab(app,src=>src===stale ? new Response('',{status:403}) : new Response('ok',{headers:{'Content-Type':'image/jpeg'}}))
  const p=nativePage(t,url,'<meta property="og:url" content="'+url+'"><meta property="og:image" content="'+cover+'">'+
    '<video data-poster="https://p16.tiktokcdn.com/tos-test/other.jpeg"></video>'+
    '<div id="xgwrapper-9-'+id+'"><video poster="'+stale+'"></video></div><button aria-label="Favorit"></button>',app)
  app.chrome.tabs.sendMessage=async(_,message)=>p.readDetails(message)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await finishPreviews(app)
  assert.deepEqual(requests.map(r=>r.url),[stale,cover])
  assert.ok(p.records[key].video.thumbnail)
})

test('TT-03 popup cannot repair a different video, a private tab, a stale save or Trash',async()=>{
  const app=extension(), key='tt:7312345678901234567', url='https://www.tiktok.com/@studio/video/7312345678901234567'
  const tab={id:7,active:true,url}
  const message={action:'refreshTikTokPreview',key,at:5,tabId:7}
  const item=app.records[key]={key,url,source:'TikTok',title:url,video:{},at:5}
  let reads=0
  app.chrome.tabs.sendMessage=async()=>{reads++}
  for (const override of [{incognito:true},{active:false},{discarded:true},{url:url.slice(0,-1)+'8'}]) {
    app.chrome.tabs.get=async()=>({...tab,...override})
    await app.send(message,popup)
  }
  app.chrome.tabs.get=async()=>tab
  await app.send({...message,at:4},popup)
  item.removed=true
  await app.send(message,popup)
  assert.equal(reads,0)
})

test('TT-03 detail commits first then picks up a late poster from the same open tab',async t=>{
  const app=extension(), requests=previewLab(app)
  const key='tt:7312345678901234567', url='https://www.tiktok.com/@studio/video/7312345678901234567'
  const p=nativePage(t,url,'<video></video><button aria-label="Favorit"></button>',app)
  let read
  app.chrome.tabs.sendMessage=async(tabId,message)=>{
    assert.equal(tabId,3)
    assert.equal(message.action,'readNativeDetails')
    assert.equal(message.key,key)
    assert.equal(p.records[key]?.url,url)
    read=p.readDetails(message)
    return read
  }
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick(650)
  assert.equal(p.records[key]?.url,url)
  assert.ok(read)
  assert.equal(p.records[key].video.thumbnail,undefined)
  p.records[key].note='Tetap ada'
  const cover='https://p16.tiktokcdn.com/tos-test/detail.jpeg'
  p.find('video').poster=cover
  await p.tick()
  await read
  await app.ctx.serialize(()=>{})
  await finishPreviews(app)
  assert.equal(p.sent.length,1)
  assert.equal(p.records[key].note,'Tetap ada')
  assert.deepEqual(requests.map(r=>r.url),[cover])
  assert.ok(p.records[key].video.thumbnail)
})

test('TT-03 detail rejects unrelated controls, a changed ID and a cancelled Favorite',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/@studio/video/7312345678901234567',
    '<article data-e2e="recommend-list-item-container"><button id="related" aria-label="Favorit"></button></article>'+
    '<div data-e2e="comment-item"><button id="reply" aria-label="Favorit"></button></div>'+
    '<article data-video-id="7312345678901234567"><button id="changed" aria-label="Favorit"></button></article>'+
    '<button id="undo" aria-label="Favorit"></button>')
  for(const id of ['related','reply','changed','undo']) {
    p.hit('#'+id)
    p.find('#'+id).setAttribute('aria-pressed','true')
    await p.tick(100)
    if(id==='changed') p.find('article[data-video-id]').dataset.videoId='7312345678901234568'
    if(id==='undo') p.find('#undo').setAttribute('aria-pressed','false')
    await p.tick()
    assert.equal(p.sent.length,0,id)
  }
})

test('TT-03 detail saves the main player even with a separate toolbar and a suggested video',async t=>{
  const app=extension(),requests=previewLab(app)
  const p=nativePage(t,'https://www.tiktok.com/@studio/video/7312345678901234567',
    '<aside><video poster="https://p16.tiktokcdn.com/tos-test/wrong.jpg"></video></aside>'+
    '<main><video id="primary"></video><div data-e2e="browse-video-desc">Pagi</div></main>'+
    '<button aria-pressed="false">Favorit</button>',app)
  p.window.videoThumbnail=frame=>frame.id==='primary' ? 'data:image/webp;base64,QUJD' : undefined
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await finishPreviews(app)
  assert.equal(p.records['tt:7312345678901234567']?.video?.thumbnail,'data:image/webp;base64,QUJD')
  assert.equal(requests.length,0)
})

test('TT-03 falls back to a verified TikTok cover without storing the remote URL or using cookies',async t=>{
  const app=extension(),requests=previewLab(app)
  const cover='https://p16-sign-sg.tiktokcdn.com/tos-test/post~tplv-cover.image?x-expires=123'
  const p=nativePage(t,'https://www.tiktok.com/@studio/video/7312345678901234567',
    '<video poster="'+cover+'"></video><button aria-pressed="false">Favorit</button>',app)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await finishPreviews(app)
  assert.deepEqual(requests.map(r=>r.url),[cover])
  assert.equal(requests[0].options.credentials,'omit')
  assert.equal(requests[0].options.referrerPolicy,'no-referrer')
  assert.equal(requests[0].options.redirect,'error')
  assert.ok(!JSON.stringify(p.records).includes('x-expires'))
  assert.equal(p.records['tt:7312345678901234567'].video?.thumbnail,'data:image/webp;base64,QUJD')
})

test('TT-03 opens a legacy TikTok video and fills a matching poster while keeping personal edits',async t=>{
  const app=extension(),requests=previewLab(app)
  const key='tt:7312345678901234567',url='https://www.tiktok.com/@studio/video/7312345678901234567'
  const item=app.records[key]={key,url,source:'TikTok',title:'Lama',author:'@studio',video:{},at:1,note:'Ulangi'}
  const cover='https://p16.tiktokcdn-us.com/tos-test/studio.webp'
  const p=nativePage(t,url,'<link rel="canonical" href="'+url+'"><meta property="og:image" content="'+cover+'">'+
    '<div data-e2e="browse-video-desc">Baru</div>',app)
  const action=app.ctx.sourceAction(item,app.ctx.parsePost(url,'TikTok'))
  assert.equal(action,'openNativePost')
  app.chrome.tabs.create=async()=>({id:34,status:'loading'})
  app.chrome.tabs.sendMessage=async(id,message)=>p.readDetails(message)
  await app.send({action,key},library)
  await app.chrome.tabs.onUpdated.fire(34,{status:'complete'})
  await p.tick()
  await finishPreviews(app)
  assert.deepEqual(requests.map(r=>r.url),[cover])
  assert.equal(p.records[key].title,'Lama')
  assert.equal(p.records[key].note,'Ulangi')
  assert.ok(p.records[key].video.thumbnail)
  assert.equal(app.ctx.sourceAction(p.records[key],app.ctx.parsePost(url,'TikTok')),undefined)
})

test('TT-03 rejects unrelated posters and stale detail metadata',async t=>{
  const app=extension(),requests=previewLab(app)
  const url='https://www.tiktok.com/@studio/video/645'
  for (const previewUrl of ['https://p16.tiktokcdn.com.evil.test/cover.jpg','https://example.com/a.jpg',
      'http://p16.tiktokcdn.com/a.jpg','https://p16.tiktokcdn.com:9999/a.jpg','https://p16.tiktokcdn.com/play.mp4',
      'https://guest@p16.tiktokcdn.com/a.jpg','https://www.tiktok.com/login','https://p16.tiktokcdn.com/avt-avatar.jpg']) {
    await app.ctx.handle({action:'nativePlatformSave',url,key:'tt:645',previewUrl},{url,frameId:0,tab:{id:3}})
  }
  const p=nativePage(t,url,'<link rel="canonical" href="/@other/video/12">'+
    '<meta property="og:image" content="https://p16.tiktokcdn.com/tos-test/other.jpg">'+
    '<button aria-label="Favorit"></button>',app)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await finishPreviews(app)
  assert.equal(requests.length,0)
  assert.equal(app.records['tt:645'].url,url)
})

test('TT-03 TikTok is selectable before the first save and shows the first Favorite in both views',async t=>{
  const app=extension()
  app.chrome.tabs.query=async()=>[{id:5,url:'https://www.tiktok.com/foryou'}]
  const {window}=new JSDOM(read('index.html'),{url:popup,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  loadView(window)
  await window.render()
  const el=id=>window.document.getElementById(id)
  const choose=el('sourceFilter')
  assert.equal(choose.hidden,false)
  assert.equal(choose.querySelector('[value="TikTok"]').hidden,false)
  choose.value='TikTok'
  choose.onchange()
  assert.match(el('list').textContent,/Favorit/)
  const view=await waveView(t,app)
  const filter=view.el('filters').querySelector('[data-source=TikTok]')
  assert.equal(filter.hidden,false)
  filter.click()
  assert.match(view.el('emptyText').textContent,/Favorit/)
  const p=nativePage(t,'https://www.tiktok.com/@demo/video/7289123401234567890',
    '<div data-e2e="browse-video-desc">Jalan sore</div><button aria-pressed="false">Favorit</button>',app)
  app.chrome.tabs.sendMessage=async(id,message)=>p.readDetails(message)
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  await window.render()
  await view.window.refresh()
  assert.equal(choose.value,'TikTok')
  assert.match(el('list').textContent,/Jalan sore/)
  assert.match(view.el('cards').textContent,/Jalan sore/)
  el('syncToggle').click()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(el('nativeSource').textContent,'TikTok · Favorit')
  assert.match(el('nativeStatus').textContent,/Tersimpan di Loot/)
})

test('TT-03 For You matches a nested player to its sibling toolbar and ignores adjacent videos',async t=>{
  const clip=(id,handle)=>'<article data-e2e="recommend-list-item-container">'+
    '<div data-e2e="feed-video-container"><div id="xgwrapper-1-'+id+'"><video></video></div></div>'+
    '<a href="/@'+handle+'"><span data-e2e="video-author-uniqueid">'+handle+'</span></a>'+
    '<div data-e2e="video-desc">Cerita '+handle+'</div>'+
    '<button id="'+handle+'"><span data-e2e="favorite-icon"><svg fill="white"><path/></svg></span>16.2K</button></article>'
  const p=nativePage(t,'https://www.tiktok.com/foryou',
    clip('7289123401234567890','lain')+clip('7289123401234567891','target'))
  p.hit('#target path')
  p.find('#target svg').setAttribute('fill','#FACE15')
  await p.tick()
  const key='tt:7289123401234567891'
  assert.deepEqual(Object.keys(p.records),[key])
  assert.equal(p.records[key].title,'Cerita target')
  assert.equal(p.records[key].url,'https://www.tiktok.com/@target/video/7289123401234567891')
  assert.equal(p.records[key].author,'@target')
  assert.ok(p.records[key].video)
})

test('TT-03 keeps the pre-click direction for localized controls and never saves on press alone',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/@demo/video/7345678901234567890',
    '<button aria-label="Tambahkan ke Favorit. 16,2 rb simpanan"><svg fill="white"><path/></svg></button>')
  const change=(name,color)=>{
    p.find('button').setAttribute('aria-label',name)
    p.find('svg').setAttribute('fill',color)
  }
  p.press('path')
  change('Hapus dari Favorit. 16,2 rb simpanan','#FACE15')
  await p.tick()
  assert.equal(p.sent.length,0)
  p.press('path')
  change('Add to Favorites. 16.2K saves','white')
  p.hit('path')
  await p.tick()
  assert.equal(p.sent.length,0)
  p.press('path')
  change('Remove from Favorites. 16.2K saves','#FACE15')
  p.hit('path')
  await p.tick()
  assert.equal(p.sent.length,1)
  assert.equal(p.sent[0].key,'tt:7345678901234567890')
})

test('TT-03 finds a wrapped unlabeled bookmark between comment and share, without copying a Like or Share',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/foryou',
    '<article data-e2e="recommend-list-item-container"><div data-e2e="feed-video-container">'+
    '<video data-video-id="7289123401234567801"></video></div><div data-e2e="video-desc">Uji video</div><section>'+
    ['like','comment','undefined','share'].map(name=>'<div><button id="'+name+'"><span data-e2e="'+name+'-icon">'+
      '<svg fill="white"><path/></svg></span>16.2K</button></div>').join('')+'</section></article><div role="status"></div>')
  for (const name of ['like','share','undefined']) {
    p.hit('#'+name+' path')
    p.find('#'+name+' svg').setAttribute('fill','#face15')
    await p.tick()
    assert.equal(p.sent.length,name==='undefined' ? 1 : 0)
  }
  assert.equal(p.records['tt:7289123401234567801']?.title,'Uji video')
  assert.equal(p.records['tt:7289123401234567801'].url,'https://www.tiktok.com/share/video/7289123401234567801')
})

test('TT-03 resolves an unmarked feed row only when the adjacent player is unique',async t=>{
  const player=id=>'<div data-e2e="feed-video-container"><video data-aweme-id="'+id+'"></video></div>'
  const toolbar='<div><button data-e2e="like-icon"></button><button data-e2e="comment-icon"></button>'+
    '<button id="save"><svg fill="white"><path/></svg>16.2K</button><button data-e2e="share-icon"></button></div>'
  for (const extra of ['',player('7289123401234567808')]) {
    const p=nativePage(t,'https://www.tiktok.com/foryou',
      '<main><section>'+player('7289123401234567807')+extra+toolbar+'</section></main>')
    p.hit('#save path')
    p.find('#save svg').setAttribute('fill','#face15')
    await p.tick()
    assert.deepEqual(Object.keys(p.records),extra ? [] : ['tt:7289123401234567807'])
  }
})

test('TT-03 ignores unnamed reactions outside the action bar and does not use an adjacent post as a fallback',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/foryou',
    '<main><div><article><a href="/@other/video/7289123401234567808">Other</a>'+
    '<div data-e2e="feed-video-container"><video data-aweme-id="7289123401234567808"></video></div>'+
    '<button id="other"><svg fill="white"></svg>12</button></article>'+
    '<button id="fav" data-e2e="favorite-icon"><svg fill="white"></svg>16.2K</button></div></main>')
  for (const id of ['other','fav']) {
    p.hit('#'+id)
    p.find('#'+id+' svg').setAttribute('fill','#face15')
    await p.tick()
    assert.equal(p.sent.length,0)
  }
})

test('TT-03 refuses conflicting IDs, recycled feed cards, and numeric feed indexes',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/foryou',
    '<article id="one-column-item-33" data-e2e="recommend-list-item-container"><a href="/@creator/video/7289123401234567802"></a>'+
    '<div data-e2e="feed-video-container"><div id="xgwrapper-0-7289123401234567803"><video></video></div></div>'+
    '<button data-e2e="collect-icon" aria-pressed="false"></button></article>')
  const toggle=async during=>{
    p.find('button').setAttribute('aria-pressed','false')
    p.hit('button')
    p.find('button').setAttribute('aria-pressed','true')
    await p.tick(100)
    during?.()
    await p.tick()
  }
  await toggle()
  p.find('a').remove()
  await toggle(()=>{p.find('[id^=xgwrapper]').id='xgwrapper-0-7289123401234567804'})
  p.find('[id^=xgwrapper]').id='xgwrapper-33'
  await toggle()
  assert.equal(p.sent.length,0)
})

test('TT-03 feed recognizes a stable yellow Favorite transition, not a Like, removal or rollback',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/foryou',
    '<article data-e2e="recommend-list-item-container"><div id="xgwrapper-7289123401234567890"><video></video></div>'+
    '<a href="/@contoh" data-e2e="video-author-uniqueid">Contoh</a><div data-e2e="video-desc">Malam</div>'+
    '<button id="like" data-e2e="like-icon"><svg></svg></button>'+
    '<button id="fav"><span data-e2e="favorite-icon"><svg fill="currentColor"><path/></svg></span><strong>123</strong></button></article>')
  const icon=p.find('#fav svg')
  p.hit('#like')
  p.find('#like svg').setAttribute('fill','#face15')
  await p.tick()
  p.hit('#fav path')
  icon.setAttribute('fill','#face15')
  await p.tick(200)
  icon.setAttribute('fill','white')
  await p.tick()
  assert.equal(p.sent.length,0)
  p.hit('#fav path')
  icon.setAttribute('fill','#FACE15')
  await p.tick()
  p.hit('#fav')
  icon.setAttribute('fill','white')
  await p.tick()
  assert.equal(p.sent.length,1)
  assert.equal(p.records['tt:7289123401234567890'].title,'Malam')
})

test('IG-03 opens a legacy byline card once and fills only missing fields from that post',async t=>{
  const app=extension()
  const key='ig:Old', url='https://www.instagram.com/reel/Old/'
  app.records[key]={key,source:'Instagram',url,at:56,note:'Simpan',favorite:true,title:'studio.contoh dan 2 lainnya'}
  const p=nativePage(t,url,'<article><header><a href="/studio.contoh/">studio.contoh</a></header>'+
    '<h1>Belajar menggambar bersama</h1></article>',app)
  const record=app.ctx.normalizeCollectionItem(key,app.records[key])
  const action=app.ctx.sourceAction(record,app.ctx.parsePost(url,'Instagram'))
  assert.equal(action,'openNativePost')
  const opened=[]
  app.chrome.tabs.create=async options=>{ opened.push(options.url); return {id:99,status:'loading'} }
  app.chrome.tabs.sendMessage=async (tab,message)=>{
    assert.equal(tab,99)
    return p.readDetails(message)
  }
  await app.send({action,key},library)
  assert.deepEqual(opened,[url])
  await app.chrome.tabs.onUpdated.fire(99,{status:'complete'})
  await p.tick()
  await new Promise(resolve=>setImmediate(resolve))
  await app.ctx.serialize(async()=>{})
  const item=app.records[key]
  assert.equal(item.author,'@studio.contoh')
  assert.equal(item.title,'Belajar menggambar bersama')
  assert.equal(item.at,56)
  assert.equal(item.note,'Simpan')
  assert.ok(item.favorite)
  assert.equal(app.ctx.sourceAction(item,app.ctx.parsePost(url,'Instagram')),undefined)
})

test('X-03 recovery ignores a different status and never restores a deleted card',async()=>{
  const app=extension()
  const key='x:555',url='https://x.com/ayu/status/555', action='openNativePost'
  app.records[key]={key,url,source:'X',title:url,author:'@ayu',at:9}
  app.chrome.tabs.create=async()=>({id:55,status:'loading'})
  for (const remove of [false,true]) {
    await app.send({action,key},popup)
    if (remove) app.records[key]={removed:true}
    app.chrome.tabs.sendMessage=async()=>({key,url:remove ? url : 'https://x.com/ayu/status/123',title:'Judul lain'})
    await app.chrome.tabs.onUpdated.fire(55,{status:'complete'})
    await new Promise(resolve=>setImmediate(resolve))
    await app.ctx.serialize(async()=>{})
    assert.equal(app.records[key].title,remove ? undefined : url)
  }
  assert.equal(app.records[key].removed,true)
})

test('IG-03 uses the clicked carousel, ignores an existing toast, Unsave and untrusted clicks',async t=>{
  const p=nativePage(t,'https://www.instagram.com/',
    '<article><a href="/p/other/"></a><button aria-label="Remove"></button></article>'+
    '<article><header><a href="/ayu/">Ayu</a></header><a href="/p/Test_1/?img_index=3"><time></time></a>'+
    '<figcaption>Studio keramik</figcaption><div role="button"><svg aria-label="Simpan"></svg></div></article>'+
    '<div role="status">Tersimpan</div>')
  p.find('svg').dispatchEvent(new p.window.MouseEvent('click',{bubbles:true}))
  p.hit('button')
  p.hit('svg')
  await p.tick()
  assert.equal(p.sent.length,0)
  p.hit('svg')
  p.find('svg').setAttribute('aria-label','Hapus dari tersimpan')
  await p.tick()
  p.hit('svg')
  p.find('svg').setAttribute('aria-label','Simpan')
  await p.tick()
  assert.equal(p.sent.length,1)
  const item=p.records['ig:Test_1']
  assert.equal(item.url,'https://www.instagram.com/p/Test_1/')
  assert.equal(item.author,'@ayu')
  assert.equal(item.title,'Studio keramik')
})

test('X-03 follows a replaced bookmark button, excluding quoted statuses and other posts',async t=>{
  const p=nativePage(t,'https://twitter.com/home',
    '<article data-testid="tweet"><a href="/ayu/status/123"><time></time></a>'+
    '<div data-testid="tweetText">Cerita <a href="/z/status/909">kemarin</a></div>'+
    '<div role="link"><a href="/d/status/987"><time></time></a></div>'+
    '<section><button data-testid="bookmark"></button></section></article>'+
    '<article><a href="/lain/status/333"></a><button data-testid="removeBookmark"></button></article>')
  p.hit('button')
  p.find('section').innerHTML='<button data-testid="removeBookmark"></button>'
  await p.tick()
  assert.equal(p.sent.length,1)
  assert.equal(p.records['x:123'].title,'Cerita kemarin')
  assert.equal(p.records['x:123'].url,'https://x.com/ayu/status/123')
  p.hit('button')
  p.find('button').dataset.testid='bookmark'
  await p.tick()
  assert.equal(p.sent.length,1)
})

test('YT-03 connects a detached Watch Later option to the originating card only',async t=>{
  const p=nativePage(t,'https://www.youtube.com/watch?v=aaaaaaaaaaa',
    '<ytd-compact-video-renderer><a id="video-title" href="/watch?v=bbbbbbbbbbb&list=LL">Video lain</a>'+
    '<button id="more" aria-label="More actions"></button></ytd-compact-video-renderer>'+
    '<div role="menuitem">Simpan ke playlist</div><div role="dialog">'+
    '<button id="wl" role="checkbox" aria-checked="false">Tonton nanti</button>'+
    '<button id="list" role="checkbox" aria-checked="false">Belajar</button></div>')
  p.hit('#more')
  p.hit('[role=menuitem]')
  p.hit('#list')
  p.find('#list').setAttribute('aria-checked','true')
  await p.tick(600)
  assert.equal(p.sent.length,0)
  p.hit('#wl')
  p.find('#wl').setAttribute('aria-checked','true')
  await p.tick()
  assert.equal(p.sent.length,1)
  assert.equal(p.records['yt:bbbbbbbbbbb'].title,'Video lain')
  assert.equal(p.records['yt:aaaaaaaaaaa'],undefined)
})

test('TT-03 requires a new positive Favorite signal and drops ambiguous or stale intents',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/foryou',
    '<article><a href="/@ayu/photo/1234567890123456789"></a><div data-e2e="photo-desc">Pantai</div>'+
    '<button><span data-e2e="favorite-icon"></span></button></article><div role="status"></div>')
  p.hit('span')
  p.find('[role=status]').textContent='Added to Favorites'
  await p.tick()
  assert.equal(p.records['tt:1234567890123456789'].title,'Pantai')
  p.hit('span')
  p.find('[role=status]').textContent='Removed from Favorites'
  await p.tick()
  p.find('article').insertAdjacentHTML('beforeend','<a href="/@lain/video/77"></a>')
  p.hit('span')
  p.find('[role=status]').textContent='Added to Favorites'
  await p.tick()
  p.find('a').remove()
  p.hit('span')
  p.window.history.pushState(null,'','/@lain/video/77')
  p.find('[role=status]').textContent='Ditambahkan ke Favorit'
  await p.tick()
  assert.equal(p.sent.length,1)
})

test('TT-03 reads explicit player IDs and upgrades an imported share link without duplicating it',async t=>{
  const p=nativePage(t,'https://www.tiktok.com/foryou',
    '<article data-e2e="recommend-list-item-container"><div data-video-id="4589"></div>'+
    '<a href="/@contoh" rel="author">Contoh</a><div data-e2e="video-desc">Laut</div>'+
    '<button aria-pressed="false">Tambahkan ke Favorit</button></article>')
  const key='tt:4589', url='https://www.tiktok.com/share/video/4589'
  p.records[key]={key,url,title:url,source:'TikTok',at:123,note:'Lihat lagi',video:{}}
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  assert.deepEqual(Object.keys(p.records),[key])
  assert.equal(p.records[key].title,'Laut')
  assert.equal(p.records[key].url,'https://www.tiktok.com/@contoh/video/4589')
  assert.equal(p.records[key].note,'Lihat lagi')
})

test('native platform messages reject mismatched sources, subframes, private windows and forged keys',async()=>{
  const app=extension()
  const save={action:'nativePlatformSave',key:'ig:abcd',url:'https://www.instagram.com/p/abcd/'}
  const sender={url:'https://www.instagram.com/',frameId:0,tab:{id:11}}
  for(const bad of [{frameId:1},{tab:{id:1,incognito:true}},{tab:null},{url:library},
    {url:'https://instagram.com.example/'},{url:'https://x.com/'},{url:'http://instagram.com/'}]) {
    await assert.rejects(app.ctx.handle(save,{...sender,...bad}),/tidak valid/)
  }
  for(const bad of [{key:'ig:something'},{url:'https://www.instagram.com/p/abcd/?s=123'},
    {url:'https://example.com/'},{key:'loot:visionEnabled'}]) {
    await assert.rejects(app.ctx.handle({...save,...bad},sender),/tidak valid/)
  }
  assert.deepEqual(Object.keys(app.records),[])
})

test('native re-save keeps personal data and timestamps, restores Trash, and retires older Web aliases',async()=>{
  const app=extension()
  const url='https://www.youtube.com/watch?v=abcdefghijk', key='yt:abcdefghijk'
  const sender={url:'https://www.youtube.com/',frameId:0,tab:{id:12}}
  const message={action:'nativePlatformSave',key,url,title:'Pelajaran',positionSeconds:80,
    thumbnail:'https://example.com/tracker',note:'forged'}
  const alias='https://youtu.be/abcdefghijk?t=20'
  app.records['web:'+alias]={key:'web:'+alias,url:alias,source:'Web',at:50,title:alias,
    note:'Masih dipelajari',favorite:true,bookmarkIds:['45']}
  await app.ctx.handle(message,sender)
  const item=app.records[key]
  assert.equal(item.at,50)
  assert.equal(item.positionSeconds,20)
  assert.equal(item.title,'Pelajaran')
  assert.equal(item.video.thumbnail,undefined)
  assert.equal(item.note,'Masih dipelajari')
  assert.equal(item.bookmarkIds,undefined)
  assert.deepEqual(Object.keys(app.records),[key])
  app.records[key]={removed:true,removedAt:Date.now(),trash:item}
  await app.ctx.handle({...message,title:'Baru'},sender)
  assert.deepEqual(app.records[key],item)
  assert.ok(app.records[key].favorite)
})

test('YT-03 ignores other playlists, stale menu context and unchecking Watch Later',async t=>{
  const p=nativePage(t,'https://www.youtube.com/watch?v=abcdefghijk',
    '<button id="open">Save</button><div role="dialog">'+
    '<button id="wl" role="checkbox" aria-checked="true">Watch later</button></div><div role="status"></div>')
  p.hit('#open')
  p.find('[role=status]').textContent='Saved to Watch later recipes'
  await p.tick()
  p.hit('#wl')
  p.find('#wl').setAttribute('aria-checked','false')
  await p.tick(22000)
  p.hit('#wl')
  p.find('#wl').setAttribute('aria-checked','true')
  await p.tick()
  assert.equal(p.sent.length,0)
  p.hit('#open')
  p.find('[role=status]').textContent='Saved to Watch later'
  await p.tick()
  assert.equal(p.sent[0].key,'yt:abcdefghijk')
})

test('IG-03 ignores a reverted optimistic save, a failed save and a recycled card',async t=>{
  const p=nativePage(t,'https://www.instagram.com/',
    '<article><a href="/reel/Clip/"></a><button aria-pressed="false">Save</button></article><div role="alert"></div>')
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick(200)
  p.find('button').setAttribute('aria-pressed','false')
  await p.tick()
  p.hit('button')
  p.find('button').setAttribute('aria-pressed','true')
  p.find('[role=alert]').textContent='Failed to save'
  await p.tick()
  p.find('button').setAttribute('aria-pressed','false')
  p.hit('button')
  p.find('a').href='/reel/Other/'
  p.find('button').setAttribute('aria-pressed','true')
  await p.tick()
  assert.equal(p.sent.length,0)
})

function discovery() {
  const ctx=vm.createContext({URL})
  vm.runInContext(read('src/core/scan.js')+';\n'+read('src/intelligence/discovery.js'),ctx)
  return ctx
}

const sharedCaption='Belajar desain dashboard Figma dari awal dengan contoh proyek kalender untuk tim kecil.'

test('ORG-05 only pairs unambiguous cross-platform captions or identical photo previews',()=>{
  const ctx=discovery()
  const a={source:'Facebook',key:'fb:900',url:fb+'posts/900',title:sharedCaption}
  const b={source:'Threads',key:'th:A',...phonePost('A'),title:sharedCaption.toUpperCase().replace(' ','  ')}
  const count=(...items)=>ctx.duplicateSources(items).size
  assert.equal(count(a,b),2)
  assert.equal(count(a,b,{...b,key:'th:B',url:phonePost('B').url}),0)
  assert.equal(count(a,{...a,key:'fb:901',url:fb+'posts/901'}),0)
  for(const changes of [{standalone:true},{url:''},{url:'https://other.example/'},{title:sharedCaption+' lain'},{video:{}}]){
    assert.equal(count(a,{...b,...changes}),0)
  }
  for(const title of ['Bagus banget',sharedCaption+'…',sharedCaption+'...', 'promo '.repeat(20)]){
    assert.equal(count({...a,title},{...b,title}),0)
  }
  assert.equal(count({...a,title:sharedCaption+' https://example.org/A'},{...b,title:sharedCaption+' https://example.org/a'}),0)
  const image='data:image/webp;base64,'+'ABCD'.repeat(200)
  const photo={title:'',image}
  assert.equal(count({...a,...photo},{...b,...photo}),2)
  assert.equal(count({...a,...photo},{...b,...photo,image:image+'ABCD'}),0)
  assert.equal(count({...a,title:'',video:{thumbnail:image}},{...b,title:'',video:{thumbnail:image}}),0)
  assert.equal(count({...a,video:{seconds:40}},{...b,video:{seconds:90}}),0)
})

test('ORG-05 shared links ignore campaign parameters without discarding article IDs, fragments or commentary',()=>{
  const ctx=discovery()
  const a={source:'Facebook',key:'fb:900',url:fb+'posts/900'}
  const b={source:'Threads',key:'th:A',...phonePost('A')}
  const match=(x,y)=>ctx.duplicateSources([{...a,title:x},{...b,title:y}]).size
  const path='https://example.org/article?id=45'
  assert.equal(match(path+'#part',path+'&utm_content=social&fbclid=demo#part'),2)
  assert.equal(match(path,path+'0'),0)
  assert.equal(match(path,path+'#comments'),0)
  assert.equal(match(path,path+'…'),0)
  assert.equal(match('Cek ini '+path,'Baca lagi '+path),0)
  assert.equal(match('https://example.org/','https://example.org/'),0)
  assert.equal(match('https://a:b@example.org/post','https://a:b@example.org/post'),0)
})

test('ORG-05 pairs count once within each time range and an open on either source resets Forgotten Gems',()=>{
  const ctx=discovery()
  vm.runInContext(read('src/intelligence/smart.js'),ctx)
  const now=new Date(2026,11,26,12)
  const a={source:'Facebook',key:'fb:900',url:fb+'posts/900',title:sharedCaption,at:+now}
  const b={source:'Threads',key:'th:A',...phonePost('A'),title:sharedCaption,at:+now}
  const c={source:'Threads',key:'th:B',...phonePost('B'),title:'Figma',at:+now}
  const pairs=ctx.duplicateSources([a,b,c])
  const index=[a,b,c].map(ctx.indexCard)
  const groups=ctx.smartCollections(index,null,pairs)
  const stats=()=>ctx.currentObsessions(index,groups,7,now,pairs)
  assert.equal(stats().total,2)
  assert.equal(stats().rows[0].count,2)
  assert.equal(groups[0].members.size,3)
  b.at-=9*86400000
  assert.equal(stats().previousTotal,1)
  assert.equal(stats().rows[0].previous,1)
  a.at=b.at=+now-45*86400000
  assert.equal(ctx.isForgotten(a,+now,pairs),true)
  b.lastOpenedAt=+now
  assert.equal(ctx.isForgotten(a,+now,pairs),false)
})

test('ORG-05 popup and library keep both originals searchable, count once, split and restore independently',async t=>{
  const app=extension()
  app.chrome.runtime.sendMessage=msg=>app.send(msg,library)
  const saveThreads=()=>app.send({action:'save',...phonePost('A'),title:sharedCaption},threads)
  await app.send({action:'save',url:fb+'posts/900',title:sharedCaption,author:'Studio Taman'})
  await saveThreads()
  const now=Date.now()
  Object.assign(app.records['fb:900'],{at:now-5000,note:'Birch',favorite:true})
  app.records['th:A'].at=now
  const pop=await threadsPopup(t,app)
  const list=pop.document.getElementById('list')
  assert.equal(list.children.length,1)
  assert.equal(list.querySelectorAll('a[href]').length,2)
  assert.equal(list.querySelector('.other-source').href,app.records['fb:900'].url)
  const search=pop.document.getElementById('search')
  search.value='birch'
  pop.renderList()
  assert.equal(list.querySelector('a').href,app.records['fb:900'].url)
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const el=id=>window.document.getElementById(id)
  const cards=el('cards')
  loadView(window)
  await window.refresh()
  assert.equal(cards.children.length,1)
  assert.equal(cards.querySelector('.other-source').href,app.records['fb:900'].url)
  assert.equal(cards.querySelector('.content').href,phonePost('A').url)
  assert.ok(el('smart').hidden)
  el('gallery').click()
  el('favorites').click()
  assert.equal(cards.querySelector('.content').href,app.records['fb:900'].url)
  assert.equal(cards.querySelector('.other-source'),null)
  el('favorites').click()
  el('selectMode').click()
  assert.equal(cards.children.length,2)
  el('cancelSelect').click()
  await cards.querySelector('.standalone').onclick()
  assert.equal(cards.children.length,2)
  await saveThreads()
  await window.refresh()
  assert.equal(cards.children.length,2)
  const backup=await app.send({action:'exportCollection'},library)
  const copy=extension()
  await copy.send({action:'restoreCollection',backup},library)
  assert.equal(copy.records['th:A'].standalone,true)
  assert.equal(copy.records['fb:900'].note,'Birch')
  await cards.querySelector('.standalone').onclick()
  assert.equal(cards.children.length,1)
  await app.send({action:'trashItems',keys:['th:A']},library)
  await window.refresh()
  assert.equal(cards.querySelector('.content').href,app.records['fb:900'].url)
  assert.equal(cards.querySelector('.other-source'),null)
  await app.send({action:'restoreItems',keys:['th:A']},library)
  await window.refresh()
  assert.equal(cards.children.length,1)
  assert.ok(cards.querySelector('.other-source'))
})

test('ORG-03 Smart Collections find shared subjects, places and tags across sources without copies',()=>{
  const ctx=discovery()
  vm.runInContext(read('src/intelligence/smart.js'),ctx)
  const saves=[
    {key:'a',source:'Facebook',title:'Ramen enak di Jakarta',tags:['Foodies']},
    {key:'b',source:'Threads',title:'Best ramen spots in JKT #foodies #Foodies'},
    {key:'c',source:'Web',title:'Ramen Osaka #foodies'},
    {key:'d',source:'Web',title:'Kafe anime di Jakarta',note:'ramen'},
    {key:'e',source:'Threads',title:'Anime cafe in Bandung #solo #solo'},
    {key:'f',source:'Threads',title:'Ramen Jakarta #foodies',topics:[]},
    {key:'g',source:'Threads',title:'Ramen Jakarta #foodies',topics:['Musik']},
    {key:'h',source:'Facebook',title:'Lari pagi',tags:['Foodies']}
  ]
  const original=JSON.stringify(saves)
  const groups=ctx.smartCollections(saves.map(ctx.indexCard))
  const members=name=>[...groups.find(group=>group.name===name).keys]
  assert.deepEqual(members('Ramen di Jakarta'),['a','b'])
  assert.deepEqual(members('Ramen'),['a','b','c'])
  assert.deepEqual(members('Foodies'),['a','b','c','h'])
  assert.deepEqual(members('Kafe anime'),['d','e'])
  assert.equal(new Set(groups.map(g=>[...g.keys].join())).size,groups.length)
  assert.ok(groups.every(g=>g.keys.size>=2))
  assert.equal(ctx.smartCollections([ctx.indexCard(saves[4])]).length,0)
  assert.equal(JSON.stringify(saves),original)
})

test('ORG-03 prioritizes distinct suggestions and keeps the selected collection when collapsed',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const el=id=>window.document.getElementById(id)
  const visible=()=>[...el('smartGroups').children]
  for (const [i,title] of ['Ramen Jakarta','Ramen JKT','Ramen Osaka','Figma','UI design','Game indie','Indie game','Meme kucing','Funny cat'].entries()) {
    await app.send({action:'save',url:fb+'posts/'+(100+i),title})
  }
  loadView(window)
  await window.refresh()
  assert.equal(visible().length,3)
  assert.ok(visible().some(button=>button.dataset.id==='ramen di jakarta'))
  assert.ok(!visible().some(button=>button.dataset.id==='ramen'))
  el('smartMore').click()
  assert.ok(visible().length>3)
  visible().find(button=>button.dataset.id==='ramen').click()
  el('smartMore').click()
  assert.equal(visible().length,3)
  assert.equal(el('smartGroups').querySelector('[aria-pressed=true]').dataset.id,'ramen')
  assert.equal(el('cards').children.length,3)
  el('gallery').click()
  assert.equal(el('cards').children.length,3)
  el('smartGroups').querySelector('[aria-pressed=true]').click()
  assert.equal(el('cards').children.length,9)
})

test('ORG-03 smart filters follow edits, sync, selection, search, Random Loot and Trash',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  window.HTMLDialogElement.prototype.close=function(){this.open=false}
  const el=id=>window.document.getElementById(id)
  const group=()=>[...el('smartGroups').children].find(b=>b.textContent.includes('Ramen'))
  await app.send({action:'save',url:fb+'posts/42',title:'Ramen spesial'})
  await app.send({action:'save',url:fb+'posts/43',title:'Belajar desain'})
  loadView(window)
  await window.refresh()
  assert.ok(el('smart').hidden)
  await app.send({action:'save',...phonePost('A'),title:'Ramen kuah'},threads)
  await window.refresh()
  group().click()
  assert.equal(el('cards').children.length,2)
  el('filters').querySelector('[data-source="Threads"]').click()
  assert.equal(el('cards').children.length,1)
  el('random').click()
  assert.equal(el('pickCard').querySelector('a').href,phonePost('A').url)
  el('pick').close()
  el('filters').firstElementChild.click()
  el('query').value='spesial'
  el('query').oninput()
  assert.equal(el('cards').children.length,1)
  el('query').value=''
  el('query').oninput()
  el('selectMode').click()
  el('selectAll').click()
  assert.equal(el('selectedCount').textContent,'2 dipilih')
  await app.send({action:'editTopics',key:'th:A',topics:[]},library)
  await window.refresh()
  assert.equal(el('selectedCount').textContent,'2 dipilih')
  assert.equal(el('hiddenCount').textContent,'1 di luar filter.')
  assert.equal(el('cards').children.length,1)
  await app.send({action:'trashItems',keys:['fb:42']},library)
  await window.refresh()
  assert.equal(el('cards').children.length,0)
  assert.equal(el('random').disabled,true)
  el('reset').click()
  assert.ok(el('smart').hidden)
  assert.equal(el('cards').children.length,2)
  await app.send({action:'restoreItems',keys:['fb:42']},library)
  await app.send({action:'editTopics',key:'th:A',topics:null},library)
  await window.refresh()
  assert.ok(group())
  el('trashToggle').click()
  assert.ok(el('smart').hidden)
})

test('ORG-04 Current Obsessions counts distinct recent saves, compares local dates and skips duplicate sets',()=>{
  const ctx=discovery()
  vm.runInContext(read('src/intelligence/smart.js'),ctx)
  const now=new Date(2026,0,4,14)
  const offset=days=>+new Date(2026,0,4+days)
  const saves=[
    ['Ramen Jakarta #ramen #ramen',offset(0)],
    ['Ramen JKT',offset(-6)],
    ['Ramen Jakarta',offset(-5)],
    ['Ramen Jakarta',offset(-6)-1],
    ['Ramen Jakarta',offset(-13)],
    ['Ramen Jakarta',offset(-13)-1],
    ['Ramen Jakarta',offset(1)],
    ['Anime',offset(-2)],['Anime',offset(-1)],
    ['Game',offset(-3)],['Game',offset(-4)],['Game',offset(-7)],
    ['Kopi',offset(-1)],['Anime',offset(-30)],['Anime',offset(-29)],
    ['Figma',offset(-75)],['Figma',offset(-70)]
  ].map(([title,at],i)=>({key:String(i),source:['Facebook','Threads','Web'][i%3],title,at,sortAt:+now,lastOpenedAt:+now}))
  const original=JSON.stringify(saves)
  const index=saves.map(ctx.indexCard)
  const groups=ctx.smartCollections(index)
  const week=ctx.currentObsessions(index,groups,7,now)
  assert.equal(week.total,8)
  assert.equal(week.previousTotal,3)
  const summary=stats=>Array.from(stats.rows,r=>[r.group.name,r.count,r.previous])
  assert.deepEqual(summary(week),[['Ramen di Jakarta',3,2],['Anime',2,0],['Game',2,1]])
  const month=ctx.currentObsessions(index,groups,30,now)
  // At equal frequency, the larger increase from the preceding period comes first.
  assert.deepEqual(summary(month),[['Ramen di Jakarta',6,0],['Game',3,0],['Anime',3,1]])
  assert.equal(ctx.currentObsessions(index,groups,7,new Date(2027,3,5)).rows.length,0)
  assert.equal(JSON.stringify(saves),original)
})

test('ORG-04 a topic opens recent posts, keeps source and search, and follows corrections and Trash',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const el=id=>window.document.getElementById(id)
  const rows=()=>[...el('smartGroups').children]
  const period=value=>{ el('period').value=value; el('period').onchange() }
  const count=()=>el('cards').children.length
  for (const id of ['A','B','C']) {
    await app.send({action:'save',...phonePost(id),title:'Desain Figma '+(id==='A'?'prototipe':id)},threads)
  }
  app.records['th:C'].at=+new Date(new Date().setDate(new Date().getDate()-12))
  await app.send({action:'save',url:fb+'posts/71',title:'Figma dashboard'})
  await app.send({action:'save',url:fb+'posts/72',title:'Belajar gitar'})
  loadView(window)
  await window.refresh()
  assert.ok(el('smartInsight').hidden)
  assert.equal(el('period').parentElement,el('smartPeriod'))
  assert.equal(el('period').value,'')
  assert.equal(el('openWrapped').parentElement.tagName,'NAV')
  assert.equal(el('openWrapped').textContent,'Rekap')
  assert.equal(el('compact').textContent.trim(),'Daftar')
  period('7')
  assert.match(rows()[0].getAttribute('aria-label'),/Desain UI\/UX.*3 simpanan/)
  assert.match(el('smartInsight').textContent,/3 dari 4 simpanan.*sebelumnya ada 1/)
  assert.equal(count(),4)
  period('30')
  assert.match(rows()[0].getAttribute('aria-label'),/4 simpanan/)
  assert.doesNotMatch(el('smartInsight').textContent,/sebelumnya|pembanding/)
  assert.equal(count(),5)
  period('7')
  el('filters').querySelector('[data-source="Threads"]').click()
  assert.match(el('smartInsight').textContent,/2 dari 2 simpanan/)
  rows()[0].click()
  assert.equal(el('period').value,'7')
  assert.equal(el('smartGroups').querySelector('[aria-pressed=true]').dataset.id,'desain ui ux')
  assert.equal(window.document.activeElement.dataset.id,'desain ui ux')
  assert.equal(count(),2)
  el('query').value='prototipe'
  el('query').oninput()
  assert.equal(count(),1)
  assert.match(el('smartInsight').textContent,/1 dari 1 simpanan membahas Desain UI\/UX/)
  assert.doesNotMatch(el('smartInsight').textContent,/sebelumnya/)
  el('query').value=''
  el('query').oninput()
  el('gallery').click()
  el('selectMode').click()
  el('selectAll').click()
  assert.equal(el('selectedCount').textContent,'2 dipilih')
  await app.send({action:'editTopics',key:'th:A',topics:[]},library)
  await app.send({action:'trashItems',keys:['th:B']},library)
  await window.refresh()
  assert.equal(count(),0)
  assert.equal(el('selectedCount').textContent,'1 dipilih')
  assert.equal(el('hiddenCount').textContent,'1 di luar filter.')
  el('reset').click()
  el('cancelSelect').click()
  period('7')
  assert.match(el('smartInsight').textContent,/Belum ada topik/)
  period('30')
  assert.equal(rows().length,1)
  el('trashToggle').click()
  assert.ok(el('smart').hidden)
  assert.ok(el('period').closest('#advanced'))
  el('trashToggle').click()
  assert.equal(count(),4)
})

test('LIB-05 forgotten links use save and last open times, rotating by local date without writes',()=>{
  const {isForgotten,dailyGem}=discovery()
  const day=86400000
  const today=new Date(2026,11,26,12)
  const cutoff=+today-30*day
  const item={key:'th:A',source:'Threads',...phonePost('A'),at:cutoff}
  assert.equal(isForgotten(item,+today),true)
  assert.equal(isForgotten({...item,at:cutoff+1},+today),false)
  assert.equal(isForgotten({...item,lastOpenedAt:cutoff+1},+today),false)
  assert.equal(isForgotten({...item,lastOpenedAt:cutoff},+today),true)
  assert.equal(isForgotten({...item,url:''},+today),false)
  const pool=['a','b','c']
  assert.equal(dailyGem([],today),undefined)
  assert.equal(dailyGem(pool,today),dailyGem(pool,new Date(2026,11,26,23)))
  assert.notEqual(dailyGem(pool,today),dailyGem(pool,new Date(2026,11,27,0)))
  assert.deepEqual(pool,['a','b','c'])
})

test('LIB-05 only Loot pages record opens, keeping local history through sync and Trash but outside JSON',async()=>{
  const app=startup()
  const key='th:Gem'
  const save=()=>app.send({action:'save',...phonePost('Gem')},threads)
  await save()
  const at=app.records[key].at
  const message={action:'markOpened',key,at}
  assert.ok((await app.send(message,threads)).error)
  await app.send({...message,at:at-1},library)
  assert.equal(app.records[key].lastOpenedAt,undefined)
  await app.send(message,popup)
  const opened=app.records[key].lastOpenedAt
  assert.ok(opened>=at)
  await save()
  assert.equal(app.records[key].lastOpenedAt,opened)
  assert.equal((await app.send({action:'exportCollection'},library)).items[0].lastOpenedAt,undefined)
  await app.send({action:'trashItems',keys:[key]},library)
  await app.send(message,library)
  assert.ok(app.records[key].removed)
  await app.send({action:'restoreItems',keys:[key]},library)
  assert.equal(app.records[key].lastOpenedAt,opened)
  await app.send({action:'save',url:fb+'posts/912',title:'Gem'})
  app.chrome.tabs.create=async()=>{throw Error('blocked')}
  assert.ok((await app.send({action:'openPost',key:'fb:912'},library)).error)
  assert.equal(app.records['fb:912'].lastOpenedAt,undefined)
})

test('LIB-05 daily suggestion opens directly, respects filters, selection, Random Loot and empty state',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const el=id=>window.document.getElementById(id)
  let pending
  app.chrome.runtime.sendMessage=m=>pending=app.send(m,library)
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  window.HTMLDialogElement.prototype.close=function(){this.open=false}
  const old=Date.now()-60*86400000
  for (const id of ['A','B','C','D','E']) {
    await app.send({action:'save',...phonePost(id)},threads)
    if (id==='A'||id==='B') app.records['th:'+id].at=old
  }
  loadView(window)
  await window.refresh()
  const featured=el('gemSpot').querySelector('a')
  assert.equal(el('gemSpot').hidden,false)
  assert.match(featured.href,/post\/[AB]$/)
  const first=featured.href
  el('nextGem').click()
  const second=el('gemSpot').querySelector('a')
  assert.notEqual(second.href,first)
  second.dispatchEvent(new window.MouseEvent('auxclick',{button:1}))
  await pending
  await window.refresh()
  assert.equal(el('gemSpot').querySelector('a').href,first)
  assert.ok(el('nextGem').hidden)
  el('allGems').click()
  assert.ok(el('gemSpot').hidden)
  assert.equal(el('cards').children.length,1)
  el('gallery').click()
  el('random').click()
  assert.equal(el('pickCard').querySelector('a').href,first)
  el('pick').close()
  el('selectMode').click()
  el('selectAll').click()
  assert.equal(el('selectedCount').textContent,'1 dipilih')
  await app.send({action:'trashItems',keys:['th:'+first.slice(-1)]},library)
  await window.refresh()
  assert.equal(el('cards').children.length,0)
  assert.match(el('emptyText').textContent,/30 hari/)
  assert.equal(el('selectedCount').textContent,'0 dipilih')
  el('reset').click()
  assert.equal(el('cards').children.length,4)
  el('trashToggle').click()
  assert.ok(el('gems').hidden)
  assert.ok(el('gemSpot').hidden)
})

test('LIB-02 random picks respect search, platform, topic, empty and single results',()=>{
  const {indexCard,searchCards,drawLoot}=discovery()
  const old=Date.now()-50*86400000
  const index=[
    {key:'one',source:'Threads',title:'Kafe di Bandung',at:old},
    {key:'two',source:'Threads',title:'Kafe di Jakarta',at:Date.now()},
    {key:'three',source:'Facebook',title:'Kafe di Bandung',at:old}
  ].map(indexCard)
  const subset=searchCards(index,'Bandung','Threads','Kuliner')
  assert.equal(subset.length,1)
  assert.equal(drawLoot(subset,'one').item.key,'one')
  assert.equal(drawLoot([]),undefined)
  assert.equal(drawLoot(index,'one',()=>0).item.key,'three')
  assert.equal(drawLoot(index,'three',()=>0).item.key,'one')
})

test('ORG-01 Indonesian and English topics support corrections, recapture and restore',async()=>{
  const {automaticTopics,indexCard}=discovery()
  for(const title of ['Kafe anime di Bandung','Anime coffee shop']){
    assert.deepEqual([...automaticTopics({title})],['Kuliner','Tempat','Anime'])
  }
  const app=extension()
  for(const [url,key,origin] of [[fb+'posts/42','fb:42',fb],[phonePost('B').url,'th:B',threads]]){
    const message={action:'save',url,title:'Kafe anime'}
    await app.send(message,origin)
    const edit=topics=>app.send({action:'editTopics',key,topics},library)
    await edit(['Desain'])
    await app.send(message,origin)
    assert.deepEqual([...indexCard(app.records[key]).labels],['Desain'])
    assert.equal(app.records[key].title,'Kafe anime')
    assert.ok((await edit(['invalid'])).error)
    const backup=await app.send({action:'exportCollection'},library)
    const target=extension()
    await target.send({action:'restoreCollection',backup},library)
    assert.deepEqual(target.records[key].topics,['Desain'])
    await edit([])
    assert.equal(indexCard(app.records[key]).labels.length,0)
    await edit(null)
    assert.ok(indexCard(app.records[key]).labels.includes('Anime'))
  }
})

test('SUM-01 canSummarize, segmentation, deduplication and lexical fallback',()=>{
  const ctx=vm.createContext({URL})
  vm.runInContext(['src/core/scan.js','src/intelligence/discovery.js','src/intelligence/summary.js'].map(read).join(';\n'),ctx)
  assert.equal(ctx.canSummarize({source:'Web',title:'Pendek banget'}),false)
  assert.equal(ctx.canSummarize({source:'Web',title:'A'.repeat(145)}),true)
  assert.equal(ctx.canSummarize({source:'Threads',title:'Catatan dua blok yang cukup panjang untuk ringkasan.',
    note:'Tambahan catatan pribadi agar total panjang melewati seratus karakter.'}),true)
  const item={
    source:'Threads',
    title:'Kunjungi Jl. Sudirman No. 12 pukul 08.30 untuk mencoba menu baru dengan harga Rp 25.000 per porsi. Promo berlaku setiap akhir pekan hingga bulan depan. Jangan lupa cek https://example.org/ramen?utm=1 untuk reservasi tempat.',
    ocrText:'https://spam.example/link\n#ramen #jakarta\n- Menu ramen pedas kuah kental disajikan hangat dengan telur setengah matang.\nMenu ramen pedas kuah kental disajikan hangat dengan telur setengah matang!\nParkir motor tersedia di halaman belakang dekat pintu masuk utama.',
    visualLabels:['ramen']
  }
  assert.equal(ctx.canSummarize(item),true)
  const input=ctx.collectSummaryInput(item)
  assert.deepEqual([...input.domains],['example.org','spam.example'])
  assert.deepEqual([...input.visualLabels],['ramen'])
  assert.deepEqual([...input.sources],['Teks postingan','Teks gambar'])
  const units=Array.from(ctx.splitSummaryUnits(input.blocks),u=>u.text)
  assert.ok(units.some(u=>u.includes('Jl. Sudirman No. 12') && u.includes('08.30') && u.includes('Rp 25.000')))
  assert.ok(!units.some(u=>/^https?:\/\//.test(u) || /^#/.test(u)))
  assert.equal(units.filter(u=>u.includes('telur setengah matang')).length,1)
  const chosen=Array.from(ctx.lexicalSummarize(ctx.splitSummaryUnits(input.blocks),2))
  assert.equal(chosen.length,2)
  assert.ok(chosen[0]<chosen[1])
})

test('SUM-01 semantic-worker summarizes sentences with assets/potion.bin without disturbing search vectors',async()=>{
  const data=fs.readFileSync('assets/potion.bin')
  const posted=[]
  const selfObj={postMessage:msg=>posted.push(msg)}
  const ctx=vm.createContext({
    TextDecoder,self:selfObj,
    fetch:async()=>({ok:true,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.length)})
  })
  vm.runInContext(read('semantic-worker.js'),ctx)
  const docs=[['Train station and railway tickets','',''],['Tips mengatur keuangan bulanan','','']]
  await selfObj.onmessage({data:{id:1,query:'transportasi umum',documents:docs}})
  const beforeScores=Array.from(posted[0].scores)
  const sentences=[
    'Panduan mengatur anggaran belanja bulanan dimulai dari mencatat semua pengeluaran harian.',
    'Mencatat pengeluaran harian membantu menyusun anggaran belanja bulanan dengan lebih disiplin.',
    'Sisihkan dana darurat sebesar dua puluh persen sebelum membeli kebutuhan sekunder.',
    'Gunakan rekening terpisah untuk tabungan pendidikan dan biaya perjalanan akhir tahun.',
    'Evaluasi tagihan langganan digital setiap awal bulan agar tidak ada biaya tersembunyi.'
  ]
  await selfObj.onmessage({data:{id:2,action:'summarize',sentences,count:3}})
  const indices=Array.from(posted[1].indices)
  assert.equal(indices.length,3)
  assert.deepEqual(indices,[...indices].sort((a,b)=>a-b))
  assert.equal(new Set(indices).size,3)
  // Follow-up search without documents must still score against the intact search store.
  await selfObj.onmessage({data:{id:3,query:'transportasi umum'}})
  assert.deepEqual(Array.from(posted[2].scores),beforeScores)
})

test('SUM-01 uses Chrome Built-in Summarizer when available, skips downloadable and falls back on error',async()=>{
  const makeCtx=summarizer=>{
    const ctx=vm.createContext({URL,Summarizer:summarizer,setTimeout,clearTimeout})
    vm.runInContext(['src/core/scan.js','src/intelligence/discovery.js','src/intelligence/summary.js'].map(read).join(';\n'),ctx)
    return ctx.createCardSummarizer()
  }
  const item={
    source:'Web',
    title:'Langkah pertama adalah menyiapkan bahan segar sebelum memasak di dapur rumah. Langkah kedua memanaskan kuah kaldu dengan api kecil selama tiga puluh menit penuh. Langkah ketiga menambahkan mie dan topping favorit sesuai selera keluarga. Langkah keempat menyajikan selagi hangat bersama sambal pilihan.'
  }
  let created=0,destroyed=0
  const ok=await makeCtx({
    availability:async()=>'available',
    create:async()=>{created++; return {summarize:async()=>'- **Siapkan bahan segar**\n- Masak kuah 30 menit\n- Tambah topping',destroy:()=>{destroyed++}}}
  }).summarize(item)
  assert.equal(ok.engine,'browser')
  assert.equal(created,1)
  assert.equal(destroyed,1)
  assert.deepEqual([...ok.points],['Siapkan bahan segar','Masak kuah 30 menit','Tambah topping'])

  let downloadCalls=0
  const dl=await makeCtx({
    availability:async()=>'downloadable',
    create:async()=>{downloadCalls++; throw Error('must not download')}
  }).summarize(item)
  assert.equal(downloadCalls,0)
  assert.equal(dl.engine,'lexical')
  assert.match(dl.browserNote,/belum siap/i)

  const err=await makeCtx({
    availability:async()=>'available',
    create:async()=>{throw Error('boom')}
  }).summarize(item)
  assert.equal(err.engine,'lexical')
  assert.ok(err.points.length>=1)
})

test('SUM-01 library menu, dialog, XSS-safe rendering, copy, save-to-note draft and worker disposal',async t=>{
  const app=extension(Date,(chrome,event)=>{chrome.storage.onChanged=event()})
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  window.HTMLDialogElement.prototype.close=function(){this.open=false}
  const copied=[]
  Object.defineProperty(window.navigator,'clipboard',{value:{writeText:async text=>{copied.push(text)}},configurable:true})
  const workers=[]
  window.Worker=class {
    constructor(){this.terminated=false; workers.push(this)}
    postMessage(msg){
      if(msg.action==='summarize') setTimeout(()=>this.onmessage?.({data:{id:msg.id,indices:[0,2,3]}}),0)
    }
    terminate(){this.terminated=true}
  }
  const longItem={
    source:'Threads',key:'th:Long',url:threads+'@dev/post/Long',at:200,
    note:'Catatan awal.',
    ocrText:'Poin satu tentang <img src=x onerror=alert(1)> dalam gambar tangkapan layar.\nPoin kedua menjelaskan langkah pengaturan dasar ekstensi.\nPoin ketiga membahas pencadangan koleksi lokal secara berkala.\nPoin keempat mengingatkan uji coba sebelum menghapus kartu.'
  }
  const shortItem={source:'Web',key:'web:https://example.org/short',url:'https://example.org/short',title:'Link singkat',at:100}
  Object.assign(app.records,{[longItem.key]:longItem,[shortItem.key]:shortItem})
  loadView(window)
  await window.refresh()
  const el=id=>window.document.getElementById(id)
  const cards=el('cards').children
  assert.ok(cards[0].querySelector('.summarize'))
  assert.equal(cards[1].querySelector('.summarize'),null)
  cards[0].querySelector('.summarize').click()
  await new Promise(resolve=>setTimeout(resolve,30))
  assert.equal(el('summaryDialog').open,true)
  assert.equal(el('summaryEngine').textContent,'Ekstraktif lokal (AI)')
  assert.equal(el('summaryPoints').children.length,3)
  assert.equal(el('summaryPoints').querySelector('img'),null)
  assert.match(el('summaryPoints').children[0].textContent,/<img src=x/)
  el('copySummary').click()
  await new Promise(resolve=>setTimeout(resolve,10))
  assert.equal(copied.length,1)
  assert.match(copied[0],/^• /)
  el('saveSummaryNote').click()
  assert.equal(workers[0].terminated,true)
  assert.equal(el('summaryDialog').open,false)
  assert.equal(el('noteDialog').open,true)
  assert.match(el('personalNote').value,/^Catatan awal\.\n\n• /)
  assert.equal(el('saveNote').disabled,false)
})

test('PERF-17 fast paths, bitmask topics, lazy search index and smart hints preserve parity',()=>{
  const ctx=discovery()
  vm.runInContext(read('src/intelligence/smart.js'),ctx)
  // Canonical fast path vs fallback cases for parsePost and threadsAuthor.
  const thUrl='https://www.threads.net/@dev.id/post/Abc_123/'
  const thParsed=ctx.parsePost(thUrl,'Threads')
  assert.deepEqual({...thParsed},{key:'th:Abc_123',url:'https://www.threads.com/@dev.id/post/Abc_123',kind:'post'})
  assert.equal(ctx.threadsAuthor(thUrl,thParsed),'@dev.id')
  assert.equal(ctx.threadsAuthor('https://WWW.THREADS.COM/@upper/post/XYZ?ref=1'),'@upper')
  assert.deepEqual({...ctx.parsePost('https://m.facebook.com/groups/dev.id/permalink/9988/','Facebook')},
    {key:'fb:9988',url:'https://www.facebook.com/groups/dev.id/permalink/9988',kind:'post',parentKey:undefined})
  assert.equal(ctx.parsePost('https://www.facebook.com/groups/../posts/123','Facebook')?.key,'fb:123')
  assert.equal(ctx.parsePost('https://www.facebook.com/groups/../posts/123','Facebook')?.url,'https://www.facebook.com/posts/123')
  assert.equal(ctx.parsePost('https://www.facebook.com/groups/dev.id/posts/123?ref=share','Facebook')?.key,'fb:123')
  assert.equal(ctx.parsePost('https://www.facebook.com/watch/?v=42','Facebook')?.kind,'media')
  assert.equal(ctx.parsePost('https://example.org/page','Web')?.key,'web:https://example.org/page')

  // Bitmask automaticTopics ordering matches topicRules definition order.
  const multi={source:'Web',author:'github',title:'Ramen di café Tokyo, tutorial desain anime meme',tags:['#kucing']}
  const rules=vm.runInContext('vocabulary',ctx)
  const norm=ctx.normalizeText([multi.title,multi.author,...multi.tags].join(' ')).split(' ')
  const expectedTopics=rules.filter(([,words])=>words.some(w=>norm.includes(w))).map(([name])=>name)
  assert.deepEqual([...ctx.automaticTopics(multi)],[...expectedTopics])
  assert.ok(expectedTopics.length>=5)

  // Lazy prepareCard + searchCards parity vs eager indexCard across ASCII, accents, synonyms, IDs and semantic fallback.
  const now=1760000000000
  const records={
    'web:https://example.org/cafe':{key:'web:https://example.org/cafe',source:'Web',url:'https://example.org/cafe',title:'Kunjungi café dan résumé desain',at:now-1000},
    'web:https://example.org/cat':{key:'web:https://example.org/cat',source:'Web',url:'https://example.org/cat',title:'Funny cat wearing helmet at work',at:now-2000},
    'th:A':{key:'th:A',source:'Threads',url:threads+'@chef/post/A',title:'Ramen Jakarta spesial arsip99x',at:now-3000},
    'fb:55':{key:'fb:55',source:'Facebook',url:fb+'groups/food/posts/55',title:'Ramen JKT favorit #kuliner',group:'Foodies',at:now-4000},
    'th:B':{key:'th:B',source:'Threads',url:threads+'@plain/post/B',title:'Catatan singkat tanpa kecocokan',at:now-5000}
  }
  const store=ctx.createCollectionStore({withTrash:true,withSmartHints:true})
  const diff=store.replace(records,now)
  assert.equal(diff.smartHints.size,5)
  assert.ok(store.activeIndex.every(c=>c.text===null && c.terms===null))
  const eager=ctx.collectionItems(records).map(ctx.indexCard)
  const smartLazy=ctx.createSmartIndex()
  smartLazy.reset(store.activeIndex,store.pairs,diff.smartHints)
  const smartGot=Array.from(smartLazy.rank(),g=>[g.id,g.priority,[...g.keys].sort(),[...g.members].sort()])
  const smartExp=Array.from(ctx.smartCollections(eager,undefined,store.pairs),g=>[g.id,g.priority,[...g.keys].sort(),[...g.members].sort()])
  assert.deepEqual(smartGot,smartExp)

  // Unfiltered search keeps text/terms null.
  assert.deepEqual(Array.from(ctx.searchCards(store.activeIndex,''),c=>c.item.key),Array.from(eager,c=>c.item.key))
  assert.ok(store.activeIndex.every(c=>c.text===null && c.terms===null))

  // Non-matching ASCII identifier and non-synonym term leave card.terms null while still matching semantic fallback.
  const nowDate=new Date(now)
  const scores=new Map([['th:B',0.91]])
  assert.deepEqual(Array.from(ctx.searchCards(store.activeIndex,'arsip99x','','',nowDate,scores),c=>c.item.key),['th:A'])
  assert.equal(store.getActiveCard('th:B').terms,null)
  assert.deepEqual(Array.from(ctx.searchCards(store.activeIndex,'unrelatedword','','',nowDate,scores),c=>c.item.key),['th:B'])
  assert.equal(store.getActiveCard('th:B').terms,null)

  for(const q of ['cafe','resume','kucing helm','cat','arsip99x','ramen jakarta','kuliner','zzznomatch']){
    const got=Array.from(ctx.searchCards(store.activeIndex,q,'','',nowDate,scores),c=>[c.item.key,Boolean(c.semantic)])
    const exp=Array.from(ctx.searchCards(eager,q,'','',nowDate,scores),c=>[c.item.key,Boolean(c.semantic)])
    assert.deepEqual(got,exp,'query: '+q)
  }
})

test('PERF-18 compact encoder, packed Int8 vectors and idle/hidden worker release',async t=>{
  const data=fs.readFileSync('assets/potion.bin')
  const buf=data.buffer.slice(data.byteOffset,data.byteOffset+data.length)
  const ctx=vm.createContext({TextDecoder})
  vm.runInContext(read('semantic-worker.js'),ctx)
  const embed=ctx.createEncoder(buf)

  // Build a tiny synthetic LOOTVEC1 buffer to test corrupt/truncated vocab guards strictly.
  const badBuf=(size,vocab)=>{
    const head=16+size*8+size*128
    const out=new Uint8Array(head+vocab.length)
    out.set(Buffer.from('LOOTVEC1'),0)
    const dv=new DataView(out.buffer)
    dv.setUint32(8,size,true)
    dv.setUint32(12,256,true)
    out.set(Buffer.from(vocab,'ascii'),head)
    return out.buffer
  }
  assert.throws(()=>ctx.createEncoder(new ArrayBuffer(8)))
  assert.throws(()=>ctx.createEncoder(badBuf(2,'')))
  assert.throws(()=>ctx.createEncoder(badBuf(2,'_a')))
  assert.throws(()=>ctx.createEncoder(badBuf(2,'_a\n_b\n')))
  assert.throws(()=>ctx.createEncoder(badBuf(2,'_a\n_b\n_c')))

  // Compare compact encoder outputs against a fresh Float32 reference encoder using string Map.
  const refEmbed=(buffer=>{
    const dv=new DataView(buffer),size=dv.getUint32(8,true),dims=dv.getUint32(12,true)
    const scores=new Float32Array(buffer,16,size),scales=new Float32Array(buffer,16+size*4,size)
    const weights=new Uint8Array(buffer,16+size*8,size*dims/2)
    const tokens=new TextDecoder().decode(new Uint8Array(buffer,weights.byteOffset+weights.byteLength)).split('\n')
    const vocab=new Map(); let longest=0
    for(let i=0;i<size;i++){vocab.set(tokens[i],i); longest=Math.max(longest,tokens[i].length)}
    const add=(vec,id)=>{const o=id*dims/2,s=scales[id]; for(let i=0;i<dims;i+=2){const p=weights[o+i/2]; vec[i]+=((p&15)-8)*s; vec[i+1]+=((p>>4)-8)*s}}
    return text=>{
      const v=new Float32Array(dims)
      for(const w of (text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').match(/[a-z]+/g)||[])){
        if(w.length>48) continue
        const s='_'+w,whole=vocab.get(s)
        if(whole!==undefined){add(v,whole);continue}
        const n=s.length,best=new Float32Array(n+1).fill(-Infinity),prev=new Uint16Array(n+1),ids=new Int32Array(n+1)
        best[0]=0
        for(let a=0;a<n;a++) for(let b=a+1;b<=Math.min(n,a+longest);b++){
          const id=vocab.get(s.slice(a,b))
          if(id!==undefined && best[a]+scores[id]>best[b]){best[b]=best[a]+scores[id];prev[b]=a;ids[b]=id}
        }
        if(best[n]>-Infinity) for(let i=n;i>0;i=prev[i]) add(v,ids[i])
      }
      let sq=0; for(let i=0;i<dims;i++) sq+=v[i]*v[i]
      const norm=Math.sqrt(sq); if(norm) for(let i=0;i<dims;i++) v[i]/=norm
      return v
    }
  })(buf)
  for(const sample of ['Train station and railway tickets','Tips mengatur keuangan','café résumé naïve','superlongsubwordxyz']){
    const a=refEmbed(sample),b=embed(sample)
    let diff=0
    for(let i=0;i<256;i++) diff=Math.max(diff,Math.abs(a[i]-b[i]))
    assert.ok(diff<1e-6,'max diff '+diff+' for '+sample)
  }

  // Packed Int8 similarity error <= 0.002 and exact incremental slot reuse/edit/delete parity.
  const docs=[
    ['Tips mengatur keuangan dan anggaran belanja','',''],
    ['Train station and railway tickets','Bandung Jakarta',''],
    ['','','','Katalog foto ramen pedas'],
    ['','','']
  ]
  const packed=ctx.packDocuments(docs,embed,null)
  const f32=docs.map(fields=>fields.map(t=>t && embed(t)))
  const qv=embed('transportasi umum')
  const fParts=new Uint8Array(docs.length),pParts=new Uint8Array(docs.length)
  const fScores=ctx.scoreDocuments(f32,qv,fParts)
  const pScores=ctx.scorePacked(packed,qv,pParts)
  for(let i=0;i<docs.length;i++){
    assert.ok(Math.abs(fScores[i]-pScores[i])<0.002)
    assert.equal(pParts[i],fParts[i])
  }
  const updatedDocs=[2,['Lowongan kerja baru','',''],0]
  const updatedPacked=ctx.packDocuments(updatedDocs,embed,packed)
  const freshPacked=ctx.packDocuments([docs[2],updatedDocs[1],docs[0]],embed,null)
  assert.deepEqual(Array.from(ctx.scorePacked(updatedPacked,qv)),Array.from(ctx.scorePacked(freshPacked,qv)))

  // src/intelligence/semantic.js filters < 0.38 scores, keeps active results when releasing on hidden tab, waits for in-flight reply, restarts lazily.
  const app=extension(Date,(chrome,event)=>{chrome.storage.onChanged=event()})
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  let visibility='visible'
  Object.defineProperty(window.document,'visibilityState',{get:()=>visibility,configurable:true})
  const workers=[],requests=[]
  window.Worker=class {
    constructor(){this.terminated=false; workers.push(this)}
    postMessage(msg){requests.push(msg)}
    terminate(){this.terminated=true}
  }
  Object.assign(app.records,{
    'web:https://example.org/a':{source:'Web',key:'web:https://example.org/a',url:'https://example.org/a',title:'Anggaran bulanan',at:200},
    'web:https://example.org/b':{source:'Web',key:'web:https://example.org/b',url:'https://example.org/b',title:'Catatan random',at:100}
  })
  loadView(window)
  await window.refresh()
  const el=id=>window.document.getElementById(id)
  el('query').value='hemat uang'
  el('query').oninput()
  await new Promise(resolve=>setTimeout(resolve,260))
  assert.equal(workers.length,1)
  // Hide while request is in flight: must NOT terminate yet.
  visibility='hidden'
  window.document.dispatchEvent(new window.Event('visibilitychange'))
  assert.equal(workers[0].terminated,false)
  // Reply arrives with 1 match >= 0.38 and 1 non-match < 0.38 -> renders match AND releases worker immediately.
  workers[0].onmessage({data:{id:requests[0].id,scores:[0.82,0.12]}})
  assert.equal(workers[0].terminated,true)
  assert.equal(el('cards').children.length,1)
  assert.match(el('cards').textContent,/Anggaran bulanan/)
  // Visible again and new query -> lazily restarts a fresh worker with full docs.
  visibility='visible'
  el('query').value='kerja baru'
  el('query').oninput()
  await new Promise(resolve=>setTimeout(resolve,260))
  assert.equal(workers.length,2)
  assert.ok(requests[1].documents.every(entry=>Array.isArray(entry)))
})

test('PERF-16 incremental store and smart index match full rebuilds across edits, groups, pairs and trash',()=>{
  const ctx=discovery()
  vm.runInContext(read('src/intelligence/smart.js'),ctx)
  const store=ctx.createCollectionStore({withTrash:true})
  const smart=ctx.createSmartIndex()
  const now=1760000000000
  const caption='Belajar desain dashboard Figma lengkap untuk proyek tim produk di Jakarta setiap akhir pekan.'
  const records={}
  const apply=changes=>{
    for(const [k,c] of Object.entries(changes)){
      if(Object.hasOwn(c,'newValue')) records[k]=structuredClone(c.newValue)
      else delete records[k]
    }
    const diff=store.loaded ? store.apply(changes,now) : store.replace(records,now)
    if(diff.full) smart.reset(store.activeIndex,store.pairs)
    else for(const key of diff.activeKeys) smart.update(key,store.getActiveCard(key),store.pairs.get(key)?.id ?? key)
    checkParity()
  }
  const checkParity=()=>{
    const active=ctx.collectionItems(records)
    const pairs=ctx.duplicateSources(active)
    const index=active.map(ctx.indexCard)
    const deleted=Object.entries(records).filter(([key,val])=>ctx.inTrash(key,val,now))
    const trash=ctx.collectionItems(Object.fromEntries(deleted.map(([key,val])=>[key,val.trash])))
      .map(item=>({...item,removedAt:records[item.key].removedAt})).sort((a,b)=>b.removedAt-a.removedAt)
    assert.deepEqual(Array.from(store.activeItems,i=>i.key),Array.from(active,i=>i.key))
    assert.deepEqual(Array.from(store.activeItems,i=>[i.key,i.group,i.note,i.pinned,i.favorite]),
      Array.from(active,i=>[i.key,i.group,i.note,i.pinned,i.favorite]))
    assert.deepEqual(Array.from(store.trashItems,i=>[i.key,i.group,i.removedAt]),Array.from(trash,i=>[i.key,i.group,i.removedAt]))
    assert.deepEqual(Array.from(store.activeIndex,c=>[c.item.key,[...c.labels],c.hasLink,c.kind]),
      Array.from(index,c=>[c.item.key,[...c.labels],c.hasLink,c.kind]))
    assert.deepEqual([...store.pairs.keys()].sort(),[...pairs.keys()].sort())
    for(const [k,p] of pairs){
      assert.equal(store.pairs.get(k).id,p.id)
      assert.equal(store.pairs.get(k).other.key,p.other.key)
      assert.equal(store.pairs.get(k).other.note,p.other.note)
    }
    const smartGot=Array.from(smart.rank(),g=>[g.id,g.priority,[...g.keys].sort(),[...g.members].sort()])
    const smartExp=Array.from(ctx.smartCollections(index,undefined,pairs),g=>[g.id,g.priority,[...g.keys].sort(),[...g.members].sort()])
    assert.deepEqual(smartGot,smartExp)
    const counts=store.topicCounts(false)
    for(const label of vm.runInContext('topics',ctx)){
      const expected=ctx.groupSources(index.filter(c=>c.labels.includes(label)),pairs).length
      assert.equal(counts.get(label) || 0,expected,'topic '+label)
    }
  }
  const fbA={source:'Facebook',key:'fb:101',url:fb+'groups/devid/posts/101',title:caption,at:now-5000}
  const fbB={source:'Facebook',key:'fb:102',url:fb+'groups/devid/posts/102',title:'Ramen Jakarta',at:now-4000,group:'Dev Indonesia'}
  const thA={source:'Threads',key:'th:A',url:threads+'@dev/post/A',title:caption,at:now-3000}
  const thB={source:'Threads',key:'th:B',url:threads+'@other/post/B',title:caption,at:now-2000}
  const shot={source:'Lokal',key:'shot:1',title:'Ramen JKT',at:now-1000,image:photoA,hasImage:true}
  apply({'fb:101':{newValue:fbA},'th:A':{newValue:thA},'shot:1':{newValue:shot}})
  apply({'fb:102':{newValue:fbB}})
  apply({'fb:102':{}})
  apply({'fb:102':{newValue:fbB}})
  apply({'fb:101':{newValue:{...fbA,note:'catatan baru',pinned:true,favorite:true}}})
  apply({'th:A':{newValue:{...thA,topics:['Musik']}}})
  apply({'th:A':{newValue:{...thA,topics:['Desain'],sortAt:now+1000}}})
  apply({'th:B':{newValue:thB}})
  apply({'th:B':{}})
  apply({'fb:101':{newValue:{...fbA,standalone:true}}})
  apply({'fb:101':{newValue:{...fbA,note:'gabung lagi'}}})
  apply({'fb:101':{newValue:{removed:true,removedAt:now,trash:fbA}}})
  apply({'fb:101':{newValue:{...fbA,note:'dipulihkan'}}})
  apply({'fb:101':{newValue:{removed:true,removedAt:now-40*86400000}}})
  // Full replace path after initial load must stay consistent too.
  records['fb:103']={source:'Facebook',key:'fb:103',url:fb+'posts/103',title:'Kafe anime Bandung',at:now+500}
  const diff=store.replace(structuredClone(records),now)
  assert.equal(diff.full,false)
  for(const key of diff.activeKeys) smart.update(key,store.getActiveCard(key),store.pairs.get(key)?.id ?? key)
  checkParity()
})

test('PERF-16 library onChanged and targeted refresh avoid full reads and handle racing writes',async t=>{
  const app=extension(Date,(chrome,event)=>{chrome.storage.onChanged=event()})
  app.chrome.runtime.sendMessage=msg=>app.send(msg,library)
  const calls=[]
  const baseGet=app.chrome.storage.local.get
  app.chrome.storage.local.get=async key=>{
    calls.push(key)
    return baseGet(key)
  }
  const caption='Panduan lengkap membangun dashboard produk modern dengan Figma dan komponen responsif.'
  const fbA={source:'Facebook',key:'fb:10',url:fb+'posts/10',title:caption,at:300,image:photoA,hasImage:true}
  const thA={source:'Threads',key:'th:P',url:threads+'@dev/post/P',title:caption,at:200}
  const web={source:'Web',key:'web:https://example.org/ramen',url:'https://example.org/ramen',title:'Ramen Jakarta',at:100}
  Object.assign(app.records,{'fb:10':fbA,'th:P':thA,'web:https://example.org/ramen':web})
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const el=id=>window.document.getElementById(id)
  loadView(window)
  await window.refresh()
  await new Promise(resolve=>setTimeout(resolve,0))
  assert.ok(calls.includes(null))
  calls.length=0
  const list=el('cards')
  const first=list.children[0]
  const trigger=first.querySelector('summary')
  trigger.focus()
  const updatedWeb={...web,note:'resep pilihan',pinned:true}
  app.records[web.key]=updatedWeb
  await app.chrome.storage.onChanged.fire({[web.key]:{oldValue:web,newValue:updatedWeb}},'local')
  assert.equal(calls.length,0)
  assert.equal(list.children[0].querySelector('.pinned').getAttribute('aria-pressed'),'true')
  assert.equal(list.children[1],first)
  assert.equal(window.document.activeElement,trigger)
  const web2={source:'Web',key:'web:https://example.org/ramen2',url:'https://example.org/ramen2',title:'Ramen JKT',at:50}
  app.records[web2.key]=web2
  await app.chrome.storage.onChanged.fire({[web2.key]:{newValue:web2}},'local')
  assert.equal(calls.length,0)
  assert.match(el('smartGroups').textContent,/Ramen di Jakarta/)
  el('trashToggle').click()
  el('trashToggle').click()
  assert.equal(calls.length,0)
  // UI favorite toggle should read only that key, not the whole store.
  list.children[1].querySelector('.favorite').click()
  await new Promise(resolve=>setTimeout(resolve,20))
  assert.ok(calls.some(arg=>Array.isArray(arg) && arg.length===1 && arg[0]==='fb:10'))
  assert.ok(calls.every(arg=>arg==='fb:10' || (Array.isArray(arg) && arg.length===1 && arg[0]==='fb:10')))
  // Racing onChanged while refresh([key]) is awaiting storage must win over the stale fetch.
  calls.length=0
  let finishGet
  app.chrome.storage.local.get=async key=>{
    calls.push(key)
    return new Promise(resolve=>{finishGet=()=>resolve({[web.key]:updatedWeb})})
  }
  const pending=window.refresh([web.key])
  const newer={...updatedWeb,note:'versi terbaru'}
  app.records[web.key]=newer
  await app.chrome.storage.onChanged.fire({[web.key]:{oldValue:updatedWeb,newValue:newer}},'local')
  finishGet()
  await pending
  assert.match(list.children[0].textContent,/versi terbaru/)
})

test('PERF-16 popup onChanged updates sync progress and single cards without full reads',async t=>{
  const app=extension(Date,(chrome,event)=>{chrome.storage.onChanged=event()})
  const calls=[]
  const baseGet=app.chrome.storage.local.get
  app.chrome.storage.local.get=async key=>{
    calls.push(key)
    return baseGet(key)
  }
  const first={source:'Web',key:'web:https://example.org/1',url:'https://example.org/1',title:'Satu',at:100}
  app.records[first.key]=first
  const {window}=new JSDOM(read('index.html'),{url:popup,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  loadView(window)
  await window.render()
  await new Promise(resolve=>setTimeout(resolve,0))
  assert.ok(calls.includes(null))
  calls.length=0
  await app.chrome.storage.onChanged.fire({'loot:facebookSync':{newValue:{started:true}}},'session')
  assert.equal(calls.length,0)
  assert.equal(window.document.getElementById('syncLabel').textContent,'Mengecek…')
  const second={source:'Web',key:'web:https://example.org/2',url:'https://example.org/2',title:'Dua baru',at:200}
  app.records[second.key]=second
  await app.chrome.storage.onChanged.fire({[second.key]:{newValue:second}},'local')
  assert.equal(calls.length,0)
  assert.match(window.document.getElementById('list').firstChild.textContent,/Dua baru/)
  assert.equal(window.document.getElementById('total').textContent,'2 simpanan')
})

test('PERF-16 semantic worker reuses unchanged vector slots and embeds only edited cards',async t=>{
  const app=extension(Date,(chrome,event)=>{chrome.storage.onChanged=event()})
  const requests=[]
  let worker
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  window.Worker=class {
    constructor(){worker=this}
    postMessage(data){requests.push(data)}
    terminate(){}
  }
  const a={source:'Web',key:'web:https://example.org/a',url:'https://example.org/a',title:'Jadwal kereta api',at:300}
  const b={source:'Web',key:'web:https://example.org/b',url:'https://example.org/b',title:'Resep ramen pedas',at:200}
  const c={source:'Web',key:'web:https://example.org/c',url:'https://example.org/c',title:'Desain antarmuka',at:100}
  Object.assign(app.records,{[a.key]:a,[b.key]:b,[c.key]:c})
  loadView(window)
  await window.refresh()
  const el=id=>window.document.getElementById(id)
  el('query').value='transportasi umum'
  el('query').oninput()
  await new Promise(resolve=>setTimeout(resolve,260))
  assert.equal(requests[0].documents.length,3)
  assert.ok(requests[0].documents.every(entry=>Array.isArray(entry)))
  const editedB={...b,note:'tambahan baru'}
  app.records[b.key]=editedB
  await app.chrome.storage.onChanged.fire({[b.key]:{oldValue:b,newValue:editedB}},'local')
  await new Promise(resolve=>setTimeout(resolve,260))
  assert.equal(requests.length,2)
  assert.deepEqual(requests[1].documents[0],0)
  assert.ok(Array.isArray(requests[1].documents[1]))
  assert.deepEqual(requests[1].documents[2],2)
  // Verify the worker itself reuses vector slots identically to a fresh encode.
  const posted=[]
  const data=fs.readFileSync('assets/potion.bin')
  const selfObj={
    postMessage:msg=>posted.push(msg)
  }
  const ctx=vm.createContext({
    TextDecoder,Float32Array,Uint16Array,Int32Array,Uint8Array,DataView,Map,Math,
    self:selfObj,
    fetch:async()=>({ok:true,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.length)})
  })
  vm.runInContext(read('semantic-worker.js'),ctx)
  await selfObj.onmessage({data:requests[0]})
  await selfObj.onmessage({data:requests[1]})
  const baseline=[]
  const freshSelf={postMessage:msg=>baseline.push(msg)}
  const freshCtx=vm.createContext({
    TextDecoder,Float32Array,Uint16Array,Int32Array,Uint8Array,DataView,Map,Math,
    self:freshSelf,
    fetch:async()=>({ok:true,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.length)})
  })
  vm.runInContext(read('semantic-worker.js'),freshCtx)
  const fullDocs=requests[1].documents.map((d,i)=>typeof d==='number'?requests[0].documents[d]:d)
  await freshSelf.onmessage({data:{id:99,query:requests[1].query,documents:fullDocs}})
  assert.deepEqual(Array.from(posted[1].scores),Array.from(baseline[0].scores))
})

test('PERF-14 ignores an old AI reply during the keyword delay',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('index.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  let worker,request
  window.Worker=class {
    constructor(){worker=this}
    postMessage(data){request=data}
    terminate(){}
  }
  for(let i=0;i<90;i++){
    const url='https://example.org/'+i
    app.records['web:'+url]={source:'Web',url,at:i+1,title:'Menu sarapan'}
  }
  loadView(window)
  await window.render()
  const input=window.document.getElementById('search')
  input.value='transportasi'
  input.dispatchEvent(new window.InputEvent('input',{inputType:'insertFromPaste'}))
  await new Promise(resolve=>setTimeout(resolve,260))
  input.value='men'
  input.dispatchEvent(new window.InputEvent('input',{inputType:'insertText'}))
  worker.onmessage({data:{id:request.id,scores:Array(90).fill(0.99)}})
  assert.equal(window.document.getElementById('listLabel').textContent,'0 hasil')
  await new Promise(resolve=>setTimeout(resolve,140))
  assert.equal(window.document.getElementById('listLabel').textContent,'90 hasil')
})

test('PERF-14 coalesces typing, flushes on Enter, skips composition and clears immediately in both views',async t=>{
  for(const page of ['index.html','library.html']){
    const app=extension()
    const {window}=new JSDOM(read(page),{runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=app.chrome
    for(let i=0;i<125;i++){
      const url='https://example.org/'+i
      app.records['web:'+url]={source:'Web',url,at:i+1,title:'Menu arsip'+i+'x'}
    }
    loadView(window)
    const popup=page==='index.html'
    if(popup) await window.render()
    else await window.refresh()
    const el=id=>window.document.getElementById(id)
    const input=el(popup?'search':'query')
    const list=el(popup?'list':'cards')
    const label=el(popup?'listLabel':'count')
    const type=(value,isComposing=false)=>{
      input.value=value
      input.dispatchEvent(new window.InputEvent('input',{inputType:'insertText',isComposing}))
    }
    const initial=list.firstChild
    for(const text of ['m','me','men']) type(text)
    assert.equal(initial===list.firstChild,true)
    await new Promise(resolve=>setTimeout(resolve,140))
    assert.match(label.textContent,/125 hasil/)
    assert.equal(list.querySelector('mark').textContent.toLowerCase(),'men')
    if(popup){
      assert.ok(list.children.length<=30)
      for(let i=0;i<5;i++) list.dispatchEvent(new window.Event('scroll'))
      assert.equal(list.children.length,125)
    }
    type('arsip42x',true)
    await new Promise(resolve=>setTimeout(resolve,140))
    assert.match(label.textContent,/125 hasil/)
    input.dispatchEvent(new window.CompositionEvent('compositionend'))
    input.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter'}))
    assert.match(label.textContent,/^1 hasil/)
    type('men')
    type('')
    assert.match(label.textContent,/simpanan/)
    const cleared=list.firstChild
    await new Promise(resolve=>setTimeout(resolve,140))
    assert.equal(cleared===list.firstChild,true)
  }
})

test('PERF-13 preserves unchanged cards, menu focus and previews across updates, inserts and reordering',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const el=id=>window.document.getElementById(id)
  const add=(id,at)=>{
    const url='https://example.org/'+id
    return app.records['web:'+url]={source:'Web',url,title:'Koleksi '+id,at,image:photoA,hasImage:true}
  }
  const a=add('alpha',300),b=add('beta',200),c=add('gamma',100)
  loadView(window)
  await window.refresh()
  const list=el('cards')
  const [first,second,third]=list.children
  const img=first.querySelector('img')
  assert.ok(img)
  const menu=first.querySelector('details')
  const trigger=menu.querySelector('summary')
  trigger.focus()
  menu.open=true
  b.note='catatan baru'
  a.lastOpenedAt=400
  await window.refresh()
  assert.equal(list.children[0],first)
  assert.equal(first.querySelector('img'),img)
  assert.equal(window.document.activeElement,trigger)
  assert.ok(menu.open)
  assert.notEqual(list.children[1],second)
  assert.match(list.children[1].textContent,/catatan baru/)
  assert.equal(list.children[2],third)
  add('new',500)
  await window.refresh()
  assert.equal(list.children[1],first)
  assert.equal(first.getAttribute('aria-posinset'),'2')
  assert.equal(first.getAttribute('aria-setsize'),'4')
  c.pinned=true
  await window.refresh()
  assert.equal(list.children[2],first)
  assert.notEqual(list.firstChild,third)
  assert.equal(list.firstChild.querySelector('.pinned').getAttribute('aria-pressed'),'true')
  el('query').value='alp'
  el('query').oninput()
  assert.match(list.querySelector('mark').textContent,/alp/i)
  el('query').value=''
  el('query').oninput()
  assert.equal(list.querySelector('mark'),null)
})

test('PERF-12 limits mounted cards while retaining search and bulk selection across windows',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const el=id=>window.document.getElementById(id)
  let top=0
  el('cards').getBoundingClientRect=()=>({width:900,top})
  window.requestAnimationFrame=fn=>window.setTimeout(fn,0)
  for(let i=0;i<800;i++){
    const url='https://example.org/'+i
    app.records['web:'+url]={source:'Web',url,title:'Test arsip'+i+'x',at:1000+i}
  }
  loadView(window)
  await window.refresh()
  const cards=el('cards')
  assert.match(el('count').textContent,/800/)
  assert.ok(cards.children.length>0 && cards.children.length<80)
  const mounted=[...cards.children]
  app.records['web:https://example.org/0'].note='Di luar layar'
  await window.refresh()
  assert.ok(mounted.every((node,i)=>cards.children[i]===node))
  app.records['web:https://example.org/799'].favorite=true
  await window.refresh()
  assert.notEqual(cards.firstElementChild,mounted[0])
  assert.ok(mounted.slice(1).every((node,i)=>cards.children[i+1]===node))
  el('selectMode').click()
  el('selectAll').click()
  assert.match(el('selectedCount').textContent,/800/)
  top=-200000
  window.dispatchEvent(new window.Event('scroll'))
  await new Promise(resolve=>setTimeout(resolve,35))
  assert.equal(cards.lastElementChild.dataset.position,'799')
  assert.match(cards.lastElementChild.textContent,/arsip0x/)
  assert.ok(cards.querySelector('.choose input').checked)
  cards.querySelector('.choose input').click()
  assert.match(el('selectedCount').textContent,/799/)
  top=0
  el('query').value='arsip500x'
  el('query').oninput()
  assert.equal(cards.children.length,1)
  assert.equal(cards.style.paddingTop,'')
  assert.match(cards.textContent,/arsip500x/)
})

test('PERF-08/09 settings persist across views, stop pending AI work and leave keyword search available',async t=>{
  const app=extension(Date,(chrome,event)=>{chrome.storage.onChanged=event()})
  const url='https://example.org/guide'
  app.records['web:'+url]={source:'Web',url,title:'Panduan belajar',at:1}
  const key='loot:semanticEnabled'
  const tick=()=>new Promise(resolve=>setImmediate(resolve))
  let started=0,stopped=0
  const open=async page=>{
    const {window}=new JSDOM(read(page),{runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=app.chrome
    window.Worker=class {
      constructor(){started++}
      postMessage(){}
      terminate(){stopped++}
    }
    loadView(window)
    await tick()
    return window.document
  }
  const libraryPage=await open('library.html')
  const box=libraryPage.getElementById('semanticEnabled')
  assert.equal(box.checked,true)
  assert.equal(started,0)
  box.click()
  await tick()
  assert.equal(app.records[key],false)
  const popup=await open('index.html')
  const input=popup.querySelector('input[type=search]')
  input.value='panduan'
  input.oninput()
  await new Promise(resolve=>setTimeout(resolve,300))
  assert.equal(started,0)
  assert.ok(popup.querySelector('#list mark'))
  popup.getElementById('semanticToggle').click()
  await tick()
  assert.notEqual(app.records[key],false)
  await app.chrome.storage.onChanged.fire({[key]:{oldValue:false}},'local')
  assert.equal(box.checked,true)
  await new Promise(resolve=>setTimeout(resolve,300))
  assert.equal(started,1)
  box.click()
  await app.chrome.storage.onChanged.fire({[key]:{newValue:false}},'local')
  assert.equal(stopped,1)
  assert.equal(popup.getElementById('semanticToggle').getAttribute('aria-pressed'),'false')
  assert.equal(libraryPage.getElementById('scanImages').textContent,'Pindai sekarang')
})

test('MEM-02 local results reach both views, ignore stale replies and support keyword-only search',async t=>{
  for (const page of ['library.html','index.html']) {
    const app=extension()
    const {window}=new JSDOM(read(page),{runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=app.chrome
    const requests=[]
    let worker
    window.Worker=class {
      constructor(url){assert.equal(url,'semantic-worker.js'); worker=this}
      postMessage(payload){requests.push(payload)}
      terminate(){this.stopped=true}
    }
    const url='https://example.org/private?param=secret'
    const key='web:'+url
    app.records[key]={source:'Web',url,title:'Anggaran bulanan',at:Date.now(),note:'Kelola belanja'}
    loadView(window)
    const libraryView=page==='library.html'
    if (libraryView) await window.refresh()
    else await window.render()
    const doc=window.document
    const input=doc.querySelector('input[type=search]')
    const list=doc.getElementById(libraryView?'cards':'list')
    const toggle=doc.getElementById('semanticToggle')
    const enter=async query=>{
      input.value=query
      input.oninput()
      await new Promise(done=>setTimeout(done,300))
    }
    const reply=id=>worker.onmessage({data:{id,scores:[0.85]}})
    await enter('men')
    assert.equal(requests.length,0)
    await enter('makan malam')
    assert.equal(requests.length,1)
    assert.ok(!JSON.stringify(requests[0]).includes('secret'))
    assert.ok(JSON.stringify(requests[0]).toLowerCase().includes('belanja'))
    await enter('hemat uang')
    assert.equal(requests.length,2)
    assert.equal(requests[1].documents,undefined)
    reply(requests[0].id)
    assert.equal(list.querySelector('a'),null)
    reply(requests[1].id)
    assert.equal(list.children.length,1)
    assert.match(list.textContent,/Makna serupa/)
    assert.ok(!list.querySelector('mark'))
    toggle.click()
    assert.equal(list.querySelector('a'),null)
    assert.ok(worker.stopped)
    await enter('bulanan')
    assert.equal(list.querySelector('mark').textContent,'bulanan')
    toggle.click()
    await enter('bulanan')
    worker.onerror({preventDefault(){}})
    assert.equal(list.children.length,1)
    assert.equal(toggle.getAttribute('aria-pressed'),'false')
    assert.match(toggle.title,/tersedia/)
    assert.deepEqual(Object.keys(app.records),[key])
  }
})

test('MEM-02 an outstanding AI reply cannot restore a removed card or leak a result into Trash',async t=>{
  const app=extension()
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  const requests=[]
  let worker
  window.Worker=class {
    constructor(){worker=this}
    postMessage(message){requests.push(message)}
    terminate(){}
  }
  await app.send({action:'save',title:'Lowongan kerja',url:fb+'posts/600'})
  await app.send({action:'save',title:'Anime pilihan',url:fb+'posts/601'})
  loadView(window)
  await window.refresh()
  const el=id=>window.document.getElementById(id)
  el('query').value='peluang karier'
  el('query').oninput()
  assert.match(el('emptyTitle').textContent,/Mencari/)
  await new Promise(done=>setTimeout(done,300))
  await app.send({action:'trashItems',keys:['fb:600']},library)
  await window.refresh()
  worker.onmessage({data:{id:requests[0].id,scores:[0.8,0.8]}})
  assert.equal(el('cards').children.length,0)
  await new Promise(done=>setTimeout(done,300))
  assert.equal(requests[1].documents.length,1)
  assert.ok(!JSON.stringify(requests[1]).includes('Lowongan'))
  el('trashToggle').click()
  worker.onmessage({data:{id:requests[1].id,scores:[0.9]}})
  assert.ok(el('semanticToggle').hidden)
  assert.equal(el('cards').querySelector('.semantic-match'),null)
})

test('MEM-02 local semantic matches supplement keyword results within filters and date limits',()=>{
  const {indexCard,searchCards}=discovery()
  const now=new Date(2026,11,25)
  const index=[
    {key:'low',source:'Web',title:'Pilih gitar elektrik',at:+now},
    {key:'old',source:'Threads',title:'Dana darurat',at:+new Date(2026,10,20)},
    {key:'other',source:'Facebook',title:'Mengelola pengeluaran',at:+now},
    {key:'related',source:'Threads',title:'Anggaran belanja bulanan',at:+now,topics:['Belajar']},
    {key:'exact',source:'Threads',title:'Cara hemat uang',at:+now,topics:[]}
  ].map(indexCard)
  const scores=new Map([['low',0.05],['old',0.91],['other',0.88],['related',0.82]])
  const find=(input,source='',label='')=>searchCards(index,input,source,label,now,scores)
  const result=find('hemat uang','Threads')
  assert.deepEqual(Array.from(result,c=>c.item.key),['exact','old','related'])
  assert.equal(result[1].semantic,true)
  assert.equal(find('hemat uang bulan lalu').length,1)
  assert.equal(find('hemat uang bulan ini','Threads','Belajar')[0].item.key,'related')
  assert.equal(searchCards(index,'hemat uang').length,1)
  assert.equal(index[1].semantic,undefined)
})

test('MEM-02 bundled model finds related Indonesian and English content without keyword overlap',()=>{
  const ctx=vm.createContext({TextDecoder})
  vm.runInContext(read('semantic-worker.js'),ctx)
  const data=fs.readFileSync('assets/potion.bin')
  const embed=ctx.createEncoder(data.buffer.slice(data.byteOffset,data.byteOffset+data.length))
  const cases=[
    ['menghemat uang','Tips mengatur keuangan dan anggaran belanja'],
    ['cari pekerjaan','Lowongan kerja untuk lulusan baru'],
    ['kereta api','Train station and railway tickets'],
    ['olahraga','Latihan fisik di gym']
  ]
  const docs=cases.map(([,title])=>embed(title))
  for (const [i,[query]] of cases.entries()){
    const vector=embed(query)
    const scores=docs.map(doc=>ctx.similarity(vector,doc))
    assert.equal(scores.indexOf(Math.max(...scores)),i,query+' '+scores.join(', '))
  }
  assert.throws(()=>ctx.createEncoder(new ArrayBuffer(128)))
})

test('MEM-01 synonym ranking, dates and literal matches use saved content',()=>{
  const {indexCard,searchCards}=discovery()
  const now=new Date(2026,11,25)
  const index=[
    {key:'news',title:'Kucing rumahan',at:+now},
    {key:'meme',title:'A cat in a construction helmet',at:+new Date(2026,10,15)},
    {key:'wood',title:'Japanese wooden computer desk',video:{},at:+now}
  ].map(indexCard)
  const find=q=>searchCards(index,q,'','',now)
  assert.equal(find('meme kucing pakai helm proyek')[0].item.key,'meme')
  assert.equal(find('video orang Jepang bikin meja komputer dari kayu')[0].item.key,'wood')
  assert.equal(find('kucing bulan lalu')[0].item.key,'meme')
  assert.equal(find('kucing rumahan')[0].item.key,'news')
  assert.equal(find('kapal selam').length,0)
})

function bookmarkApp() {
  const nodes=[]
  const reads={tree:0,one:0}
  let allowed=true
  const app=extension(Date,(chrome,event)=>{
    chrome.runtime.onInstalled=event()
    chrome.contextMenus={onClicked:event()}
    chrome.permissions={onAdded:event(),onRemoved:event(),contains:async p=>allowed && p.permissions?.includes('bookmarks')}
    chrome.bookmarks={
      getTree:async()=>{ reads.tree++; return [{children:structuredClone(nodes)}] },
      get:async id=>{ reads.one++; return structuredClone(nodes.filter(node=>node.id===id)) },
      onChanged:event(),onCreated:event(),onRemoved:event(),onImportBegan:event(),onImportEnded:event()
    }
  })
  const grant=async enabled=>{
    allowed=enabled
    await app.chrome.permissions[enabled?'onAdded':'onRemoved'].fire({permissions:['bookmarks']})
  }
  return {...app,nodes,reads,grant,importAll:()=>app.send({action:'importBookmarks'},library)}
}

test('BM-01/02 capture new bookmarks without onboarding or a tree read, even with old preferences',async()=>{
  const manifest=JSON.parse(read('manifest.json'))
  assert.ok(!manifest.permissions.includes('bookmarks'))
  assert.ok(manifest.optional_permissions.includes('bookmarks'))
  const app=bookmarkApp()
  const {bookmarks,runtime}=app.chrome
  const old={id:'13',title:'History',url:'https://example.org/old',dateAdded:1}
  app.nodes.push(old)
  app.records['loot:bookmarks']={enabled:false}
  await runtime.onStartup.fire()
  await bookmarks.onChanged.fire(old.id,{title:'History'})
  assert.equal(app.records['web:'+old.url],undefined)
  const node={id:'14',url:'https://example.org/new',title:'New',dateAdded:200}
  app.nodes.push(node)
  await bookmarks.onCreated.fire(node.id,{...node})
  assert.equal(app.records['web:'+node.url].title,'New')
  node.title='Revised'
  await bookmarks.onChanged.fire(node.id,{title:node.title})
  assert.equal(app.records['web:'+node.url].title,'Revised')
  const previous='web:'+node.url
  app.records[previous].note='Local'
  node.url='https://example.org/moved'
  await bookmarks.onChanged.fire(node.id,{url:node.url,title:node.title})
  assert.equal(app.records[previous],undefined)
  assert.equal(app.records['web:'+node.url].note,'Local')
  await bookmarks.onRemoved.fire(node.id,{node})
  assert.equal(app.records['web:'+node.url].note,'Local')
  assert.equal(app.records['web:'+node.url].bookmarkIds?.length || 0,0)
  await bookmarks.onCreated.fire('folder',{id:'folder',title:'Work'})
  await bookmarks.onCreated.fire('file',{id:'file',url:'file:///private'})
  assert.equal(app.reads.tree,0)
  assert.equal((await app.send({action:'exportCollection'},library)).items.length,1)
})

test('BM-02 duplicate bookmarks keep independent IDs and respect deletion until a newer save',async()=>{
  const app=bookmarkApp()
  const b=app.chrome.bookmarks
  const url='https://example.org/ref',key='web:'+url
  const a={id:'1',url,title:'A',dateAdded:1},other={...a,id:'2',dateAdded:2}
  app.nodes.push(a,other)
  await Promise.all([b.onCreated.fire(a.id,a),b.onCreated.fire(other.id,other)])
  assert.deepEqual(app.records[key].bookmarkIds,['1','2'])
  a.url='https://example.org/second'
  await b.onChanged.fire(a.id,{title:'A',url:a.url})
  assert.deepEqual(app.records[key].bookmarkIds,['2'])
  assert.deepEqual(app.records['web:'+a.url].bookmarkIds,['1'])
  await app.send({action:'removeItem',key},library)
  await b.onChanged.fire(other.id,{title:'Renamed'})
  assert.equal(app.records[key].removed,true)
  const dateAdded=app.records[key].removedAt+1
  await b.onCreated.fire('3',{id:'3',url,dateAdded,title:'Saved again'})
  assert.equal(app.records[key].title,'Saved again')
  assert.equal(app.reads.tree,0)
})

test('BM-02 saving again reattaches a retained copy and preserves personal data in Trash',async()=>{
  const app=bookmarkApp(), b=app.chrome.bookmarks
  const url='https://example.org/retain', key='web:'+url
  const node={id:'1',url,title:'One',dateAdded:2}
  await b.onCreated.fire(node.id,node)
  app.records[key].note='Read again'
  await b.onRemoved.fire(node.id,{node})
  const newer={...node,id:'2',title:'Two',dateAdded:3}
  await b.onCreated.fire(newer.id,newer)
  assert.equal(app.records[key].title,'Two')
  assert.equal(app.records[key].note,'Read again')
  await app.send({action:'removeItem',key},library)
  await b.onCreated.fire('3',{...node,id:'3',dateAdded:app.records[key].removedAt+1})
  assert.equal(app.records[key].note,'Read again')
  assert.deepEqual(app.records[key].bookmarkIds,['3'])
})

test('BM-03/05 only manual import reads historical bookmarks and Settings replaces the activation dialog',async t=>{
  const app=bookmarkApp()
  const b=app.chrome.bookmarks
  const old={id:'1',url:'https://example.org/archive',title:'Archive',dateAdded:1}
  app.nodes.push(old)
  await b.onImportBegan.fire()
  await b.onCreated.fire(old.id,old)
  await b.onImportEnded.fire()
  assert.equal(app.reads.tree,0)
  assert.equal(app.records['web:'+old.url],undefined)
  const {el}=await waveView(t,app)
  assert.equal(el('bookmarks'),null)
  assert.equal(el('bookmarkDialog'),null)
  assert.ok(el('settingsDialog').contains(el('importBookmarks')))
  assert.equal(el('stopBookmarks'),null)
  await el('importBookmarks').onclick()
  assert.equal(app.reads.tree,1)
  assert.equal(app.records['web:'+old.url].at,1)
  assert.match(el('bookmarkStatus').textContent,/1 baru/)
  await el('importBookmarks').onclick()
  assert.match(el('bookmarkStatus').textContent,/0 baru/)
})

test('BM-04 captures a matching active page, keeps edited bookmark titles and safely restores covers',async t=>{
  const app=bookmarkApp(), manifest=JSON.parse(read('manifest.json'))
  for (const name of ['favicon','scripting']) assert.ok(manifest.permissions.includes(name))
  for (const origin of ['http://*/*','https://*/*']) assert.ok(manifest.optional_host_permissions.includes(origin))
  const url='https://example.org/story',key='web:'+url
  const node={id:'11',url,title:'My title',dateAdded:1}
  app.nodes.push(node)
  const calls=[]
  app.chrome.tabs.query=async()=>[{id:9,url}]
  app.chrome.scripting={executeScript:async options=>{
    calls.push(options)
    return [{result:{title:'Page title',description:'  Learn    typography.  ',cover:photoA}}]
  }}
  await app.chrome.bookmarks.onCreated.fire(node.id,node)
  assert.equal(calls.length,1)
  assert.equal(calls[0].target.tabId,9)
  assert.equal(calls[0].args[0],url)
  assert.equal(app.records[key].title,'My title')
  assert.equal(app.records[key].description,'Learn typography.')
  assert.equal(app.records[key].cover,photoA)
  assert.equal(app.records[key].image,undefined)
  const {el}=await waveView(t,app)
  assert.match(el('cards').textContent,/Learn typography/)
  assert.equal(el('cards').querySelector('.media img').src,photoA)
  assert.equal(new URL(el('cards').querySelector('.site-icon').src).searchParams.get('pageUrl'),url)
  el('query').value='typography'
  el('query').oninput()
  assert.equal(el('cards').querySelector('mark').textContent,'typography')
  const backup=await app.send({action:'exportCollection'},library)
  const restored=extension()
  await restored.send({action:'restoreCollection',backup},library)
  assert.equal(restored.records[key].cover,photoA)
  assert.equal(restored.records[key].description,'Learn typography.')
  backup.items[0].cover='https://tracking.example/image'
  assert.ok((await extension().send({action:'restoreCollection',backup},library)).error)
})

test('BM-04 uses title and description metadata when available and keeps links on scripting failures',async t=>{
  const app=bookmarkApp(), url='https://example.org/story'
  const {window}=new JSDOM('<title>Fallback</title><meta property="og:title" content="Story">'+
    '<meta name="Description" content="Read this"><meta property="og:description" content="Open Graph">',
    {url,runScripts:'outside-only',pretendToBeVisual:true})
  t.after(()=>window.close())
  app.chrome.tabs.query=async()=>[{id:1,url}]
  app.chrome.scripting={executeScript:async({func,args})=>{
    const readPage=window.eval('('+func.toString()+')')
    assert.equal(await readPage(url+'#new'),undefined)
    return [{result:await readPage(...args)}]
  }}
  await app.chrome.bookmarks.onCreated.fire('1',{id:'1',url,title:''})
  assert.equal(app.records['web:'+url].title,'Story')
  assert.equal(app.records['web:'+url].description,'Open Graph')
  assert.equal(app.records['web:'+url].cover,undefined)
  const blocked=url+'#blocked'
  app.chrome.tabs.query=async()=>[{id:1,url:blocked}]
  app.chrome.scripting.executeScript=async()=>{throw Error('Restricted')}
  await app.chrome.bookmarks.onCreated.fire('2',{id:'2',url:blocked,title:'Restricted'})
  assert.equal(app.records['web:'+blocked].title,'Restricted')
  assert.equal(app.records['loot:bookmarks'].error,undefined)
})

test('BM-04 ignores unrelated, private and changing tabs and never revives a deleted bookmark',async()=>{
  const app=bookmarkApp()
  const url='https://example.org/story',key='web:'+url
  const node={id:'1',url,title:'Only title',dateAdded:1}
  let reads=0
  app.chrome.scripting={executeScript:async()=>{
    reads++
    await app.send({action:'removeItem',key},library)
    return [{result:{description:'Late',cover:photoA}}]
  }}
  for (const extra of [{incognito:true},{url:url+'2'},{pendingUrl:url+'2'}]) {
    app.chrome.tabs.query=async()=>[{id:1,url,...extra}]
    await app.chrome.bookmarks.onCreated.fire(node.id,node)
    assert.equal(app.records[key].title,node.title)
  }
  assert.equal(reads,0)
  app.chrome.tabs.query=async()=>[{id:1,url}]
  await app.chrome.bookmarks.onCreated.fire(node.id,node)
  assert.equal(reads,1)
  assert.equal(app.records[key].removed,true)
  assert.equal(app.records[key].trash.cover,undefined)
})

test('WEB-01 selected passages keep the article, full wording and independent identities',async t=>{
  const app=bookmarkApp()
  const pageUrl='https://read.example/story#part'
  const tab={url:pageUrl,title:'Design lessons'}
  const click=(details,extras={})=>app.chrome.contextMenus.onClicked.fire({
    menuItemId:'loot-quote',pageUrl,...details},{...tab,...extras})
  const quote='First paragraph\n\n'+'<b>Spacing</b> matters. '.repeat(30).trim()
  await click({menuItemId:'loot-share'})
  await click({selectionText:quote,linkUrl:'https://unrelated.example/'})
  await click({selectionText:quote.replace(/\s+/g,' ')})
  await click({selectionText:'One more thought'})
  await click({selectionText:'In a form',editable:true})
  await click({selectionText:'Private'}, {incognito:true})
  await click({selectionText:'Restricted',pageUrl:'chrome://extensions'})
  await click({selectionText:'  '})
  assert.equal(Object.keys(app.records).length,3)
  assert.equal(app.records['web:'+pageUrl].quote,undefined)
  const clip=Object.values(app.records).find(item=>item.quote===quote)
  assert.equal(clip.url,pageUrl)
  assert.equal(clip.clip,'quote')
  const {el,window}=await waveView(t,app)
  el('kind').value='quote'
  el('kind').onchange()
  assert.equal(el('cards').querySelectorAll('blockquote').length,2)
  assert.equal(el('cards').querySelector('blockquote b'),null)
  const article=[...el('cards').querySelectorAll('article')].find(card=>card.textContent.includes('First paragraph'))
  article.querySelector('.expand-quote').click()
  assert.equal(article.querySelector('.passage.expanded').textContent,quote)
  assert.match(article.querySelector('a.content').href,/#part:~:text=First%20paragraph,/)
  assert.equal(el('importPhotos'),null)
  let copied
  Object.defineProperty(window.navigator,'clipboard',{value:{writeText:async text=>{copied=text}}})
  await article.querySelector('.copy-quote').onclick()
  assert.equal(copied,quote)
  await app.send({action:'markOpened',key:clip.key,at:clip.at},library)
  assert.ok(app.records[clip.key].lastOpenedAt)
  const backup=await app.send({action:'exportCollection'},library)
  assert.equal((await extension().send({action:'restoreCollection',backup},library)).added,3)
  backup.items.find(item=>item.clip).quote='Changed'
  assert.ok((await extension().send({action:'restoreCollection',backup},library)).error)
})

test('WEB-02 image context captures pixels and pin attribution, never just the enclosing link',async t=>{
  const app=bookmarkApp()
  const pageUrl='https://www.pinterest.com/'
  const tab={id:7,url:pageUrl,title:'Pinterest'}
  const linkUrl=pageUrl+'pin/123/'
  const info={menuItemId:'loot-image',mediaType:'image',srcUrl:'https://i.pinimg.com/photo.jpg?sig=private',pageUrl,linkUrl}
  const capture=()=>app.chrome.contextMenus.onClicked.fire(info,tab)
  let valid=true,calls=0
  app.chrome.scripting={executeScript:async ({target,args})=>{
    assert.equal(target.tabId,7)
    assert.equal(args[0],pageUrl)
    calls++
    return [{result:valid?{image:photoA,snapshot:photoA,alt:'Layout reference'}:null}]
  }}
  await capture()
  await capture()
  assert.equal(calls,2)
  assert.equal(Object.keys(app.records).length,1)
  const [clip]=Object.values(app.records)
  assert.equal(clip.clip,'image')
  assert.equal(clip.url,linkUrl)
  assert.equal(clip.title,'Layout reference')
  assert.equal(clip.snapshot,photoA)
  assert.ok(!JSON.stringify(clip).includes('private'))
  app.records[clip.key].ocrText='Text on the image'
  const backup=await app.send({action:'exportCollection'},library)
  const other=extension()
  assert.equal((await other.send({action:'restoreCollection',backup},library)).added,1)
  assert.equal(other.records[clip.key].ocrText,'Text on the image')
  const {el}=await waveView(t,app)
  assert.ok(el('cards').querySelector('.photo img'))
  assert.equal(el('cards').querySelector('.content').href,linkUrl)
  valid=false
  info.linkUrl=pageUrl+'pin/222/'
  await capture()
  assert.equal(Object.keys(app.records).length,1)
  await app.send({action:'removeItem',key:clip.key},library)
  valid=true
  info.linkUrl=linkUrl
  await capture()
  assert.equal(app.records[clip.key].image,photoA)
})

test('WEB-02 right-click menus stay on the web and keep a linked image separate from a normal link',async()=>{
  const app=bookmarkApp()
  const menus=[]
  const {contextMenus,runtime}=app.chrome
  contextMenus.removeAll=fn=>fn()
  contextMenus.create=entry=>menus.push(entry)
  await runtime.onInstalled.fire({reason:'update'})
  assert.deepEqual(menus.map(item=>item.contexts.join()),['page','link','selection','image'])
  assert.ok(menus.every(item=>item.documentUrlPatterns.join()==='http://*/*,https://*/*'))
  const pageUrl='https://www.behance.net/search/projects'
  const linkUrl='https://www.behance.net/gallery/123/Design?tracking=1'
  await contextMenus.onClicked.fire({menuItemId:'loot-link',pageUrl,linkUrl,selectionText:'Example'}, {})
  assert.equal(app.records['web:'+linkUrl].url,linkUrl)
  const source=app.ctx.imageSource
  assert.equal(source(pageUrl,linkUrl),'https://www.behance.net/gallery/123/Design')
  assert.equal(source(pageUrl,'https://other.example/gallery/123'),pageUrl)
  const google='https://www.google.co.id/'
  assert.equal(source(google,google+'imgres?imgrefurl=https%3A%2F%2Farticle.example%2Ffoo'),'https://article.example/foo')
  assert.equal(source(google,google+'imgres?imgrefurl=javascript:bad'),google)
  assert.equal(source(google,'blob:invalid'),google)
  const click=()=>contextMenus.onClicked.fire({menuItemId:'loot-image',pageUrl,srcUrl:'https://cdn.example/original.jpg'},{id:1})
  // Browser may restrict scripting on protected pages despite the installed permission.
  app.chrome.scripting={executeScript:async()=>{throw Error('Access denied')}}
  await click()
  assert.equal(Object.keys(app.records).length,1)
})

test('WEB-02 restricted image crops are discarded if the active tab, document or rectangle changes',async()=>{
  for(const change of ['tab','document','rect','frame','covered','valid']){
    const app=bookmarkApp()
    const pageUrl='https://example.org/art'
    const info={menuItemId:'loot-image',pageUrl,srcUrl:'https://cdn.example/cover.jpg',frameId:change==='frame'?3:0}
    const tab={id:15,windowId:2,url:pageUrl}
    let captured=false,decoded=false
    app.chrome.permissions.request=async()=>true
    app.chrome.scripting={executeScript:async()=>[{
      documentId:captured && change==='document'?'other':'original',
      result:change==='covered'?null:{alt:'Art',rect:{left:captured && change==='rect'?11:10,y:20,right:110,bottom:80,w:640,h:480}}
    }]}
    app.chrome.tabs.query=async()=>[captured && change==='tab'?{...tab,id:16}:tab]
    app.chrome.tabs.captureVisibleTab=async()=>{captured=true; return 'data:image/png;base64,YWJj'}
    app.ctx.fetch=async()=>({blob:async()=>({})})
    app.ctx.createImageBitmap=async(_,...args)=>{
      decoded=true
      if(args.length) assert.deepEqual(args,[20,40,200,120])
      return {width:1280,height:960,close(){}}
    }
    app.ctx.readWebImage=async(_page,_src,_verify,crop)=>{
      assert.ok(crop)
      return {image:photoA,snapshot:photoA}
    }
    await app.chrome.contextMenus.onClicked.fire(info,tab)
    assert.equal(captured,!['frame','covered'].includes(change),change)
    assert.equal(decoded,change==='valid',change)
    assert.equal(Object.keys(app.records).length,Number(change==='valid'),change)
  }
})

test('CAP-01 bookmark import, deduplication, title and URL changes, denied access and explicit sharing',async()=>{
  const app=bookmarkApp()
  const url='https://example.org/start'
  const key='web:'+url
  app.nodes.push({id:'1',title:'First',url},{id:'2',url:'javascript:alert(1)'},{id:'3',url:'file:///private'})
  await app.grant(false)
  assert.ok((await app.importAll()).error)
  await app.grant(true)
  assert.equal((await app.importAll()).added,1)
  assert.equal((await app.importAll()).added,0)
  app.nodes[0].title='Changed'
  await app.chrome.bookmarks.onChanged.fire('1')
  assert.equal(app.records[key].title,'Changed')
  app.nodes[0].url='https://example.org/new'
  await app.chrome.bookmarks.onChanged.fire('1')
  assert.equal(app.records[key],undefined)
  assert.ok(app.records['web:https://example.org/new'])
  app.nodes.push({id:'4',url:phonePost('A').url})
  await app.chrome.bookmarks.onCreated.fire('4')
  assert.ok(app.records['th:A'])
  await app.grant(false)
  app.nodes.push({id:'5',url})
  await app.chrome.bookmarks.onCreated.fire('5')
  assert.equal(app.records[key],undefined)
  const share=info=>app.chrome.contextMenus.onClicked.fire({menuItemId:'loot-share',pageUrl:url,...info},{title:'Site'})
  await share({selectionText:'Selected words'})
  const quoteKey=Object.keys(app.records).find(k=>k.startsWith('clip:quote:'))
  assert.equal(app.records[quoteKey].quote,'Selected words')
  await share({linkUrl:phonePost('A').url})
  assert.equal(Object.keys(app.records).filter(k=>!k.startsWith('loot:')).length,3)
  const backup=await app.send({action:'exportCollection'},library)
  const other=extension()
  assert.equal((await other.send({action:'restoreCollection',backup},library)).added,3)
  assert.equal(other.records[quoteKey].quote,'Selected words')
  assert.equal(other.records['web:https://example.org/new'].bookmarkIds,undefined)
})

test('permanent web deletion drops the URL and suppresses old bookmarks until saved again',async()=>{
  const app=bookmarkApp()
  const url='https://example.org/private?ref=example'
  const keys=['web:'+url]
  app.nodes.push({id:'1',title:'Bookmark test',url,dateAdded:Date.now()-50000})
  await app.grant(true)
  await app.importAll()
  const backup=await app.send({action:'exportCollection'},library)
  await app.send({action:'trashItems',keys},library)
  assert.equal((await app.send({action:'purgeItems',keys},library)).count,1)
  assert.equal(JSON.stringify(app.records).includes(url),false)
  assert.equal((await app.importAll()).added,0)
  assert.equal((await app.send({action:'restoreCollection',backup},library)).added,0)
  const marker=Object.values(app.records).find(item=>item.removed)
  marker.removedAt-=10000
  app.nodes[0].dateAdded=Date.now()
  assert.equal((await app.importAll()).added,1)
})

test('CAP-01 moving a bookmark preserves separate captures and manual topic choices',async()=>{
  const app=bookmarkApp()
  const url='https://test.example/a'
  app.nodes.push({id:'1',url},{id:'2',url})
  await app.grant(true)
  assert.equal((await app.importAll()).added,1)
  await app.send({action:'editTopics',key:'web:'+url,topics:['Desain']},library)
  await app.send({action:'updatePersonal',key:'web:'+url,field:'note',value:'Coba',previous:''},library)
  for(const node of app.nodes) node.url=phonePost('P').url
  await app.importAll()
  assert.equal(app.records['web:'+url],undefined)
  assert.deepEqual(app.records['th:P'].topics,['Desain'])
  assert.equal(app.records['th:P'].note,'Coba')
  await app.send({action:'save',...phonePost('P')},threads)
  for(const node of app.nodes) node.url=url
  await app.importAll()
  assert.ok(app.records['th:P'])
  await app.chrome.contextMenus.onClicked.fire({menuItemId:'loot-share',pageUrl:url},{})
  await app.chrome.contextMenus.onClicked.fire({menuItemId:'loot-quote',pageUrl:url,selectionText:'Tips Figma'},{})
  for(const node of app.nodes) node.url='https://test.example/b'
  await app.importAll()
  assert.equal(Object.values(app.records).find(item=>item.clip==='quote').quote,'Tips Figma')
  assert.ok(app.records['web:https://test.example/b'])
  await app.send({action:'clear'},library)
  await app.chrome.bookmarks.onChanged.fire('1')
  assert.ok(app.records['web:'+url].trash)
  assert.equal(app.records['web:https://test.example/b'].removed,true)
  assert.equal(app.records['loot:bookmarks'].enabled,true)
})

function feed(t, url, html, app = extension()) {
  const { window } = new JSDOM(html, { url, runScripts: 'outside-only' })
  t.after(() => window.close())
  const { document } = window
  const handlers = new WeakMap()
  // jsdom has no physical input device. Drive the isolated script's registered
  // click handlers with the same target and event fields used in Chrome.
  const listen = window.EventTarget.prototype.addEventListener
  window.EventTarget.prototype.addEventListener = function(type, fn, options) {
    if (type === 'click') handlers.set(this, fn)
    return listen.call(this, type, fn, options)
  }
  const messages=[]
  window.chrome = { runtime: { sendMessage: message => app.send(message, url), onMessage: {addListener(fn) { messages.push(fn) }} } }
  const receive = message=>new Promise(resolve=>{
    if (!messages.some(handler=>handler(message,{},resolve))) resolve()
  })
  window.eval(read('src/core/scan.js'))
  window.eval(read('src/content/identity.js'))
  window.eval(read('src/platforms/threads/threads.js'))
  window.eval(read('src/content/video.js'))
  window.eval(read('src/platforms/facebook/facebook.js') + ';\n' + read('src/content/menu.js'))
  const dispatch = (node, target = node) => handlers.get(node)({
    type: 'click', target, isTrusted: true, preventDefault() {}, stopPropagation() {}
  })
  const nativeClick = target => dispatch(document, target)
  const feedback = (text, role = 'status') => {
    const el = document.createElement('div')
    el.setAttribute('role', role)
    el.textContent = text
    document.body.append(el)
    return el
  }
  const click = node => {
    if (node.hasAttribute('data-loot-action')) return dispatch(node)
    const result = nativeClick(node)
    document.querySelector('#portal')?.remove()
    feedback('Post saved')
    return result
  }
  const open = async (selector, menu) => {
    const opener = document.querySelector(selector)
    nativeClick(opener)
    document.querySelector('#portal')?.remove()
    document.body.insertAdjacentHTML('beforeend', '<div id="portal">' + menu + '</div>')
    await new Promise(resolve => setImmediate(resolve))
    if (url.includes('threads.com')) {
      assert.equal(document.querySelector('[data-loot-action]'), null)
      return [...document.querySelectorAll('#portal button,#portal span')].find(el=>/^(save|simpan)$/i.test(el.textContent))
    }
    assert.equal(document.querySelector('[data-loot-action]'), null)
    return [...document.querySelectorAll('#portal [role="menuitem"],#portal button')].find(row =>
      /^(save|simpan)/i.test(row.textContent))
  }
  return { ...app, document, click, open, nativeClick, feedback, receive }
}

test('Facebook portal keeps the native Save Post action and captures the selected group post', async t => {
  const page = feed(t, fb, '<main>' + [1, 2].map(id =>
    '<div data-pagelet="FeedUnit_' + id + '">' +
      '<a href="/groups/g/?multi_permalinks=' + id + '&ref=tracking"><time>2h</time></a>' +
      '<div role="button" aria-label="Actions for this post" id="post' + id + '">⋯</div>' +
      '<div data-ad-preview="message">Post ' + id + '</div>' +
      '<article><a href="/someone/posts/456">Quoted</a></article></div>'
  ).join('') + '</main>')
  const menu = '<div role="menu"><div role="menuitem">Interested</div>' +
    '<div role="menuitem"><span>Save Post</span><span>Details</span></div>' +
    '<div role="menuitem">Report post</div></div>'
  const action = await page.open('#post2', menu)
  assert.equal(page.document.querySelectorAll('[data-loot-action]').length, 0)
  assert.equal(page.document.querySelectorAll('[role="menuitem"]').length, 3)
  assert.equal(action.firstElementChild.textContent, 'Save Post')
  assert.equal(Object.keys(page.records).length, 0)
  await page.click(action)
  assert.equal(page.records['fb:2'].title, 'Post 2')
  assert.equal(page.records['fb:2'].url, 'https://www.facebook.com/groups/g/posts/2')
  await page.click(await page.open('#post2', menu))
  assert.equal(page.document.querySelector('[data-loot-toast]').textContent, 'Sudah ada di Loot')
  await page.click(await page.open('#post1', menu))
  assert.deepEqual(Object.keys(page.records), ['fb:2', 'fb:1'])
})

test('Indonesian menu reads a late permalink, rejects a recycled card and ignores comment controls', async t => {
  const page = feed(t, fb, '<article><button id="post" aria-label="Tindakan untuk postingan ini"></button>' +
    '<button id="comment" aria-label="More options for comment"></button><div data-ad-preview="message">Tes</div></article>')
  const menu = '<div role="menu"><button>Simpan postingan</button></div>'
  await page.click(await page.open('#comment', menu))
  assert.deepEqual(page.records, {})
  const first = await page.open('#post', menu)
  const link = page.document.createElement('a')
  link.href = '/test/posts/12'
  page.document.querySelector('article').append(link)
  await page.click(first)
  assert.equal(page.records['fb:12'].title, 'Tes')
  const next = await page.open('#post', menu)
  link.href = '/test/posts/13'
  await page.click(next)
  assert.deepEqual(Object.keys(page.records), ['fb:12'])
})

test('Threads only adds a fallback when native options are missing', async t=>{
  const page=feed(t,threads,'<article><a href="/@dev/post/ABC">1h</a><button id="more" aria-label="More">...</button><div dir="auto">Caption</div></article>')
  page.document.querySelector('article').insertAdjacentHTML('beforeend','<video poster="https://media.cdninstagram.com/test.jpg"></video>')
  const win=page.document.defaultView
  win.fetch=async()=>({ok:true,blob:async()=>({type:'image/jpeg',size:40})})
  win.createImageBitmap=async()=>({width:320,height:180,close(){}})
  win.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
  win.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/webp;base64,QUJD'
  const wait=()=>new Promise(resolve=>setTimeout(resolve,260))
  const open=label=>page.open('#more','<div role="menu"><button>Salin tautan</button>'+label+'</div>')
  await open('<button>Hapus dari simpanan</button>')
  await wait()
  assert.equal(page.document.querySelector('[data-loot-action]'),null)
  await open('')
  await wait()
  assert.ok(page.document.querySelector('[data-loot-action]'))
  page.document.querySelector('#portal [role=menu]').insertAdjacentHTML('beforeend','<button>Simpan</button>')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(page.document.querySelector('[data-loot-action]'),null)
  await open('')
  await wait()
  await page.click(page.document.querySelector('[data-loot-action]'))
  assert.equal(page.records['th:ABC'].title,'Caption')
  assert.equal(page.records['th:ABC'].video?.thumbnail,'data:image/webp;base64,QUJD')
})

test('Threads handles SVG triggers and a menu without menuitem roles', async t => {
  const page = feed(t, threads, '<div data-pressable-container><a href="/@dev/post/ABC?ref=tracking"><time>10m</time></a>' +
    '<div role="button"><svg aria-label="More"><path/></svg></div><div dir="auto">Hello</div></div>')
  const action = await page.open('path', '<div role="dialog"><div><svg></svg><span>Save</span></div><div>Report</div></div>')
  await page.click(action)
  assert.equal(page.records['th:ABC'].url, threads + '@dev/post/ABC')
  assert.equal(page.records['th:ABC'].title, 'Hello')
})

function threadsLab(t, detail = false) {
  const url = threads + (detail ? '@dev/post/ABC' : '')
  const {window} = new JSDOM('<main><article><button id="more">More</button>' +
    (detail ? '' : '<a id="stamp" href="/@dev/post/ABC?ref=feed">10m</a>') +
    '<blockquote><article><a href="/@other/post/QUOTE">Quote</a></article></blockquote></article>' +
    '<article><a href="/@reply/post/REP">Reply</a></article></main>' +
    '<div role="status">Saved</div><div role="dialog"><div role="button"><span>Save</span></div></div>',
    {url,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.eval(read('src/core/scan.js')+'\n'+read('src/platforms/threads/threads.js'))
  const doc = window.document
  const more = doc.querySelector('#more')
  const row = doc.querySelector('[role="dialog"] span')
  const start = () => window.threadsProbe(more, detail ? doc.querySelector('article') : null, 80)
  const feedback = text => doc.body.insertAdjacentHTML('beforeend','<div role="status">'+text+'</div>')
  return {doc,more,row,start,feedback}
}

for (const detail of [false,true]) {
  test('TH-01 Threads portal and delayed success on '+(detail?'detail':'feed'), async t => {
    const {start,row,feedback}=threadsLab(t,detail)
    const probe=start()
    if (detail) row.textContent='Simpan'
    const result=probe.select(row)
    row.closest('[role="dialog"]').remove()
    setTimeout(()=>feedback(detail?'Postingan disimpan':'Post saved'),10)
    const post=await result
    assert.equal(post.key,'th:ABC')
    assert.equal(post.url,threads+'@dev/post/ABC')
    assert.equal(await probe.select(row),null)
  })
}

test('TH-01 Threads rejects stale success, Unsave, failed Save and cancellation',async t=>{
  const {start,row,feedback}=threadsLab(t)
  for(const label of ['Unsave','Batal simpan','Remove from saved','Simpan ke Loot']){
    row.textContent=label
    assert.equal(await start().select(row),null)
  }
  row.textContent='Save'
  const failed=start().select(row)
  feedback("Couldn't save post")
  feedback('Saved')
  assert.equal(await failed,null)
  const probe=start()
  const pending=probe.select(row)
  probe.cancel()
  feedback('Saved')
  assert.equal(await pending,null)
  assert.equal(await start().select(row),null)
})

test('TH-01 Threads rejects recycled, detached and ambiguous cards',async t=>{
  const {start,row,doc,feedback}=threadsLab(t)
  const stamp=doc.querySelector('#stamp')
  const first=start()
  stamp.href='/@dev/post/NEW'
  assert.equal(await first.select(row),null)
  const pending=start().select(row)
  stamp.remove()
  feedback('Saved')
  assert.equal(await pending,null)
  const card=doc.querySelector('article')
  card.insertAdjacentHTML('beforeend','<a href="/@a/post/A">A</a><a href="/@b/post/B">B</a>')
  assert.equal(await start().select(row),null)
  card.lastElementChild.remove()
  const detached=start().select(row)
  card.remove()
  feedback('Saved')
  assert.equal(await detached,null)
})

test('TH-01 Threads discards an unscoped toast shared by two pending saves', async t => {
  const {doc,start,row,feedback}=threadsLab(t)
  const reply=doc.querySelector('main > article:last-child')
  reply.insertAdjacentHTML('beforeend','<button>More</button>')
  const a=start().select(row)
  const b=doc.defaultView.threadsProbe(reply.querySelector('button'),null,80).select(row)
  feedback('Saved')
  assert.deepEqual(await Promise.all([a,b]),[null,null])
})

test('TH-01 Threads Indonesian menu distinguishes native Simpan from Loot and adjacent options', async t=>{
  const {doc,row,start,more}=threadsLab(t)
  row.textContent='Simpan'
  const menu=row.closest('[role="dialog"]')
  menu.insertAdjacentHTML('beforeend','<button data-loot-action>Simpan ke Loot</button><button>Tidak tertarik</button><button>Salin tautan</button>')
  for(const other of menu.querySelectorAll('button')) assert.equal(await start().select(other),null)
  more.insertAdjacentHTML('afterend','<button id="bookmark" aria-label="Simpan" aria-pressed="false"></button>')
  const pending=start().select(row)
  menu.remove()
  doc.querySelector('#bookmark').setAttribute('aria-pressed','true')
  assert.equal((await pending).key,'th:ABC')
})

test('TH-01 Threads inline bookmark requires its own card and ignores reverse clicks', async t=>{
  const {doc,more}=threadsLab(t)
  const markup='<button><svg aria-label="Simpan"><path/></svg></button>'
  more.insertAdjacentHTML('afterend',markup)
  const button=more.nextElementSibling
  const reply=doc.querySelector('main > article:last-child')
  reply.insertAdjacentHTML('beforeend',markup)
  const start=()=>doc.defaultView.threadsProbe(button,null,80)
  assert.equal(await start().select(reply.querySelector('path')),null)
  const unrelated=start().select(button.querySelector('path'))
  reply.querySelector('svg').setAttribute('aria-label','Unsave')
  assert.equal(await unrelated,null)
  const pending=start().select(button.querySelector('path'))
  button.querySelector('svg').setAttribute('aria-label','Batal simpan')
  assert.equal((await pending).key,'th:ABC')
  assert.equal(await start().select(button),null)
})

const portraitPost=threads+'@studio.svg/post/Pic42'
const portraitUrl='https://img.cdninstagram.com/screen.webp?temporary=test'
const portraitThumb='data:image/webp;base64,QUJD'
const portraitMarkup='<div role="listitem" aria-posinset="1"><div data-pressable-container>'+
  '<a href="/@studio.svg/post/Pic42/media/0"><img width="306" height="537" src="'+portraitUrl+'"></a></div></div>'

function portraitResponse(win) {
  const fetched=[]
  win.fetch=async url=>{
    fetched.push(url)
    return {ok:url===portraitUrl,blob:async()=>({type:'image/webp',size:1200})}
  }
  win.createImageBitmap=async()=>({width:612,height:1074,close(){}})
  win.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
  win.HTMLCanvasElement.prototype.toDataURL=function(){return this.height>512?sharp:portraitThumb}
  return fetched
}

test('Threads photo in a numbered viewer belongs to the saved post, not to the avatar or a nested reply',async t=>{
  const page=feed(t,threads,'<article><a href="'+portraitPost+'"><time>1h</time></a><div dir="auto">Sebuah potret</div>'+
    '<a href="/@studio.svg"><img width="240" height="240" src="https://img.cdninstagram.com/avatar.jpg"></a>'+
    '<div aria-posinset="2"><a href="/@dev/post/Other"><time>2h</time></a><img width="400" src="https://img.cdninstagram.com/reply.jpg"></div>'+
    portraitMarkup+'<button id="mark" aria-label="Simpan"></button></article>')
  const fetched=portraitResponse(page.document.defaultView)
  const mark=page.document.querySelector('#mark')
  const saved=page.nativeClick(mark)
  mark.setAttribute('aria-label','Tersimpan')
  await saved
  assert.deepEqual(fetched,[portraitUrl])
  assert.equal(page.records['th:Pic42'].image,portraitThumb)
  assert.equal(page.records['th:Pic42'].ocrInput,undefined)
})

test('Threads menu can capture a photo while the background feed is temporarily inert',async t=>{
  const page=feed(t,threads,'<main><article><a href="'+portraitPost+'">1h</a>'+
    '<button id="more" aria-label="Lainnya">...</button><div dir="auto">Cerita ilustrasi</div>'+
    '<div role="button"><img width="306" height="537" src="'+portraitUrl+'"></div></article></main>')
  const fetched=portraitResponse(page.document.defaultView)
  const row=await page.open('#more','<div role="dialog"><div><svg></svg><span>Simpan</span></div></div>')
  page.document.querySelector('main').setAttribute('inert','')
  const saved=page.nativeClick(row)
  page.feedback('Disimpan')
  await saved
  assert.deepEqual(fetched,[portraitUrl])
  assert.equal(page.records['th:Pic42'].image,portraitThumb)
})

test('Threads photo retries stop when the feed recycles the saved card',async t=>{
  const page=feed(t,threads,'<article><a href="'+portraitPost+'">1h</a><div dir="auto">Cerita</div>'+
    '<button id="mark" aria-label="Simpan"></button></article>')
  const fetched=portraitResponse(page.document.defaultView)
  const mark=page.document.querySelector('#mark')
  const saved=page.nativeClick(mark)
  mark.setAttribute('aria-label','Tersimpan')
  await saved
  page.document.querySelector('article').innerHTML='<a href="/@another/post/Next">2h</a>'+
    '<img width="306" height="537" src="'+portraitUrl+'">'
  await new Promise(resolve=>setTimeout(resolve,320))
  assert.deepEqual(fetched,[])
  assert.equal(page.records['th:Pic42'].hasImage,undefined)
})

test('Threads native Save repairs a late photo after confirmation and keeps edits and OCR',async t=>{
  const app=imageReader()
  const page=feed(t,threads,'<article><a id="url" href="'+portraitPost+'"><time>1h</time></a><div dir="auto">Teks</div>'+
    '<div id="media"></div><button id="mark" aria-label="Simpan"></button></article>',app)
  const fetched=portraitResponse(page.document.defaultView)
  const mark=page.document.querySelector('#mark')
  const saved=page.nativeClick(mark)
  mark.setAttribute('aria-label','Tersimpan')
  await saved
  const original=app.records['th:Pic42']
  assert.equal(original.title,'Teks')
  assert.equal(original.image,undefined)
  await app.send({action:'updatePersonal',key:original.key,field:'note',value:'Catatan',previous:''},library)
  page.document.querySelector('#media').innerHTML='<img width="306" height="537" src="'+portraitUrl+'">'
  await new Promise(resolve=>setTimeout(resolve,320))
  assert.deepEqual(fetched,[portraitUrl])
  assert.equal(app.records[original.key].at,original.at)
  assert.equal(app.records[original.key].note,'Catatan')
  assert.equal(app.records[original.key].image,portraitThumb)
  assert.equal(app.reads[0].image,sharp)
  await app.complete(app.reads[0],{text:'Harga tiket'})
  assert.equal(app.records[original.key].ocrText,'Harga tiket')
  assert.equal(app.created.length,0)
  assert.ok(!JSON.stringify(app.records).includes('temporary'))
})

test('Threads ignores a delayed image for another post, stale save or trashed item',async()=>{
  const app=extension()
  const key='th:Pic42'
  await app.send({action:'save',url:portraitPost,title:'Foto'},threads)
  const at=app.records[key].at
  const patch={action:'attachThreadsPhoto',key,at,url:portraitPost,image:portraitThumb}
  assert.ok((await app.send(patch,fb)).error)
  await app.send({...patch,url:threads+'@studio.svg/post/Other'},threads)
  await app.send({...patch,at:at-1},threads)
  assert.equal(app.records[key].image,undefined)
  await app.send({action:'trashItems',keys:[key]},library)
  await app.send(patch,threads)
  assert.equal(app.records[key].removed,true)
  assert.equal(app.records[key].trash.image,undefined)
})

test('Threads photo fallback accepts alternate sources for the saved ID only',async t=>{
  const page=feed(t,portraitPost,'<main><article><a href="'+portraitPost+'">1h</a></article></main>')
  const win=page.document.defaultView
  const fetched=portraitResponse(win)
  const script=page.document.createElement('script')
  script.type='application/json'
  const photo={code:'Pic42',image_versions2:{candidates:[{url:'https://img.cdninstagram.com/expired.jpg'},{url:portraitUrl}]}}
  script.textContent=JSON.stringify([photo,{...photo,code:'Video',media_type:2},
    {code:'Pic42',user:{profile_pic_url:'https://img.cdninstagram.com/avatar.jpg'}},
    {code:'Reply',image_versions2:{candidates:[{url:'https://img.cdninstagram.com/reply.jpg'}]}}])
  page.document.head.append(script)
  assert.equal(win.threadsPhotoSources(page.document,'th:Video').length,0)
  const result=await page.receive({action:'readThreadsPhoto',key:'th:Pic42'})
  assert.equal(result.image,portraitThumb)
  assert.deepEqual(fetched,['https://img.cdninstagram.com/expired.jpg',portraitUrl])
})

test('Threads detail without a timestamp link requires a matching profile and caption',async t=>{
  const title='Potret perjalanan hari ini'
  const page=feed(t,portraitPost,'<main><article><a href="/@other">other</a><div dir="auto">'+title+'</div>'+
    '<img width="200" src="https://img.cdninstagram.com/other.jpg"></article>'+
    '<article><a href="/@studio.svg">studio.svg</a><div dir="auto">'+title+'</div>'+
    '<img width="306" height="537" src="'+portraitUrl+'"></article></main>')
  const fetched=portraitResponse(page.document.defaultView)
  const result=await page.receive({action:'readThreadsPhoto',key:'th:Pic42',title})
  assert.equal(result.image,portraitThumb)
  assert.deepEqual(fetched,[portraitUrl])
})

test('Threads opening a saved text card recovers only the matching post photo in the same tab',async t=>{
  const app=startup()
  const key='th:Pic42'
  await app.send({action:'save',url:portraitPost,title:'Teks asli'},threads)
  const original=app.records[key]
  const page=feed(t,portraitPost,'<main><article><a href="/@dev/post/Reply">Reply</a>'+
    '<img width="500" src="https://img.cdninstagram.com/reply.jpg"></article>'+
    '<article><a href="'+portraitPost+'"><time>1h</time></a>'+portraitMarkup+'</article></main>',app)
  const win=page.document.defaultView
  const fetched=portraitResponse(win)
  app.chrome.tabs.sendMessage=async (id,message)=>page.receive(message)
  const action=win.sourceAction(original,win.parsePost(original.url,original.source))
  assert.equal(action,'openPhoto')
  await app.send({action,key},library)
  await app.loaded(app.created[0])
  assert.deepEqual(fetched,[portraitUrl])
  assert.equal(app.records[key].image,portraitThumb)
  assert.equal(app.records[key].title,original.title)
  assert.equal(app.records[key].at,original.at)
  assert.ok(app.records[key].lastOpenedAt>=original.at)
  assert.equal(app.created.length,1)
  assert.equal(app.closed.length,0)
  assert.equal(win.sourceAction(app.records[key],win.parsePost(original.url,'Threads')),undefined)
})

test('Threads captures a portrait attachment inside the viewer, including one mounted on save',async t=>{
  const src='https://a.cdninstagram.com/portrait.jpg?temporary=1'
  for (const [late,attachment] of [
    [false,'<a href="/@dev/post/Pic/media"><img width="246" height="535" src="'+src+'"></a>'],
    [true,'<picture><source srcset="'+src+' 480w"><img alt=""></picture>'],
    [false,'<div style="background-image:url('+src+')" role="button"></div>']
  ]) {
    const page=feed(t,threads,'<article><a href="/@dev/post/Pic"><time>1h</time></a><div dir="auto">Potret</div>'+
      '<div data-pressable-container><a href="/@other/post/Q"><time>2h</time></a><img width="500" src="https://a.fbcdn.net/quote.jpg"></div>'+
      '<div data-pressable-container id="media">'+(late?'':attachment)+'</div>'+
      '<button id="mark"><svg aria-label="Simpan"><path/></svg></button></article>')
    const win=page.document.defaultView
    const fetched=[]
    win.fetch=async url=>{fetched.push(url);return {ok:true,blob:async()=>({type:'image/jpeg',size:20})}}
    win.createImageBitmap=async()=>({width:246,height:535,close(){}})
    win.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
    win.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/webp;base64,QUJD'
    const mark=page.document.querySelector('#mark')
    const saved=page.nativeClick(mark.querySelector('path'))
    if (late) page.document.querySelector('#media').innerHTML=attachment
    mark.innerHTML='<svg aria-label="Hapus dari simpanan"></svg>'
    await saved
    assert.deepEqual(fetched,[src])
    assert.equal(page.records['th:Pic'].image,'data:image/webp;base64,QUJD')
    assert.equal(page.records['th:Pic'].title,'Potret')
    assert.ok(!JSON.stringify(page.records).includes('temporary'))
  }
})

test('photo capture includes a clickable chart, excludes avatars and replies, and keeps evidence when unreadable',async t=>{
  for (const readable of [true,false]) {
    const page=feed(t,threads,'<article><a href="/@dev"><img width="300" height="300" src="https://a.fbcdn.net/profile.jpg"></a>'+
      '<a href="/@dev/post/Chart">1h</a><div dir="auto">Grafik hari ini</div>'+
      '<blockquote><img width="900" height="600" src="https://a.fbcdn.net/quoted.jpg"></blockquote>'+
      '<div role="button"><img width="730" height="340" data-src="https://a.cdninstagram.com/chart.jpg?temporary=1"></div>'+
      '<button id="mark"><svg aria-label="Simpan"><path/></svg></button></article>')
    const win=page.document.defaultView
    const fetched=[]
    win.fetch=async (url,opts)=>{
      fetched.push([url,opts.credentials])
      if (!readable) throw new TypeError('Blocked')
      return {ok:true,blob:async()=>({type:'image/jpeg',size:20})}
    }
    win.createImageBitmap=async()=>({width:730,height:340,close(){}})
    win.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
    win.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/webp;base64,QUJD'
    const mark=page.document.querySelector('#mark')
    const saved=page.nativeClick(mark.querySelector('path'))
    mark.innerHTML='<svg aria-label="Hapus dari simpanan"></svg>'
    await saved
    assert.deepEqual(fetched,[['https://a.cdninstagram.com/chart.jpg?temporary=1','omit']])
    const record=page.records['th:Chart']
    assert.equal(record.hasImage,true)
    assert.equal(record.image,readable?'data:image/webp;base64,QUJD':undefined)
    assert.equal(record.video,undefined)
    assert.ok(!JSON.stringify(record).includes('temporary'))
    const backup=await page.send({action:'exportCollection'},library)
    assert.equal(backup.items[0].hasImage,true)
    assert.equal(win.matchesQuery(record,'gambar'),true)
  }
})

test('TH-02 Threads native menu and inline Save reach storage only after confirmation',async t=>{
  const page=feed(t,threads,'<div data-pressable-container><a href="/@dev/post/ABC">1h</a>'+
    '<button id="more" aria-label="Lainnya">⋯</button><div dir="auto">Hello</div>'+
    '<button id="mark"><svg aria-label="Simpan"><path/></svg></button></div>')
  const open=()=>page.open('#more','<div role="dialog"><div><svg></svg><span>Simpan</span></div></div>')
  await open()
  const first=page.nativeClick(page.document.querySelector('#portal span'))
  assert.deepEqual(page.records,{})
  page.document.querySelector('#portal').remove()
  page.feedback('Disimpan')
  await first
  assert.equal(page.records['th:ABC'].title,'Hello')
  const mark=page.document.querySelector('#mark')
  const second=page.nativeClick(mark.querySelector('path'))
  mark.innerHTML='<svg aria-label="Hapus dari simpanan"></svg>'
  await second
  assert.match(page.document.querySelector('[data-loot-toast]').textContent,/Sudah ada/)
  assert.deepEqual(Object.keys(page.records),['th:ABC'])
})

test('TH-02 Threads failure or Unsave does not write to storage',async t=>{
  const page=feed(t,threads,'<article><a href="/@dev/post/ABC">1h</a><button>Simpan</button></article>')
  const button=page.document.querySelector('button')
  const pending=page.nativeClick(button)
  page.feedback('Gagal menyimpan','alert')
  await pending
  button.textContent='Unsave'
  page.nativeClick(button)
  page.feedback('Saved')
  await nextFrame()
  assert.deepEqual(page.records,{})
})

for (const via of ['bookmark','menu']) {
  test('TH-02 Threads '+via+' confirms a replaced SVG without a toast',async t=>{
    const page=feed(t,threads,'<div data-pressable-container><a href="/@dev/post/ABC">4 jam</a>'+
      '<button id="more" aria-label="Lainnya">⋯</button><div dir="auto">Dashboard</div>'+
      '<div id="wrap"><svg aria-label="Simpan"><path/></svg></div></div>')
    if(via==='menu') await page.open('#more','<div role="dialog"><div><span>Simpan</span><svg/></div></div>')
    const wrap=page.document.querySelector('#wrap')
    const result=page.nativeClick(page.document.querySelector(via==='menu'?'#portal span':'#wrap path'))
    page.document.querySelector('#portal')?.remove()
    wrap.innerHTML='<svg aria-label="Hapus dari item tersimpan"><path/></svg>'
    await result
    assert.equal(page.records['th:ABC'].url,threads+'@dev/post/ABC')
    assert.equal(page.records['th:ABC'].title,'Dashboard')
  })
}

test('Threads menu and native bookmark retain author and topic, excluding time and quotes', async t=>{
  const page=feed(t,threads,'<article><a href="/@dev">dev</a><a href="/search?q=UIUX">UIUX Design</a>'+
    '<a href="/@dev/post/ABC"><time>4 jam</time></a><button id="more" aria-label="More">...</button>'+
    '<div dir="auto">4 jam</div><div dir="auto">Landing page #desain</div><blockquote><a href="/tag/other">Other</a></blockquote>'+
    '<button id="save">Simpan</button></article>')
  await page.click(await page.open('#more','<div role="dialog"><button>Simpan</button></div>'))
  const post=page.records['th:ABC']
  assert.equal(post.author,'@dev')
  assert.deepEqual(post.tags,['UIUX Design','#desain'])
  assert.equal(post.title,'Landing page #desain')
  const result=page.nativeClick(page.document.querySelector('#save'))
  page.feedback('Disimpan')
  await result
  assert.equal(page.records['th:ABC'].at,post.at)
  const {window}=new JSDOM(read('index.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=page.chrome
  loadView(window)
  await window.render()
  const search=window.document.querySelector('#search')
  search.value='uiux'
  search.oninput()
  assert.equal(window.document.querySelector('.byline').textContent,'@dev · UIUX Design · #desain')
})

test('worker validates sender and links and serializes concurrent saves', async () => {
  const { send, records } = extension()
  const message = { action: 'save', title: 'Test', url: fb + 'a/posts/300?ref=feed' }
  const results = await Promise.all([send(message), send(message)])
  assert.equal(results.filter(r => r.duplicate).length, 1)
  assert.ok((await send(message, threads)).error)
  assert.ok((await send(message, 'https://web.facebook.com.example.com/')).error)
  assert.ok((await send({ ...message, url: 'javascript:alert(1)' })).error)
  assert.ok((await send({ action: 'clear' })).error)
  assert.deepEqual(Object.keys(records), ['fb:300'])
  assert.ok((await send({action:'clear'},popup)).error)
  assert.equal(records['fb:300'].source,'Facebook')
  await send({action:'clear'},library)
  assert.equal(records['fb:300'].removed,true)
})

test('popup searches excerpts and existing saved URLs, rendering untrusted text safely', async t => {
  const app = extension()
  app.records['fb:1'] = { source: 'Facebook', at: 1, url: fb + 'reel/1', title: 'Legacy' }
  const excerpt = { action: 'save', title: '<img src=x>' }
  assert.ok((await app.send(excerpt)).excerpt)
  assert.ok((await app.send(excerpt)).duplicate)
  const {window} = new JSDOM(read('index.html'), {runScripts: 'outside-only'})
  t.after(() => window.close())
  window.chrome = app.chrome
  loadView(window)
  await window.render()
  const {document} = window
  assert.equal(document.getElementById('syncPanel').firstElementChild.id,'sync')
  assert.equal(document.querySelectorAll('#list a').length, 1)
  assert.equal(document.querySelectorAll('#list article').length, 1)
  assert.equal(document.querySelectorAll('img').length, 0)
  const search = document.querySelector('#search')
  search.value = 'Legacy'
  search.oninput()
  assert.equal(document.querySelector('#list article'), null)
  assert.equal(document.querySelector('#list a').href, 'https://www.facebook.com/reel/1')
})


const viewerNoise = 'This photo is from a post. View Post Kukuh Aldyanto d s S r n e o t o o 6 c h 9 9 1 h m 2 t 1 i 1 · Comments No comments yet Be the first to comme'
const menu = '<div role="menu"><div role="menuitem"><span>Save Post</span></div></div>'
const caption = '2026 jadi tahun transisi besar di dunia UI/UX. Fokus kita mulai bergeser.'
const photo = fb + 'photo/?fbid=901&set=pcb.500&ref=feed'
const fullPost = 'https://www.facebook.com/kukuh/posts/pfbidExample'
const article = '<article><h3><a href="/kukuh">Kukuh Aldyanto</a></h3>' +
  '<button id="more" aria-label="Actions for this post">⋯</button>'
const feedCard = article + '<a href="/photo/?fbid=901&set=pcb.500"><time>3h</time></a>' +
  '<div data-ad-preview="message">' + caption + '<span role="button">See more</span></div></article>'
const viewerCard = '<div role="dialog"><div>This photo is from a post.' +
  '<a href="/kukuh/posts/pfbidExample?__cft__=x">View Post</a></div>' + article +
  '<a href="/photo/?fbid=901"><time>3h</time></a>' +
  '<span dir="auto">e d S s r o p n t o 1 9 7</span><div dir="auto">Comments</div>' +
  '<div dir="auto">No comments yet</div><article><div dir="auto">A reply</div></article></article></div>'

for (const order of ['feed first', 'viewer first']) {
  test('one full post and a clean feed caption, ' + order, async t => {
    const app = extension()
    const home = feed(t, fb, feedCard, app)
    const viewer = feed(t, photo, viewerCard, app)
    const pages = order === 'feed first' ? [home, viewer] : [viewer, home]
    for (const page of pages) await page.click(await page.open('#more', menu))
    assert.deepEqual(Object.keys(app.records), ['fb:pfbidExample'])
    const saved = app.records['fb:pfbidExample']
    assert.equal(saved.url, fullPost)
    assert.equal(saved.title, caption)
    assert.equal(saved.author, 'Kukuh Aldyanto')
    assert.deepEqual(saved.mediaKeys, ['fb:901'])
  })
}

test('a video with a timestamp never outranks a View Post permalink', async t => {
  const page = feed(t, fb + 'watch/?v=86', article +
    '<a href="/watch/?v=86"><time>3h</time></a>' +
    '<a href="/permalink.php?story_fbid=444&id=55&ref=x"><span>Lihat postingan</span></a></article>')
  await page.click(await page.open('#more', menu))
  assert.equal(page.records['fb:444'].url, 'https://www.facebook.com/permalink.php?story_fbid=444&id=55')
  assert.deepEqual(page.records['fb:444'].mediaKeys, ['fb:86'])
})

test('different posts sharing an attachment or caption stay separate', async () => {
  const app = extension()
  for (const id of ['500', '501']) {
    await app.send({ action: 'save', url: fb + 'a/posts/' + id, title: caption, media: [fb + 'photo/?fbid=91&set=a.1'] })
  }
  assert.equal(Object.keys(app.records).length, 2)
  await app.send({action:'save', url: fb + 'photo/?fbid=92&set=a.1', title: caption})
  assert.equal(Object.keys(app.records).length, 3)
})

test('legacy viewer noise is cleaned immediately and re-saving merges previous records', async t => {
  const app = extension()
  app.records['fb:901'] = { source:'Facebook', title:viewerNoise, url:fb + 'photo/?fbid=901', at:2 }
  app.records['fb:pfbidExample'] = { source:'Facebook', title:caption, url:fullPost, at:1 }
  const { window } = new JSDOM(read('index.html'), {runScripts:'outside-only'})
  t.after(() => window.close())
  window.chrome = app.chrome
  loadView(window)
  await window.render()
  const list = window.document.querySelector('#list')
  assert.equal(list.querySelector('.excerpt').textContent, 'Kukuh Aldyanto')
  const viewer = feed(t, photo, viewerCard, app)
  await viewer.click(await viewer.open('#more', menu))
  await window.render()
  assert.equal(list.querySelectorAll('a').length, 1)
  assert.equal(list.querySelector('a').href, fullPost)
  assert.equal(list.querySelector('.excerpt').textContent, caption)
  assert.equal(app.records['fb:pfbidExample'].at, 1)
})


test('a regular feed post takes priority over a thumbnail timestamp and an unrelated nested View Post', async t => {
  const page = feed(t, fb, article + '<a href="/photo.php?fbid=732"><time>3h</time></a>' +
    '<a href="/kukuh/posts/500">3h</a><article><a href="/wrong/posts/222">View Post</a></article>' +
    '<div data-ad-preview="message">Original caption</div></article>')
  await page.click(await page.open('#more', menu))
  assert.deepEqual(Object.keys(page.records), ['fb:500'])
  assert.equal(page.records['fb:500'].url, 'https://www.facebook.com/kukuh/posts/500')
})

test('media from one post-specific set folds into the post even across different photos', async () => {
  const app = extension()
  await app.send({action:'save', url:photo, title:caption, caption:true})
  await app.send({action:'save', url:fullPost, media:[fb + 'photo/?fbid=902&set=pcb.500'], viewPost:true})
  assert.deepEqual(Object.keys(app.records), ['fb:pfbidExample'])
  assert.equal(app.records['fb:pfbidExample'].title, caption)
  assert.deepEqual(app.records['fb:pfbidExample'].mediaKeys, ['fb:901','fb:902'])
})

test('a hidden banner while a menu is open keeps its original post link', async t => {
  const page = feed(t, photo, viewerCard)
  const action = await page.open('#more', menu)
  page.document.querySelector('[role="dialog"] a').setAttribute('aria-hidden', 'true')
  await page.click(action)
  assert.equal(page.records['fb:pfbidExample'].url, fullPost)
})


const saveVideo = '<div role="menu"><div role="menuitem"><span>Save video</span></div></div>'
const gamingTitle = 'Ketagihan banget main game satu ini soalnya mirip downhill di ps2 Nama game:riders republic'
const gameCard = '<article><h3><a href="/groups/gamers">GamerWK</a></h3>' +
  '<a id="time" href="#">16h</a><button id="more" aria-label="Actions for this post">⋯</button>' +
  '<div data-ad-preview="message">' + gamingTitle + '</div>'

test('group video: late timestamp upgrades a legacy excerpt, retains the preview and opens the post', async t => {
  const app = extension()
  await app.send({action:'save', title:gamingTitle})
  const page = feed(t, fb, gameCard + '<video muted></video></article>', app)
  const time = page.document.querySelector('#time')
  time.addEventListener('mouseover', () => setTimeout(() => { time.href = '/groups/gamers/posts/490?ref=feed' }, 90))
  const player = page.document.querySelector('video')
  Object.defineProperties(player, {
    videoWidth:{value:640}, videoHeight:{value:360}, readyState:{value:3}, duration:{value:86.9}
  })
  const { HTMLCanvasElement } = page.document.defaultView
  HTMLCanvasElement.prototype.getContext = () => ({ drawImage(frame) { assert.equal(frame, player) } })
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/webp;base64,QUJD'
  await page.click(await page.open('#more',saveVideo))
  const post = page.records['fb:490']
  assert.deepEqual(Object.keys(page.records), ['fb:490'])
  assert.equal(post.url, 'https://www.facebook.com/groups/gamers/posts/490')
  assert.equal(post.video.seconds, 87)
  assert.equal(post.video.thumbnail, 'data:image/webp;base64,QUJD')
  await app.send({action:'save', url:post.url, title:gamingTitle, video:{}})
  const {window} = new JSDOM(read('index.html'), {runScripts:'outside-only'})
  t.after(() => window.close())
  window.chrome = app.chrome
  loadView(window)
  await window.render()
  const thumbnail = window.document.querySelector('#list a img')
  assert.equal(thumbnail.src, post.video.thumbnail)
  assert.equal(thumbnail.closest('a').href, post.url)
  assert.equal(window.document.querySelector('.duration').textContent, '1:27')
})

test('group and player metadata preserve long IDs and ignore nested videos and transient blob URLs', async t => {
  const page = feed(t, fb, gameCard +
    '<article><video data-video-id="999"></video></article>' +
    '<div data-ft=\'{"top_level_post_id":123456789123456789}\' data-store=\'{"videoID":"205"}\'>' +
    '<video src="blob:https://web.facebook.com/123"></video></div></article>')
  await page.click(await page.open('#more', saveVideo))
  const record = page.records['fb:123456789123456789']
  assert.equal(record.url, 'https://www.facebook.com/groups/gamers/posts/123456789123456789')
  assert.deepEqual(record.mediaKeys, ['fb:205'])
})

test('group video links and standalone player IDs open even without a visible permalink', async t => {
  const page = feed(t, fb, gameCard + '<a href="/groups/gamers/videos/321?ref=feed" aria-hidden="true"><video></video></a></article>')
  await page.click(await page.open('#more', saveVideo))
  assert.equal(page.records['fb:321'].url, 'https://www.facebook.com/groups/gamers/videos/321')
  const fallback = feed(t, fb, gameCard + '<video data-video-id="456"></video></article>')
  await fallback.click(await fallback.open('#more', saveVideo))
  assert.equal(fallback.records['fb:456'].url, 'https://www.facebook.com/watch/?v=456')
})

test('a full thumbnail quota does not lose a valid link and a caption match never combines different authors', async () => {
  const app = extension()
  const local = app.chrome.storage.local
  const write = local.set
  local.set = async values => {
    if (Object.values(values).some(item => item.video?.thumbnail)) throw Error('QUOTA_BYTES exceeded')
    await write(values)
  }
  const preview = {thumbnail:'data:image/jpeg;base64,QUJD', seconds:20}
  await app.send({action:'save', author:'Alice', title:gamingTitle, video:preview})
  await app.send({action:'save', author:'Bob', url:fb+'watch/?v=45', title:gamingTitle, video:preview})
  assert.equal(Object.keys(app.records).length, 2)
  assert.equal(app.records['fb:45'].url, 'https://www.facebook.com/watch/?v=45')
  assert.deepEqual(app.records['fb:45'].video, {seconds:20})
})


test('when a video blocks frame access Loot uses a poster or keeps the post clickable without an image', async t => {
  const app = feed(t, fb, gameCard + '<a href="/groups/gamers/posts/555">Permalink</a><video></video></article>')
  const {HTMLCanvasElement, HTMLVideoElement, Image} = app.document.defaultView
  const player = app.document.querySelector('video')
  Object.defineProperties(player, {
    videoWidth:{value:640}, videoHeight:{value:360}, readyState:{value:3}, duration:{value:66}
  })
  HTMLCanvasElement.prototype.getContext = () => ({drawImage(frame) {
    if (frame instanceof HTMLVideoElement) throw new Error('Frame access denied')
  }})
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/webp;base64,QUJD'
  await app.click(await app.open('#more', saveVideo))
  assert.equal(app.records['fb:555'].url, 'https://www.facebook.com/groups/gamers/posts/555')
  assert.deepEqual(app.records['fb:555'].video, {seconds:66})
  const cover = new Image()
  Object.defineProperties(cover, {naturalWidth:{value:320},naturalHeight:{value:180},complete:{value:true}})
  const preview = await app.document.defaultView.videoPreview(player,cover)
  assert.equal(preview.thumbnail,'data:image/webp;base64,QUJD')
})

test('a temporary video URL never becomes a dead link or an unrelated avatar photo', async t => {
  const page = feed(t, fb, gameCard + '<a href="/photo.php?fbid=12">Avatar</a>' +
    '<video src="blob:https://web.facebook.com/local"></video></article>')
  await page.click(await page.open('#more', saveVideo))
  const record = Object.values(page.records)[0]
  assert.equal(record.url, '')
  assert.ok(record.video)
  assert.match(page.document.querySelector('[data-loot-toast]').textContent,/Tautan video belum tersedia/)
})


const nativeCard = article + '<a href="/person/posts/883">12h</a><div data-ad-preview="message">Post for native save</div></article>'
const nextFrame = () => new Promise(resolve => setImmediate(resolve))

const publicText = 'Dilema Bikin Sekolah Beasiswa Gratis. Catatan panjang tentang membangun sekolah dan biaya operasional setiap bulan.'
const publicCard = article + '<div data-ad-preview="message">' + publicText + '</div>'

test('profile post metadata preserves long owner and story IDs, excluding quoted posts', async t => {
  for (const [html, target] of [
    ['<div data-ft=\'{"content_owner_id_new":123456789123456789,"top_level_post_id":987654321987654321}\'></div>',
      'permalink.php?story_fbid=987654321987654321&id=123456789123456789'],
    ['<div data-post-id="pfbidABC"></div>', 'kukuh/posts/pfbidABC'],
    ['<div data-post-id="123_456"></div>', 'permalink.php?story_fbid=456&id=123'],
    ['<a href="/profile.php?id=98&story_fbid=102&ref=feed">2 hours ago</a>', 'permalink.php?story_fbid=102&id=98']
  ]) {
    const page = feed(t, fb, publicCard + '<article data-post-id="99"></article>' + html + '</article>')
    await page.click(await page.open('#more',menu))
    assert.deepEqual(Object.values(page.records).map(item => item.url), ['https://www.facebook.com/' + target])
  }
})

test('feed timestamp populated on mousemove becomes a clean profile permalink', async t => {
  const page = feed(t, fb, article + '<a href="#" id="time">2 hours ago</a><div data-ad-preview="message">Profil</div></article>')
  const stamp = page.document.querySelector('#time')
  stamp.addEventListener('mousemove', () => { stamp.href = '/kukuh/posts/pfbidNew?tracking=1' })
  await page.click(await page.open('#more',menu))
  assert.equal(page.records['fb:pfbidNew'].url, 'https://www.facebook.com/kukuh/posts/pfbidNew')
})

test('confirmed native feed save repairs only the matching post from Saved', async t => {
  const app = startup([{url:fb+'other/posts/888', title:'Unrelated'}, {url:fb+'kukuh/posts/900', title:publicText.slice(0,78)+'…'}])
  const page = feed(t, fb, publicCard + '</article>', app)
  await page.click(await page.open('#more',menu))
  const [record] = Object.values(app.records)
  assert.equal(record.author, 'Kukuh Aldyanto')
  assert.equal(app.requests.length,1)
  await app.complete(app.requests[0])
  assert.equal(app.records['fb:900'].url,'https://www.facebook.com/kukuh/posts/900')
  assert.equal(app.records['fb:900'].at,record.at)
  assert.equal(app.records['fb:900'].title,publicText)
  assert.equal(app.records[statusKey].repaired,1)
  assert.equal(Object.keys(app.records).length,2)
})

test('manual sync repairs a legacy text excerpt while preserving its original date', async () => {
  const app = startup([{url:fb+'kukuh/posts/902', title:publicText, savedAt:Date.now()-5000}])
  app.records['excerpt:legacy'] = {source:'Facebook',url:'',title:publicText,at:123}
  await app.send({action:'syncNow',source:'Facebook'},popup)
  await app.complete(app.requests[0])
  assert.equal(app.records['fb:902'].at,123)
  assert.equal(app.records['excerpt:legacy'],undefined)
})

test('no speculative matches for ambiguous text or conflicting authors, no automatic tab when disabled', async () => {
  for (const items of [
    [{url:fb+'b/posts/10',author:'B',title:publicText}],
    [10,11].map(id=>({url:fb+'b/posts/'+id,title:publicText}))
  ]) {
    const app = startup(items.map(item => ({...item, savedAt:Date.now()-5000})))
    await app.send({action:'syncPreference',source:'Facebook',enabled:false},popup)
    await app.send({action:'save',nativeSave:true,title:publicText,author:'A'})
    assert.equal(app.requests.length,0)
    await app.send({action:'syncNow',source:'Facebook'},popup)
    await app.complete(app.requests[0])
    assert.ok(Object.keys(app.records).some(key=>key.startsWith('excerpt:')))
    assert.equal(app.records[statusKey].repaired,0)
  }
})

test('native click waits for new Facebook feedback, preserves the original card and ignores stale UI', async t => {
  const page = feed(t, fb, nativeCard)
  page.feedback('Post saved')
  const row = await page.open('#more', '<div role="menu"><div role="menuitem"><span>Save Post</span><span>Add to your saved items.</span></div></div>')
  const result = page.nativeClick(row.firstElementChild)
  page.document.querySelector('#portal').remove()
  page.document.querySelector('article').remove()
  page.feedback('Your comment was posted')
  await nextFrame()
  assert.deepEqual(page.records,{})
  page.feedback('Saved to your saved items. Undo', 'alert')
  await result
  assert.equal(page.records['fb:883'].title, 'Post for native save')
})

test('an Indonesian collection chooser can be cancelled or completed without adding a Loot control', async t => {
  const page = feed(t, fb, nativeCard)
  const choose = async () => {
    const result = page.nativeClick(await page.open('#more', '<div role="menu"><button>Simpan postingan</button></div>'))
    page.document.querySelector('#portal').remove()
    page.document.body.insertAdjacentHTML('beforeend', '<div role="dialog"><h2>Simpan ke koleksi</h2><button>Batal</button></div>')
    await nextFrame()
    return {result, dialog:page.document.querySelector('[role=dialog]')}
  }
  const first = await choose()
  assert.deepEqual(page.records,{})
  page.nativeClick(first.dialog.querySelector('button'))
  first.dialog.remove()
  await first.result
  page.feedback('Tersimpan')
  assert.deepEqual(page.records,{})
  const second = await choose()
  second.dialog.remove()
  page.feedback('Postingan berhasil disimpan ke koleksi')
  await second.result
  assert.deepEqual(Object.keys(page.records),['fb:883'])
})

test('Facebook errors, reporting and Unsave are never treated as saving', async t => {
  const page = feed(t, fb, nativeCard)
  const result = page.nativeClick(await page.open('#more', menu))
  page.feedback("Couldn't save post. Try again.", 'alert')
  await result
  for (const label of ['Unsave post','Batal simpan postingan','Report post','Remove from saved']) {
    await page.open('#more', '<div role="menu"><button>' + label + '</button></div>')
    page.nativeClick(page.document.querySelector('#portal button'))
    page.feedback('Post saved')
    await nextFrame()
  }
  assert.deepEqual(page.records,{})
})

test('switching to Unsave confirms a native menu save with no toast', async t => {
  const page = feed(t, fb, nativeCard)
  const row = await page.open('#more',menu)
  const result = page.nativeClick(row)
  row.textContent = 'Unsave Post'
  await result
  assert.deepEqual(Object.keys(page.records),['fb:883'])
  await page.nativeClick(row)
  assert.deepEqual(Object.keys(page.records),['fb:883'])
})

test('an inline native save button is copied only after its checked state changes', async t => {
  const page = feed(t, fb, '<article><a href="/groups/art/posts/805">1h</a><button aria-label="Save video" aria-pressed="false">⋯</button></article>')
  const button = page.document.querySelector('button')
  const result = page.nativeClick(button)
  assert.deepEqual(page.records,{})
  button.setAttribute('aria-pressed','true')
  await result
  assert.ok(page.records['fb:805'].video)
})


const statusKey = 'loot:facebookSync'
const threadsKey = 'loot:threadsSync'
const checkThreads = {action:'syncNow',source:'Threads'}
const phonePost = id => ({url:threads+'@dev/post/'+id,title:'Post '+id})

function threadsSavedPage(t, html, path='saved') {
  const {window} = new JSDOM(html,{url:threads+path,runScripts:'outside-only'})
  t.after(()=>window.close())
  let receive
  window.chrome = {runtime:{onMessage:{addListener(fn){receive=fn}}}}
  window.setTimeout = fn=>queueMicrotask(fn)
  window.eval(['src/core/scan.js','src/content/video.js','src/platforms/threads/threads.js','src/content/saved.js'].map(read).join(';\n'))
  return message=>new Promise(resolve=>{
    if (!receive(message,{},resolve)) resolve(null)
  })
}

test('TH-03 reads only Saved, syncs desktop A then phone B, and checks twice without duplicates', async t=>{
  const app=startup()
  await app.send({action:'save',...phonePost('A')},threads)
  const original=app.records['th:A'].at
  const row=id=>'<article><a href="/topic/design">Design</a><a href="/@dev/post/'+id+'?ref=app"><time datetime="2019-01-01">4 jam</time></a>'+
    '<div dir="auto">Karya '+id+' #ui</div><article><a href="/@quote/post/quote">quote</a></article></article>'
  const html='<main><section aria-label="Untuk Anda">'+row('feed')+'</section>'+
    '<section aria-label="Tersimpan">'+row('B')+row('B')+row('A')+row('old')+'</section></main>'
  const readSaved=threadsSavedPage(t,html)
  assert.equal(await threadsSavedPage(t,html,'')({action:'readThreadsSaved'}),null)
  const response=await readSaved({action:'readThreadsSaved'})
  await app.launch()
  const tab=app.requests[1]
  assert.equal(tab.url,threads+'saved')
  assert.equal(app.created.length,0)
  await app.send(checkThreads,popup)
  assert.equal(app.requests.length,2)
  await app.complete(tab,response)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(app.records[threadsKey].added,1)
  assert.equal(app.records[threadsKey].head,'th:B')
  assert.equal(app.records['th:A'].at,original)
  assert.equal(app.records['th:B'].author,'@dev')
  assert.equal(app.records['th:B'].title,'Karya B #ui')
  assert.deepEqual(app.records['th:B'].tags,['Design','#ui'])
  assert.deepEqual(app.closed,[])
  await app.send(checkThreads,popup)
  await app.complete(app.requests[2],response)
  assert.equal(app.records[threadsKey].added,0)
  assert.deepEqual(Object.keys(app.records).sort(),[threadsKey,'th:A','th:B'])
  assert.equal((await app.chrome.storage.session.get())[statusKey].silent,true)
  const {window}=new JSDOM(read('index.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  loadView(window)
  await window.render()
  const el=id=>window.document.getElementById(id)
  assert.equal(el('total').textContent,'2 simpanan')
  assert.equal(el('check').disabled,true)
  assert.equal(el('threadsCheck').disabled,false)
  assert.match(el('threadsStatus').textContent,/0 baru/)
  assert.equal(el('list').firstChild.href,phonePost('B').url)
})

test('TH-03 baseline skips history and preserves intervening phone saves and desktop saves', async ()=>{
  const items=['old','archive'].map(phonePost)
  const app=startup(items)
  const check=async()=>{
    await app.send(checkThreads,popup)
    await app.complete(app.requests.at(-1))
  }
  await check()
  assert.equal(app.records[threadsKey].baseline,true)
  assert.equal(app.records['th:old'],undefined)
  await app.send({action:'save',...phonePost('PC')},threads)
  items.unshift(...['PC','B','A'].map(phonePost),{...phonePost('expired'),savedAt:Date.now()-90000000})
  await check()
  assert.equal(app.records[threadsKey].added,2)
  assert.ok(app.records['th:B'].sortAt>app.records['th:A'].sortAt)
  assert.equal(app.records['th:expired'],undefined)
  assert.equal(app.records['th:old'],undefined)
  await check()
  assert.equal(app.records[threadsKey].added,0)
})

test('TH-03 lost checkpoint can use a saved desktop post without opening a tab',async()=>{
  const app=startup(['B','PC','old'].map(phonePost))
  app.records[threadsKey]={enabled:true,head:'th:gone'}
  await app.send({action:'save',...phonePost('PC')},threads)
  await app.send(checkThreads,popup)
  await app.complete(app.requests[0])
  assert.equal(app.records[threadsKey].added,1)
  assert.equal(app.records['th:B'].source,'Threads')
  assert.equal(app.records['th:old'],undefined)
  assert.equal(app.created.length,0)
})

test('TH-03 matching the next Saved row survives missing heads and unreadable responses',async()=>{
  const app=startup()
  const scan=async response=>{
    await app.send(checkThreads,popup)
    await app.complete(app.requests.at(-1),response)
  }
  await scan({items:['A','older','oldest'].map(phonePost)})
  await scan({needsPage:true})
  await scan({items:['B','older','oldest'].map(phonePost)})
  assert.equal(app.records[threadsKey].added,1)
  assert.equal(app.records['th:older'],undefined)
  assert.ok(app.records['th:B'])
  await scan({items:['B','older','oldest'].map(phonePost)})
  assert.equal(app.records[threadsKey].added,0)
})

test('TH-03 partial Saved still imports proven recent saves and keeps the old boundary',async()=>{
  const app=startup()
  app.records[threadsKey]={enabled:true,head:'th:A'}
  await app.send(checkThreads,popup)
  await app.complete(app.requests[0],{items:[{...phonePost('B'),savedAt:Date.now()-20000},phonePost('unknown')]})
  assert.ok(app.records['th:B'])
  assert.equal(app.records['th:unknown'],undefined)
  assert.equal(app.records[threadsKey].head,'th:A')
  assert.equal(app.records[threadsKey].added,1)
  assert.equal(app.records[threadsKey].needsPage,true)
})

async function threadsPopup(t,app) {
  const {window}=new JSDOM(read('index.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  const runtime={...app.chrome.runtime,sendMessage:msg=>app.send(msg,popup)}
  window.chrome={...app.chrome,runtime}
  loadView(window)
  await window.render()
  return window
}

test('TH-03 Cek Threads loads a temporary rendered page after a shell and imports both phone saves once',async t=>{
  const app=startup()
  await app.send({action:'save',...phonePost('PC')},threads)
  const window=await threadsPopup(t,app)
  const el=id=>window.document.getElementById(id)
  const row=id=>'<article><a href="/@dev/post/'+id+'"><time>4h</time></a><span dir="auto">Test '+id+'</span></article>'
  const read=threadsSavedPage(t,'<main><h1>Tersimpan</h1>'+['C','B','PC','old'].map(row).join('')+'</main>')
  app.chrome.tabs.sendMessage=(_,msg)=>read(msg)
  for(const added of [2,0]) {
    await el('threadsCheck').onclick()
    await app.complete(app.requests.at(-1),{needsPage:true})
    const tab=app.created.at(-1)
    assert.equal(tab?.url,threads+'saved')
    assert.equal(tab.active,false)
    await window.render()
    assert.match(el('threadsStatus').textContent,/tab sementara/i)
    assert.equal(el('threadsCheck').disabled,true)
    await app.loaded(tab)
    assert.equal(app.records[threadsKey].added,added)
    assert.equal(app.records['th:old'],undefined)
    assert.equal(app.records[statusKey],undefined)
    assert.equal(app.closed.at(-1),tab.id)
  }
  await window.render()
  assert.equal(el('list').firstChild.href,phonePost('C').url)
  assert.equal(el('list').children.length,3)
  assert.deepEqual(app.closed,[100,101])
  assert.equal((await app.chrome.runtime.getContexts()).length,0)
})

test('TH-03 temporary tab applies only to the pressed button and stays open after takeover',async t=>{
  const app=startup(['B','PC'].map(phonePost))
  await app.send({action:'save',...phonePost('PC')},threads)
  const window=await threadsPopup(t,app)
  const check=()=>window.document.getElementById('threadsCheck').onclick()
  await check()
  await app.complete(app.requests[0])
  assert.equal(app.records[threadsKey].added,1)
  assert.equal(app.created.length,0)
  await check()
  await app.complete(app.requests[1],{needsPage:true})
  assert.equal(app.created.length,1)
  await check()
  assert.equal(app.requests.length,2)
  await app.chrome.tabs.onActivated.fire({tabId:100})
  app.chrome.tabs.sendMessage=async(id,request)=>{
    assert.equal(id,100)
    assert.equal(request.visibleOnly,true)
    return {items:['C','B','PC'].map(phonePost)}
  }
  await app.loaded(app.created[0])
  assert.ok(app.records['th:C'])
  assert.deepEqual(app.closed,[])
  await app.launch()
  await app.complete(app.requests.find(msg=>msg.source==='Facebook'),{needsPage:true})
  await app.complete(app.requests.at(-1),{needsPage:true})
  assert.equal(app.created.length,1)
  assert.equal(app.records[threadsKey].head,'th:C')
})

test('TH-03 an unavailable reader falls back once, failed tabs retain the checkpoint and allow retry',async t=>{
  const app=startup()
  const window=await threadsPopup(t,app)
  app.records[threadsKey]={enabled:true,head:'th:PC'}
  app.chrome.offscreen.createDocument=async()=>{throw Error('unavailable')}
  const check=()=>window.document.getElementById('threadsCheck').onclick()
  const create=app.chrome.tabs.create
  app.chrome.tabs.create=async()=>{throw Error('window closed')}
  await check()
  assert.match(app.records[threadsKey].error,/gagal dibuka/)
  assert.equal(app.records[threadsKey].head,'th:PC')
  app.chrome.tabs.create=create
  await check()
  app.chrome.tabs.sendMessage=async()=>({error:'Login ke Threads'})
  await app.loaded(app.created[0])
  assert.match(app.records[threadsKey].error,/Login/)
  assert.equal(app.records[threadsKey].head,'th:PC')
  assert.deepEqual(app.closed,[100])
  await app.send({action:'syncNow',source:'Facebook',allowTemporaryTab:true},popup)
  await app.send({...checkThreads,allowTemporaryTab:true},library)
  assert.equal(app.created.length,1)
})

test('TH-03 client-only page permits recovering only the undated top row with an explicit click',async t=>{
  const app=startup(['B','old'].map(phonePost))
  const window=await threadsPopup(t,app)
  const button=window.document.getElementById('threadsTop')
  assert.equal(button.hidden,true)
  await window.document.getElementById('threadsCheck').onclick()
  assert.equal(app.created.length,0)
  await app.complete(app.requests[0],{needsPage:true})
  await app.loaded(app.created[0])
  await window.render()
  assert.equal(app.records['th:B'],undefined)
  assert.equal(button.hidden,false)
  assert.match(button.textContent,/@dev/)
  const candidate=(await app.chrome.storage.session.get())['loot:threadsTop']
  assert.ok((await app.send({action:'acceptThreadsTop',id:candidate.id},threads)).error)
  assert.ok((await app.send({action:'acceptThreadsTop',id:'other'},popup)).error)
  await button.onclick()
  assert.equal(app.records['th:B'].author,'@dev')
  assert.equal(button.hidden,true)
  assert.equal(app.records['th:old'],undefined)
  assert.equal(app.records[threadsKey].head,'th:B')
  assert.equal(app.records[statusKey],undefined)
  assert.ok((await app.send({action:'acceptThreadsTop',id:candidate.id},popup)).error)
})

test('popup keeps sync behind one button and preserves the search and scroll position on updates',async t=>{
  const app=startup()
  await app.send({action:'save',...phonePost('Test')},threads)
  app.records[statusKey]={enabled:true,error:'Periksa akun',needsPage:true}
  const win=await threadsPopup(t,app)
  const doc=win.document
  const el=id=>doc.getElementById(id)
  const toggle=el('syncToggle')
  assert.equal(el('help'),null)
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
  assert.equal(el('syncPanel').hidden,true)
  assert.equal(el('syncNotice').hidden,false)
  el('search').value='test'
  el('search').oninput()
  el('list').scrollTop=75
  toggle.click()
  assert.equal(el('syncPanel').hidden,false)
  assert.equal(el('facebookSavedTab').hidden,false)
  assert.equal(el('check').hidden,true)
  el('openSchedules').click()
  el('threadsStartup').focus()
  await win.render()
  assert.equal(el('list').scrollTop,75)
  assert.equal(el('syncPanel').hidden,false)
  assert.equal(el('search').value,'test')
  assert.equal(el('list').querySelector('mark').textContent,'Test')
  doc.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',cancelable:true}))
  assert.equal(doc.activeElement,el('openSchedules'))
  assert.equal(el('syncPanel').hidden,false)
  assert.equal(el('syncSchedules').hidden,true)
  doc.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',cancelable:true}))
  assert.equal(doc.activeElement,toggle)
  assert.equal(el('syncPanel').hidden,true)
  toggle.click()
  el('search').focus()
  assert.equal(el('syncPanel').hidden,true)
  toggle.click()
  el('listLabel').click()
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
  el('list').firstElementChild.focus()
  await win.render()
  assert.equal(doc.activeElement,el('list').firstElementChild)
  doc.dispatchEvent(new win.KeyboardEvent('keydown',{key:'/'}))
  assert.equal(doc.activeElement,el('search'))
  assert.equal(app.requests.length,0)
})

test('manual sync buttons open the named platform with Threads active', async t=>{
  const app = startup()
  const {window} = new JSDOM(read('index.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  app.chrome.tabs.query = async ()=>[{url:threads}]
  const background = app.chrome.runtime.sendMessage
  app.chrome.runtime.sendMessage = message=>message.action === 'readSavedResponse' ? background(message) : app.send(message,popup)
  window.chrome = app.chrome
  loadView(window)
  await window.render()
  const el = id=>window.document.getElementById(id)
  assert.equal(el('syncPanel').firstElementChild.id,'threadsSync')
  el('syncToggle').click()
  assert.equal(el('syncToggle').getAttribute('aria-expanded'),'true')
  assert.equal(el('threadsCheck').textContent,'Cek Threads')
  assert.equal(el('check').textContent,'Cek Facebook')
  await el('threadsCheck').onclick()
  assert.deepEqual(app.requests.map(tab=>tab.url),[threads+'saved'])
  assert.match(el('threadsStatus').textContent,/Mengecek simpanan Threads/)
  assert.equal(el('syncToggle').getAttribute('aria-busy'),'true')
  await el('check').onclick()
  assert.deepEqual(app.requests.map(tab=>tab.url),[threads+'saved','https://www.facebook.com/saved/'])
  assert.match((await app.send({action:'syncNow'},popup)).error,/Pilih Cek/)
  assert.equal(app.requests.length,2)
  assert.equal(app.created.length,0)
})

test('TH-03 login, timeout, activation and cancellation are isolated from Facebook', async ()=>{
  const app=startup([phonePost('A')])
  const {tabs,alarms}=app.chrome
  app.records[threadsKey]={enabled:true,head:'th:A'}
  await app.send({action:'syncWithTab',source:'Facebook'},popup)
  await app.send({action:'syncWithTab',source:'Threads'},popup)
  app.created[1].url=threads+'login?next=saved'
  await app.loaded(app.created[1])
  assert.match(app.records[threadsKey].error,/Login ke Threads/)
  await app.send({action:'syncWithTab',source:'Threads'},popup)
  await alarms.onAlarm.fire({name:'threadsSavedTimeout',scheduledTime:Date.now()+61000})
  assert.match(app.records[threadsKey].error,/lama/)
  assert.equal(app.records[threadsKey].head,'th:A')
  assert.deepEqual(app.closed,[101,102])
  await app.send({action:'syncWithTab',source:'Threads'},popup)
  await tabs.onActivated.fire({tabId:103})
  let done
  tabs.sendMessage=async (_,msg)=>{
    if(msg.action==='readThreadsSaved'){
      assert.equal(msg.visibleOnly,true)
      return new Promise(resolve=>{done=resolve})
    }
  }
  await app.loaded(app.created[3])
  await app.send({action:'syncPreference',source:'Threads',enabled:false},popup)
  done({items:[phonePost('B'),phonePost('A')]})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(app.records['th:B'],undefined)
  assert.equal((await app.chrome.storage.session.get())[statusKey].tabId,100)
  await app.send({action:'clear'},library)
  assert.deepEqual(app.closed,[101,102,100])
  assert.equal(app.records[threadsKey].enabled,false)
  assert.equal(app.records[threadsKey].head,'th:A')
})

test('TH-03 empty baseline, unrecognized pages and unrelated URLs are distinct', async ()=>{
  const app=startup()
  let result={items:[],empty:true}
  app.chrome.tabs.sendMessage=async()=>result
  const check=async()=>{
    await app.send({action:'syncWithTab',source:'Threads'},popup)
    await app.loaded(app.created.at(-1))
  }
  await check()
  result={items:[phonePost('first'),{url:fb+'posts/7'}]}
  await check()
  assert.ok(app.records['th:first'])
  assert.equal(app.records['fb:7'],undefined)
  result={items:[]}
  await check()
  assert.match(app.records[threadsKey].error,/terbaca/)
  assert.equal(app.records[threadsKey].head,'th:first')
  await app.send({action:'syncWithTab',source:'Threads'},popup)
  app.created.at(-1).url=threads
  await app.loaded(app.created.at(-1))
  assert.match(app.records[threadsKey].error,/keluar/)
  assert.deepEqual(app.closed,[100,101,102])
})
test('video recovery on opening a source reads the matching player only, keeps notes, and ignores unrelated replies',async t=>{
  const thumbnail='data:image/webp;base64,QUJD'
  for (const [key,url,origin] of [['th:Clip',phonePost('Clip').url,threads],['fb:222',fb+'posts/222',fb]]) {
    const app=startup()
    await app.send({action:'save',url,title:'Film',author:'Ayu',video:{}},origin)
    const post=app.records[key]
    const page=feed(t,post.url,'<main><article><a href="'+post.url+'">Film</a>'+
      '<blockquote><video></video></blockquote><video id="clip"></video></article></main>',app)
    const player=page.document.querySelector('#clip')
    Object.defineProperties(player,{videoWidth:{value:640},videoHeight:{value:360},
      readyState:{value:3},duration:{value:13.1}})
    const win=page.document.defaultView
    win.HTMLCanvasElement.prototype.getContext=()=>({drawImage(frame){assert.equal(frame,player)}})
    win.HTMLCanvasElement.prototype.toDataURL=()=>thumbnail
    const action=win.sourceAction(post,win.parsePost(post.url,post.source))
    assert.equal(action,'openVideo')
    assert.ok((await app.send({action,key},origin)).error)
    app.chrome.tabs.sendMessage=async()=>({url:origin+'posts/333',video:{thumbnail}})
    await app.send({action,key},library)
    await app.loaded(app.created[0])
    assert.equal(app.records[key].video.thumbnail,undefined)
    app.chrome.tabs.sendMessage=async(id,message)=>page.receive(message)
    await app.send({action,key},popup)
    await app.send({action:'updatePersonal',key,field:'note',previous:'',value:'Simpan'},library)
    await app.loaded(app.created[1])
    const {lastOpenedAt,...saved}=app.records[key]
    assert.ok(lastOpenedAt>=post.at)
    assert.deepEqual(saved,{...post,video:{thumbnail,seconds:14},note:'Simpan',openCount:2})
    assert.equal(app.created.length,2)
  }
})

test('manual sync repairs stored videos absent from Saved without importing deleted cards or touching startup',async()=>{
  const app=startup()
  const thumbnail='data:image/webp;base64,QUJD'
  for (const code of ['A','B','C']) await app.send({action:'save',...phonePost(code),video:{}},threads)
  await app.send({action:'save',url:fb+'reel/51',video:{}},fb)
  await app.send({action:'trashItems',keys:['th:B']},library)
  await app.launch()
  for (const request of app.requests) {
    assert.equal(request.previews?.length || 0,0)
    await app.complete(request,{items:[],empty:true})
  }
  await app.send(checkThreads,popup)
  const check=app.requests.at(-1)
  assert.deepEqual(Array.from(check.previews,v=>v.key).sort(),['th:A','th:C'])
  await app.send({action:'trashItems',keys:['th:C']},library)
  await app.send({action:'updatePersonal',key:'th:A',field:'note',previous:'',value:'Jaga'},library)
  await app.complete(check,{items:[],empty:true,previews:check.previews.map(v=>({...v,thumbnail}))})
  assert.equal(app.records['th:A'].video.thumbnail,thumbnail)
  assert.equal(app.records['th:A'].note,'Jaga')
  assert.equal(app.records['th:C'].removed,true)
  assert.equal(app.records['fb:51'].video.thumbnail,undefined)
  assert.equal(app.created.length,0)
})

test('poster access is opt-in, restricted to the failed CDN and retries without a temporary tab',async t=>{
  const app=extension()
  await app.send({action:'save',...phonePost('Clip'),video:{}},threads)
  app.records[threadsKey]={checkedAt:Date.now(),enabled:true,added:0,
    previewReport:{checked:1,restored:0,blocked:['cdninstagram.com','other.example']}}
  const {window}=new JSDOM(read('index.html'),{url:popup,runScripts:'outside-only'})
  t.after(()=>window.close())
  let granted=false
  const attempts=[], checks=[]
  app.chrome.permissions={contains:async()=>granted,request:async ({origins})=>{
    attempts.push([...origins])
    return granted
  }}
  app.chrome.runtime.sendMessage=async message=>{checks.push({...message});return {}}
  window.chrome=app.chrome
  loadView(window)
  await window.render()
  const button=window.document.getElementById('threadsImages')
  assert.equal(button.hidden,false)
  assert.equal(attempts.length,0)
  await button.onclick()
  assert.equal(checks.length,0)
  granted=true
  await button.onclick()
  assert.deepEqual(attempts,[['https://*.cdninstagram.com/*'],['https://*.cdninstagram.com/*']])
  assert.deepEqual(checks,[{action:'syncNow',source:'Threads',retryPreviews:true}])
  assert.equal(button.hidden,true)
})

test('manual recovery checks the source ID and only reports blocked image domains, never signed URLs',async t=>{
  const {window}=new JSDOM(read('offscreen.html'),{url:'chrome-extension://loot/offscreen.html',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome={runtime:{onMessage:{addListener(){}}}}
  loadView(window)
  const poster='https://media.cdninstagram.com/test.jpg?temporary=1'
  const thumbnail='data:image/webp;base64,QUJD'
  window.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
  window.HTMLCanvasElement.prototype.toDataURL=()=>thumbnail
  window.createImageBitmap=async()=>({width:320,height:180,close(){}})
  const target=phonePost('Clip')
  const url=threads+'saved'
  let allowed=false
  const images=[]
  window.fetch=async (address,options)=>{
    if (address===url) return {ok:true,url,text:async()=>'<main><h1>Saved</h1><p>Nothing saved</p></main>'}
    if (address.startsWith(threads)) {
      const body=address===target.url ? {code:'Clip',image_versions2:{candidates:[{url:poster}]}} :
        {code:'Unrelated',thumbnail_url:'https://media.fbcdn.net/other.jpg'}
      return {ok:true,url:address,text:async()=>'<script type="application/json">'+JSON.stringify(body)+'</script>'}
    }
    images.push([address,options.credentials,options.referrerPolicy])
    if (!allowed) throw new TypeError('Fetch failed')
    return {ok:true,blob:async()=>({type:'image/jpeg',size:40})}
  }
  const previews=[{key:'th:Clip',url:target.url},{key:'th:B',url:phonePost('B').url},
    {key:'th:C',url:fb+'posts/9'}]
  const check=()=>window.readAndRepair({source:'Threads',url,previews})
  const denied=await check()
  assert.deepEqual([...denied.blocked],['cdninstagram.com'])
  assert.equal(JSON.stringify(denied).includes('temporary'),false)
  allowed=true
  const result=await check()
  assert.equal(result.previews.find(row=>row.key==='th:Clip').thumbnail,thumbnail)
  assert.equal(result.previews.find(row=>row.key==='th:B').thumbnail,undefined)
  assert.equal(result.previews.length,2)
  assert.deepEqual(images,Array(2).fill([poster,'omit','no-referrer']))
  assert.equal(JSON.stringify(result).includes('temporary'),false)
})

test('photo sync restores captions with attached media on both platforms even for previously text-only cards',async t=>{
  const {window}=new JSDOM(read('offscreen.html'),{url:'chrome-extension://loot/offscreen.html',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome={runtime:{onMessage:{addListener(){}}}}
  loadView(window)
  const img='https://images.fbcdn.net/illustration.jpg?temporary=1'
  const thumb='data:image/webp;base64,QUJD'
  window.createImageBitmap=async()=>({width:460,height:700,close(){}})
  window.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
  window.HTMLCanvasElement.prototype.toDataURL=()=>thumb
  const app=startup()
  for (const [source,origin,key,url,payload] of [
    ['Threads',threads,'th:Pic',phonePost('Pic').url,{saved_threads:{items:[
      {post:{code:'Pic',user:{username:'dev'},caption:{text:'Ilustrasi pilihan'},media_type:8,
        carousel_media:[{media_type:1,image_versions2:{candidates:[{url:img,width:460}]}}]}}
    ]}}],
    ['Facebook',fb,'fb:85',fb+'posts/85',{saved_items:{items:[
      {story:{permalink_url:fb+'posts/85',message:{text:'Ilustrasi pilihan'},attachments:[{media:{__typename:'Photo',image:{uri:img}}}]}}
    ]}}]
  ]) {
    const saved=origin+'saved/'
    const html='<main><article><a href="'+url+'"><time>1h</time></a><div dir="auto">Ilustrasi pilihan</div></article></main>'+
      '<script type="application/json">'+JSON.stringify(payload)+'</script>'
    window.fetch=async address=>address===saved?{ok:true,url:saved,text:async()=>html}:
      {ok:address===img,blob:async()=>({type:'image/jpeg',size:100})}
    const response=await window.readSavedResponse(saved,source)
    assert.equal(response.items[0].image,thumb)
    assert.equal(response.items[0].video,undefined)
    assert.ok(!JSON.stringify(response).includes('temporary'))
    await app.send({action:'save',url,title:'Ilustrasi pilihan'},origin)
    const at=app.records[key].at
    await app.send({action:'syncNow',source},popup)
    await app.complete(app.requests.at(-1),response)
    assert.equal(app.records[key].image,thumb)
    assert.equal(app.records[key].title,'Ilustrasi pilihan')
    assert.equal(app.records[key].at,at)
  }
})

test('manual Threads check finds a missed attachment by ID, ignoring profile and video images',async t=>{
  const {window}=new JSDOM(read('offscreen.html'),{url:'chrome-extension://loot/offscreen.html',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome={runtime:{onMessage:{addListener(){}}}}
  loadView(window)
  const app=startup()
  for (const id of ['Pic','Text']) await app.send({action:'save',...phonePost(id)},threads)
  const before={...app.records['th:Pic']}
  const src='https://a.cdninstagram.com/portrait.jpg?temporary=1'
  const thumb='data:image/webp;base64,QUJD'
  window.createImageBitmap=async()=>({width:246,height:535,close(){}})
  window.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
  window.HTMLCanvasElement.prototype.toDataURL=()=>thumb
  await app.send(checkThreads,popup)
  const check=app.requests.at(-1)
  window.fetch=async url=>{
    if (url===src) return {ok:true,blob:async()=>({type:'image/jpeg',size:20})}
    const post={code:'Pic',image_versions2:{candidates:[{url:src}]}}
    const other={...post,code:'Text',media_type:2}
    return {ok:true,url,text:async()=>url===check.url?'<main></main>':
      '<meta property="og:image" content="'+src+'"><script type="application/json">'+JSON.stringify([post,other])+'</script>'}
  }
  const response=await window.readAndRepair(check)
  await app.complete(check,{...response,needsPage:false,items:[],empty:true})
  assert.deepEqual(app.records['th:Pic'],{...before,image:thumb,hasImage:true})
  assert.equal(app.records['th:Text'].hasImage,undefined)
  assert.equal(app.records['th:Text'].image,undefined)
})

test('TH-03 mixed phone saves survive video quota pressure and recover both previews on retry',async()=>{
  const thumbnail='data:image/webp;base64,QUJD'
  const previous='data:image/jpeg;base64,YWJj'
  const rows=[
    {...phonePost('Photo'),image:thumbnail},
    {...phonePost('Clip'),video:{seconds:32,thumbnail}},
    {...phonePost('PC'),video:{seconds:80,thumbnail}}
  ]
  const app=startup(rows)
  await app.send({action:'save',...phonePost('PC'),video:{thumbnail:previous}},threads)
  await app.send({action:'updatePersonal',key:'th:PC',field:'note',previous:'',value:'Keep'},library)
  const local=app.chrome.storage.local
  const set=local.set
  local.set=values=>{
    if (Object.values(values).some(item=>item.video?.thumbnail===thumbnail || item.image===thumbnail)) {
      throw Error('QUOTA_BYTES exceeded')
    }
    return set(values)
  }
  await app.send(checkThreads,popup)
  await app.complete(app.requests.at(-1))
  assert.equal(app.records[threadsKey].added,2)
  assert.equal(app.records['th:PC'].video.thumbnail,previous)
  assert.equal(app.records['th:PC'].note,'Keep')
  assert.equal(app.records['th:Photo'].hasImage,true)
  assert.equal(app.records['th:Photo'].image,undefined)
  assert.equal(app.records['th:Clip'].url,rows[1].url)
  assert.deepEqual(app.records['th:Clip'].video,{seconds:32})
  const order=app.records['th:Clip'].sortAt
  assert.ok(app.records['th:Photo'].sortAt>order)
  local.set=set
  await app.send(checkThreads,popup)
  await app.complete(app.requests.at(-1))
  assert.equal(app.records[threadsKey].added,0)
  assert.equal(app.records['th:Clip'].sortAt,order)
  assert.equal(app.records['th:Photo'].image,thumbnail)
  assert.equal(app.records['th:Clip'].video.thumbnail,thumbnail)
  assert.equal(app.records[threadsKey].previewReport.restored,2)
})

test('LIB-03 popup counts only old previews recovered after the temporary Threads tab finishes',async t=>{
  const thumbnail='data:image/webp;base64,QUJD'
  const app=startup([
    {...phonePost('Phone'),image:thumbnail},
    {...phonePost('PC'),video:{thumbnail}},
    {...phonePost('Pic'),image:thumbnail},
    phonePost('Plain')
  ])
  await app.send({action:'save',...phonePost('Plain')},threads)
  await app.send({action:'save',...phonePost('Pic'),hasImage:true},threads)
  await app.send({action:'save',...phonePost('PC'),video:{}},threads)
  const win=await threadsPopup(t,app)
  const el=id=>win.document.getElementById(id)
  await el('threadsCheck').onclick()
  await app.complete(app.requests.at(-1),{needsPage:true,blocked:['cdninstagram.com'],
    previews:[{key:'th:PC'},{key:'th:Pic'}]})
  await app.loaded(app.created[0])
  await win.render()
  assert.equal(app.records[threadsKey].added,1)
  assert.equal(app.records['th:PC'].video.thumbnail,thumbnail)
  assert.equal(app.records['th:Pic'].image,thumbnail)
  assert.match(el('threadsStatus').textContent,/2\/2 pratinjau dipulihkan/)
  assert.equal(el('threadsImages').hidden,true)
  assert.deepEqual(app.closed,[100])
  assert.ok(!JSON.stringify(app.records[threadsKey].previewReport).includes('th:'))
})

test('LIB-03 granting image access retries the affected batch before rotating to older posts',async t=>{
  const app=startup()
  for(let i=0;i<9;i++) await app.send({action:'save',...phonePost('Pic'+i),hasImage:true},threads)
  app.chrome.permissions={contains:async()=>false,request:async()=>true}
  const win=await threadsPopup(t,app)
  await win.document.getElementById('threadsCheck').onclick()
  const first=app.requests.at(-1)
  const ids=request=>Array.from(request.previews,item=>item.key)
  await app.complete(first,{items:[],empty:true,blocked:['cdninstagram.com'],previews:ids(first).map(key=>({key}))})
  await win.render()
  const allow=win.document.getElementById('threadsImages')
  assert.equal(allow.hidden,false)
  await allow.onclick()
  const retry=app.requests.at(-1)
  assert.deepEqual(ids(retry),ids(first))
  await app.complete(retry,{needsPage:true,previews:ids(retry).map(key=>({key,thumbnail:'data:image/webp;base64,QUJD'}))})
  assert.equal(app.created.length,0)
  assert.equal(app.records[threadsKey].previewReport.restored,6)
  assert.equal(app.records[threadsKey].previewReport.checked,6)
})

test('LIB-03 manual preview rotation survives startup without fetching permalinks automatically',async()=>{
  const app=startup()
  for (let id=1;id<=8;id++) await app.send({action:'save',url:fb+'posts/'+id,video:{seconds:12}})
  const check={action:'syncNow',source:'Facebook'}
  await app.send(check,popup)
  const first=app.requests.at(-1)
  assert.equal(first.previews.length,6)
  await app.complete(first,{items:[],previews:first.previews.map(({key})=>({key}))})
  await app.launch()
  for(const request of app.requests.slice(1)){
    assert.equal(request.previews,undefined)
    await app.complete(request,{items:[],empty:true})
  }
  assert.equal(app.records[statusKey].previewReport?.checked,undefined)
  await app.send(check,popup)
  const second=app.requests.at(-1)
  const unique=new Set([...first.previews,...second.previews].map(item=>item.key))
  assert.equal(unique.size,8)
  await app.complete(second)
})

test('photo sync under quota pressure retains the caption and can repair the image later without creating a video',async()=>{
  const app=startup()
  const post=phonePost('Photo')
  const thumbnail='data:image/webp;base64,QUJD'
  const local=app.chrome.storage.local
  const set=local.set
  local.set=values=>{
    if (values['th:Photo']?.image) throw Error('QUOTA_BYTES exceeded')
    return set(values)
  }
  await app.send(checkThreads,popup)
  await app.complete(app.requests.at(-1),{items:[{...post,savedAt:Date.now()-100,image:thumbnail}]})
  assert.equal(app.records['th:Photo'].title,post.title)
  assert.equal(app.records['th:Photo'].hasImage,true)
  local.set=set
  await app.send(checkThreads,popup)
  const check=app.requests.at(-1)
  assert.equal(check.previews[0].photo,true)
  await app.complete(check,{items:[post],previews:[{key:'th:Photo',thumbnail}]})
  assert.equal(app.records['th:Photo'].image,thumbnail)
  assert.equal(app.records['th:Photo'].video,undefined)
})

test('photo cards show a caption and either the picture or a label, and never label text-only posts',async t=>{
  const app=extension()
  await app.send({action:'save',...phonePost('View'),title:'Foto langit sore',image:'data:image/webp;base64,QUJD'},threads)
  await app.send({action:'save',...phonePost('Blocked'),title:'Kucing lucu',hasImage:true},threads)
  await app.send({action:'save',...phonePost('Text'),title:'Halo'},threads)
  for(const file of ['library.html','index.html']){
    const {window}=new JSDOM(read(file),{runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=app.chrome
    window.ResizeObserver=class {observe(){} disconnect(){}}
    loadView(window)
    const doc=window.document
    const grid=file==='library.html'
    if(grid) await window.refresh()
    else await window.render()
    const card=code=>doc.querySelector('a[href$="/post/'+code+'"]')
    assert.ok(card('View').querySelector('img'))
    assert.match(card('View').textContent,/Foto langit sore/)
    assert.match(card('Blocked').textContent,/Gambar/)
    assert.match(card('Blocked').textContent,/Kucing lucu/)
    assert.doesNotMatch(card('Text').textContent,/Gambar/)
    if(grid) {
      doc.getElementById('kind').value='image'
      doc.getElementById('kind').onchange()
      assert.equal(doc.querySelectorAll('#cards article').length,2)
    }
  }
})

test('video recovery reads Saved posters from HTML and JSON without persisting CDN links',async t=>{
  const {window}=new JSDOM(read('offscreen.html'),{url:'chrome-extension://loot/offscreen.html',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome={runtime:{onMessage:{addListener(){}}}}
  loadView(window)
  const thumbnail='data:image/webp;base64,QUJD'
  const poster='https://scontent.cdninstagram.com/test.jpg?ephemeral=1'
  const second='https://scontent.example.fbcdn.net/cover.jpg'
  const requests=[]
  window.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
  window.HTMLCanvasElement.prototype.toDataURL=()=>thumbnail
  window.createImageBitmap=async()=>({width:640,height:360,close(){}})
  async function readSaved(source,html) {
    const url=(source==='Threads'?threads:fb)+'saved/'
    window.fetch=async (address,options)=>{
      if (address===url) return {url,ok:true,text:async()=>html}
      requests.push([String(address),options.credentials,options.redirect])
      return {ok:true,blob:async()=>({type:'image/jpeg',size:10})}
    }
    const result=await window.readSavedResponse(url,source)
    assert.ok(!JSON.stringify(result).includes('ephemeral'))
    return result.items[0]
  }
  const row=await readSaved('Threads','<main><article><a href="/@dev/post/A">A</a>'+
    '<video poster="'+poster+'"></video></article></main>')
  assert.equal(row.video.thumbnail,thumbnail)
  const payload={saved_threads:{edges:[{node:{thread_items:[{post:{
    code:'A',user:{username:'dev'},media_type:2,image_versions2:{candidates:[{url:poster}]},video_duration:4.3
  }}]}}]}}
  const json=await readSaved('Threads','<script type="application/json">'+JSON.stringify(payload)+'</script>')
  assert.deepEqual({...json.video},{thumbnail,seconds:5})
  const reel=await readSaved('Facebook','<main><article><img src="https://a.fbcdn.net/avatar.jpg">'+
    '<a href="/reel/567"><img data-src="'+second+'">Film</a></article></main>')
  assert.equal(reel.video.thumbnail,thumbnail)
  const bad=await readSaved('Threads','<main><article><a href="/@dev/post/B">B</a>'+
    '<video poster="https://fbcdn.net.invalid/cover"></video><blockquote><video poster="'+poster+'"></video></blockquote></article></main>')
  assert.equal(bad.video.thumbnail,undefined)
  assert.deepEqual(requests,[poster,poster,second].map(src=>[src,'omit','error']))
})

test('video recovery repairs an old Facebook thumbnail behind the checkpoint without backfilling history',async()=>{
  const app=startup()
  const url=fb+'posts/505'
  const thumbnail='data:image/webp;base64,QUJD'
  await app.send({action:'save',url,title:'Film',video:{seconds:9}})
  const before=structuredClone(app.records['fb:505'])
  const savedAt=Date.now()-3*86400000
  await app.send({action:'syncNow',source:'Facebook'},popup)
  await app.complete(app.requests[0],{items:[{url,video:{thumbnail},savedAt},{url:fb+'posts/506',savedAt}]})
  assert.deepEqual(app.records['fb:505'],{...before,video:{seconds:9,thumbnail}})
  assert.equal(app.records['fb:506'],undefined)
})

test('offscreen reader handles relative links, Saved JSON, sign-in and client-only pages', async t=>{
  const {window} = new JSDOM(read('offscreen.html'),{url:'chrome-extension://loot/offscreen.html',runScripts:'outside-only'})
  t.after(()=>window.close())
  let receive
  window.chrome={runtime:{id:'loot',onMessage:{addListener(fn){receive=fn}}}}
  window.eval([...window.document.scripts].map(script=>read(script.getAttribute('src'))).join(';\n'))
  function readPage(source,html,redirect) {
    const url = source==='Threads' ? threads+'saved' : fb+'saved/'
    window.fetch=async (address,options)=>{
      assert.equal(address,url)
      assert.equal(options.credentials,'include')
      return {ok:true,url:redirect || url,text:async()=>html}
    }
    return new Promise(resolve=>receive({action:'readSavedResponse',source,url},{id:'loot'},resolve))
  }
  const posts = await readPage('Threads','<main><article><a href="/@dev/post/ABC"><time>2h</time></a><div dir="auto">Coffee #design</div></article></main>')
  assert.equal(posts.items[0].url,threads+'@dev/post/ABC')
  assert.equal(posts.items[0].tags[0],'#design')
  const noButtons=await readPage('Threads','<main><h1>Tersimpan</h1><div><a href="/@dev">dev</a>'+
    '<a href="/@dev/post/phone"><time datetime="2020-01-01">5y</time></a>'+
    '<span dir="auto">Uji dari HP</span></div></main>')
  assert.equal(noButtons.items[0].url,phonePost('phone').url)
  assert.equal(noButtons.items[0].savedAt,undefined)
  const empty=await readPage('Threads','<main><h1>Tersimpan</h1><p>Belum ada postingan tersimpan</p></main>')
  assert.equal(empty.empty,true)
  const unrelated=await readPage('Threads','<main><h1>Untuk Anda</h1><p>Belum ada postingan tersimpan</p></main>')
  assert.equal(unrelated.needsPage,true)
  const saved = await readPage('Facebook','<main><article><a href="/posts/42">A saved post</a></article></main>')
  assert.equal(saved.items[0].url,'https://www.facebook.com/posts/42')
  const payload = {suggestions:[{code:'bad',user:{username:'other'}}], saved_threads:{edges:[
    {node:{thread_items:[{post:{code:'OK',user:{username:'dev'},caption:{text:'New'}}}]}}
  ]}}
  const embedded=await readPage('Threads','<script type="application/json">'+JSON.stringify(payload)+'</script>')
  assert.equal(embedded.items.length,1)
  assert.equal(embedded.items[0].url,threads+'@dev/post/OK')
  const stamp=Date.now()-30000
  const row=code=>({thread_items:[{post:{code,user:{username:'dev'},taken_at:1577836800}}]})
  const nested={xdt_text_app_viewer_saved_threads_connection:{edges:[
    {saved_time:stamp,node:{thread:row('phone')}},
    {node:row('PC')}
  ]},suggestions:[row('ignore')]}
  const rich=await readPage('Threads','<main><article><a href="/@dev/post/PC">PC</a></article></main>'+
    '<script type="application/json">'+JSON.stringify(nested)+'</script>')
  assert.deepEqual(Array.from(rich.items,i=>i.url),[phonePost('phone').url,phonePost('PC').url])
  assert.equal(rich.items[0].savedAt,stamp)
  assert.equal(rich.items[1].savedAt,undefined)
  const savedFeed={saved_feed:{threads:[{...row('first'),saved_at:stamp},row('second')]}}
  const feed=await readPage('Threads','<script type="application/json">'+JSON.stringify(savedFeed)+'</script>')
  assert.equal(feed.items.length,2)
  assert.equal(feed.items[0].savedAt,stamp)
  assert.equal((await readPage('Facebook','<main></main>')).needsPage,true)
  assert.match((await readPage('Threads','',threads+'login')).error,/Login ke Threads/)
})

test('silent scans share the reader, preserve the checkpoint on incomplete HTML and require a click for a tab', async t=>{
  const app=startup()
  app.records[threadsKey]={head:'th:A',enabled:true}
  await app.launch()
  assert.equal(app.created.length,0)
  await app.complete(app.requests[1],{needsPage:true})
  assert.equal(app.records[threadsKey].head,'th:A')
  assert.equal(app.records[threadsKey].needsPage,true)
  assert.equal((await app.chrome.runtime.getContexts()).length,1)
  await app.complete(app.requests[0],{items:[{url:fb+'posts/1',savedAt:Date.now()-3000}]})
  assert.ok(app.records['fb:1'])
  assert.equal((await app.chrome.runtime.getContexts()).length,0)
  assert.equal(app.created.length,0)
  const window=await threadsPopup(t,app)
  await window.document.getElementById('threadsCheck').onclick()
  assert.equal(app.created.length,0)
  await app.complete(app.requests.at(-1),{needsPage:true})
  assert.deepEqual(app.created.map(tab=>tab.url),[threads+'saved'])
})

test('a partial silent result cannot replace an unseen Saved checkpoint', async ()=>{
  const app=startup()
  app.records[threadsKey]={enabled:true,head:'th:A'}
  app.records[statusKey]={enabled:true,head:'fb:1'}
  await app.launch()
  await app.complete(app.requests[0],{items:[{url:fb+'posts/2'}]})
  await app.complete(app.requests[1],{items:[phonePost('B')]})
  assert.equal(app.records[threadsKey].head,'th:A')
  assert.equal(app.records[statusKey].head,'fb:1')
  assert.equal(app.records[threadsKey].needsPage,true)
  assert.equal(app.records[statusKey].needsPage,true)
  assert.equal(app.created.length,0)
})

test('silent fallback reads an existing Saved tab without closing or scrolling it', async ()=>{
  const app=startup()
  const saved={id:77,url:threads+'saved',windowId:1,status:'complete',active:false}
  app.chrome.tabs.query=async()=>[saved]
  app.chrome.tabs.get=async()=>saved
  app.chrome.tabs.sendMessage=async (id,message)=>{
    assert.equal(id,77)
    if (message.action==='readThreadsSaved') {
      assert.equal(message.visibleOnly,true)
      return {items:[phonePost('B'),phonePost('A')]}
    }
  }
  await app.send({action:'save',...phonePost('A')},threads)
  await app.send(checkThreads,popup)
  await app.complete(app.requests[0],{needsPage:true})
  assert.ok(app.records['th:B'])
  assert.equal(app.created.length,0)
  assert.equal(app.closed.length,0)
})

test('clear rejects late silent responses even if the next scan has the same start time', async ()=>{
  const app=startup([],{now:()=>1700000000000})
  await app.send(checkThreads,popup)
  await app.send({action:'clear'},library)
  await app.send(checkThreads,popup)
  await app.complete(app.requests[0],{items:[phonePost('old')]})
  assert.equal(app.records[threadsKey]?.head,undefined)
  await app.complete(app.requests[1],{items:[phonePost('new')]})
  assert.equal(app.records[threadsKey].head,'th:new')
})

function startup(items = [], clock = Date, setup) {
  const app = extension(clock,setup)
  const { tabs, runtime } = app.chrome
  const created = [], closed = [], requests = []
  let reader = false
  runtime.getContexts = async () => reader ? [{}] : []
  app.chrome.offscreen = {
    createDocument:async () => { assert.equal(reader,false); reader=true },
    closeDocument:async () => { reader=false }
  }
  runtime.sendMessage = request => new Promise(resolve => {
    assert.equal(reader,true)
    if (request.action==='readImageText') return resolve({error:true})
    assert.equal(request.action,'readSavedResponse')
    requests.push({...request,resolve})
  })
  const complete = async (request,response={items})=>{
    request.resolve(response)
    await new Promise(resolve=>setImmediate(resolve))
  }
  tabs.create = async opts => {
    const tab = {...opts, id: 100 + created.length, status:'loading'}
    created.push(tab)
    return tab
  }
  tabs.get = async id => created.find(t => t.id === id)
  tabs.remove = async id => closed.push(id)
  tabs.sendMessage = async () => ({items})
  const loaded = async tab => {
    tab.status = 'complete'
    await tabs.onUpdated.fire(tab.id,{status:'complete'},tab)
    await new Promise(resolve => setImmediate(resolve))
  }
  return {...app, created, closed, loaded, requests, complete, launch: runtime.onStartup.fire}
}

test('OCR-01 reads synthetic pixels with the packaged WebAssembly and both local languages',async()=>{
  const self={location:{href:require('node:url').pathToFileURL('ocr-worker.js').href}}
  const loaded=[]
  const ctx=vm.createContext({self,URL,Response,DecompressionStream,
    importScripts:file=>{ctx.TesseractCore=require('../'+file)},
    fetch:async file=>{
      loaded.push(file)
      return new Response(fs.readFileSync(file))
    }
  })
  vm.runInContext(read('ocr-worker.js'),ctx)
  // Substitute only browser canvas decoding. The engine accepts raw grayscale PGM.
  const rows=[
    '10000 01110 01110 11111',
    ...Array(5).fill('10000 10001 10001 00100'),
    '11111 01110 01110 00100'
  ]
  const pixels=Buffer.alloc(184*96,255)
  for(const [y,row] of rows.entries()) for(let x=0;x<row.length;x++) {
    if(row[x]!=='1') continue
    for(let i=0;i<6;i++){
      const offset=(27+y*6+i)*184+23+x*6
      pixels.fill(0,offset,offset+6)
    }
  }
  ctx.prepareImage=async()=>Buffer.concat([Buffer.from('P5\n184 96\n255\n'),pixels])
  let result
  self.postMessage=message=>{result=message}
  await self.onmessage({data:null})
  assert.deepEqual(loaded,['assets/ocr/ind.traineddata.gz','assets/ocr/eng.traineddata.gz'])
  assert.equal(result.text?.trim(),'LOOT')
})

function imageReader(pause=fn=>queueMicrotask(fn), setup) {
  const app=startup([],Date,setup)
  const timeout=app.ctx.setTimeout
  app.ctx.setTimeout=(fn,ms)=>ms===750?pause(fn,ms):timeout(fn,ms)
  const reads=[]
  const runtime=app.chrome.runtime
  const send=runtime.sendMessage
  runtime.sendMessage=message=>message.action==='cancelImageText'?Promise.resolve():message.action==='readImageText'
    ? new Promise(resolve=>reads.push({...message,resolve})) : send(message)
  return {...app,reads,flush:()=>new Promise(resolve=>setImmediate(resolve))}
}
const photoA='data:image/webp;base64,QUJD'
const photoB='data:image/jpeg;base64,Rk9P'
const sharp='data:image/webp;base64,'+'QUJD'.repeat(9000)

function indexedApp() {
  const {IDBFactory}=require('fake-indexeddb')
  return extension(Date,undefined,new IDBFactory())
}

test('PERF-06 migrates old cards, albums, video covers, local snapshots and trash without changing portable backups',async()=>{
  const app=indexedApp()
  const data={key:'th:Album',source:'Threads',...phonePost('Album'),image:photoA,ocrText:'Ramen',
    extraPhotos:[{image:photoB,ocrText:'Bandung',visualLabels:['kucing']}],at:101,note:'notes'}
  const key='shot:'+require('node:crypto').hash('sha256',sharp)
  Object.assign(app.records,{
    'th:Album':data,
    'fb:99':{key:'fb:99',source:'Facebook',url:fb+'posts/99',video:{thumbnail:photoB,seconds:8},at:100},
    [key]:{key,source:'Lokal',title:'Tangkapan layar',url:'',snapshot:sharp,image:photoA,at:99},
    'th:Trash':{removed:true,removedAt:Date.now(),trash:{...data,key:'th:Trash',url:phonePost('Trash').url}}
  })
  const before=structuredClone(app.records)
  await app.ctx.serialize(()=>{})
  const a=app.records['th:Album']
  assert.ok(app.ctx.isMediaRef(a.image))
  assert.equal(a.extraPhotos[0].image,app.records['fb:99'].video.thumbnail)
  assert.equal(a.image,app.records['th:Trash'].trash.image)
  assert.equal(a.image,app.records[key].image)
  assert.equal(await app.ctx.readMedia(app.records[key].snapshot),sharp)
  assert.equal(await app.ctx.mediaUsage(),27006)
  assert.equal(await app.ctx.mediaTransaction('readonly',store=>store.count()),3)
  const backup=await app.send({action:'exportCollection'},library)
  assert.equal(backup.items.length,3)
  assert.equal(backup.items.find(entry=>entry.key===key).snapshot,sharp)
  assert.equal(JSON.stringify(backup).includes('loot-img:'),false)
  assert.deepEqual(structuredClone(backup.items.find(entry=>entry.key===data.key)),before[data.key])
  const other=indexedApp()
  assert.equal((await other.send({action:'restoreCollection',backup},library)).added,3)
  assert.equal(other.records[key].snapshot,app.records[key].snapshot)
  await other.send({action:'save',...phonePost('Album'),image:photoA},threads)
  assert.equal(other.records['th:Album'].ocrText,'Ramen')
  assert.equal(other.records['th:Album'].extraPhotos[0].ocrText,'Bandung')
  assert.equal((await other.send({action:'importScreenshot',snapshot:sharp,image:photoA},library)).duplicate,true)
})

test('PERF-06 only frees shared images after the final active or trashed reference is removed',async()=>{
  const app=indexedApp()
  const change=(action,key)=>app.send({action,keys:[key]},library)
  await app.send({action:'save',url:fb+'posts/80',image:photoA})
  await app.send({action:'save',...phonePost('B'),image:photoA},threads)
  const ref=app.records['fb:80'].image
  assert.equal(ref,app.records['th:B'].image)
  assert.equal(await app.ctx.mediaUsage(),3)
  await change('trashItems','fb:80')
  await app.send({action:'save',...phonePost('B'),image:photoB},threads)
  assert.equal(await app.ctx.mediaUsage(),6)
  await change('restoreItems','fb:80')
  assert.equal(await app.ctx.readMedia(app.records['fb:80'].image),photoA)
  await change('trashItems','fb:80')
  await change('purgeItems','fb:80')
  assert.equal(await app.ctx.mediaUsage(),3)
  await assert.rejects(app.ctx.readMedia(ref))
  await change('trashItems','th:B')
  app.records['th:B'].removedAt=0
  await app.ctx.expireTrash()
  assert.equal(await app.ctx.mediaUsage(),0)
})

test('PERF-06 retries interrupted migrations and rolls back unreferenced images when metadata cannot commit',async()=>{
  const app=indexedApp()
  await app.ctx.serialize(()=>{})
  const raw=app.chrome.storage.local
  const store=raw.set
  const card=app.records['th:C']={source:'Threads',...phonePost('C'),at:1,image:photoB}
  raw.set=async()=>{throw Error('interrupted')}
  const migrate=()=>vm.runInContext('local.migrate()',app.ctx)
  await assert.rejects(migrate(),/interrupted/)
  assert.equal(card.image,photoB)
  assert.equal(app.records['th:C'].image,photoB)
  assert.equal(await app.ctx.mediaUsage(),0)
  raw.set=store
  await migrate()
  const ref=app.records['th:C'].image
  await migrate()
  assert.equal(app.records['th:C'].image,ref)
  assert.equal(await app.ctx.readMedia(ref),photoB)
  raw.set=async()=>{throw Error('interrupted')}
  assert.ok((await app.send({action:'save',...phonePost('C'),image:photoA},threads)).error)
  assert.equal(await app.ctx.mediaUsage(),3)
  assert.equal(await app.ctx.readMedia(app.records['th:C'].image),photoB)
})

test('PERF-06 sync without new pixels keeps the album, matching metadata and indexed video preview',async()=>{
  const app=indexedApp()
  const incoming={...phonePost('Repeat'),image:photoA,extraPhotos:[{image:photoB}],savedAt:Date.now()-100}
  const sync=row=>app.ctx.serialize(()=>app.ctx.importThreadsSaved({silent:true},{items:[row]}))
  assert.equal((await sync(incoming)).added,1)
  const old=app.records['th:Repeat']
  old.ocrText='Header'
  old.extraPhotos[0].visualLabels=['cat']
  await sync(phonePost('Repeat'))
  await sync({...phonePost('Repeat'),image:photoA})
  const current=app.records['th:Repeat']
  assert.equal(current.image,old.image)
  assert.equal(current.ocrText,'Header')
  assert.deepEqual(current.extraPhotos,old.extraPhotos)
  assert.equal(app.ctx.needsPreview(current),false)
  await app.send({action:'save',url:fb+'reel/801',video:{thumbnail:photoA}})
  const reel=app.records['fb:801']
  assert.equal(reel.video.thumbnail,current.image)
  assert.equal(app.ctx.needsPreview(reel),false)
  const invalid=await app.send({action:'save',...phonePost('Fake'),image:current.image},threads)
  assert.ok(!invalid.error)
  assert.equal(app.records['th:Fake'].image,undefined)
})

test('PERF-06 OCR reads IDB snapshots and keeps references on writes and re-scans',async()=>{
  const app=indexedApp()
  const runtime=app.chrome.runtime
  app.chrome.offscreen={closeDocument:async()=>{}}
  runtime.getContexts=async()=>[{}]
  const pixels=[]
  runtime.sendMessage=async msg=>{pixels.push(msg.image);return {text:'Toko'}}
  const result=await app.send({action:'importScreenshot',snapshot:sharp,image:photoA},library)
  for(let n=0;n<80 && !app.records[result.key]?.ocrText;n++)await new Promise(r=>setTimeout(r,5))
  assert.equal(app.records[result.key].ocrText,'Toko')
  assert.ok(app.ctx.isMediaRef(app.records[result.key].image))
  delete app.records[result.key].ocrText
  assert.equal((await app.send({action:'startImageScan'},library)).total,1)
  for(let n=0;n<80 && !app.records[result.key]?.ocrText;n++)await new Promise(r=>setTimeout(r,5))
  assert.deepEqual(pixels,[sharp,sharp])
  assert.equal(app.records[result.key].ocrText,'Toko')
})

test('PERF-01 OCR defaults on, classification is independent, existing results survive preference changes',async()=>{
  const app=imageReader()
  const setting=(action,enabled)=>app.send({action,enabled},library)
  await app.send({action:'save',...phonePost('JustText'),image:photoA},threads)
  await app.flush()
  assert.equal(app.reads[0].objects,false)
  assert.equal(app.reads[0].visionOnly,false)
  await app.complete(app.reads[0],{text:'Ramen',visualLabels:['ignored']})
  assert.equal(app.records['th:JustText'].visualLabels,undefined)
  assert.equal((await app.send({action:'startImageScan'},library)).total,0)
  assert.ok((await app.send({action:'visionPreference',enabled:true},threads)).error)
  await setting('ocrPreference',false)
  await setting('visionPreference',true)
  assert.equal((await app.send({action:'startImageScan'},library)).total,1)
  await app.flush()
  assert.equal(app.reads[1].objects,true)
  assert.equal(app.reads[1].visionOnly,true)
  await app.complete(app.reads[1],{text:'ignored',visualLabels:['makanan']})
  assert.equal(app.records['th:JustText'].ocrText,'Ramen')
  await app.send({action:'save',...phonePost('OnlyVision'),image:photoB},threads)
  await app.flush()
  assert.equal(app.reads[2].visionOnly,true)
  await app.complete(app.reads[2],{text:'ignored',visualLabels:[]})
  assert.equal(app.records['th:OnlyVision'].ocrText,undefined)
  await setting('visionPreference',false)
  assert.deepEqual(app.records['th:JustText'].visualLabels,['makanan'])
  assert.ok((await app.send({action:'startImageScan'},library)).error)
})

function batteryReader() {
  const app=idleReader()
  const send=app.chrome.runtime.sendMessage
  app.chrome.runtime.sendMessage=message=>message.action==='checkPower'
    ? Promise.resolve({charging:app.charging}) : send(message)
  app.power=enabled=>app.send({action:'batteryPreference',enabled},library)
  app.plug=async()=>{
    app.charging=true
    await app.send({action:'powerChanged'},app.chrome.runtime.getURL('offscreen.html'))
    await app.flush()
  }
  return app
}

test('PERF-10 manual OCR waits for both idle and charger, while a new save passes through',async()=>{
  const app=batteryReader()
  app.charging=false
  await app.power(true)
  await app.scan('startImageScan')
  await app.change('idle')
  assert.equal((await app.scan('imageScanStatus')).power,'battery')
  assert.equal(app.reads.length,0)
  const image='data:image/webp;base64,QUJF'
  await app.send({action:'save',url:fb+'posts/131',image})
  await app.flush()
  assert.equal(app.reads[0].image,image)
  await app.complete(app.reads[0],{text:'new'})
  await app.plug()
  assert.equal(app.reads.length,2)
  app.charging=false
  await app.complete(app.reads[1],{text:'one'})
  assert.equal(app.reads.length,2)
  assert.equal((await app.scan('imageScanStatus')).power,'battery')
  await app.scan('stopImageScan')
  await app.plug()
  assert.equal(app.reads.length,2)
  assert.equal((await app.chrome.runtime.getContexts()).length,0)
})

test('PERF-10 unknown power can be overridden without restarting a scan',async()=>{
  const app=batteryReader()
  await app.change('idle')
  await app.power(true)
  await app.scan('startImageScan')
  await app.flush()
  assert.equal((await app.scan('imageScanStatus')).power,'unknown')
  await app.power(false)
  await app.flush()
  assert.equal(app.reads.length,1)
  assert.equal(app.records['loot:batterySaver'],false)
})

function idleReader() {
  let state='active', allowed=true
  const app=imageReader(undefined,(chrome,event)=>{
    chrome.permissions={onRemoved:event(),onAdded:event(),contains:async p=>allowed && p.permissions.includes('idle')}
    chrome.idle={onStateChanged:event(),queryState:async seconds=>{assert.equal(seconds,60);return state}}
  })
  for(const [id,image] of [['A',photoA],['B',photoB]]) {
    app.records['th:'+id]={...phonePost(id),source:'Threads',at:1,image}
  }
  const scan=action=>app.send({action},library)
  const change=async next=>{
    state=next
    await app.chrome.idle.onStateChanged.fire(next)
    await app.flush()
  }
  const remove=async()=>{
    allowed=false
    await app.chrome.permissions.onRemoved.fire({permissions:['idle']})
    await app.flush()
  }
  return {...app,scan,change,remove}
}

test('PERF-07 waits while active, lets native saves through and pauses between manual images',async()=>{
  const app=idleReader()
  await app.scan('startImageScan')
  await app.flush()
  assert.equal((await app.scan('imageScanStatus')).paused,true)
  assert.equal(app.reads.length,0)
  const image='data:image/webp;base64,QUJF'
  await app.send({action:'save',url:fb+'posts/131',image})
  await app.flush()
  assert.equal(app.reads[0].image,image)
  await app.complete(app.reads[0],{text:'new'})
  assert.equal(app.reads.length,1)
  await app.change('idle')
  assert.equal(app.reads.length,2)
  await app.change('active')
  await app.complete(app.reads[1],{text:'old'})
  assert.equal((await app.scan('imageScanStatus')).done,1)
  assert.equal(app.reads.length,2)
  assert.equal((await app.chrome.runtime.getContexts()).length,0)
  await app.change('idle')
  await app.complete(app.reads[2],{text:'last'})
  assert.equal((await app.scan('imageScanStatus')).running,false)
})

test('PERF-07 restores paused progress after worker sleep and skips completed images',async()=>{
  const app=idleReader()
  app.records['th:A'].ocrText='already read'
  await app.chrome.storage.session.set({'loot:photoScan':{paused:true,running:true,total:2,done:1,failed:0}})
  await app.ctx.serialize(app.ctx.restoreWaitingScan)
  await app.flush()
  assert.equal((await app.scan('imageScanStatus')).done,1)
  assert.equal(app.reads.length,0)
  await app.change('locked')
  assert.equal(app.reads.length,0)
  await app.change('idle')
  assert.equal(app.reads[0].image,photoB)
  await app.complete(app.reads[0],{text:'finished'})
  assert.equal((await app.scan('imageScanStatus')).done,2)
})

test('PERF-07 stopping and revoking idle permission while paused do not strand jobs',async()=>{
  const app=idleReader()
  await app.scan('startImageScan')
  await app.flush()
  await app.scan('stopImageScan')
  await app.change('idle')
  assert.equal(app.reads.length,0)
  await app.change('active')
  await app.scan('startImageScan')
  await app.flush()
  await app.remove()
  assert.equal(app.reads.length,1)
})

test('PERF-02/03 pause releases the write queue and a fresh save overtakes the remaining manual work',async()=>{
  const timers=[]
  const app=imageReader((fn,ms)=>timers.push({fn,ms}))
  for(const [id,image] of [['A',photoA],['B',photoB]]){
    app.records['th:'+id]={...phonePost(id),source:'Threads',at:1,image}
  }
  await app.send({action:'startImageScan'},library)
  await app.flush()
  await app.complete(app.reads[0],{text:'first'})
  assert.equal(timers[0].ms,750)
  const image='data:image/webp;base64,QUJF'
  await app.send({action:'save',url:fb+'posts/131',image})
  assert.equal(app.records['fb:131'].image,image)
  assert.equal(app.reads.length,1)
  timers.shift().fn()
  await app.flush()
  assert.equal(app.reads[1].image,image)
  await app.complete(app.reads[1],{text:'priority'})
  await app.send({action:'stopImageScan'},library)
  timers.shift().fn()
  await app.flush()
  assert.equal(app.reads.length,2)
  assert.equal(app.records['fb:131'].ocrText,'priority')
})

test('PERF-01 setting changes cancel obsolete reads without losing the other task',async()=>{
  const app=imageReader()
  await app.send({action:'visionPreference',enabled:true},library)
  await app.send({action:'save',...phonePost('Toggle'),image:photoA},threads)
  await app.flush()
  assert.equal(app.reads[0].objects,true)
  await app.send({action:'visionPreference',enabled:false},library)
  assert.equal(app.reads[1].objects,false)
  await app.complete(app.reads[0],{text:'old',visualLabels:['old']})
  await app.complete(app.reads[1],{text:'new'})
  assert.equal(app.records['th:Toggle'].ocrText,'new')
  assert.equal(app.records['th:Toggle'].visualLabels,undefined)
})

test('PERF-03 a desktop save overtakes queued sync images, then sync resumes',async()=>{
  const app=imageReader()
  await app.send(checkThreads,popup)
  const items=[photoA,photoB].map((image,i)=>({...phonePost('Sync'+i),image,savedAt:Date.now()-1000-i}))
  await app.complete(app.requests[0],{items})
  assert.equal(app.reads[0].image,photoA)
  const image='data:image/webp;base64,QUJG'
  await app.send({action:'save',...phonePost('Native'),image},threads)
  await app.complete(app.reads[0],{text:'first'})
  assert.equal(app.reads[1].image,image)
  await app.complete(app.reads[1],{text:'native'})
  assert.equal(app.reads[2].image,photoB)
  await app.complete(app.reads[2],{text:'last'})
  assert.equal(app.records['th:Sync1'].ocrText,'last')
})

test('PERF-04/05 limits OCR resolution and normalizes light and dark text on the same page',()=>{
  const ctx=vm.createContext({self:{},TextEncoder})
  vm.runInContext(read('ocr-worker.js'),ctx)
  assert.equal(ctx.textScale(512,336),1.5)
  assert.equal(ctx.textScale(1280,840),1)
  assert.ok(ctx.textScale(1800,1800)**2*1800**2<=1200001)
  const data=[0,0,255,0,0, 255,255,0,255,255].flatMap(x=>[x,x,x,255])
  assert.deepEqual([...ctx.textRaster({width:5,height:2,data}).slice(-10)],[255,255,0,255,255,255,255,0,255,255])
})

test('OCR-06 backfill shares local previews, respects progress, skips trash, stops and resumes without replacing OCR',async()=>{
  const app=imageReader()
  app.records['loot:visionEnabled']=true
  const a={key:'th:A',...phonePost('A'),source:'Threads',at:100,image:photoA,ocrText:'Teks awal'}
  const b={key:'th:B',...phonePost('B'),source:'Threads',at:90,image:photoB}
  Object.assign(app.records,{
    'th:A':a,'th:B':b,'th:C':{...a,...phonePost('C'),key:'th:C',at:80},
    'th:D':{...a,key:'th:D',video:{thumbnail:photoA},image:undefined},
    'th:Done':{...a,key:'th:Done',at:110,image:photoB,visualLabels:[]},
    'th:Removed':{removed:true,trash:b,removedAt:Date.now()}
  })
  const scan=action=>app.send({action},library)
  assert.ok((await app.send({action:'startImageScan'},threads)).error)
  assert.equal((await scan('startImageScan')).total,2)
  await app.flush()
  assert.equal(app.reads[0].visionOnly,true)
  assert.equal((await scan('startImageScan')).done,0)
  await app.complete(app.reads[0],{text:'Do not overwrite',visualLabels:['cat']})
  assert.equal(app.records['th:A'].ocrText,'Teks awal')
  assert.deepEqual(app.records['th:C'].visualLabels,['cat'])
  assert.equal((await scan('imageScanStatus')).done,1)
  assert.equal((await scan('stopImageScan')).stopped,true)
  await app.complete(app.reads[1],{text:'stale',visualLabels:[]})
  assert.equal(app.records['th:B'].ocrText,undefined)
  assert.equal((await scan('startImageScan')).total,1)
  await app.flush()
  await app.complete(app.reads[2],{text:'Kopi',visualLabels:[]})
  assert.equal((await scan('imageScanStatus')).running,false)
  assert.equal((await scan('startImageScan')).total,0)
  assert.equal(app.records['th:Removed'].trash.ocrText,undefined)
  assert.equal(app.created.length+app.requests.length,0)
  await app.send({action:'visionPreference',enabled:false},library)
  await app.send({action:'ocrPreference',enabled:false},library)
  assert.ok((await scan('startImageScan')).error)
})

test('OCR-07 screenshots require local pixels and library origin, deduplicate, open locally and survive backup',async t=>{
  const app=imageReader()
  app.records['loot:visionEnabled']=true
  const message={action:'importScreenshot',image:photoA,snapshot:sharp}
  assert.ok((await app.send(message,threads)).error)
  assert.ok((await app.send({...message,snapshot:'https://example.org/x.png'},library)).error)
  const {key}=await app.send(message,library)
  assert.match(key,/^shot:[a-f0-9]{64}$/)
  assert.equal((await app.send(message,library)).duplicate,true)
  assert.equal(app.reads.length,1)
  assert.equal(app.reads[0].image,sharp)
  await app.complete(app.reads[0],{text:'Ramen Jakarta',visualLabels:['makanan']})
  const backup=await app.send({action:'exportCollection'},library)
  const restored=extension()
  assert.equal((await restored.send({action:'restoreCollection',backup},library)).added,1)
  assert.deepEqual(restored.records[key].visualLabels,['makanan'])
  assert.equal(restored.records[key].snapshot,sharp)
  assert.equal(restored.records[key].source,'Lokal')
  for(const page of ['library.html','index.html']){
    const {window}=new JSDOM(read(page),{runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=restored.chrome
    window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
    loadView(window)
    if (page==='library.html') await window.refresh()
    else await window.render()
    const entry=window.document.querySelector('#cards .content,#list article')
    assert.ok(entry.textContent.includes('Ramen Jakarta'))
    assert.equal(entry.getAttribute('role'),'button')
    entry.click()
    assert.equal(window.document.querySelector('.photo-viewer img').src,sharp)
  }
})

test('OCR-07 paste and drop process image files only, leave text editing alone and work with analysis off',async t=>{
  const app=extension()
  app.records['loot:ocrEnabled']=false
  app.chrome.runtime.sendMessage=msg=>app.send(msg,library)
  const {window}=new JSDOM(read('library.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  let decoded=0,closed=0
  window.createImageBitmap=async()=>({width:1100,height:600,close(){closed++},id:decoded++})
  window.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}})
  window.HTMLCanvasElement.prototype.toDataURL=function(){return this.width===512?photoA:sharp}
  loadView(window)
  await window.refresh()
  const file=new window.File(['image'],'test.png',{type:'image/png'})
  async function dispatch(type,text=''){
    const event=new window.Event(type,{cancelable:true,bubbles:true})
    event[type==='drop'?'dataTransfer':'clipboardData']={files:[file],types:text?['text/plain','Files']:['Files'],getData:()=>text}
    window.document.dispatchEvent(event)
    await new Promise(resolve=>setTimeout(resolve,20))
    return event.defaultPrevented
  }
  assert.equal(await dispatch('paste','normal text'),false)
  assert.equal(await dispatch('paste'),true)
  assert.equal(await dispatch('drop'),true)
  assert.equal(decoded,2)
  assert.equal(closed,2)
  const entries=Object.values(app.records).filter(item=>item.source==='Lokal')
  assert.equal(entries.length,1)
  assert.equal(entries[0].ocrText,undefined)
  assert.equal(window.document.querySelector('[data-source="Lokal"]').hidden,false)
})

test('OCR-08 local topics and Smart Collections use extra image text and keep manual topic decisions',()=>{
  const ctx=discovery()
  vm.runInContext(read('src/intelligence/smart.js'),ctx)
  const card=key=>ctx.indexCard({key,source:'Threads',title:'Pilihan',image:photoA,
    extraPhotos:[{image:photoB,ocrText:'Ramen Jakarta',visualLabels:['laptop']}]})
  const a=card('th:A'),b=card('th:B')
  assert.ok(a.labels.includes('Kuliner') && a.labels.includes('Teknologi'))
  assert.ok(ctx.smartCollections([a,b]).some(group=>group.name==='Ramen di Jakarta'))
  const edited=ctx.indexCard({...a.item,topics:[]})
  assert.equal(edited.labels.length,0)
  assert.equal(ctx.smartCollections([edited,b]).length,0)
})

test('OCR-09 each distinct photo is scanned once, secondary hits select the right preview in both views',async t=>{
  const app=imageReader()
  app.records['loot:visionEnabled']=true
  const data={action:'save',...phonePost('Photos'),image:photoA,
    extraPhotos:[{image:photoA},{image:photoB,ocrInput:sharp,ocrText:'fake',visualLabels:['fake']}]}
  await app.send(data,threads)
  await app.flush()
  const key='th:Photos'
  assert.deepEqual(app.records[key].extraPhotos,[{image:photoB}])
  await app.complete(app.reads[0],{text:'Kota',visualLabels:[]})
  assert.equal(app.reads[1].image,sharp)
  await app.complete(app.reads[1],{text:'Ramen Jakarta',visualLabels:['kucing','tabby']})
  await app.send(data,threads)
  await app.flush()
  assert.equal(app.reads.length,2)
  assert.equal(app.records[key].extraPhotos[0].ocrText,'Ramen Jakarta')
  const backup=await app.send({action:'exportCollection'},library)
  const restored=extension()
  assert.equal((await restored.send({action:'restoreCollection',backup},library)).added,1)
  assert.deepEqual(restored.records[key].extraPhotos,app.records[key].extraPhotos)
  backup.items[0].extraPhotos[0].image='https://example.org/photo.png'
  assert.ok((await extension().send({action:'restoreCollection',backup},library)).error)
  for(const page of ['library.html','index.html']){
    const {window}=new JSDOM(read(page),{runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=app.chrome
    window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
    loadView(window)
    if (page==='library.html') await window.refresh()
    else await window.render()
    const list=window.document.querySelector('#list,#cards')
    const input=window.document.querySelector('input[type=search]')
    const passages=window.imagePassages(app.records[key])
    assert.equal(passages[1].offset,6)
    for(const [q,label] of [['ramen','Teks gambar 2'],['tabby','Perkiraan objek · Foto 2']]){
      input.value=q
      input.oninput()
      assert.equal(list.children.length,1)
      assert.equal(list.querySelector('.ocr-match strong').textContent,label)
      assert.equal(list.querySelector('img').src,photoB)
    }
    if(page==='library.html'){
      assert.ok(list.querySelector('.content').href.includes('/post/Photos'))
      list.querySelector('.album').click()
      const viewer=window.document.querySelector('.photo-viewer')
      assert.equal(viewer.querySelector('img').src,photoB)
      viewer.querySelector('button').click()
      assert.equal(viewer.querySelector('img').src,photoA)
    }
  }
})

test('OCR-09 native photo selection skips avatars and quotes, deduplicates and caps both platforms at five',async t=>{
  for (const [origin,url] of [[threads,phonePost('Album').url],[fb,fb+'posts/767']]) {
    const pictures=[0,0,1,2,3,4,5].map(id=>'<button><img width="300" height="400" data-id="'+id+'"></button>')
    const {window}=new JSDOM('<article><header><img data-id="8"></header><blockquote><img data-id="7"></blockquote>'+
      pictures.join('')+'</article>',{runScripts:'outside-only',url:origin})
    t.after(()=>window.close())
    window.eval(read('src/core/scan.js')+';\n'+read('src/content/video.js'))
    for(const img of window.document.images){
      Object.defineProperties(img,{complete:{value:true},naturalWidth:{value:300},naturalHeight:{value:400}})
    }
    window.HTMLCanvasElement.prototype.getContext=function(){return {drawImage:img=>{this.id=img.dataset.id}}}
    window.HTMLCanvasElement.prototype.toDataURL=function(){return 'data:image/webp;base64,QUJ'+this.id}
    const post=await window.finishPhoto(window.postImage(window.document.querySelector('article'),url))
    assert.equal(post.image,'data:image/webp;base64,QUJ0')
    assert.deepEqual(Array.from(post.extraPhotos,part=>part.image.slice(-1)),['1','2','3','4'])
  }
})

test('OCR-09 synced carousels distinguish images from sizes, skip video and preserve results after a partial sync',async t=>{
  const {window}=new JSDOM(read('offscreen.html'),{url:'chrome-extension://loot/offscreen.html',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome={runtime:{onMessage:{addListener(){}}}}
  loadView(window)
  const url=id=>'https://images.fbcdn.net/photo'+id+'.jpg?temporary=1'
  window.createImageBitmap=async blob=>({width:400,height:400,id:blob.id,close(){}})
  window.HTMLCanvasElement.prototype.getContext=function(){return {drawImage:img=>{this.id=img.id}}}
  window.HTMLCanvasElement.prototype.toDataURL=function(){return 'data:image/webp;base64,QUJ'+this.id}
  const media=[1,2,3,4].map(id=>({media_type:id===2?2:1,image_versions2:{candidates:[{url:url(id),width:480},{url:url(9),width:100}]}}))
  const nodes=[1,2,3,4].map(id=>({media:{__typename:id===2?'Video':'Photo',image:{uri:url(id)}}}))
  for(const [source,origin,key,payload] of [
    ['Threads',threads,'th:Album',{saved_threads:{items:[{post:{code:'Album',user:{username:'dev'},media_type:8,carousel_media:media}}]}}],
    ['Facebook',fb,'fb:789',{saved_items:{items:[{story:{permalink_url:fb+'posts/789',attachments:[{subattachments:{nodes}}]}}]}}]
  ]){
    const saved=origin+'saved/'
    const html='<script type="application/json">'+JSON.stringify(payload)+'</script>'
    window.fetch=async address=>address===saved?{ok:true,url:saved,text:async()=>html}:
      {ok:true,blob:async()=>({type:'image/jpeg',size:200,id:address.match(/photo(\d)/)[1]})}
    const response=await window.readSavedResponse(saved,source)
    const post=response.items[0]
    assert.equal(post.image.slice(-1),'1')
    assert.deepEqual(Array.from(post.extraPhotos,part=>part.image.slice(-1)),['3','4'])
    assert.ok(!JSON.stringify(response).includes('temporary'))
    post.savedAt=Date.now()-100
    const app=imageReader()
    const sync=async()=>{
      await app.send({action:'syncNow',source},popup)
      await app.complete(app.requests.at(-1),response)
    }
    await sync()
    for (const id of [1,3,4]){
      assert.equal(app.reads.at(-1).image.slice(-1),String(id))
      await app.complete(app.reads.at(-1),{text:'Image '+id,visualLabels:[]})
    }
    post.extraPhotos.pop()
    await sync()
    assert.equal(app.records[key].extraPhotos.length,2)
    assert.equal(app.records[key].extraPhotos[1].ocrText,'Image 4')
    assert.equal(app.reads.length,3)
  }
})

test('OCR-09 a quota retry keeps an existing album and still fits the cover of a new sync',async()=>{
  const app=startup()
  const post={action:'save',...phonePost('Small'),image:photoA,extraPhotos:[{image:photoB}]}
  app.records['loot:ocrEnabled']=false
  await app.send(post,threads)
  const store=app.chrome.storage.local.set
  app.chrome.storage.local.set=values=>{
    if (values['th:Small']?.extraPhotos?.length>1 || values['th:Next']?.extraPhotos) throw Error('QUOTA_BYTES exceeded')
    return store(values)
  }
  await app.send({...post,extraPhotos:[{image:photoB},{image:'data:image/webp;base64,QUJE'}]},threads)
  assert.deepEqual(app.records['th:Small'].extraPhotos,[{image:photoB}])
  await app.send(checkThreads,popup)
  await app.complete(app.requests[0],{items:[{...phonePost('Next'),savedAt:Date.now(),image:photoB,extraPhotos:[{image:photoA}]}]})
  assert.equal(app.records['th:Next'].image,photoB)
  assert.equal(app.records['th:Next'].extraPhotos,undefined)
})

test('QA-03 combined scans allow each stage 20 seconds and keep labels if text recognition stalls',async()=>{
  let reader,now=0
  class Worker {
    postMessage(){reader=this}
    terminate(){this.terminated=true}
  }
  const timers=new Map()
  function advance(ms) {
    now+=ms
    for(const [fn,deadline] of timers) if (deadline<=now) fn()
  }
  const ctx=vm.createContext({Worker,clearTimeout:id=>timers.delete(id),
    setTimeout(fn,ms){timers.set(fn,now+ms);return fn}})
  vm.runInContext(read('src/intelligence/ocr-reader.js'),ctx)
  const first=ctx.readImageText(photoA,false,true)
  advance(14000)
  reader.onmessage({data:{phase:'ocr',visualLabels:['kucing']}})
  advance(9000)
  assert.ok(!reader.terminated)
  reader.onmessage({data:{text:'terbaca',visualLabels:['kucing']}})
  assert.equal((await first).text,'terbaca')
  assert.equal(timers.size,0)

  const second=ctx.readImageText(photoA,false,true)
  advance(14000)
  reader.onmessage({data:{phase:'ocr',visualLabels:['mobil']}})
  advance(20000)
  assert.equal(reader.terminated,true)
  assert.deepEqual(structuredClone(await second),{error:true,visualLabels:['mobil']})
  for (const [visionOnly,objects] of [[true,true],[false,false]]) {
    const pending=ctx.readImageText(photoA,visionOnly,objects)
    advance(20000)
    assert.equal(reader.terminated,true)
    assert.equal((await pending).error,true)
  }
})

test('OCR-10 an OCR error still returns visual labels and releases the failed reader',async()=>{
  let reader
  class Worker {
    postMessage(){reader=this}
    terminate(){this.terminated=true}
  }
  const ctx=vm.createContext({Worker,setTimeout,clearTimeout})
  vm.runInContext(read('src/intelligence/ocr-reader.js'),ctx)
  const result=ctx.readImageText(photoA,false)
  reader.onmessage({data:{error:true,visualLabels:['kucing']}})
  assert.deepEqual((await result).visualLabels,['kucing'])
  assert.equal(reader.terminated,true)
})

test('OCR-10 rejects weak predictions and includes Indonesian object names alongside model labels',()=>{
  const ctx=vm.createContext({})
  vm.runInContext(read('src/intelligence/vision.js'),ctx)
  const labels=JSON.parse(read('assets/vision/labels.json'))
  const scores=new Float32Array(1000)
  scores[409]=.2
  assert.deepEqual([...ctx.visualTags(scores,labels)],[])
  scores[409]=.9
  assert.deepEqual([...ctx.visualTags(scores,labels)],['jam analog','analog clock'])
  scores[281]=.99
  assert.ok(ctx.visualTags(scores,labels).includes('kucing'))
})

test('OCR-01/02 native saves run sequentially, keep input transient, preserve edits and ignore repeats',async()=>{
  const app=imageReader()
  const save=()=>app.send({action:'save',url:fb+'posts/100',image:photoA,ocrInput:sharp,ocrText:'from page'})
  await save()
  await app.send({action:'save',...phonePost('B'),image:photoB},threads)
  await app.flush()
  assert.equal(app.reads.length,1)
  assert.equal(app.reads[0].image,sharp)
  assert.equal(app.records['fb:100'].ocrText,undefined)
  assert.equal(app.records['fb:100'].ocrInput,undefined)
  await app.send({action:'updatePersonal',key:'fb:100',field:'note',value:'keep',previous:''},library)
  await save()
  await app.complete(app.reads[0],{text:'  Harga   tiket\nKERETA '})
  assert.equal(app.records['fb:100'].ocrText,'Harga tiket KERETA')
  assert.equal(app.records['fb:100'].note,'keep')
  assert.equal(app.reads[1].image,photoB)
  await app.complete(app.reads[1],{text:'English tickets'})
  await save()
  await app.send({action:'save',...phonePost('B'),image:photoB},threads)
  await app.flush()
  assert.equal(app.reads.length,2)
  assert.equal(app.records['th:B'].ocrText,'English tickets')
  assert.equal(app.records['fb:100'].ocrText,'Harga tiket KERETA')
  const backup=await app.send({action:'exportCollection'},library)
  assert.equal(backup.items.find(i=>i.key==='th:B').ocrText,'English tickets')
  assert.ok(!JSON.stringify(backup).includes(sharp))
  const restored=extension()
  assert.equal((await restored.send({action:'restoreCollection',backup},library)).added,2)
  assert.equal(restored.records['fb:100'].ocrText,'Harga tiket KERETA')
  assert.equal((await app.chrome.runtime.getContexts()).length,0)
})

test('OCR-02/03 use sharper pixels from the selected photo for native and Saved capture only',async t=>{
  const {window}=new JSDOM('<article><img width="600" height="320" alt="Flyer" src="https://img.example/demo.webp"></article>',
    {runScripts:'outside-only',url:fb})
  t.after(()=>window.close())
  const img=window.document.querySelector('img')
  Object.defineProperties(img,{complete:{value:true},naturalWidth:{value:2000},naturalHeight:{value:950}})
  window.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}})
  window.HTMLCanvasElement.prototype.toDataURL=function(){return this.width>512?sharp:photoA}
  window.eval(read('src/core/scan.js')+';\n'+read('src/content/video.js'))
  const native=await window.finishPhoto(window.postImage(img.parentElement,fb+'posts/101'))
  assert.equal(native.image,photoA)
  assert.equal(native.ocrInput,sharp)
  const row={url:fb+'posts/102'}
  window.mergeSavedImage(row,window.postImage(img.parentElement))
  await window.completeSavedPreviews([row])
  assert.equal(row.ocrInput,sharp)
  assert.equal(row.image,photoA)
  const video={video:{thumbnail:photoA}}
  await window.completeSavedPreviews([video])
  assert.equal(video.ocrInput,undefined)
  window.chrome={storage:{local:{get:async ()=>({'loot:ocrEnabled':false,'loot:offlinePosts':{photos:false}})}}}
  const disabled=await window.finishPhoto(window.postImage(img.parentElement,fb+'posts/103'))
  assert.equal(disabled.image,photoA)
  assert.equal(disabled.ocrInput,undefined)
  const synced=window.postImage(img.parentElement,fb+'posts/104')
  await window.completeSavedPreviews([synced],undefined,false)
  assert.equal(synced.ocrInput,undefined)
})

test('OCR-01 skips video covers and remembers scans that found no readable text',async()=>{
  const app=imageReader()
  await app.send({action:'save',url:fb+'reel/33',image:photoA})
  await app.send({action:'save',...phonePost('Clip'),video:{thumbnail:photoA}},threads)
  await app.flush()
  assert.equal(app.reads.length,0)
  const save=()=>app.send({action:'save',...phonePost('Pic'),image:photoB},threads)
  await save()
  await app.flush()
  await app.complete(app.reads[0],{text:''})
  await save()
  await app.flush()
  assert.equal(app.reads.length,1)
  assert.equal(app.records['th:Pic'].ocrText,'')
})

test('OCR-03 automatic sync shares the reader, skips old rows, coalesces equal inputs and never opens a tab',async()=>{
  const app=imageReader()
  const now=Date.now()
  await app.launch()
  await app.complete(app.requests[0],{items:[{url:fb+'posts/100',image:photoA,savedAt:now},
    {url:fb+'posts/99',image:photoB,savedAt:now-48*3600000}]})
  assert.equal(app.reads.length,1)
  await app.complete(app.requests[1],{items:[{...phonePost('B'),image:photoA,savedAt:now}]})
  assert.equal((await app.chrome.runtime.getContexts()).length,1)
  await app.complete(app.reads[0],{text:'Business plan'})
  assert.equal(app.reads.length,1)
  assert.equal(app.records['fb:100'].ocrText,'Business plan')
  assert.equal(app.records['th:B'].ocrText,'Business plan')
  assert.equal(app.records['fb:99'],undefined)
  assert.equal((await app.chrome.runtime.getContexts()).length,0)
  assert.equal(app.created.length,0)
})

test('OCR-03 manual photo repair reads once and repeated sync keeps the recognized text',async()=>{
  const app=imageReader()
  const post=phonePost('Photo')
  await app.send({action:'save',...post,hasImage:true},threads)
  const check=()=>app.send({action:'syncNow',source:'Threads'},popup)
  await check()
  await app.complete(app.requests[0],{items:[post],previews:[{key:'th:Photo',thumbnail:photoA,ocrInput:sharp}]})
  assert.equal(app.reads[0].image,sharp)
  await app.complete(app.reads[0],{text:'Lokasi stasiun'})
  await check()
  await app.complete(app.requests[1],{items:[{...post,image:photoA}]})
  assert.equal(app.reads.length,1)
  assert.equal(app.records['th:Photo'].ocrText,'Lokasi stasiun')
  assert.equal(app.records['th:Photo'].ocrInput,undefined)
})

test('OCR-01/03 cancellation, failure, changed images and deleted cards cannot overwrite newer data',async()=>{
  const app=imageReader()
  const save=image=>app.send({action:'save',...phonePost('A'),image},threads)
  await save(photoA)
  await save(photoB)
  await app.flush()
  await app.complete(app.reads[0],{text:'obsolete'})
  assert.equal(app.records['th:A'].ocrText,undefined)
  await app.complete(app.reads[1],{error:true})
  assert.equal(app.records['th:A'].image,photoB)
  assert.equal(app.records['th:A'].ocrText,undefined)
  await save(photoB)
  await app.flush()
  await app.send({action:'trashItems',keys:['th:A']},library)
  await app.complete(app.reads[2],{text:'deleted'})
  assert.ok(app.records['th:A'].removed)
  assert.equal(app.records['th:A'].trash.ocrText,undefined)
  await save(photoA)
  await app.flush()
  await app.send({action:'ocrPreference',enabled:false},library)
  await app.complete(app.reads[3],{text:'disabled'})
  await save(photoB)
  await app.flush()
  assert.equal(app.records['th:A'].ocrText,undefined)
  assert.equal(app.reads.length,4)
  assert.ok((await app.send({action:'ocrPreference',enabled:true},fb)).error)
})

test('OCR-04/05 both views show only matching safe image text and supply it to the local model',async t=>{
  const app=extension()
  const key='th:A'
  const ocrText='Pembukaan '.repeat(35)+'Lowongan Programmer <img src=x> Jakarta'
  app.records[key]={...phonePost('A'),key,at:Date.now(),image:photoA,ocrText,source:'Threads'}
  for(const page of ['library.html','index.html']){
    const {window}=new JSDOM(read(page),{runScripts:'outside-only'})
    t.after(()=>window.close())
    window.chrome=app.chrome
    loadView(window)
    if(page==='library.html') await window.refresh()
    else await window.render()
    const list=window.document.querySelector('#list,#cards')
    const input=window.document.querySelector('input[type=search]')
    assert.ok(!list.textContent.includes('Programmer'))
    input.value='programmer'
    input.oninput()
    assert.equal(list.children.length,1)
    assert.equal(list.querySelector('.ocr-match mark').textContent,'Programmer')
    assert.ok(!list.querySelector('.ocr-match img'))
    assert.ok(list.querySelector('.ocr-match').textContent.length<210)
    assert.ok(window.semanticDocument(window.indexCard(app.records[key])).some(text=>text.includes('Programmer')))
    input.value=''
    input.oninput()
    assert.equal(list.querySelector('.ocr-match'),null)
  }
})

test('OCR-05 the bundled model can match an English image passage to an Indonesian query',()=>{
  const ctx=vm.createContext({TextDecoder,URL})
  vm.runInContext(['src/core/scan.js','src/intelligence/discovery.js','src/intelligence/semantic.js','semantic-worker.js'].map(read).join(';\n'),ctx)
  const bytes=fs.readFileSync('assets/potion.bin')
  const embed=ctx.createEncoder(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length))
  const item={source:'Threads',key:'th:A',title:'Jadwal akhir pekan',at:Date.now(),
    ocrText:'Train station and railway tickets Bandung to Jakarta Departure at 08.30'}
  const card=ctx.indexCard(item)
  const vectors=ctx.semanticDocument(card).map(text=>text && embed(text))
  const parts=new Uint8Array(1)
  const query='kereta api'
  assert.equal(ctx.searchCards([card],query).length,0)
  const scores=ctx.scoreDocuments([vectors],embed(query),parts)
  assert.equal(parts[0],3)
  const matches=new Map([[item.key,{score:scores[0],ocrPart:0}]])
  const [result]=ctx.searchCards([card],query,'','',undefined,matches)
  assert.equal(result.semantic,true)
  assert.equal(result.ocrPart,0)
})

test('SYNC-01 periodic Saved responses download only posters above the previous head and retain older rows',async t=>{
  const {window}=new JSDOM(read('offscreen.html'),{url:'chrome-extension://loot/offscreen.html',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome={runtime:{onMessage:{addListener(){}}}}
  loadView(window)
  const url=threads+'saved'
  const image=id=>'https://scontent.cdninstagram.com/'+id+'.jpg'
  const row=id=>'<article><a href="/@dev/post/'+id+'">'+id+'</a><video poster="'+image(id)+'"></video></article>'
  const html='<main>'+['New','Known','Older'].map(row).join('')+'</main>'
  const requests=[]
  window.fetch=async address=>{
    if (address===url) return {url,ok:true,text:async()=>html}
    requests.push(String(address))
    return {ok:false}
  }
  const scan=previewBoundary=>window.readAndRepair({source:'Threads',url,previewBoundary})
  const result=await scan('th:Known')
  assert.equal(result.items.length,3)
  assert.deepEqual(requests,[image('New')])
  await scan('th:New')
  assert.equal(requests.length,1)
  await scan(undefined)
  assert.equal(requests.length,4)
})

test('SYNC-01 periodic scans import phone saves between desktop saves on both platforms, without tabs or repeats',async()=>{
  let now=Date.now()
  const app=startup([],{now:()=>now})
  const {alarms}=app.chrome
  const facebook=id=>({url:fb+'posts/'+id,title:'Post '+id})
  const deliver=async (ids,codes)=>{
    const [f,t]=app.requests.slice(-2)
    assert.equal(f.source,'Facebook')
    assert.equal(t.source,'Threads')
    assert.ok(!f.previews && !t.previews)
    await app.complete(f,{items:ids.map(facebook)})
    await app.complete(t,{items:codes.map(phonePost)})
  }
  await app.launch()
  const fa=await alarms.get('lootPeriodicFacebook')
  const ta=await alarms.get('lootPeriodicThreads')
  assert.equal(fa.periodInMinutes,15)
  assert.equal(ta.periodInMinutes,15)
  await deliver([1],['A'])
  assert.equal(app.records['fb:1'],undefined)
  assert.equal(app.records['th:A'],undefined)
  await app.send({action:'save',nativeSave:true,...facebook(3)})
  await app.send({action:'save',...phonePost('C')},threads)
  for (const count of [1,0]) {
    now+=15*60000
    await alarms.onAlarm.fire(fa)
    await alarms.onAlarm.fire(ta)
    const attempts=app.requests.length
    assert.equal(app.requests.at(-1).previewBoundary,count?'th:A':'th:C')
    assert.equal(app.requests.at(-2).previewBoundary,count?'fb:1':'fb:3')
    await alarms.onAlarm.fire(ta)
    assert.equal(app.requests.length,attempts)
    await deliver([3,2,1],['C','B','A'])
    assert.ok(app.records['fb:2'])
    assert.ok(app.records['th:B'])
    assert.equal(app.records[statusKey].added,count)
    assert.equal(app.records[threadsKey].added,count)
  }
  assert.equal(app.created.length,0)
  assert.equal(app.requests.length,6)
  assert.equal((await app.chrome.runtime.getContexts()).length,0)
})

test('SYNC-01 recurring alarm recovers an abandoned job and a stale reply cannot overwrite the retry',async()=>{
  let now=Date.now()
  const app=startup([],{now:()=>now})
  const tick=()=>app.chrome.alarms.onAlarm.fire({name:'lootPeriodicFacebook',periodInMinutes:15})
  await tick()
  now+=900000
  await tick()
  assert.equal(app.requests.length,2)
  const result=id=>({items:[{url:fb+'posts/'+id,savedAt:now-1000}]})
  await app.complete(app.requests[0],result(12))
  await app.complete(app.requests[1],result(13))
  assert.equal(app.records['fb:12'],undefined)
  assert.ok(app.records['fb:13'])
  await tick()
  assert.equal(app.requests.length,2)
})

test('SYNC-01 interval settings survive completed checks and lost alarms, disabled sources keep manual checks',async t=>{
  const app=startup()
  const {alarms,runtime}=app.chrome
  app.records[threadsKey]={enabled:false,head:'th:A'}
  const win=await threadsPopup(t,app)
  const el=id=>win.document.getElementById(id)
  const change=async(id,value)=>{el(id).value=value;await el(id).onchange()}
  assert.equal(el('threadsStartup').value,'off')
  assert.equal(el('startup').value,'15')
  await change('startup','0')
  await app.launch()
  assert.equal(app.requests.length,1)
  await app.complete(app.requests[0],{items:[],empty:true})
  assert.equal(await alarms.get('lootPeriodicFacebook'),undefined)
  assert.equal(await alarms.get('lootPeriodicThreads'),undefined)
  await change('threadsStartup','30')
  await change('startup','60')
  assert.equal((await alarms.get('lootPeriodicFacebook')).periodInMinutes,60)
  const old=await alarms.get('lootPeriodicThreads')
  assert.equal(old.periodInMinutes,30)
  await alarms.onAlarm.fire(old)
  await app.complete(app.requests.at(-1),{items:[phonePost('B'),phonePost('A')]})
  assert.equal(app.records['th:B'].source,'Threads')
  await alarms.clear(old.name)
  await runtime.onInstalled.fire({reason:'update'})
  assert.equal((await alarms.get(old.name)).periodInMinutes,30)
  assert.equal(app.requests.length,2)
  const bad={action:'syncPreference',source:'Threads',enabled:true,intervalMinutes:1}
  assert.ok((await app.send(bad,popup)).error)
  assert.ok((await app.send({...bad,intervalMinutes:15},threads)).error)
  await change('threadsStartup','off')
  assert.equal(await alarms.get(old.name),undefined)
  await alarms.onAlarm.fire(old)
  assert.equal(app.requests.length,2)
  await el('threadsCheck').onclick()
  await app.complete(app.requests.at(-1),{items:[phonePost('C'),phonePost('B')]})
  await win.render()
  assert.equal(el('threadsStartup').value,'off')
  assert.equal(el('startup').value,'60')
  assert.ok(app.records['th:C'])
  assert.equal(await alarms.get(old.name),undefined)
})

test('SYNC-01 background ticks wait for normal windows, never open fallback tabs, and ignore cancelled replies',async()=>{
  const app=startup()
  const {alarms,windows}=app.chrome
  const change=intervalMinutes=>app.send({action:'syncPreference',source:'Threads',enabled:true,intervalMinutes},popup)
  await change(30)
  const tick=()=>alarms.onAlarm.fire({name:'lootPeriodicThreads',periodInMinutes:30})
  windows.getAll=async()=>[{id:6,incognito:true}]
  await tick()
  assert.equal(app.requests.length,0)
  windows.getAll=async()=>[{id:7}]
  await windows.onCreated.fire({type:'normal'})
  assert.equal(app.requests.length,1)
  await change(0)
  await app.complete(app.requests[0],{items:[{...phonePost('Stale'),savedAt:Date.now()}]})
  assert.equal(app.records['th:Stale'],undefined)
  assert.equal((await app.chrome.runtime.getContexts()).length,0)
  await tick()
  assert.equal(app.requests.length,1)
  await change(30)
  await tick()
  await app.complete(app.requests[1],{needsPage:true})
  assert.equal(app.records[threadsKey].needsPage,true)
  assert.equal(app.created.length,0)
  await app.send({...checkThreads,allowTemporaryTab:true},popup)
  await tick()
  assert.equal(app.requests.length,3)
  await app.complete(app.requests[2],{needsPage:true})
  assert.equal(app.created.length,1)
})

test('startup waits for a normal window, deduplicates native and mobile saves, without opening tabs', async () => {
  const app = startup([2,1,3].map((id,i)=>({url:fb+'posts/'+id,savedAt:Date.now()-1000*(i+1)})))
  const {windows} = app.chrome
  windows.getAll = async () => []
  await app.launch()
  assert.equal(app.requests.length,0)
  windows.getAll = async () => [{id:1}]
  await windows.onCreated.fire({type:'normal'})
  await app.send({action:'syncNow',source:'Facebook'},popup)
  assert.equal(app.requests.length,2)
  assert.equal(app.requests[1].url,threads+'saved')
  const tab = app.requests[0]
  assert.equal(app.created.length,0)
  assert.equal(tab.url,'https://web.facebook.com/saved/')
  await app.send({action:'save', url:fb+'posts/1', title:'Caption lama'})
  await app.complete(tab)
  assert.equal(app.records[statusKey].added,2)
  assert.equal(app.records['fb:1'].title,'Caption lama')
  assert.ok(app.records['fb:2'].at > app.records['fb:3'].at)
  await app.send({action:'syncNow',source:'Facebook'},popup)
  await app.complete(app.requests[2])
  assert.equal(app.records[statusKey].added,0)
  assert.deepEqual(app.closed,[])
})

test('startup and manual sync accept only the rolling last 24 hours and keep the Facebook save date', async () => {
  const now = new Date(2026,11,24,15).getTime()
  const cutoff = now - 86400000
  const app = startup([
    {url:fb+'posts/1',savedAt:cutoff-1},
    {url:fb+'posts/2',savedAt:cutoff},
    {url:fb+'posts/3',savedAt:now-3000},
    {url:fb+'posts/4',savedAt:now+1},
    {url:fb+'posts/5',savedAt:new Date(2026,10,7).getTime()},
    {url:fb+'posts/6'},
    {url:fb+'posts/7',savedAt:'invalid'}
  ], {now:()=>now})
  app.records['fb:old'] = {source:'Facebook',url:fb+'posts/old',title:'Existing',at:123}
  for (let i=0; i<2; i++) {
    if (i) await app.send({action:'syncNow',source:'Facebook'},popup)
    else await app.launch()
    await app.complete(app.requests.filter(tab => tab.url.startsWith(fb))[i])
    assert.deepEqual(Object.keys(app.records).sort(),['fb:2','fb:3','fb:old',statusKey])
    assert.equal(app.records['fb:2'].at,cutoff)
    assert.equal(app.records['fb:3'].at,now-3000)
    assert.equal(app.records['fb:old'].at,123)
    assert.equal(app.records[statusKey].added,i ? 0 : 2)
    assert.equal(app.records[statusKey].older,2)
    assert.equal(app.records[statusKey].undated,3)
  }
})

test('Saved dates are scoped to each item and never inferred from post times or captions', t => {
  const html = '<main>'+
    '<article><a href="/posts/1">First</a><time datetime="2020-11-07"></time><span>Saved 2 hours ago</span></article>'+
    '<article><a href="/posts/2">Second</a><time datetime="2026-12-24"></time><span>Disimpan pada 7 November 2026</span></article>'+
    '<article><a href="/posts/3">Saved 1h</a><time>2h</time><div data-ad-preview="message">Saved today</div></article>'+
    '<article data-saved-at="1798095600"><a href="/posts/4">Post</a></article>'+
    '<div><a href="/posts/5">Post</a><span>Disimpan 34 menit yang lalu</span></div>'+
    '<div><a href="/posts/6">Post</a></div>'+
    '<article><a href="/posts/7">Post</a><span>Saved on <time datetime="2026-12-23T17:00:00+07:00">Yesterday</time></span></article>'+
    '<article><a href="/posts/8">Post</a><span aria-label="Saved from a post · 3h"></span></article>'+
    '</main>'
  const {window} = new JSDOM(html,{url:fb+'saved/',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome = {runtime:{onMessage:{addListener(){}}}}
  window.eval(['src/core/scan.js','src/content/video.js','src/content/identity.js','src/content/saved.js'].map(read).join(';\n'))
  const now = new Date(2026,11,24,15).getTime()
  window.Date.now = () => now
  const items = window.facebookSavedItems(window.document.querySelector('main'))
  const saved = id => items.get('fb:'+id).savedAt
  assert.equal(saved(1),now-7200000)
  assert.equal(saved(2),new Date(2026,10,7).getTime())
  assert.equal(saved(3),undefined)
  assert.equal(saved(4),1798095600000)
  assert.equal(saved(5),now-34*60000)
  assert.equal(saved(6),undefined)
  assert.equal(saved(7),Date.parse('2026-12-23T10:00Z'))
  assert.equal(saved(8),now-10800000)
  const parse = value => window.parseSaveTime(value,now)
  assert.equal(parse('Saved Yesterday at 7:35 PM'),new Date(2026,11,23,19,35).getTime())
  assert.equal(parse('Disimpan kemarin pukul 13.45'),new Date(2026,11,23,13,45).getTime())
  assert.equal(parse('Saved on November 7, 2026'),new Date(2026,10,7).getTime())
  assert.equal(parse('Disimpan 23 jam lalu'),now-23*3600000)
  assert.equal(parse('Yesterday'),undefined)
  assert.equal(parse('Saved from a post'),undefined)
  assert.equal(parse('Disimpan 32 November'),undefined)
})

test('native PC Save anchors undated phone saves, skips history and advances on the next scan', async () => {
  let now = Date.now()
  const list = [3,2,1,0].map(id=>({url:fb+'groups/group/posts/'+id}))
  const app = startup(list,{now:()=>now})
  await app.send({action:'save',nativeSave:true,url:fb+'groups/group/permalink/1?ref=feed',title:'Desktop'})
  now += 30000
  const sync = async i => {
    await app.send({action:'syncNow',source:'Facebook'},popup)
    await app.complete(app.requests[i])
  }
  await sync(0)
  assert.equal(app.records[statusKey].added,2)
  assert.equal(app.records[statusKey].inferred,2)
  assert.equal(app.records['fb:1'].title,'Desktop')
  assert.ok(app.records['fb:3'].at > app.records['fb:2'].at)
  assert.ok(app.records['fb:2'].at > app.records['fb:1'].at)
  assert.equal(app.records['fb:0'],undefined)
  await sync(1)
  assert.equal(app.records[statusKey].added,0)
  list.unshift({url:fb+'posts/4'},{url:fb+'posts/5',savedAt:now-90000000})
  list.push({url:fb+'posts/6',savedAt:now-1000})
  now += 30000
  await sync(2)
  assert.equal(app.records[statusKey].added,1)
  assert.equal(app.records[statusKey].head,'fb:4')
  assert.deepEqual(Object.keys(app.records).sort(),['fb:1','fb:2','fb:3','fb:4',statusKey])
})

test('popup keeps Facebook order across phone saves with and without dates', async t => {
  const now = Date.now()
  const app = startup([{url:fb+'posts/3',savedAt:now-60000}, {url:fb+'posts/2'}, {url:fb+'posts/1'}])
  app.records['fb:1'] = {key:'fb:1',url:fb+'posts/1',source:'Facebook',at:now-3600000}
  await app.launch()
  await app.complete(app.requests[0])
  const {window} = new JSDOM(read('index.html'), {runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome = app.chrome
  loadView(window)
  await window.render()
  assert.deepEqual([...window.document.querySelectorAll('#list a')].map(a=>a.pathname),['/posts/3','/posts/2','/posts/1'])
  assert.equal(app.records['fb:3'].at,now-60000)
})

test('existing 0.4.3 post and its video can anchor a startup scan', async () => {
  for (const url of [fb+'person/posts/42',fb+'watch?v=57',fb+'person/posts/pfbidAlternate']) {
    const app = startup([{url:fb+'posts/88'}, {url,title:publicText}, {url:fb+'posts/3'}])
    app.records['fb:42'] = {key:'fb:42',url:fb+'person/posts/42',source:'Facebook',title:publicText,
      at:Date.now()-60000, mediaKeys:['fb:57'],parentKeys:[]}
    await app.launch()
    await app.complete(app.requests[0])
    assert.deepEqual(Object.keys(app.records).sort(),['fb:42','fb:88',statusKey])
  }
})

test('no anchor sets an initial head, failed scan preserves it, clear keeps it', async () => {
  const list = [{url:fb+'posts/7'}, {url:fb+'posts/8'}]
  const app = startup(list)
  await app.launch()
  await app.complete(app.requests[0])
  assert.equal(app.records[statusKey].baseline,true)
  assert.equal(app.records[statusKey].head,'fb:7')
  assert.equal(app.records['fb:7'],undefined)
  await app.send({action:'syncNow',source:'Facebook'},popup)
  await app.complete(app.requests.at(-1),{error:'Scan failed'})
  assert.equal(app.records[statusKey].head,'fb:7')
  list.unshift({url:fb+'posts/9'})
  await app.send({action:'syncNow',source:'Facebook'},popup)
  await app.complete(app.requests.at(-1))
  assert.deepEqual(Object.keys(app.records).sort(),['fb:9',statusKey])
  await app.send({action:'clear'},library)
  assert.equal(app.records[statusKey].head,'fb:9')
})

test('activation keeps the Saved tab open and still imports new items', async () => {
  const app = startup([{url:fb+'posts/9'},{url:fb+'posts/1'}])
  await app.send({action:'save',nativeSave:true,url:fb+'posts/1'})
  await app.send({action:'syncWithTab',source:'Facebook'},popup)
  app.created[0].active = true
  await app.chrome.tabs.onActivated.fire({tabId:100})
  const send = app.chrome.tabs.sendMessage
  app.chrome.tabs.sendMessage = async (id,msg) => {
    assert.equal(msg.visibleOnly,true)
    return send(id,msg)
  }
  await app.loaded(app.created[0])
  assert.ok(app.records['fb:9'])
  assert.deepEqual(app.closed,[])
})

test('startup preference, login and timeout', async () => {
  const app = startup()
  await app.send({action:'syncPreference',source:'Threads',enabled:false},popup)
  await app.send({action:'syncPreference',source:'Facebook',enabled:false},popup)
  await app.launch()
  assert.equal(app.created.length,0)
  await app.send({action:'syncWithTab',source:'Facebook'},popup)
  app.created[0].url = fb+'login/?next=saved'
  await app.loaded(app.created[0])
  assert.match(app.records[statusKey].error,/Login/)
  await app.send({action:'syncWithTab',source:'Facebook'},popup)
  await app.chrome.alarms.onAlarm.fire({name:'facebookSavedTimeout',scheduledTime:Date.now()+61000})
  assert.match(app.records[statusKey].error,/lama/)
  assert.deepEqual(app.closed,[100,101])
  assert.equal(app.records[statusKey].enabled,false)
})

test('navigation, tab close and clear discard late scan results', async () => {
  for (const action of ['close','navigate','clear']) {
    const app = startup()
    const {tabs} = app.chrome
    let done
    tabs.sendMessage = async (_,msg) => {
      if (msg.action==='readFacebookSaved') return new Promise(resolve => {done = resolve})
    }
    await app.send({action:'syncWithTab',source:'Facebook'},popup)
    await app.loaded(app.created[0])
    if (action==='close') await tabs.onRemoved.fire(100)
    if (action==='navigate') app.created[0].url = fb+'groups/123'
    if (action==='clear') await app.send({action:'clear'},library)
    done({items:[{url:fb+'posts/1',savedAt:Date.now()-1000}]})
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(app.records['fb:1'],undefined)
    assert.deepEqual(app.closed,action==='clear' ? [100] : [])
  }
})

test('Saved scanner ignores navigation, groups video with parent and limits distinct records', t => {
  const {window} = new JSDOM('<main><nav><a href="/posts/44">Ignore</a></nav>'+
    '<article><a href="/watch?v=75">Watch video</a><a href="/abc/posts/1?ref=test">Game</a></article>'+
    '<a href="/abc/posts/1">Game</a>'+Array.from({length:60},(_,i)=>'<a href="/posts/'+(200+i)+'">Test</a>').join('')+'</main>',
    {url:fb+'saved/',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome = {runtime:{onMessage:{addListener(){}}}}
  window.eval(['src/core/scan.js','src/content/video.js','src/content/identity.js','src/content/saved.js'].map(read).join(';\n'))
  const items = window.facebookSavedItems(window.document.querySelector('main'))
  assert.equal(items.size,50)
  assert.equal(items.has('fb:44'),false)
  assert.equal(items.get('fb:1').title,'Game')
  assert.equal(items.get('fb:1').url,'https://www.facebook.com/abc/posts/1')
  assert.ok(items.get('fb:1').video)
})


function scanRows(t, html) {
  const {window} = new JSDOM('<main>'+html+'</main>',{url:fb+'saved/',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome = {runtime:{onMessage:{addListener(){}}}}
  window.eval(['src/core/scan.js','src/content/video.js','src/content/identity.js','src/content/saved.js'].map(read).join(';\n'))
  return [...window.facebookSavedItems(window.document.querySelector('main')).values()]
}

const reelCard = '<div><div><a href="/reel/711?ref=saved"><img></a></div>' +
  '<div><h3><a href="/reel/711">Malah ditawarin pack🤣</a></h3>' +
  '<div>Saved from <a href="/groups/science/permalink/812/">Bang Boy S’s post</a> in ' +
  '<a href="/groups/science/">BaPackLogi Science (III)</a></div></div></div>'

test('one plain Saved row produces a group permalink, Reel preview, caption and byline', async t => {
  const items = scanRows(t,reelCard+'<div><a href="/posts/9">Desktop</a></div>')
  assert.equal(items.length,2)
  const [row] = items
  assert.equal(row.url,'https://www.facebook.com/groups/science/permalink/812')
  assert.equal(row.title,'Malah ditawarin pack🤣')
  assert.equal(row.author,'Bang Boy S')
  assert.equal(row.group,'BaPackLogi Science (III)')
  assert.deepEqual([...row.media],['https://www.facebook.com/reel/711'])
  const app = startup(items)
  await app.send({action:'save',nativeSave:true,url:fb+'posts/9'})
  for (let i=0; i<2; i++) {
    await app.send({action:'syncNow',source:'Facebook'},popup)
    await app.complete(app.requests[i])
    assert.equal(app.records[statusKey].added,i ? 0 : 1)
    assert.equal(app.records[statusKey].count,2)
    assert.ok(app.records['fb:812'].video)
    assert.equal(app.records['fb:711'],undefined)
    assert.deepEqual(app.records['fb:812'].mediaKeys,['fb:711'])
  }
})

test('resync repairs a legacy Reel and source below the boundary without importing old items', async t => {
  const rows = scanRows(t,reelCard)
  rows[0].savedAt = Date.now()-86400000*3
  const app = startup([{url:fb+'posts/9'},...rows,{url:fb+'posts/777'}])
  const thumbnail = 'data:image/webp;base64,QUJD'
  app.records['fb:9'] = {key:'fb:9',source:'Facebook',url:fb+'posts/9',at:300}
  app.records['fb:711'] = {key:'fb:711',source:'Facebook',url:fb+'reel/711',title:'Malah ditawarin pack🤣',
    video:{thumbnail,seconds:13},at:201,sortAt:201}
  app.records['fb:812'] = {key:'fb:812',source:'Facebook',url:fb+'groups/science/posts/812',
    title:"Bang Boy S's post",headline:"Bang Boy S's post",group:'BaPackLogi Science (III)',author:'Bang Boy S',at:200}
  await app.launch()
  await app.complete(app.requests[0])
  assert.deepEqual(Object.keys(app.records).sort(),['fb:812','fb:9',statusKey])
  const post = app.records['fb:812']
  assert.equal(post.at,200)
  assert.equal(post.sortAt,201)
  assert.equal(post.url,fb+'groups/science/posts/812')
  assert.equal(post.title,'Malah ditawarin pack🤣')
  assert.doesNotMatch(post.headline,/post$/i)
  assert.equal(post.author,'Bang Boy S')
  assert.deepEqual(post.video,{thumbnail,seconds:13})
  assert.equal(app.records[statusKey].repaired,1)
  assert.equal(app.records[statusKey].added,0)
})

test('an Indonesian source rendered after the player replaces the temporary Reel in one batch', async t => {
  const rows = scanRows(t,'<div><div><a href="/reel/42">Hai</a></div><div>Disimpan dari '+
    '<a href="/groups/g/posts/72">postingan Budi</a> di <a href="/groups/g">Gamer</a></div></div>')
  assert.equal(rows.length,1)
  assert.equal(rows[0].author,'Budi')
  assert.equal(rows[0].title,'Hai')
  const app = startup([{url:fb+'watch/?v=42',video:{seconds:15},savedAt:Date.now()-5000},...rows])
  await app.launch()
  await app.complete(app.requests[0])
  assert.equal(app.records[statusKey].added,1)
  assert.equal(app.records[statusKey].count,1)
  assert.equal(app.records['fb:72'].video.seconds,15)
  assert.equal(app.records['fb:42'],undefined)
})

test('separate Saved rows, shared Reel reposts, and other author labels are not collapsed', async t => {
  const rows = scanRows(t,'<div><article><a href="/reel/1">Reel</a></article>'+
    '<article>Saved from <a href="/groups/g/posts/2">Tia’s post</a></article></div>'+
    '<div><div><a href="/reel/3">Reel</a></div><div><a href="/groups/g/posts/4">Other post</a></div></div>')
  assert.equal(rows.length,4)
  const plain = scanRows(t,'<div><div><a href="/reel/43">Other video</a><button aria-haspopup="menu"></button></div>'+
    '<div>Saved from <a href="/groups/g/posts/91">Sari’s post</a><button aria-haspopup="menu"></button></div></div>')
  assert.equal(plain.length,2)
  const posts = scanRows(t,reelCard+reelCard.replaceAll('812','813'))
  assert.equal(posts.length,2)
  const app = startup(posts.map(post=>({...post,savedAt:Date.now()-5000})))
  await app.launch()
  await app.complete(app.requests[0])
  assert.deepEqual(Object.keys(app.records).sort(),['fb:812','fb:813',statusKey])
})

test('group header and member byline stay separate from Follow, caption mentions and comments', async t => {
  const page = feed(t, fb, '<article><h3><a href="/groups/dev/">Developer Indonesia</a></h3>' +
    '<a href="/groups/dev/user/12/">M Ridho M · Follow</a><a href="/groups/dev/posts/12">1h</a>' +
    '<button id="more" aria-label="Actions for this post"></button>' +
    '<div data-ad-preview="message">Proyek game <a href="/groups/no">Grup lain</a></div>' +
    '<article><h3><a href="/other">Other</a></h3></article></article>')
  await page.click(await page.open('#more',menu))
  const record = page.records['fb:12']
  assert.equal(record.group,'Developer Indonesia')
  assert.equal(record.author,'M Ridho M')
  assert.equal(record.title,'Proyek game Grup lain')
  await page.send({action:'save',url:record.url,title:'Short'})
  assert.equal(page.records['fb:12'].group,record.group)
  assert.equal(page.records['fb:12'].author,record.author)
})

test('group page heading supplies group name and cleans Indonesian Follow label', async t => {
  const page = feed(t, fb+'groups/123/', '<h1>Ruang Arsitektur</h1><article><h3><a href="/name">Dian · Ikuti</a></h3>' +
    '<button id="more" aria-label="Actions for this post"></button><a href="/groups/123/posts/100">1h</a>' +
    '<div data-ad-preview="message">Desain rumah</div></article>')
  await page.click(await page.open('#more',menu))
  assert.equal(page.records['fb:100'].author,'Dian')
  assert.equal(page.records['fb:100'].group,'Ruang Arsitektur')
})

test('Saved reads source lines and adjacent links, backfills exact older cards and keeps the boundary', async t => {
  const {window} = new JSDOM('<main>' +
    '<div><a href="/groups/dev/posts/20">Pemula baru sekitar 10 harian</a><span>Saved from Dika’s post in Komunitas AI</span></div>' +
    '<article><a href="/groups/dev/posts/19">Teks postingan</a><p>Disimpan dari postingan Sari di Komunitas AI</p></article>' +
    '<div><a href="/groups/art/posts/18">Proyek game</a><a href="/groups/art/">Seni Digital</a><a href="/groups/art/user/12">M Ridho M</a></div>' +
    '<article><a href="/groups/art/posts/17">Old</a></article></main>',
    {url:fb+'saved/',runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome = {runtime:{onMessage:{addListener(){}}}}
  window.eval(['src/core/scan.js','src/content/video.js','src/content/identity.js','src/content/saved.js'].map(read).join(';\n'))
  const rows = window.facebookSavedItems(window.document.querySelector('main'))
  const app = startup([...rows.values()])
  app.records['fb:18'] = {key:'fb:18',source:'Facebook',url:fb+'groups/art/posts/18',
    at:1000,author:'M Ridho M · Follow',title:'Full caption'}
  await app.launch()
  await app.complete(app.requests[0])
  assert.equal(app.records['fb:20'].author,'Dika')
  assert.equal(app.records['fb:20'].group,'Komunitas AI')
  assert.equal(app.records['fb:19'].author,'Sari')
  assert.equal(app.records['fb:19'].group,'Komunitas AI')
  assert.equal(app.records['fb:18'].author,'M Ridho M')
  assert.equal(app.records['fb:18'].group,'Seni Digital')
  assert.equal(app.records['fb:18'].at,1000)
  assert.equal(app.records['fb:18'].title,'Full caption')
  assert.equal(app.records['fb:17'],undefined)
  assert.equal(app.records[statusKey].added,2)
})

test('popup cleans old names, searches groups and displays a caption-only title once', async t => {
  const app = extension()
  app.records['fb:1'] = {source:'Facebook',at:2,url:fb+'groups/art/posts/1',author:'M Ridho M · Follow',group:'Seni Digital',title:'Proyek game'}
  const text = 'Pemula baru sekitar 10 harian. Aku edit ya.'
  app.records['fb:2'] = {source:'Facebook',at:1,url:fb+'name/posts/2',title:text}
  const {window} = new JSDOM(read('index.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  loadView(window)
  await window.render()
  const doc = window.document
  assert.equal(doc.querySelector('.byline').textContent,'M Ridho M di Seni Digital')
  assert.equal(doc.querySelector('.post-title').textContent,'Pemula baru sekitar 10 harian.')
  assert.equal(doc.querySelector('#list a:last-child').querySelector('.excerpt').textContent,text)
  doc.querySelector('#search').value = 'seni digital'
  doc.querySelector('#search').oninput()
  assert.equal(doc.querySelectorAll('#list a').length,1)
  assert.equal(doc.querySelector('.group mark')?.textContent,'Seni Digital')
})

test('a real post headline remains distinct from its searchable caption and byline', async t => {
  const page = feed(t, fb, article + '<a href="/kukuh/posts/234">2h</a>' +
    '<div data-ad-rendering-role="story_title">Panduan desain</div>' +
    '<div data-ad-preview="message">Mulai dengan sketsa.</div></article>')
  await page.click(await page.open('#more',menu))
  const {window} = new JSDOM(read('index.html'),{runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=page.chrome
  loadView(window)
  await window.render()
  const doc = window.document
  assert.equal(doc.querySelector('.post-title').textContent,'Panduan desain')
  assert.equal(doc.querySelector('.byline').textContent,'Kukuh Aldyanto')
  assert.equal(doc.querySelector('.excerpt').textContent,'Mulai dengan sketsa.')
})

test('opening a card only accepts details for the matched post, preserving the original save', async () => {
  const app = startup()
  await app.send({action:'save',url:fb+'groups/g/posts/55',title:publicText})
  const at = app.records['fb:55'].at
  const tabs = app.chrome.tabs
  tabs.sendMessage = async () => ({author:'Wrong author',title:'Unrelated post'})
  await app.send({action:'openPost',key:'fb:55'},popup)
  await app.loaded(app.created[0])
  assert.equal(app.records['fb:55'].author,'')
  tabs.sendMessage = async () => ({author:'Ayu',group:'Sketsa',title:publicText})
  await app.send({action:'openPost',key:'fb:55'},popup)
  await app.loaded(app.created[1])
  assert.equal(app.records['fb:55'].group,'Sketsa')
  assert.equal(app.records['fb:55'].author,'Ayu')
  assert.equal(app.records['fb:55'].at,at)
  assert.deepEqual(Object.keys(app.records),['fb:55'])
})

test('Facebook fallback saves only to Loot and yields to delayed Save or Unsave', async t => {
  const page = feed(t, fb, nativeCard)
  const open = async extra => {
    await page.open('#more','<div role="menu"><div role="menuitem"><span>Report post</span><span>Details</span></div>'+extra+'</div>')
    await new Promise(resolve => setTimeout(resolve,250))
    return page.document.querySelector('[data-loot-action]')
  }
  const action = await open('')
  assert.equal(action.textContent,'Simpan hanya ke Loot')
  assert.deepEqual(page.records,{})
  await page.click(action)
  assert.equal(page.records['fb:883'].url,'https://www.facebook.com/person/posts/883')
  await page.click(await open(''))
  assert.equal(page.document.querySelector('[data-loot-toast]').textContent,'Sudah ada di Loot')
  const temporary = await open('')
  page.document.querySelector('#portal [role=menu]').insertAdjacentHTML('beforeend','<button>Save Post</button>')
  await nextFrame()
  assert.equal(temporary.isConnected,false)
  for (const label of ['Unsave post','Batal simpan postingan','Simpan video','Save Post']) {
    assert.equal(await open('<button>'+label+'</button>'),null)
  }
})

// Wave 2 integration. These fixtures never use a browser account.
const wrappedPage = 'chrome-extension://loot/wrapped.html'
const qaVideo = {
  key:'yt:LootTest001',source:'YouTube',url:'https://www.youtube.com/watch?v=LootTest001',
  title:'Siaran pagi',video:{},positionSeconds:91,at:1000
}
const qaVtt = 'WEBVTT\n\n00:12.000 --> 00:14.000 align:start\n<b>Anggrek</b> ungu\n\n01:02.000 --> 01:04.000\nAnggrek putih'
const qaWeb = {
  key:'web:https://example.org/cerita',source:'Web',url:'https://example.org/cerita',title:'Cerita perjalanan',at:2000,
  article:{url:'https://example.org/cerita',title:'Cerita perjalanan',savedAt:2001,blocks:[{type:'paragraph',text:'Baca tanpa koneksi.'}]}
}

async function waveView(t,app) {
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.chrome=app.chrome
  window.chrome.runtime.sendMessage=message=>app.send(message,library)
  Object.assign(window,{TextEncoder,TextDecoder})
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  window.HTMLDialogElement.prototype.close=function(){this.open=false; this.onclose?.()}
  loadView(window)
  await window.refresh()
  return {window,el:id=>window.document.getElementById(id)}
}

test('QA-01 OFF-01 extracts the main story and skips embedded recommendations, scripts and controls',t=>{
  const {window}=new JSDOM('<main><h1>Judul</h1><p>Paragraf</p><aside>Promo</aside>'+
    '<article><h2>Rekomendasi</h2><p>Lewati</p></article><h2>Langkah</h2><ol><li>Satu</li><li>Dua</li></ol>'+
    '<pre>  kode</pre><blockquote>Kutipan</blockquote><form>Formulir</form><script>bad()</script></main>')
  t.after(()=>window.close())
  const extract=vm.runInNewContext(read('src/content/article-reader.js')+'\nextractArticle',{URL})
  const story=extract(window.document,qaWeb.url)
  assert.equal(story.title,'Judul')
  assert.deepEqual(structuredClone(story.blocks),[{type:'paragraph',text:'Paragraf'},
    {type:'heading',level:2,text:'Langkah'},{type:'list',ordered:true,items:['Satu','Dua']},
    {type:'code',text:'  kode'},{type:'quote',text:'Kutipan'}])
  assert.equal(extract(window.document,'file:///private'),null)
})

test('QA-01 TXT-02 searches matching timestamps without changing playback, offline filters or Trash',async t=>{
  const app=extension()
  app.records[qaVideo.key]={...qaVideo,transcript:app.ctx.parseCaptions(qaVtt)}
  app.records[qaWeb.key]=structuredClone(qaWeb)
  const {window,el}=await waveView(t,app)
  const cards=el('cards'),query=el('query'),kind=el('kind')
  assert.equal(cards.querySelectorAll('.edit-transcript').length,1)
  assert.equal(cards.querySelectorAll('.read-article').length,1)
  query.value='anggrek'
  window.render()
  kind.value='offline'
  kind.onchange()
  assert.equal(cards.children.length,0)
  assert.equal(el('transcriptStatus').textContent,'')
  kind.value='video'
  kind.onchange()
  el('filters').querySelector('[data-source="Web"]').click()
  assert.equal(cards.children.length,0)
  el('filters').querySelector('[data-source="YouTube"]').click()
  el('period').value='7'
  el('period').onchange()
  assert.equal(cards.children.length,0)
  el('period').value=''
  el('period').onchange()
  await t.waitFor(()=>assert.equal(cards.querySelector('.transcript-match mark')?.textContent,'Anggrek'))
  const result=cards.querySelector('.transcript-match')
  assert.equal(result.querySelector('a').href,qaVideo.url+'&t=12s')
  await result.querySelector('button').onclick()
  assert.equal(result.querySelector('a').href,qaVideo.url+'&t=62s')
  assert.equal(cards.querySelector('.content').href,qaVideo.url+'&t=91s')
  assert.equal(app.records[qaVideo.key].positionSeconds,91)
  el('filters').querySelector('[data-source=""]').click()
  query.value=''
  kind.value='offline'
  kind.onchange()
  assert.equal(cards.children.length,1)
  assert.equal(cards.querySelector('.content').href,qaWeb.url)
  await app.send({action:'trashItems',keys:[qaWeb.key]},library)
  await window.refresh()
  assert.equal(cards.children.length,0)
  el('trashToggle').click()
  kind.value='offline'
  kind.onchange()
  assert.equal(cards.children.length,1)
  assert.equal(cards.querySelector('.read-article'),null)
})

test('QA-01 SUM-03 cancels stale jobs, cites selected items, copies safely and preserves SUM-01',async t=>{
  const app=extension()
  const title='Kopi pagi tersedia di kedai dekat stasiun. '.repeat(5)
  for(const key of ['th:A','th:B','th:C']) app.records[key]={key,at:1000,source:'Threads',url:phonePost(key.slice(3)).url,
    title:key==='th:C'?'Kalimat dari kartu lain.':title}
  const {window,el}=await waveView(t,app)
  let copied
  Object.defineProperty(window.navigator,'clipboard',{value:{writeText:async text=>{copied=text}}})
  el('selectMode').click()
  const boxes=el('cards').querySelectorAll('.choose input')
  boxes[0].click()
  assert.equal(el('bulkSummarize').disabled,false)
  assert.equal(el('bulkSummarize').textContent,'Ambil poin (1)')
  boxes[1].click()
  const job=el('bulkSummarize').onclick()
  el('bulkSummaryCancel').click()
  await job
  assert.equal(el('bulkSummaryResults').textContent,'')
  await el('bulkSummaryRetry').onclick()
  assert.equal(el('bulkSummaryResults').querySelectorAll('li').length,1)
  assert.equal(el('bulkSummaryResults').querySelectorAll('a').length,2)
  await el('bulkSummaryCopy').onclick()
  for(const id of ['A','B']) assert.ok(copied.includes(phonePost(id).url))
  assert.ok(!copied.includes(phonePost('C').url))
  app.records['th:A'].title='Sumber berubah'
  await window.refresh(['th:A'])
  assert.equal(el('bulkSummaryResults').textContent,'')
  assert.match(el('bulkSummaryStatus').textContent,/berubah/)
  el('bulkSummaryClose').click()
  el('cancelSelect').click()
  assert.ok(el('cards').querySelector('.summarize'))
  assert.equal(app.records['th:B'].note,undefined)
})

test('QA-01 WRAP-02 local month boundaries, paired sources, hidden items and limited worker access',async()=>{
  const app=extension()
  const {ctx}=app
  vm.runInContext(read('src/ui/recap/recap.js'),ctx)
  const from=new Date(2026,0,1),until=new Date(2026,1,1)
  const a={key:'th:A',source:'Threads',url:phonePost('A').url,at:+from,author:'Dina',topics:['Film']}
  const b={key:'fb:42',source:'Facebook',url:fb+'posts/42',at:+until-1,author:'Dina',topics:['Film','Teknologi']}
  const pair={item:a,pair:{other:b}}
  const result=ctx.buildRecap([pair,{...a,key:'th:C',at:+until},{...a,key:'th:D',removed:true},
    {...a,key:'th:E',at:+from-1}],from,until)
  assert.equal(result.total,1)
  assert.equal(result.trend.length,31)
  assert.equal(result.trend[0].count,1)
  assert.deepEqual(Array.from(result.topics,row=>row.count),[1,1])
  assert.equal(result.topics.find(row=>row.name==='Teknologi').keys[0],b.key)
  assert.equal(ctx.buildRecap([pair],from,new Date(2027,0,1)).trend.length,12)
  assert.equal(ctx.buildRecap([pair],until,new Date(2026,2,1)).total,0)
  app.records[a.key]=a
  assert.ok((await app.send({action:'trashItems',keys:[a.key]},wrappedPage)).error)
  assert.ok((await app.send({action:'syncNow',source:'Facebook'},wrappedPage)).error)
  await app.send({action:'markOpened',key:a.key,at:a.at},wrappedPage)
  assert.ok(app.records[a.key].lastOpenedAt)
  assert.equal((await app.send({action:'exportCollection'},library)).items[0].lastOpenedAt,undefined)
})

const qaSrt='1\r\n00:00:12,100 --> 00:00:15,200\r\n<b>Bandung</b>\r\nSejuk'

test('UX-04 and UX-05 protect short captions from OCR noise and keep private notes out of shared text',async t=>{
  const app=extension()
  const caption='Tetap belajar pemrograman meski ada AI.'
  const noise='Dec26 1627 cs PvRena scins Hate sap Ao home hnsts Rotman sti x .\nPE 2 Feo vos eLes en EAD B OD Almas PP Funsumentaiot Setara Engineering a a A =p 00 omer Fundamentals of Software Engineering'
  const secret='Ini catatan pribadi yang tidak boleh ikut dibagikan.'
  const a=app.records['th:A']={...phonePost('A'),source:'Threads',key:'th:A',at:3,title:caption,note:secret,ocrText:noise}
  app.records['th:B']={...phonePost('B'),source:'Threads',key:'th:B',at:2,title:'',ocrText:noise}
  app.records['th:C']={...phonePost('C'),source:'Threads',key:'th:C',at:1,title:'',ocrText:'Menu ramen pedas dengan telur dan kuah miso.'}
  const {window,el}=await waveView(t,app)
  const input=window.collectSummaryInput(a,{other:{note:secret}})
  assert.equal(input.text,caption)
  assert.ok(input.skippedOCR)
  let copied
  Object.defineProperty(window.navigator,'clipboard',{value:{writeText:async text=>{copied=text}}})
  el('selectMode').click()
  el('selectAll').click()
  await el('bulkSummarize').onclick()
  assert.ok(el('bulkSummaryRetry').hidden)
  assert.match(el('bulkSummaryResults').textContent,/kurang jelas/)
  await el('bulkSummaryCopy').onclick()
  assert.ok(copied.includes(caption))
  assert.match(copied,/Menu ramen pedas/)
  assert.doesNotMatch(copied,/catatan pribadi|Dec26|Funsumentaiot/)
  assert.ok(!copied.includes(phonePost('B').url))
  el('bulkSummaryEdit').click()
  assert.ok(!el('bulkSummaryDialog').open)
  assert.equal(el('selectedCount').textContent,'3 dipilih')
  el('selectAll').click()
  el('cards').querySelectorAll('.choose input')[1].click()
  await el('bulkSummarize').onclick()
  assert.match(el('bulkSummaryStatus').textContent,/Pilih simpanan lain/)
  assert.ok(el('bulkSummaryCopy').hidden && el('bulkSummaryRetry').hidden)
  assert.ok(!el('bulkSummaryEdit').hidden)
  assert.equal(app.records['th:B'].ocrText,noise)
})

test('UX-04 screenshot labels do not mask OCR and notes require consent each time a card opens',async t=>{
  const app=extension()
  const secret='Informasi pribadi hanya untuk saya.'
  const item=app.records['th:A']={...phonePost('A'),source:'Threads',key:'th:A',at:3,note:secret,
    title:'Perjalanan hari pertama mulai di stasiun dekat penginapan. Setelah sarapan kami lanjut jalan kaki menuju pintu utama museum.'}
  const {window,el}=await waveView(t,app)
  const screenshot={source:'Lokal',key:'local:sample',title:'Tangkapan layar',
    ocrText:'a z m p R z h q x. Harga ramen di sini Rp 25.000 per porsi.'}
  const {points,notices}=await window.summarizeSelection([screenshot])
  assert.equal(points[0].text,'Harga ramen di sini Rp 25.000 per porsi.')
  assert.match(notices.get(screenshot.key),/teks gambar/i)
  const pair={other:{source:'Facebook',note:'Catatan kedua yang bersifat rahasia.'}}
  assert.deepEqual([...window.collectSummaryInput(item,pair,true).sources],['Teks postingan','Catatan','Facebook'])
  await window.openSummary(item,pair)
  assert.equal(el('summaryIncludeNote').checked,false)
  assert.doesNotMatch(el('summaryPoints').textContent,/pribadi|rahasia/)
  el('summaryIncludeNote').checked=true
  await el('summaryIncludeNote').onchange()
  assert.match(el('summaryPoints').textContent,/pribadi/)
  assert.match(el('summaryPoints').textContent,/rahasia/)
  el('closeSummary').click()
  await window.openSummary(item,pair)
  assert.equal(el('summaryIncludeNote').checked,false)
  assert.doesNotMatch(el('summaryPoints').textContent,/pribadi|rahasia/)
})

test('UX-05 long selections group points under a single source and disclose video limits',async t=>{
  const app=extension()
  const title='Panduan menyusun jadwal latihan bagi pemula dimulai dengan memilih waktu yang tidak bertabrakan dengan jam kelas dan perjalanan pulang. '+
    'Istirahat selama beberapa menit setelah setiap sesi penting untuk memulihkan tenaga sebelum kembali melakukan gerakan yang membutuhkan konsentrasi.'
  app.records['th:clip']={...phonePost('clip'),source:'Threads',key:'th:clip',at:1,title,video:{}}
  const {el}=await waveView(t,app)
  el('selectMode').click()
  el('selectAll').click()
  await el('bulkSummarize').onclick()
  const results=el('bulkSummaryResults')
  assert.match(results.textContent,/Isi video tidak dianalisis/)
  assert.equal(results.querySelectorAll('a').length,1)
  assert.equal(results.querySelectorAll('li p').length,2)
  assert.ok(el('bulkSummaryRetry').hidden)
})

test('UX-06 related saves share a topic and citations, unrelated or corrected saves stay separate',async t=>{
  const app=extension()
  const titles=['Belajar Python untuk mengolah data penjualan.','Pakai Python untuk memeriksa data duplikat.',
    'Belajar memasak ramen dengan kuah miso.','Belajar Python untuk laporan rahasia.']
  for(const [i,title] of titles.entries()){
    const id='Post'+i,key='th:'+id
    app.records[key]={...phonePost(id),key,source:'Threads',title,at:10-i,
      note:'Catatan pribadi disembunyikan.',...(i===3?{topics:[]}: {})}
  }
  const {window,el}=await waveView(t,app)
  let copy
  Object.defineProperty(window.navigator,'clipboard',{value:{writeText:async text=>{copy=text}}})
  el('selectMode').click()
  el('selectAll').click()
  await el('bulkSummarize').onclick()
  assert.match(el('bulkSummaryTitle').textContent,/topik/)
  const headings=[...el('bulkSummaryResults').querySelectorAll('h3')].map(h=>h.textContent)
  assert.match(headings[0],/Pemrograman.*2 simpanan/)
  assert.match(headings[1],/lainnya/)
  await el('bulkSummaryCopy').onclick()
  assert.match(copy,/Pemrograman.*2 simpanan/)
  assert.doesNotMatch(copy,/Catatan pribadi/)
  for(let i=0;i<4;i++) assert.ok(copy.includes(phonePost('Post'+i).url))
})

test('UX-07 article and transcript content reach both summaries, with safe fallback on read failure',async t=>{
  const {window}=await waveView(t,extension())
  const url='https://example.org/python'
  const article={key:'web:'+url,source:'Web',url,title:'Panduan',article:{title:'Panduan',savedAt:1,url,
    blocks:[{type:'paragraph',text:'Gunakan Python untuk membaca data dari lembar kerja.'},
      {type:'list',items:['Periksa nama kolom dan urutan tanggal.']}]}}
  const video={source:'YouTube',key:'yt:LootTest001',url:'https://www.youtube.com/watch?v=LootTest001',
    video:{},title:'Kelas',transcript:[{startMs:0,endMs:3000,text:'Python bisa menggabungkan tabel yang memiliki kolom sama.'}]}
  const engine=window.createCardSummarizer()
  for(const [item,pattern] of [[article,/lembar kerja/],[video,/menggabungkan tabel/]]) {
    assert.ok(window.canSummarize(item))
    const result=await engine.summarize(item)
    assert.match(result.points.join(' '),pattern)
  }
  engine.dispose()
  const result=await window.summarizeSelection([article,video])
  assert.match(result.points.map(p=>p.text).join(' '),/lembar kerja.*menggabungkan tabel/)
  assert.match(result.notices.get(video.key),/transkrip/i)
  const broken=await window.summarizeSelection([{...video,transcript:[]},{...article,article:{...article.article,url:'https://wrong.example/'}}])
  assert.equal(broken.points[0].text,'Kelas')
  assert.match(broken.notices.get(article.key),/tidak terbaca/)
  assert.match(broken.notices.get(video.key),/tidak terbaca/)
  const lines=Array.from({length:200},(_,i)=>'Bab '+(i+1)+' membahas teknik analisis data yang berbeda.')
  const large=await window.prepareSummaryInput({...article,article:{...article.article,blocks:lines}})
  assert.match(large.text,/Bab 1 /)
  assert.match(large.text,/Bab 200 /)
  assert.ok(large.text.length<10000)
  assert.match(large.notices[0],/beberapa bagian/)
  const prior=window.readArticle
  const controller=new window.AbortController()
  window.readArticle=async item=>{controller.abort(); return prior(item)}
  assert.equal(await window.prepareSummaryInput(article,null,false,controller.signal),null)
})

test('UX-08 personal recap compares matching calendar periods and respects paired open history',()=>{
  const {ctx}=extension()
  vm.runInContext(read('src/ui/recap/recap.js'),ctx)
  const item=(id,at,topics)=>({source:'Threads',key:'th:'+id,at:+at,topics,url:phonePost(id).url})
  const jan=new Date(2027,0,1)
  const a=item('A',jan,['Film','Musik']),b=item('B',jan,['Film'])
  const pair={item:a,pair:{other:{...item('P',jan,['Film']),lastOpenedAt:+jan+1}}}
  const cards=[pair,b,item('C',new Date(2026,11,3),['Musik']),item('D',new Date(2026,0,5),['Film'])]
  const month=ctx.personalRecap(cards,+jan,+new Date(2027,1,1))
  assert.equal(month.total,2)
  assert.equal(month.previousTotal,1)
  assert.equal(month.changes.find(c=>c.name==='Film').previous,0)
  assert.deepEqual([...month.unopened],['th:B'])
  const year=ctx.personalRecap(cards,+jan,+new Date(2028,0,1))
  assert.equal(year.previousTotal,2)
  assert.equal(year.changes.find(c=>c.name==='Film').previous,1)
  assert.equal(ctx.personalRecap([a],+jan,+new Date(2027,1,1)).changes.length,0)
  const recent=[{item:b,hasLink:true},{item:{...a,source:'Lokal',key:'local:x',url:''},hasLink:false}]
  const priorPair=new Map([[b.key,{other:{...item('Z',new Date(2026,11,1),[]),lastOpenedAt:+jan}}]])
  assert.equal(ctx.personalRecap(recent,+jan,+new Date(2027,1,1),priorPair).unopened.length,0)
})

test('UX-09 keyboard switches views and edits selections without hijacking text or dialogs',async t=>{
  const app=extension()
  await app.send({action:'save',...phonePost('A'),title:'Kopi untuk besok.'},threads)
  const {window,el}=await waveView(t,app)
  const press=(node,key,extra={})=>node.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}))
  press(el('compact'),'ArrowRight')
  assert.equal(window.document.activeElement,el('gallery'))
  press(el('manage').querySelector('summary'),'ArrowDown')
  assert.equal(window.document.activeElement.id,'restore')
  press(el('restore'),'Escape')
  assert.equal(window.document.activeElement,el('manage').querySelector('summary'))
  el('selectMode').click()
  assert.equal(press(el('query'),'a',{ctrlKey:true}),true)
  assert.equal(el('selectedCount').textContent,'0 dipilih')
  press(el('selectAll'),'a',{ctrlKey:true})
  assert.equal(el('selectedCount').textContent,'1 dipilih')
  press(el('selectAll'),'Enter',{ctrlKey:true})
  assert.ok(el('bulkSummaryDialog').open)
  press(el('bulkSummaryClose'),'Escape')
  assert.ok(!el('selection').hidden)
  el('bulkSummaryClose').click()
  press(el('selectAll'),'Escape')
  assert.ok(el('selection').hidden)
})

test('UX-09 a delayed dialog close cannot confirm two different actions',async t=>{
  const {window,el}=await waveView(t,extension())
  const first=window.confirmAction('Pertama','Contoh','Lanjut')
  el('prompt').open=false
  const second=window.confirmAction('Kedua','Contoh','Lanjut')
  assert.equal(el('promptTitle').textContent,'Pertama')
  el('prompt').returnValue='confirm'
  el('prompt').dispatchEvent(new window.Event('close'))
  assert.equal(await first,true)
  assert.equal(await second,false)
})

test('UX-03 hidden choices survive filter changes, stay in summaries and cannot be deleted by mistake',async t=>{
  const app=extension()
  await app.send({action:'save',url:fb+'posts/41',title:'Kopi pagi di Jakarta.'})
  await app.send({action:'save',...phonePost('A'),title:'Musik pengantar tidur.'},threads)
  const {el}=await waveView(t,app)
  el('selectMode').click()
  el('selectAll').click()
  el('filters').querySelector('[data-source=Facebook]').click()
  assert.equal(el('selectedCount').textContent,'2 dipilih')
  assert.equal(el('selectAll').checked,true)
  assert.equal(el('selectAll').indeterminate,false)
  assert.ok(el('bulkRemove').disabled)
  el('selectAll').click()
  assert.equal(el('selectedCount').textContent,'1 dipilih')
  assert.ok(!el('selectAll').indeterminate)
  el('selectAll').click()
  el('query').value='nonexistent'
  el('query').oninput()
  assert.ok(el('selectAll').disabled)
  await el('bulkSummarize').onclick()
  assert.equal(el('bulkSummaryResults').querySelectorAll('a').length,2)
  el('bulkSummaryClose').click()
  el('revealSelection').click()
  assert.ok(el('hiddenSelection').hidden)
  assert.equal(el('cards').querySelectorAll('.choose input:checked').length,2)
  assert.ok(!el('bulkRemove').disabled)
})
const qaBackup=items=>({action:'restoreCollection',backup:{format:'loot',version:1,items}})
const setSub=(item,text,ref=null)=>({action:'setTranscript',key:item.key,at:item.at,text,ref})

test('QA-02 TXT-01 parses timed captions, suppresses rolling duplicates and rejects invalid ranges',()=>{
  const {ctx}=extension()
  assert.deepEqual(structuredClone(ctx.parseCaptions(qaSrt)),[{startMs:12100,endMs:15200,text:'Bandung Sejuk'}])
  const data='\uFEFFWEBVTT\n\nNOTE ignore\n\n00:01.000 --> 00:03.000\nA\nB\n\n00:03.000 --> 00:04.000\nB\nC<script>bad()</script>\n\n00:05.000 --> 00:04.000\nWrong'
  assert.deepEqual(structuredClone(ctx.parseCaptions(data)),[
    {startMs:1000,endMs:3000,text:'A'},{startMs:1000,endMs:4000,text:'B'},{startMs:3000,endMs:4000,text:'C'}])
  assert.equal(ctx.parseCaptions('text'.repeat(524289)).length,0)
})

test('QA-02 TXT-02 validates revisions, shares IndexedDB content and keeps backups portable',async()=>{
  const app=indexedApp(),other=indexedApp()
  const b={...qaVideo,key:'yt:LootTest002',url:'https://www.youtube.com/watch?v=LootTest002'}
  const {key,at}=qaVideo
  assert.equal((await app.send(qaBackup([qaVideo,b,qaWeb]),library)).added,3)
  const attach=setSub(qaVideo,qaVtt)
  assert.ok((await app.send(attach,popup)).error)
  assert.equal((await app.send(attach,library)).count,2)
  const ref=app.records[key].transcript
  assert.match(ref,/^loot-transcript:\d+:2:/)
  for(const bad of [attach,setSub(qaVideo,'rusak',ref),setSub(qaVideo,'a'.repeat(2097153),ref),setSub(qaWeb,qaSrt)]) {
    assert.ok((await app.send(bad,library)).error)
  }
  assert.equal(app.records[key].transcript,ref)
  assert.equal((await app.send(setSub(b,qaVtt),library)).count,2)
  assert.equal(app.records[b.key].transcript,ref)
  const backup=await app.send({action:'exportCollection'},library)
  const saved=backup.items.find(item=>item.key===key)
  assert.equal(saved.transcript[1].startMs,62000)
  assert.ok(!JSON.stringify(backup).includes('loot-transcript:'))
  for(const transcript of [ref,[{startMs:5,endMs:1,text:'bad'}],[{startMs:0,endMs:5,text:'<script>bad</script>'}]]) {
    assert.ok((await other.send(qaBackup([qaWeb,{...saved,transcript}]),library)).error)
    assert.equal(other.records[qaWeb.key],undefined)
  }
  assert.equal((await other.send({action:'restoreCollection',backup},library)).added,3)
  assert.equal(other.records[key].transcript,ref)
  assert.equal((await app.send(setSub(qaVideo,qaSrt,ref),library)).count,1)
  const remove={action:'removeTranscript',key,at,ref}
  assert.ok((await app.send(remove,library)).error)
  await app.send({action:'trashItems',keys:[b.key]},library)
  assert.equal((await app.ctx.readTranscript(ref)).length,2)
  await app.send({action:'purgeItems',keys:[b.key]},library)
  await assert.rejects(app.ctx.readTranscript(ref),/tidak ditemukan/)
  assert.ok(!(await app.send({...remove,ref:app.records[key].transcript},library)).error)
  assert.equal(app.records[key].transcript,undefined)
  assert.equal(app.records[key].positionSeconds,91)
})

test('retired Places UI and actions stay absent with old preferences, cards and v1 backups',async t=>{
  const app=extension()
  app.records['loot:placesEnabled']=true
  const legacy={...qaWeb,note:'Baca nanti',placeEdits:[{id:'city:Bandung',city:'Cimahi'}]}
  app.records[legacy.key]=structuredClone(legacy)
  const {el,window}=await waveView(t,app)
  for(const id of ['showPlaces','placesEnabled','placesDialog','placeEditor','placeSourceDialog']){
    assert.equal(el(id),null)
  }
  assert.equal(window.extractPlaces,undefined)
  assert.equal(app.ctx.extractPlaces,undefined)
  assert.match((await app.send({action:'editPlace',key:legacy.key},library)).error,/tidak dikenal/)
  assert.match(el('cards').textContent,/Baca nanti/)
  const backup=await app.send({action:'exportCollection'},library)
  assert.equal(backup.items.length,1)
  assert.equal(backup.items[0].placeEdits,undefined)
  assert.deepEqual(app.records[legacy.key],legacy)
  const other=extension()
  assert.equal((await other.send({action:'restoreCollection',backup:{...backup,items:[legacy]}},library)).added,1)
  assert.deepEqual(other.records[legacy.key],{...qaWeb,note:'Baca nanti'})
})

test('QA-02 TXT-02 keeps subtitles on a native re-save and restores them from JSON',async()=>{
  for(const [key,url,sender] of [['fb:600',fb+'posts/600',fb],['th:Coffee',phonePost('Coffee').url,threads]]) {
    const app=indexedApp()
    const save={action:'save',url,title:'Bandung',video:{seconds:120}}
    await app.send(save,sender)
    const item=app.records[key]
    assert.equal((await app.send(setSub(item,qaSrt),library)).count,1)
    const ref=app.records[key].transcript
    await app.send({action:'trashItems',keys:[key]},library)
    assert.equal((await app.send({action:'exportCollection'},library)).items.length,0)
    await app.send(save,sender)
    assert.equal(app.records[key].transcript,ref)
    const restored=indexedApp()
    const backup=await app.send({action:'exportCollection'},library)
    assert.equal((await restored.send({action:'restoreCollection',backup},library)).added,1)
    assert.equal(restored.records[key].transcript,ref)
  }
})

test('QA-02 bookmark URL changes keep the original offline article at its own URL',async()=>{
  const app=bookmarkApp()
  const node={id:'1',title:qaWeb.title,url:qaWeb.url,dateAdded:100}
  app.nodes.push(node)
  await app.grant(true)
  await app.importAll()
  app.records[qaWeb.key].article=structuredClone(qaWeb.article)
  node.url='https://example.org/new'
  await app.chrome.bookmarks.onChanged.fire('1')
  assert.deepEqual(app.records[qaWeb.key].article,qaWeb.article)
  assert.equal(app.records[qaWeb.key].bookmarkIds,undefined)
  assert.equal(app.records['web:'+node.url].article,undefined)
})

test('QA-02 SRC-02 deduplicates alternate video URLs and restores v1 saves without affecting local settings',async()=>{
  const app=bookmarkApp()
  app.records['loot:ocrEnabled']=false
  app.records['loot:visionEnabled']=true
  app.nodes.push({id:'1',url:'https://youtu.be/LootTest001?t=1m31s',title:'Siaran pagi'},
    {id:'2',url:qaVideo.url,title:'Siaran pagi'})
  await app.grant(true)
  await app.importAll()
  const old={key:'th:Legacy',at:700,source:'Threads',...phonePost('Legacy')}
  const legacy=qaBackup([old,{...qaVideo,positionSeconds:7}])
  assert.equal((await app.send(legacy,library)).added,1)
  assert.equal((await app.send(legacy,library)).added,0)
  assert.equal(app.records[qaVideo.key].positionSeconds,91)
  assert.equal((await app.send({action:'exportCollection'},library)).items.length,2)
  assert.equal(app.records['loot:ocrEnabled'],false)
  assert.equal(app.records['loot:visionEnabled'],true)
})

test('QA-02 OFF-02 requires an active document and protects existing local copies on failure',async()=>{
  const app=indexedApp()
  const {key,url,article}=qaWeb
  const tab={id:9,url}
  let allowed=false,changeTab=false,result=article
  const message={action:'saveArticle',tabId:9,url}
  const calls=[]
  app.chrome.permissions={contains:async()=>allowed}
  app.chrome.tabs.query=async()=>[tab]
  app.chrome.scripting={executeScript:async options=>{
    calls.push(options.target)
    if (options.files) return [{documentId:'initial'}]
    if (changeTab) tab.pendingUrl='https://example.org/other'
    return [{result}]
  }}
  assert.ok((await app.send(message,popup)).error)
  allowed=true
  assert.ok((await app.send(message,library)).error)
  assert.equal(calls.length,0)
  assert.equal((await app.send(message,popup)).key,key)
  assert.deepEqual(structuredClone(calls),[{tabId:9,frameIds:[0]},{tabId:9,documentIds:['initial']}])
  const {at,article:ref}=app.records[key]
  assert.match(ref,/^loot-article:/)
  changeTab=true
  result={...article,title:'Changed tab'}
  assert.ok((await app.send(message,popup)).error)
  delete tab.pendingUrl
  changeTab=false
  result={...article,blocks:[{type:'paragraph',text:'a'.repeat(1024*1024)}]}
  assert.ok((await app.send(message,popup)).error)
  assert.equal(app.records[key].article,ref)
  const saved=(await app.send({action:'exportCollection'},library)).items[0]
  assert.equal(saved.article.title,article.title)
  const remove={action:'removeArticle',key,at,ref}
  assert.ok((await app.send({...remove,ref:'stale'},library)).error)
  assert.ok(!(await app.send(remove,library)).error)
  assert.equal(app.records[key].article,undefined)
  assert.equal(app.records[key].url,url)
})

test('QA-02 SRC-01 and LINK-02 keep platform identities across link variants, OCR, Trash and stale requests',async()=>{
  const app=bookmarkApp()
  const cases=[
    ['ig:LootTest','https://www.instagram.com/p/LootTest/?img_index=2','https://instagram.com/p/LootTest/'],
    ['x:123456789123456789','https://twitter.com/dev/status/123456789123456789/photo/1','https://x.com/dev/status/123456789123456789'],
    ['tt:123456789123456789','https://www.tiktok.com/@dev/video/123456789123456789?is_copy_url=1','https://m.tiktok.com/@dev/video/123456789123456789']
  ]
  for(const [key,url,alias] of cases) {
    await app.chrome.contextMenus.onClicked.fire({menuItemId:'loot-share',pageUrl:url},{title:'Capture'})
    assert.ok(app.records[key])
    assert.equal(app.ctx.webTarget(alias).key,key)
  }
  const key='th:Links',at=7
  const text='Baca https://example.org/post. '
  const source=app.records[key]={key,at,source:'Threads',url:phonePost('Links').url,title:text+cases[0][2],
    quote:text,ocrText:cases[1][2],extraPhotos:[{ocrText:cases[2][2]}],tags:[]}
  const links=app.ctx.extractCardLinks(source)
  assert.equal(links.length,4)
  assert.deepEqual(Array.from(links[0].sources),['Teks postingan','Kutipan'])
  const save=url=>app.send({action:'saveCardLink',key,at,url},library)
  for(const [id,,alias] of cases) {
    assert.equal((await save(alias)).duplicate,true)
    await app.send({action:'trashItems',keys:[id]},library)
    assert.equal((await save(alias)).inTrash,true)
  }
  assert.equal((await save(links[0].url)).key,'web:https://example.org/post')
  assert.equal((await save(links[0].url)).duplicate,true)
  source.title=source.quote=''
  assert.ok((await save(links[0].url)).error)
  assert.ok((await save('javascript:alert(1)')).error)
})

test('IG-02 imports Saved JSON and desktop links safely without reviving Trash or overwriting notes',async()=>{
  const app=bookmarkApp()
  const now=Date.now()
  const savedSec=Math.floor((now-3600*1000)/1000)
  // Seed an existing card with personal fields, one trashed card, and one removed Web alias.
  app.records['ig:ExistingPost']={key:'ig:ExistingPost',source:'Instagram',
    url:'https://www.instagram.com/p/ExistingPost/',at:now-7200*1000,title:'Judul lama',
    note:'Catatan penting',topics:['kuliner'],favorite:true,bookmarkIds:['bm1'],tags:[]}
  app.records['ig:TrashedPost']={key:'ig:TrashedPost',source:'Instagram',
    url:'https://www.instagram.com/p/TrashedPost/',at:now-86400*1000,removed:now-1000,title:'Di sampah',tags:[]}
  const removedUrl='https://www.instagram.com/p/RemovedWeb/'
  await app.chrome.contextMenus.onClicked.fire({menuItemId:'loot-share',pageUrl:removedUrl},{title:'Hapus aku'})
  await app.send({action:'trashItems',keys:['ig:RemovedWeb']},library)
  await app.send({action:'purgeItems',keys:['ig:RemovedWeb']},library)

  // Mojibake UTF-8 encoded as Latin-1: "Kopi — enak" (em dash bytes E2 80 94).
  const mojibake='Kopi \u00e2\u0080\u0094 enak'
  const exportJson={
    saved_saved_media:[
      {title:mojibake,string_map_data:{
        'Saved on':{href:'https://www.instagram.com/p/FreshPost/?img_index=2',timestamp:savedSec}
      }},
      {title:'kreator_dua',string_map_data:{
        'Saved on':{href:'https://www.instagram.com/reel/FreshReel/',timestamp:savedSec}
      }},
      {title:'kreator_lama',string_map_data:{
        'Saved on':{href:'https://www.instagram.com/p/ExistingPost/',timestamp:savedSec}
      }},
      {title:'kreator_sampah',string_map_data:{
        'Saved on':{href:'https://www.instagram.com/p/TrashedPost/',timestamp:savedSec}
      }},
      {title:'kreator_hapus',string_map_data:{
        'Saved on':{href:removedUrl,timestamp:savedSec}
      }},
      {title:'kolab',string_map_data:{
        'Shared by':{value:'teman'},
        'Saved on':{href:'https://www.instagram.com/p/CollabSkip/',timestamp:savedSec}
      }}
    ]
  }
  const parsed=app.ctx.igSyncParseExport(exportJson,now)
  assert.equal(parsed.skippedCollaborative,1)
  assert.equal(parsed.entries.length,5)

  assert.throws(()=>app.ctx.igSyncParseExport({format:'loot',version:1,items:[]},now),/cadangan Loot/i)
  assert.ok((await app.send({action:'igSyncImport',mode:'export',entries:[]},fb)).error)

  const res=await app.send({action:'igSyncImport',mode:'export',entries:parsed.entries,
    clientInvalid:parsed.invalid,skippedCollaborative:parsed.skippedCollaborative},library)
  assert.equal(res.added,2)
  assert.equal(res.removed,2)
  assert.equal(res.existing,1)
  assert.equal(app.records['ig:FreshPost'].title,'Kopi — enak')
  assert.ok(app.records['ig:FreshReel'].video)
  assert.equal(app.records['ig:ExistingPost'].note,'Catatan penting')
  assert.equal(app.records['ig:ExistingPost'].favorite,true)
  assert.deepEqual(Array.from(app.records['ig:ExistingPost'].topics),['kuliner'])
  assert.equal(app.records['ig:ExistingPost'].bookmarkIds,undefined)
  assert.ok(app.records['ig:TrashedPost'].removed)
  assert.equal(app.records['ig:CollabSkip'],undefined)

  // Desktop HTML link extraction and re-import skip duplicates.
  const dom=new JSDOM('')
  app.ctx.DOMParser=dom.window.DOMParser
  try {
    const htmlUrls=app.ctx.igSyncParseHtmlLinks('<a href="https://www.instagram.com/p/FreshPost/">dup</a>'+
      '<a href="https://www.instagram.com/p/HtmlOnly/">new</a><a href="https://example.org/skip">x</a>')
    assert.equal(htmlUrls.length,2)
    const linkParsed=app.ctx.igSyncParseLinks(htmlUrls.join('\n'))
    const linkRes=await app.send({action:'igSyncImport',mode:'links',entries:linkParsed.entries},library)
    assert.equal(linkRes.added,1)
    assert.equal(linkRes.existing,1)
    assert.ok(app.records['ig:HtmlOnly'])
  } finally {
    delete app.ctx.DOMParser
    dom.window.close()
  }
})

test('TT-02 extends src/platforms/tiktok/tiktok.js link parsing and imports Favorites JSON without reviving Trash',async()=>{
  const app=extension()
  const now=Date.now()
  assert.equal(app.ctx.tikTokPost('https://www.tiktokv.com/share/video/987654321098765432/').id,'987654321098765432')
  assert.equal(app.ctx.tikTokPost('https://www.tiktok.com/share/video/987654321098765432').url,
    'https://www.tiktok.com/share/video/987654321098765432')
  assert.equal(app.ctx.tikTokPost('https://m.tiktok.com/v/987654321098765432.html').id,'987654321098765432')

  app.records['tt:111111111111111111']={key:'tt:111111111111111111',source:'TikTok',
    url:'https://www.tiktok.com/share/video/111111111111111111',at:now-9000,
    title:'https://www.tiktok.com/share/video/111111111111111111',note:'Simpan resep',tags:[]}
  app.records['tt:222222222222222222']={key:'tt:222222222222222222',source:'TikTok',
    url:'https://www.tiktok.com/@x/video/222222222222222222',at:now-9000,removed:now-1000,title:'Sampah',tags:[]}

  const exportData={
    'Likes and Favorites':{
      'Favourite Videos':{
        FavouriteVideoList:[
          {Date:'2026-12-01 10:00:00',Link:'https://www.tiktok.com/@chef/video/111111111111111111'},
          {Date:'2026-12-02 10:00:00',Link:'https://www.tiktok.com/@x/video/222222222222222222'},
          {Date:'2026-12-03 10:00:00',Link:'https://www.tiktokv.com/share/video/333333333333333333/'},
          {Date:'2026-12-04 10:00:00',Link:'https://vt.tiktok.com/ZSshort123/'}
        ]
      }
    }
  }
  const parsed=app.ctx.ttSyncParseExportJson(exportData,now)
  assert.equal(parsed.candidates.length,3)
  assert.equal(parsed.shortLinkCount,1)
  const stats={totalRows:parsed.totalRows,duplicateInFile:parsed.duplicateInFile,invalidCount:parsed.invalidCount,shortLinkCount:parsed.shortLinkCount}

  assert.ok((await app.send({action:'ttSyncImport',mode:'json',candidates:parsed.candidates,stats},fb)).error)
  const res=await app.send({action:'ttSyncImport',mode:'json',candidates:parsed.candidates,stats},library)
  assert.equal(res.added,1)
  assert.equal(res.skippedExisting,1)
  assert.equal(res.skippedDeleted,1)
  assert.equal(res.skippedShort,1)
  assert.equal(app.records['tt:111111111111111111'].author,'@chef')
  assert.equal(app.records['tt:111111111111111111'].note,'Simpan resep')
  assert.ok(app.records['tt:333333333333333333'])
  assert.ok(app.records['tt:222222222222222222'].removed)

  const linkParsed=app.ctx.ttSyncParseLinkText('https://www.tiktok.com/@dev/photo/444444444444444444\nhttps://vm.tiktok.com/Zabc/')
  assert.equal(linkParsed.candidates.length,1)
  assert.equal(linkParsed.shortLinkCount,1)
  const linkStats={totalRows:linkParsed.totalRows,duplicateInFile:linkParsed.duplicateInFile,invalidCount:linkParsed.invalidCount,shortLinkCount:linkParsed.shortLinkCount}
  const linkRes=await app.send({action:'ttSyncImport',mode:'links',candidates:linkParsed.candidates,stats:linkStats},library)
  assert.equal(linkRes.added,1)
  assert.equal(app.records['tt:444444444444444444'].hasImage,true)
})

test('YT-02 imports Takeout CSV, preserves metadata/Trash, rejects Watch Later API and resets on clear',async()=>{
  const app=extension()
  const now=Date.now()
  app.records['yt:KeepMeta001']={key:'yt:KeepMeta001',source:'YouTube',
    url:'https://www.youtube.com/watch?v=KeepMeta001',at:now-50000,title:'Judul lengkap bagus',
    author:'Kanal Keren',positionSeconds:142,note:'Catatan video',video:{},tags:[]}
  app.records['yt:TrashVid002']={key:'yt:TrashVid002',source:'YouTube',
    url:'https://www.youtube.com/watch?v=TrashVid002',at:now-50000,removed:now-1000,title:'Dihapus',video:{},tags:[]}

  const csv='\uFEFFVideo ID,Playlist Video Creation Timestamp,Title\n'+
    'KeepMeta001,2026-12-01T08:00:00+00:00,"Judul, pendek"\n'+
    'TrashVid002,2026-12-02T08:00:00+00:00,Sampah\n'+
    'NewTakeout3,2026-12-03T08:00:00+00:00,"Ramen, Jakarta"\n'+
    'NewTakeout3,2026-12-03T08:00:00+00:00,"Duplikat"\n'

  assert.ok((await app.send({action:'ytSyncStatus'},fb)).error)
  const status=await app.send({action:'ytSyncStatus'},library)
  assert.equal(status.oauthConfigured,false)

  const res=await app.send({action:'ytSyncImportCsv',fileName:'Watch later-videos.csv',text:csv},library)
  assert.equal(res.added,1)
  assert.equal(res.skippedExisting,1)
  assert.equal(res.skippedRemoved,1)
  assert.equal(res.duplicateRows,1)
  assert.equal(app.records['yt:KeepMeta001'].title,'Judul lengkap bagus')
  assert.equal(app.records['yt:KeepMeta001'].positionSeconds,142)
  assert.equal(app.records['yt:KeepMeta001'].note,'Catatan video')
  assert.ok(app.records['yt:TrashVid002'].removed)
  assert.ok(app.records['yt:NewTakeout3'])

  // Watch Later rejected before any API call; clear resets checking session state.
  assert.ok((await app.send({action:'ytSyncSelectPlaylist',playlistId:'WL'},library)).error)
  await app.chrome.storage.session.set({'loot:ytSyncSession':{checking:true,validatedAt:now}})
  await app.send({action:'clear'},library)
  const sess=await app.chrome.storage.session.get()
  assert.equal(sess['loot:ytSyncSession'].checking,false)
})

test('X-02 imports local bookmark formats safely, validates API config/consent and cancels on clear',async()=>{
  const app=extension()
  const now=Date.now()
  const bigId='1899999999999999901'
  app.records['x:'+bigId]={key:'x:'+bigId,source:'X',url:'https://x.com/i/status/'+bigId,
    at:now-50000,title:'Status lama',note:'Catatan X',tags:[]}
  app.records['x:1899999999999999902']={key:'x:1899999999999999902',source:'X',
    url:'https://x.com/i/status/1899999999999999902',at:now-50000,removed:now-1000,title:'Sampah',tags:[]}

  const ytd='window.YTD.bookmarks.part0 = '+JSON.stringify([
    {tweetId:bigId,full_text:'Sudah ada'},
    {tweetId:'1899999999999999902',full_text:'Di sampah'},
    {tweetId:'1899999999999999903',full_text:'Tweet baru',username:'dev_user'},
    {tweetId:'1899999999999999904',protected:true,full_text:'Privat'},
    {tweetId:'1899999999999999905',type:'like',full_text:'Like saja'}
  ])
  assert.ok((await app.send({action:'xSyncImportFile',fileName:'bookmarks.js',text:ytd},fb)).error)
  const res=await app.send({action:'xSyncImportFile',fileName:'bookmarks.js',text:ytd},library)
  assert.equal(res.added,1)
  assert.equal(app.records['x:'+bigId].note,'Catatan X')
  assert.ok(app.records['x:1899999999999999902'].removed)
  assert.ok(app.records['x:1899999999999999903'])
  assert.equal(app.records['x:1899999999999999904'],undefined)
  assert.equal(app.records['x:1899999999999999905'],undefined)

  const jsonl='{"id":"1899999999999999906","text":"JSONL ok"}\n{"id":"1899999999999999906","text":"Dup"}\n'
  assert.equal((await app.send({action:'xSyncImportFile',fileName:'bm.jsonl',text:jsonl},library)).added,1)
  assert.equal((await app.send({action:'xSyncImportFile',fileName:'list.txt',text:'https://twitter.com/u/status/1899999999999999907'},library)).added,1)
  const csv='url,text\nhttps://x.com/u/status/1899999999999999908,"Halo CSV"\n'
  assert.equal((await app.send({action:'xSyncImportFile',fileName:'bm.csv',text:csv},library)).added,1)

  assert.ok((await app.send({action:'xSyncSaveConfig',clientId:'bad id!',pageSize:20,maxPages:1},library)).error)
  assert.ok((await app.send({action:'xSyncStartCheck',consent:false},library)).error)
  await app.chrome.storage.session.set({'loot:xSyncRun':{runId:'r1',stage:'review',candidates:[]}})
  await app.send({action:'clear'},library)
  assert.equal((await app.chrome.storage.session.get())['loot:xSyncRun'].stage,'cancelled')
})

test('Pengaturan offers one guided social import, with lazy status, keyboard navigation and a way back',async t=>{
  const app=extension()
  const calls=[]
  const origSend=app.send
  app.send=(msg,url)=>{
    calls.push(msg?.action)
    return origSend(msg,url)
  }
  const {window}=new JSDOM(read('library.html'),{url:library,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.HTMLDialogElement.prototype.showModal=function(){ this.open=true }
  window.HTMLDialogElement.prototype.close=function(){ this.open=false }
  window.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}})
  window.chrome={
    ...app.chrome,
    runtime:{...app.chrome.runtime,sendMessage:msg=>app.send(msg,library)},
    permissions:{contains:async()=>false,onAdded:{addListener(){}},onRemoved:{addListener(){}}}
  }
  loadView(window)
  await new Promise(resolve=>setTimeout(resolve,0))
  const doc=window.document
  const el=id=>doc.getElementById(id)

  const statusActions=['igSyncStatus','ttSyncStatus','ytSyncStatus','xSyncGetState']
  const requests=()=>calls.filter(action=>statusActions.includes(action))
  el('settings').click()
  assert.equal(el('platformSources').hidden,true)
  assert.equal(el('settingsMain').hidden,false)
  assert.deepEqual(requests(),[])
  el('socialImport').click()
  assert.equal(el('platformSources').hidden,false)
  assert.equal(el('settingsMain').hidden,true)
  assert.deepEqual(requests(),['igSyncStatus'])
  const toggles=[...doc.querySelectorAll('#platformSources [role=tab]')]
  assert.deepEqual(toggles.map(b=>b.id),['igSyncToggle','ttSyncToggle','ytSyncToggle','xSyncToggle'])
  const files=['igSyncImportJson','ttSyncChooseJson','ytSyncCsvButton','xSyncPickFile']
  for (const [i,btn] of toggles.entries()) {
    if (i) doc.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))
    assert.equal(doc.activeElement,btn)
    assert.equal(btn.getAttribute('aria-selected'),'true')
    assert.deepEqual(requests(),statusActions.slice(0,i+1))
    const panel=el(btn.getAttribute('aria-controls'))
    assert.deepEqual([...doc.querySelectorAll('#platformSources [role=tabpanel]:not([hidden])')],[panel])
    assert.equal(panel.querySelectorAll('ol li').length,3)
    assert.ok(panel.contains(el(files[i])))
    assert.ok(panel.querySelector('a[rel~="noreferrer"][target="_blank"]'))
  }
  assert.ok(!calls.some(action=>/Sync(Import|Connect|StartCheck)/.test(action)))
  assert.equal(el('xSyncApiPanel').hidden,true)
  el('xSyncLinksInput').value='https://x.com/example/status/1899999999999999908\nhttps://twitter.com/example/status/1899999999999999908'
  el('xSyncImportLinks').click()
  await new Promise(resolve=>setTimeout(resolve,0))
  assert.ok(app.records['x:1899999999999999908'])
  assert.match(el('xSyncLocalStatus').textContent,/1 baru/)
  assert.equal(el('xSyncLinksInput').value,'')
  assert.equal(calls.filter(action=>action==='xSyncImportFile').length,1)
  el('xSyncLinksInput').value='belum ada tautan'
  el('xSyncImportLinks').click()
  assert.match(el('xSyncLocalStatus').textContent,/Tempel tautan/)
  assert.equal(calls.filter(action=>action==='xSyncImportFile').length,1)
  el('ttSyncToggle').click()

  // TikTok links disclosure uses a button (no <details>), and arbitrary non-menu <details> won't crash library.js.
  assert.equal(el('ttSyncLinksDetails'),null)
  assert.equal(el('ttSyncLinksToggle').getAttribute('aria-expanded'),'false')
  assert.equal(el('ttSyncLinksPanel').hidden,true)
  el('ttSyncLinksToggle').click()
  assert.equal(el('ttSyncLinksToggle').getAttribute('aria-expanded'),'true')
  assert.equal(el('ttSyncLinksPanel').hidden,false)

  const cancel=new window.Event('cancel',{cancelable:true})
  el('settingsDialog').dispatchEvent(cancel)
  assert.ok(cancel.defaultPrevented)
  assert.equal(el('platformSources').hidden,true)
  assert.equal(doc.activeElement,el('socialImport'))
  el('socialImport').click()
  el('backToSettings').click()
  assert.equal(el('settingsMain').hidden,false)
  el('socialImport').click()
  el('closeSettings').click()
  el('settings').click()
  assert.equal(el('platformSources').hidden,true)
  assert.equal(el('settingsMain').hidden,false)

  const extraDetails=doc.createElement('details')
  const extraSummary=doc.createElement('summary')
  extraDetails.append(extraSummary)
  doc.body.append(extraDetails)
  extraDetails.open=true
  extraDetails.dispatchEvent(new window.Event('toggle'))
  assert.equal(extraDetails.open,true)
  await new Promise(resolve=>setTimeout(resolve,0))
})


test('PUB local popup and library start without any account or broad host grant',()=>{
  const manifest=JSON.parse(read('manifest.json'))
  assert.ok(!manifest.key && !manifest.host_permissions?.length && !manifest.content_scripts?.length)
  assert.ok(!manifest.permissions.includes('identity') && !manifest.optional_permissions.includes('identity'))
  for(const page of ['index.html','library.html','wrapped.html']) {
    assert.doesNotMatch(read(page),/application\/loot|access-page|id="logout"|cloud\.html|cloudPanel|library-cloud/)
  }
  assert.doesNotMatch(read('worker.js'),/lootAccess|resumeCollection|stopCollection|lootCloud|cloud-sync|public-endpoint/)
})

test('PUB startup skips all unregistered sources even if a broad web grant exists',async()=>{
  const app=startup()
  await app.chrome.runtime.onInstalled.fire({reason:'install'})
  assert.equal(app.records['loot:facebookSync'].enabled,false)
  assert.equal(app.records['loot:threadsSync'].enabled,false)
  app.records['loot:facebookSync'].enabled=true
  app.records['loot:threadsSync'].enabled=true
  app.chrome.scripting={getRegisteredContentScripts:async()=>[]}
  vm.runInContext('sourceAccess.enabled=originalSiteCheck',app.ctx)
  app.chrome.permissions={contains:async()=>true}
  await app.launch()
  assert.equal(app.requests.length,0)
  assert.equal(app.created.length,0)
})

test('PUB site approval registers only that platform, denial leaves it off and revocation stops capture',async()=>{
  const scripts=new Map()
  let allow=false
  const chrome={
    scripting:{
      getRegisteredContentScripts:async({ids})=>ids.map(id=>scripts.get(id)).filter(Boolean),
      registerContentScripts:async entries=>entries.forEach(entry=>scripts.set(entry.id,entry)),
      unregisterContentScripts:async({ids})=>ids.forEach(id=>scripts.delete(id))
    },
    permissions:{contains:async()=>allow,request:async()=>allow,remove:async()=>true},
    runtime:{sendMessage:async()=>({})}
  }
  const ctx=vm.createContext({chrome})
  vm.runInContext(read('src/core/site-scripts.js'),ctx)
  const access=vm.runInContext(read('src/ui/shared/source-settings.js')+'\nsourceAccess',ctx)
  assert.equal(await access.enable('Threads'),false)
  assert.equal(scripts.size,0)
  allow=true
  assert.ok(await access.enable('Threads'))
  assert.ok(await access.enabled('Threads'))
  assert.ok(!await access.enabled('Facebook'))
  assert.ok(scripts.get('loot-threads').matches.every(url=>url.includes('threads.')))
  await access.disable('Threads')
  assert.equal(scripts.size,0)
})

test('Local upgrade keeps cards, retires the old session and stops legacy alarms',async()=>{
  const db=new (require('fake-indexeddb').IDBFactory)()
  const app=extension(Date,undefined,db)
  await app.send({action:'save',url:fb+'posts/12',title:'Contoh'})
  await new Promise((resolve,reject)=>{
    const open=db.open('loot-cloud',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('sync')
    open.onsuccess=()=>{open.result.close();resolve()}
    open.onerror=()=>reject(open.error)
  })
  const alarms=['loot-cloud-v1','loot-cloud-soon','loot-session-end']
  for (const name of alarms) await app.chrome.alarms.create(name,{when:Date.now()})
  await app.chrome.runtime.onInstalled.fire({reason:'update',previousVersion:'0.33.0'})
  for (const name of alarms) assert.equal(await app.chrome.alarms.get(name),undefined)
  assert.equal(app.records['fb:12'].title,'Contoh')
  assert.ok(!(await db.databases()).some(info=>info.name==='loot-cloud'))
})
const selfHostOrigin='https://sync.example.org'
const selfHostFiles=require('../cloud/build.cjs').overlay(selfHostOrigin)
test('Self-hosted build requires a single explicit secure origin',()=>{
  for(const value of [undefined,'','http://foo.test','https://example.org/path','https://user@example.org','https://foo.test?q=1']) {
    assert.throws(()=>require('../cloud/build.cjs').overlay(value))
  }
  assert.ok(selfHostFiles['endpoint.js'].includes(selfHostOrigin))
})
test('Self-hosted sync is inert until confirmed and accepts commands only from Settings',async()=>{
  const profile=selfHostedProfile()
  assert.ok((await profile.send({action:'lootCloud',op:'login'},fb)).error)
  assert.equal((await profile.command('status')).enabled,false)
  await profile.send({action:'save',url:fb+'posts/12',title:'Contoh'})
  const login=await profile.command('login')
  assert.equal(login.enabled,false,login.error)
  assert.equal(login.token,undefined)
  assert.equal(profile.requests.length,2)
  assert.equal(await profile.chrome.alarms.get('loot-cloud-v1'),undefined)
  assert.ok((await profile.command('sync')).error)
  assert.equal(profile.requests.length,2)
})
function selfHostedProfile(db = new (require('fake-indexeddb').IDBFactory)(),vault=new Map(),scope='b'.repeat(64)) {
  const server=selfHostOrigin
  const requests=[]
  let reply='a'.repeat(64), failure=0
  const app=extension(Date,chrome=>{
    chrome.runtime.id='loot'
    chrome.runtime.sendMessage=async()=>{}
    chrome.identity={
      getRedirectURL:()=> 'https://loot.chromiumapp.org/cloud',
      launchWebAuthFlow:async({url})=>{
        assert.ok(url.startsWith(server+'/auth/start?'))
        assert.match(new URL(url).searchParams.get('challenge'),/^[0-9a-f]{64}$/)
        return 'https://loot.chromiumapp.org/cloud#'+reply
      }
    }
  },db,selfHostFiles)
  app.chrome.permissions={contains:async()=>true}
  Object.assign(app.ctx,{fetch:async(url,options)=>{
    requests.push(url)
    if (!url.startsWith(server+'/')) throw Error('Untrusted host')
    if (failure===-1) throw Error('offline')
    if (url===server+'/cards') {
      if (failure===503) return new Response(null,{status:503})
      assert.equal(options.credentials,'omit')
      assert.ok(!options.headers?.Authorization)
      return new Response('Unauthorized',{status:401})
    }
    if (failure) return new Response(null,{status:failure})
    if (url===server+'/auth/exchange') return Response.json({scope,email:'owner@example.org',token:'c'.repeat(64),expires:Date.now()+60000})
    if (url===server+'/cards?after=') return Response.json([...vault.keys()].sort().map(id=>({id,rev:vault.get(id).rev})))
    if (url.startsWith(server+'/cards/')) {
      const id=url.split('/').pop()
      const row=vault.get(id)
      if (options.method==='PUT') {
        if ((row?.rev || 'new')!==options.headers['X-Loot-Revision']) return new Response(null,{status:409})
        const rev=crypto.randomUUID().replaceAll('-','').repeat(2)
        vault.set(id,{rev,body:options.body})
        return Response.json({rev})
      }
      return new Response(row.body,{headers:{'X-Loot-Revision':row.rev}})
    }
    if (url===server+'/auth/logout') return new Response('ok')
    throw Error('Unexpected request')
  },AbortSignal,Response,Blob,CompressionStream,DecompressionStream})
  return {...app,db,requests,server,fail:value=>{failure=value},choose:value=>{reply=value},
    command:(op,fields={})=>app.send({action:'lootCloud',op,...fields},library)}
}


test('Self-hosted cloud merges two devices, preserves conflicts, propagates trash and pauses locally',async()=>{
  const vault=new Map()
  const first=selfHostedProfile(undefined,vault)
  const second=selfHostedProfile(undefined,vault)
  await first.send({action:'save',url:fb+'posts/12',title:'Awal'})
  await first.command('login')
  const status=await first.command('enable')
  assert.equal(status.last?.pushed,1,status.error || status.last?.detail)
  assert.equal((await first.chrome.alarms.get('loot-cloud-v1')).periodInMinutes,5)
  await second.command('login')
  assert.equal((await second.command('enable')).last.pulled,1)
  assert.equal(second.records['fb:12'].title,'Awal')
  await second.command('pause')
  assert.equal(await second.chrome.alarms.get('loot-cloud-v1'),undefined)
  first.records['fb:12'].note='Satu'
  second.records['fb:12'].note='Dua'
  await first.command('sync')
  const next=await second.command('enable')
  assert.equal(next.conflicts.length,1)
  await second.command('resolve',{...next.conflicts[0],direction:'pull'})
  assert.equal(second.records['fb:12'].note,'Satu')
  first.records['fb:12']={removed:true,removedAt:Date.now(),trash:first.records['fb:12']}
  await first.command('sync')
  assert.equal((await second.command('sync')).last.pulled,1)
  assert.equal(second.records['fb:12'].trash.note,'Satu')
  first.fail(-1)
  assert.equal((await first.command('logout')).revoked,false)
  assert.equal((await first.command('status')).email,undefined)
  assert.ok(first.records['fb:12'].trash)
  const other=selfHostedProfile(first.db,vault,'d'.repeat(64))
  assert.match((await other.command('login')).error,/akun lain/)
  assert.equal(other.requests.length,3)
  assert.equal((await other.command('status')).email,undefined)
})

test('Self-hosted session expiry or permission refusal leaves local saves available',async()=>{
  const app=selfHostedProfile()
  app.chrome.permissions.contains=async()=>false
  assert.match((await app.command('login')).error,/Akses/)
  assert.equal(app.requests.length,0)
  app.chrome.permissions.contains=async()=>true
  await app.command('login')
  app.fail(401)
  assert.match((await app.command('enable')).error,/Sesi/)
  assert.equal((await app.command('status')).email,undefined)
  await app.send({action:'save',url:fb+'posts/34',title:'Lokal'})
  assert.equal(app.records['fb:34'].title,'Lokal')
})

test('Self-hosted settings handles denied permission and unavailable service before account selection',async t=>{
  const page=new JSDOM(selfHostFiles['library.html'],{url:library,runScripts:'outside-only'})
  t.after(()=>page.window.close())
  const app=selfHostedProfile()
  const el=id=>page.window.document.getElementById('cloud'+id)
  let allow=false
  page.window.chrome={permissions:{request:async()=>allow},runtime:{sendMessage:m=>app.send(m,library)}}
  page.window.eval(selfHostFiles['endpoint.js']+'\n'+selfHostFiles['library-cloud.js']+'\nwindow.refresh=refreshPublicCloud')
  await page.window.refresh()
  assert.equal(el('Login').disabled,false)
  await el('Login').onclick()
  assert.equal(app.requests.length,0)
  assert.match(el('Status').textContent,/belum diberikan/)
  allow=true
  app.fail(503)
  await el('Login').onclick()
  assert.match(el('Status').textContent,/belum siap/)
  app.fail(0)
  await el('Login').onclick()
  assert.equal(el('Email').textContent,'owner@example.org')
  assert.ok(el('Sync').hidden)
  await el('Enable').onclick()
  assert.ok(!el('Sync').hidden)
  await el('Logout').onclick()
  assert.equal(el('Email').textContent,'')
  assert.ok(!el('Login').hidden)
})
