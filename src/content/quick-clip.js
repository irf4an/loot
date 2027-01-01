// Isolated top-frame controls. Selection text and image URLs stay in the
// page until a trusted click. Never attach controls to an editor or form.
;(()=>{
  if (chrome.extension?.inIncognitoContext || document.designMode==='on' || !document.documentElement) return
  const excluded = 'input,textarea,select,[contenteditable],[role=textbox],[role=searchbox],[aria-hidden=true],[inert]'
  let host,button,anchor,timer,hideTimer,selectionTimer,hoverTimer
  function hide() {
    clearTimeout(timer)
    clearTimeout(hideTimer)
    clearTimeout(hoverTimer)
    clearTimeout(selectionTimer)
    host?.remove()
    host=button=anchor=hoverTimer=selectionTimer=undefined
  }
  function near(rect,photo) {
    const x = photo ? Math.min(innerWidth,rect.right)-button.offsetWidth-10 : rect.left+(rect.width-button.offsetWidth)/2
    const y = photo ? Math.max(0,rect.top)+10 : rect.top>52 ? rect.top-44 : rect.bottom+8
    host.style.setProperty('left',Math.max(6,Math.min(innerWidth-button.offsetWidth-6,x))+'px','important')
    host.style.setProperty('top',Math.max(6,Math.min(innerHeight-button.offsetHeight-6,y))+'px','important')
  }
  function show(rect,photo,prepare) {
    hide()
    host=document.createElement('div')
    host.style.cssText='all:initial!important;position:fixed!important;z-index:2147483647!important;display:block!important;width:max-content!important'
    const root=host.attachShadow({mode:'closed'})
    button=document.createElement('button')
    button.type='button'
    button.style.cssText='display:flex;align-items:center;gap:6px;padding:8px 12px;border:1px solid #ffffff47;background:#164936;color:white;border-radius:10px;font:600 13px/18px system-ui;box-shadow:0 2px 12px #0003;cursor:pointer;white-space:nowrap'
    button.textContent=photo ? '+ Loot' : 'Simpan ke Loot'
    button.title=photo ? 'Simpan gambar ke Loot' : 'Simpan kutipan ke Loot'
    button.setAttribute('aria-label',button.title)
    const control=button
    const url=location.href
    anchor=photo
    button.onpointerenter=()=>{clearTimeout(hideTimer);control.style.background='#21694d'}
    button.onpointerleave=()=>{
      control.style.background='#164936'
      if (photo && !control.disabled && !photo.matches(':hover')) hideTimer=setTimeout(hide,180)
    }
    button.onmousedown=e=>e.preventDefault()
    button.onclick=async e=>{
      e.preventDefault()
      e.stopPropagation()
      if (!e.isTrusted || control!==button || control.disabled) return
      const data=location.href===url && prepare()
      if (!data) return hide()
      clearTimeout(hideTimer)
      control.disabled=true
      control.textContent='Menyimpan…'
      let result
      try { result=await chrome.runtime.sendMessage({action:'quickClip',url,...data}) } catch {}
      if (control!==button) return
      host.style.removeProperty('visibility')
      control.textContent=result?.message || (photo ? 'Gagal · Coba klik kanan' : 'Gagal menyimpan')
      control.title=result?.error || control.textContent
      near(rect,photo)
      timer=setTimeout(hide,2100)
    }
    root.append(button)
    document.documentElement.append(host)
    near(rect,photo)
  }
  function selectedRange() {
    const s=getSelection()
    if (!s || s.isCollapsed || s.rangeCount!==1 || document.activeElement?.closest(excluded)) return
    const range=s.getRangeAt(0)
    for (const node of [range.startContainer,range.endContainer]) {
      if ((node.parentElement?.closest(excluded)) || node.closest?.(excluded)) return
    }
    const value=s.toString().trim()
    if (!value || value.length>16000) return
    const root=range.commonAncestorContainer
    if (root.querySelectorAll && [...root.querySelectorAll(excluded)].some(el=>range.intersectsNode(el))) return
    return {range,value}
  }
  function selection() {
    if (button?.disabled) return
    hide()
    selectionTimer=setTimeout(()=>{
      const chosen=selectedRange()
      if (!chosen) return
      const rect=chosen.range.getBoundingClientRect()
      if (!rect.width || rect.bottom<0 || rect.top>innerHeight) return
      show(rect,null,()=>selectedRange()?.value===chosen.value && {kind:'quote',text:chosen.value})
    },160)
  }
  document.addEventListener('selectionchange',selection)
  // Image grids often put a transparent link over the picture. Use the
  // matching image in that link only, not an arbitrary image behind a dialog.
  function hoverImage(node,x,y) {
    if (node instanceof HTMLImageElement) return node
    const link=node.closest?.('a[href],figure,picture')
    if (!link || node.closest('button,[role=button],input,textarea') || !link.querySelector('img')) return
    return document.elementsFromPoint(x,y).find(el=>el instanceof HTMLImageElement && link.contains(el))
  }
  document.addEventListener('pointerover',event=>{
    if (!event.isTrusted || event.pointerType!=='mouse' || event.buttons || button?.disabled ||
        event.target===host || !getSelection()?.isCollapsed) return
    const img=hoverImage(event.target,event.clientX,event.clientY)
    if (!img || img.closest(excluded)) return
    if (img===anchor) { clearTimeout(hideTimer); return }
    if (anchor) hide()
    clearTimeout(hoverTimer)
    hoverTimer=setTimeout(()=>{
      if (!img.isConnected || !event.target.matches(':hover') || !img.complete || !img.naturalWidth || !getSelection()?.isCollapsed) return
      const rect=img.getBoundingClientRect()
      if (rect.width<120 || rect.height<90) return
      const src=img.currentSrc || img.src
      show(rect,img,()=>{
        if (!img.isConnected || (img.currentSrc || img.src)!==src) return
        const link=img.closest('a[href]')?.href || event.target.closest('a[href]')?.href
        // Don't include the floating button in a visible-tab crop.
        host.style.setProperty('visibility','hidden','important')
        return {kind:'image',src,link}
      })
    },280)
  },true)
  document.addEventListener('pointerout',event=>{
    if (anchor && event.target!==host && event.relatedTarget!==host && !button.disabled) {
      clearTimeout(hideTimer)
      hideTimer=setTimeout(hide,200)
    }
  },true)
  document.addEventListener('keydown',e=>{ if (e.key==='Escape') hide() },true)
  document.addEventListener('pointerdown',e=>{if (e.target!==host && host) hide()},true)
  window.addEventListener('scroll',()=>{ if (host || hoverTimer || selectionTimer) hide() },{passive:true,capture:true})
  window.addEventListener('resize',hide)
  window.addEventListener('popstate',hide)
  window.addEventListener('hashchange',hide)
  window.addEventListener('pagehide',hide)
})()
