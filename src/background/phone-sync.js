// Incremental reads of rendered Saved lists. Runs are serialized with native
// saves, but a slow page never holds the collection's write queue.
const phoneSync = (() => {
  const alarm = source=>'lootPeriodic'+source
  const timeout = source=>'lootPhoneTimeout'+source
  const prefs = async source=>(await local.get(phoneKey(source)))[phoneKey(source)] || {}
  const current = async source=>(await session.get(phoneKey(source)))[phoneKey(source)]
  const targetDefaults = {
    YouTube:'https://www.youtube.com/playlist?list=WL',
    X:'https://x.com/i/bookmarks'
  }
  const profileHomes = {
    Instagram:'https://www.instagram.com/',
    TikTok:'https://www.tiktok.com/'
  }
  function listUrl(source,href) {
    if (!phoneLists.has(source) || nativePlatform(href)!==source) return
    const {pathname,searchParams} = new URL(href)
    const path = pathname.replace(/\/$/,'')
    if (source==='YouTube' && path==='/playlist' && searchParams.getAll('list').length===1 &&
        searchParams.get('list')==='WL') return targetDefaults.YouTube
    if (source==='X' && path==='/i/bookmarks') return targetDefaults.X
    if (source==='Instagram' && /^\/[\w.]{1,30}\/saved\/all-posts$/.test(path)) return 'https://www.instagram.com'+path+'/'
    if (source==='TikTok' && /^\/@[\w.]{1,40}$/.test(path)) return 'https://www.tiktok.com'+path.toLowerCase()
  }
  const usable = tab=>Number.isInteger(tab?.id) && !tab.incognito && !tab.discarded && !tab.pendingUrl
  const hint = source=>'Buka '+phoneLists.get(source)+' di '+source+' di browser ini, lalu cek lagi.'
  const timeoutMs = 45000

  function profileTarget(source,path) {
    if (typeof path!=='string' || !/^\/@?[\w.]{1,40}\/?$/.test(path)) return
    const name = path.replace(/^\/|\/$/g,'')
    if (source==='Instagram' && instagramHandle(name)) return profileHomes.Instagram+name+'/saved/all-posts/'
    if (source==='TikTok' && name.startsWith('@')) return profileHomes.TikTok+name.toLowerCase()
  }

  function matchesRun(source,run,href) {
    if (!run.discovering) return listUrl(source,href)===run.target
    if (nativePlatform(href)!==source) return false
    const {origin,pathname} = new URL(href)
    return origin+'/'===profileHomes[source] && (pathname==='/' ||
      source==='TikTok' && /^\/(?:explore|foryou)\/?$/.test(pathname))
  }

  async function discover(source,tabs) {
    for (const tab of tabs) {
      if (nativePlatform(tab.url)!==source) continue
      if (source==='Instagram') {
        const name = new URL(tab.url).pathname.match(/^\/([\w.]+)\/saved\/?$/)?.[1]
        if (instagramHandle(name)) return {target:'https://www.instagram.com/'+name+'/saved/all-posts/'}
      }
      // A video viewer can hide the navigation present in another tab.
      const frames = await chrome.scripting.executeScript({
        target:{tabId:tab.id,frameIds:[0]},func:readPhoneList,args:[source,tab.url,false,'discover']
      }).catch(()=>null)
      const profile = frames?.[0]?.result
      const target = profileTarget(source,profile?.path)
      if (target) return {target,tabId:tab.id,favoritesOpen:profile.favoritesOpen,firstUrl:profile.firstUrl}
    }
  }

  async function importList(source,target,result,prior) {
    const playlist = source==='YouTube'
    const rows = new Map()
    for (const row of result.items.slice(0,playlist ? 500 : savedLimit)) {
      const link = parsePost(row?.url,source)
      if (link && !rows.has(link.key)) rows.set(link.key,{link,row})
    }
    const ids = [...rows.keys()]
    if (!ids.length && !(result.empty && !result.items.length)) return {error:hint(source)}
    const now = Date.now()
    const previous = prior.target===target ? prior.recent : undefined
    const seen = new Set(previous)
    // On the first check, a recent desktop save can anchor newest-first
    // lists. A publication date is never evidence of when an item was saved.
    let edge = ids.findIndex(id=>seen.has(id))
    if (ids.length && !previous && !playlist && !prior.target) {
      const records = await local.get(ids)
      edge = ids.findIndex(id=>records[id]?.source===source && !records[id].bookmarkIds &&
        records[id].at>=now-syncWindowMs)
    }
    const emptyBefore = previous?.length===0
    const baseline = ids.length>0 && edge<0 && !emptyBefore
    let candidates = []
    if (!baseline) {
      if (emptyBefore) candidates = ids
      else if (playlist && !prior.partial && !result.partial) {
        // Watch Later can append to the bottom or use custom ordering.
        candidates = ids.filter(id=>!seen.has(id))
        if (edge===0) candidates.reverse()
      } else candidates = ids.slice(0,Math.max(0,edge))
    }
    // Most alarms find no changes. Avoid loading the library on those runs,
    // and fetch legacy Web aliases only for actual additions.
    let records = {}
    const targets = new Set(candidates)
    if (candidates.length) {
      if (chrome.storage.local.getKeys) {
        const keys = await chrome.storage.local.getKeys()
        const aliases = keys.filter(key=>key.startsWith('removedWeb:') ||
          key.startsWith('web:') && targets.has(parsePost(key.slice(4),source)?.key))
        records = await local.get([...candidates,...aliases])
      } else records = await local.get(null)
    }
    const {updates,obsolete} = planLinkUpgrades(records,targets)
    const hasMarkers = Object.keys(records).some(key=>key.startsWith('removedWeb:'))
    const previews = []
    let added = 0
    for (const id of candidates) {
      const {link,row} = rows.get(id)
      if (records[id] || (hasMarkers && await previousWebRemoval(records,row.url,link))) continue
      const item = capturedItem(link,typeof row.title==='string' ? row.title : '',now-added)
      if (source==='Instagram') applyInstagramCredit(item)
      if (!item.author && playlist && typeof row.author==='string') item.author=excerptText(row.author)
      const poster = source==='X' && xPostPreview(row.previewUrl)
      addNativePreview(item,{video:row.video===true || poster?.video===true,
        hasImage:Boolean(poster || source==='Instagram' || source==='TikTok')})
      updates[id] = item
      previews.push([item,row.previewUrl])
      added++
    }
    const status = {target,added,baseline,count:ids.length,partial:Boolean(result.partial),
      recent:playlist ? ids : ids.slice(0,10)}
    // Commit the checkpoint with its cards. A quota failure must be retryable.
    updates[phoneKey(source)] = {...prior,...status,checkedAt:now,error:''}
    delete updates[phoneKey(source)].needsProfile
    await commitCaptures(updates,obsolete)
    for (const [item,preview] of previews) queueNativePreview(item,preview)
  }

  // Only a manual TikTok check owns a foreground tab. Its initial activation
  // is intentional, while leaving the tab or pinning it ends our ownership.
  function ownsTab(run,tab) {
    return run.temporary && !run.keepOpen && usable(tab) && !tab.pinned &&
      tab.windowId===run.windowId && Boolean(tab.active)===Boolean(run.foreground)
  }

  async function cancel(source,returnFocus=false) {
    const run = await current(source)
    if (!run) return
    await session.remove(phoneKey(source))
    await chrome.alarms.clear(timeout(source))
    if (!run.temporary || run.keepOpen) return
    const tab = await chrome.tabs.get(run.tabId).catch(()=>null)
    if (!ownsTab(run,tab) || !matchesRun(source,run,tab.url)) return
    if (run.foreground) {
      // A failed or interrupted read leaves the page available for inspection.
      if (!returnFocus) return
      const origin = await chrome.tabs.get(run.originId).catch(()=>null)
      if (!usable(origin) || origin.windowId!==run.windowId) return
      const restored = await chrome.tabs.update(origin.id,{active:true}).catch(()=>null)
      if (!restored?.active) return
      const last = await chrome.tabs.get(run.tabId).catch(()=>null)
      if (!usable(last) || last.active || last.pinned || last.windowId!==run.windowId ||
          !matchesRun(source,run,last.url)) return
    }
    await chrome.tabs.remove(run.tabId).catch(()=>{})
  }

  async function report(source,error) {
    const state = {...await prefs(source),checkedAt:Date.now(),error}
    delete state.needsProfile
    await local.set({[phoneKey(source)]:state})
  }

  async function followProfile(source,run,tab) {
    // A linkless profile button can navigate via history.pushState or
    // replace the document. Invalidate the old discovery callback either way.
    if (source!=='TikTok' || !run.discovering || !run.reading || !ownsTab(run,tab)) return false
    const target = listUrl(source,tab.url)
    if (!target) return false
    const next = {...run,id:crypto.randomUUID(),target,discovering:false,reading:false}
    await session.set({[phoneKey(source)]:next})
    await read(source,next,tab)
    return true
  }

  async function openList(source,id,profile) {
    // Navigation is confined to the single temporary tab created by Cek.
    // Re-check ownership after waiting for the site's profile link.
    const run = await current(source)
    if (!run?.discovering || !run.temporary || run.id!==id) return
    const target = profileTarget(source,profile?.path)
    const tab = await chrome.tabs.get(run.tabId).catch(()=>null)
    if (!profile?.takenOver && await followProfile(source,run,tab)) return
    if (profile?.takenOver || !ownsTab(run,tab) || !matchesRun(source,run,tab.url)) {
      await session.set({[phoneKey(source)]:{...run,keepOpen:true}})
      await report(source,'Tab berubah. Cek lagi.')
      return cancel(source)
    }
    if (!target) {
      await report(source,source==='TikTok' ? 'Buka profil TikTok, lalu Cek lagi.' :
        'Profil belum terbaca. Pastikan sudah login di '+source+'.')
      return cancel(source)
    }
    try {
      await chrome.tabs.update(run.tabId,{url:target})
      await session.set({[phoneKey(source)]:{...run,target,discovering:false,reading:false}})
    } catch {
      await report(source,'Gagal membuka '+phoneLists.get(source)+'.')
      await cancel(source)
    }
  }

  async function finish(source,run,result) {
    if ((await current(source))?.id!==run.id) return
    let returnFocus = false
    try {
      const tab = await chrome.tabs.get(run.tabId).catch(()=>null)
      if (!usable(tab) || tab.windowId!==run.windowId || listUrl(source,tab.url)!==run.target ||
          result?.changed || result?.href!==tab.url) {
        return await report(source,'Tab berubah atau ditutup. '+hint(source))
      }
      if (!Array.isArray(result.items)) {
        if (source==='TikTok') {
          const errors = {
            profile:'Buka profil TikTok, lalu Cek lagi.',
            tab:'Tab Favorit belum ditemukan.',
            switch:'Favorit belum aktif. Coba cek lagi.',
            videos:'Bagian Video di Favorit belum aktif.',
            position:'Gulir ke awal Favorit, lalu Cek lagi.',
            links:'ID video Favorit belum terbaca.',
            stale:'Daftar Video belum berganti ke Favorit.',
            list:'Belum ada video yang terbaca di Favorit.'
          }
          return await report(source,errors[result.reason] || 'Favorit belum terbaca. Pastikan sudah login ke akun yang sama di TikTok web.')
        }
        return await report(source,'Daftar belum terbaca. Pastikan sudah login dan buka bagian atas '+phoneLists.get(source)+'.')
      }
      const problem = await importList(source,run.target,result,await prefs(source))
      if (problem) await report(source,problem.error)
      else returnFocus = source==='TikTok' && result.returnFocus===true
    } catch {
      await report(source,'Simpanan gagal ditulis. Periksa ruang penyimpanan dan cek lagi.')
    } finally { await cancel(source,returnFocus) }
  }

  async function read(source,run,tab) {
    if (run.reading || tab?.status==='loading' || tab?.pendingUrl) return
    if (!usable(tab) || !matchesRun(source,run,tab.url) || tab.windowId!==run.windowId) {
      await report(source,'Periksa akun dan halaman '+phoneLists.get(source)+'.')
      return cancel(source)
    }
    if (run.foreground && !ownsTab(run,tab)) {
      await report(source,'Tab berubah. Cek lagi.')
      return cancel(source)
    }
    run = {...run,reading:true,keepOpen:run.keepOpen || !run.foreground && (tab.active || tab.pinned)}
    await session.set({[phoneKey(source)]:run})
    if (run.discovering) {
      if (run.keepOpen) return openList(source,run.id)
      chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},func:readPhoneList,
        args:[source,tab.url,true,'discover']})
        .then(frames=>frames?.[0]?.result,()=>null)
        .then(profile=>serialize(()=>openList(source,run.id,profile))).catch(()=>{})
      return
    }
    const temporary = run.temporary && !run.keepOpen
    const mode = run.foreground ? 'manualProfile' :
      run.activeProfile && tab.active && !tab.pinned ? 'activeProfile' : 'list'
    chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},func:readPhoneList,
      args:[source,tab.url,temporary,mode]})
      .then(frames=>frames?.[0]?.result,()=>({href:tab.url}))
      .then(result=>serialize(()=>finish(source,run,result))).catch(()=>{})
  }

  async function check(source,manual=false,tabId) {
    const settings = await prefs(source)
    if (!manual && (!settings.enabled || !await sourceAccess.enabled(source))) return {}
    const old = await current(source)
    if (old && Date.now()-old.started < timeoutMs) return {}
    if (old) await cancel(source)
    const tabs = (await chrome.tabs.query({windowType:'normal'})).filter(usable)
      .sort((a,b)=>Number(b.active)-Number(a.active))
    const saved = tabs.find(t=>listUrl(source,t.url) && (manual && t.active ||
      !settings.target || listUrl(source,t.url)===settings.target))
    let tab = saved
    let target = listUrl(source,saved?.url)
    let discovering = false, activeProfile = false
    if (manual) {
      if (source==='TikTok') {
        // A live account takes precedence over a previous login. Only a
        // manual check from the user's own profile can switch it in place.
        const originTab = tabs.find(t=>t.id===tabId && t.active && nativePlatform(t.url)===source)
        const live = await discover(source,originTab ? [originTab,...tabs.filter(t=>t!==originTab)] : tabs)
        target = live?.target || (!settings.error && listUrl(source,settings.target))
        // Read visible new saves in place. Only a known, unchanged head
        // needs a fresh tab to check for additions made on the phone.
        const stale = live?.favoritesOpen && settings.target===target && settings.recent?.length &&
          live.firstUrl && parsePost(live.firstUrl,source)?.key===settings.recent[0]
        if (originTab && live?.tabId===originTab.id && !stale && listUrl(source,originTab.url)===target) {
          tab = originTab
          activeProfile = true
        }
      } else {
        target = targetDefaults[source] || (saved?.active && target) ||
          listUrl(source,settings.target) || target || (await discover(source,tabs))?.target
      }
      discovering = !target
      if (discovering) target = source==='TikTok' ? profileHomes.TikTok+'explore' : profileHomes[source]
    }
    const temporary = manual && !activeProfile
    const foreground = temporary && source==='TikTok'
    let originId
    if (temporary) {
      const windows = await chrome.windows.getAll({windowTypes:['normal']})
      const win = windows.find(w=>w.focused && !w.incognito) || windows.find(w=>!w.incognito)
      if (!win) throw Error('Buka jendela browser biasa.')
      if (foreground) {
        // The original tab can be chrome://extensions and have no readable URL.
        // Recheck its identity after discovery before moving focus.
        originId = tabId ?? tabs.find(t=>t.active && t.windowId===win.id)?.id
        const origin = Number.isInteger(originId) && await chrome.tabs.get(originId).catch(()=>null)
        if (!usable(origin) || !origin.active || origin.windowId!==win.id) {
          throw Error('Tab asal berubah. Cek lagi.')
        }
      }
      tab = await chrome.tabs.create({windowId:win.id,active:foreground,url:target})
    }
    if (!tab || !target) {
      await report(source,hint(source))
      return {}
    }
    const run = {id:crypto.randomUUID(),started:Date.now(),target,tabId:tab.id,windowId:tab.windowId,
      temporary,keepOpen:!temporary,discovering,activeProfile,foreground}
    if (foreground) run.originId = originId
    try {
      await session.set({[phoneKey(source)]:run})
      await chrome.alarms.create(timeout(source),{when:run.started+timeoutMs})
      if (!temporary || tab.status==='complete') await read(source,run,tab)
    } catch {
      await cancel(source)
      await report(source,'Tidak bisa membaca tab. Periksa izin situs Loot.')
    }
    return {}
  }

  async function schedule(source) {
    const settings = await prefs(source)
    const minutes = settings.enabled && syncMinutes(settings)
    const existing = await chrome.alarms.get(alarm(source))
    if (!minutes) {
      if (existing) await chrome.alarms.clear(alarm(source))
    } else if (existing?.periodInMinutes!==minutes) {
      await chrome.alarms.create(alarm(source),{delayInMinutes:minutes,periodInMinutes:minutes})
    }
  }
  async function configure({source,enabled,intervalMinutes}) {
    if (typeof enabled!=='boolean' || (intervalMinutes!==undefined && !syncIntervals.includes(intervalMinutes))) {
      throw Error('Jadwal sync tidak valid.')
    }
    const prior = await prefs(source)
    await local.set({[phoneKey(source)]:{...prior,enabled,intervalMinutes:intervalMinutes ?? syncMinutes(prior)}})
    await schedule(source)
    if (enabled && !prior.enabled) return check(source)
    if (!enabled) await cancel(source)
    return {}
  }

  const sources = [...phoneLists.keys()]
  async function restore(startup) {
    for (const source of sources) {
      await schedule(source)
      if (startup) await check(source)
    }
  }
  serialize(()=>restore(false)).catch(()=>{})
  chrome.runtime.onStartup.addListener(()=>serialize(()=>restore(true)))
  chrome.alarms.onAlarm.addListener(event=>{
    const source = sources.find(name=>event.name===alarm(name) || event.name===timeout(name))
    if (!source) return
    return serialize(async()=>{
      if (event.name===timeout(source)) {
        const run = await current(source)
        if (run && event.scheduledTime>=run.started+timeoutMs) {
          await report(source,'Daftar terlalu lama dimuat. '+hint(source))
          await cancel(source)
        }
        return
      }
      const settings = await prefs(source)
      if (settings.enabled && event.periodInMinutes===syncMinutes(settings) && event.periodInMinutes>0 &&
          !(Date.now()-settings.checkedAt<60000)) await check(source)
    })
  })

  function forTab(id,callback,loadedTab) {
    return serialize(async()=>{
      const runs = await session.get(sources.map(phoneKey))
      for (const source of sources) {
        const run = runs[phoneKey(source)]
        if (run?.tabId===id) return callback(source,run)
      }
      // Startup often fires before Chrome has restored a Saved tab.
      // Retry a missed check once the matching document is ready.
      if (!usable(loadedTab)) return
      const source = nativePlatform(loadedTab.url)
      const target = listUrl(source,loadedTab.url)
      if (!target || runs[phoneKey(source)]) return
      const settings = await prefs(source)
      if (settings.enabled && settings.error && Date.now()-settings.checkedAt<120000 &&
          (!settings.target || settings.target===target)) await check(source)
    })
  }
  chrome.tabs.onUpdated.addListener((id,change,tab)=>{
    if (change.url) return forTab(id,async(source,run)=>{
      if (!matchesRun(source,run,change.url)) {
        if (await followProfile(source,run,tab || await chrome.tabs.get(id).catch(()=>null))) return
        await session.set({[phoneKey(source)]:{...run,keepOpen:true}})
        if (change.status==='complete') {
          await report(source,'Tab berubah. '+hint(source))
          await cancel(source)
        }
      } else if (change.status==='complete') await read(source,run,tab || await chrome.tabs.get(id))
    },change.status==='complete' ? tab : null)
    if (change.status!=='complete') return
    return forTab(id,async(source,run)=>read(source,run,tab || await chrome.tabs.get(id)),tab)
  })
  chrome.tabs.onActivated.addListener(({tabId,windowId})=>serialize(async()=>{
    const runs = await session.get(sources.map(phoneKey))
    for (const source of sources) {
      const run = runs[phoneKey(source)]
      if (!run?.temporary || run.keepOpen) continue
      const takenOver = run.foreground ? run.windowId===windowId && run.tabId!==tabId : run.tabId===tabId
      if (takenOver) await session.set({[phoneKey(source)]:{...run,keepOpen:true}})
    }
  }))
  chrome.tabs.onRemoved.addListener(id=>forTab(id,async source=>{
    await cancel(source)
    await report(source,'Tab ditutup sebelum pengecekan selesai.')
  }))
  return {restore,check,configure,cancelAll:async()=>{for (const source of sources) await cancel(source)}}
})()
