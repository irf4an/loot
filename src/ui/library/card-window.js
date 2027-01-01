// Keep complete rows around the viewport. Use the grid's own track count
// and measured heights so wrapping, notes and highlighted excerpts still fit.
function createCardWindow(root,build,dispose,equal) {
  let context, previous
  let entries=[], start=0, end=0, columns=0, width, gallery, gap, inset, offsets, frame
  const limit=80
  const observer=typeof ResizeObserver==='function' ? new ResizeObserver(schedule) : null
  observer?.observe(root)
  function schedule() {
    if (entries.length<=limit || frame) return
    frame=requestAnimationFrame(()=>{frame=null; layout()})
  }
  window.addEventListener('scroll',schedule,{passive:true})
  window.addEventListener('resize',schedule)
  root.addEventListener('focusin',schedule)

  function position(node,index) {
    if(node.dataset.position!==String(index)) {
      node.dataset.position=index
      node.setAttribute('aria-posinset',index+1)
    }
    if(node.getAttribute('aria-setsize')!==String(entries.length)) node.setAttribute('aria-setsize',entries.length)
  }
  function mount(index,before) {
    const node=build(entries[index])
    position(node,index)
    root.insertBefore(node,before)
    if(entries.length>limit) observer?.observe(node)
  }
  function remove(node,observed=entries.length>limit) {
    if(observed) observer?.unobserve(node)
    dispose(node)
    node.remove()
  }
  // Match only the mounted window. Remove obsolete nodes before moving
  // siblings so an insert/delete doesn't detach focused links or images.
  function reconcile(first,last) {
    const observed=previous.entries.length>limit
    const virtual=entries.length>limit
    const keep=new Map()
    const wanted=new Map()
    for(let i=first;i<last;i++) wanted.set(entries[i].item.key,entries[i])
    for(const node of [...root.children]) {
      const old=previous.entries[node.dataset.position]
      const next=wanted.get(old.item.key)
      if(!next || previous.context!==context || !equal(old,next)) remove(node,observed)
      else {
        keep.set(old.item.key,node)
        if(virtual!==observed) {
          if(virtual) observer?.observe(node)
          else observer?.unobserve(node)
        }
      }
    }
    previous=null
    let cursor=root.firstElementChild
    for(let i=first;i<last;i++) {
      const node=keep.get(entries[i].item.key)
      if(!node) mount(i,cursor)
      else {
        position(node,i)
        if(node!==cursor) {
          if(root.moveBefore) root.moveBefore(node,cursor)
          else root.insertBefore(node,cursor)
        }
        cursor=node.nextElementSibling
      }
    }
    start=first
    end=last
  }
  function range(first,last) {
    if(previous) return reconcile(first,last)
    while(start<end && start<first) { remove(root.firstElementChild); start++ }
    while(start<end && end>last) { remove(root.lastElementChild); end-- }
    if (start===end) start=end=first
    while(start>first) mount(--start,root.firstElementChild)
    while(end<last) mount(end++,null)
  }
  function rowAt(y) {
    let low=0, high=offsets.length-1
    while(low+1<high) {
      const mid=(low+high)>>1
      if(offsets[mid]<=y) low=mid
      else high=mid
    }
    return low
  }
  function layout() {
    if(entries.length<=limit) return
    const rect=root.getBoundingClientRect()
    const grid=root.dataset.view==='gallery'
    let y=Math.max(0,-rect.top-(inset||0))
    let reposition=0
    if(!columns || width!==rect.width || gallery!==grid) {
      const oldIndex=columns && rowAt(y)*columns
      width=rect.width
      gallery=grid
      columns=grid ? getComputedStyle(root).gridTemplateColumns.split(' ').length : 1
      gap=grid ? 30 : 0
      inset=grid ? 22 : 0
      const estimate=grid ? (width-24*(columns-1))/columns*0.625+180 : 132
      offsets=Float64Array.from({length:Math.ceil(entries.length/columns)+1},(_,i)=>i*estimate)
      if(oldIndex) {
        y=offsets[Math.floor(oldIndex/columns)]
        reposition=y+rect.top+inset
      } else y=Math.max(0,-rect.top-inset)
    }
    const anchor=rowAt(y)
    const extra=Math.max(600,window.innerHeight)
    const first=Math.max(0,rowAt(y-extra)-2)
    const last=Math.min(offsets.length-1,rowAt(y+window.innerHeight+extra)+3)
    range(first*columns,Math.min(entries.length,last*columns))
    const before=offsets[anchor]
    let shift=0
    for(let row=first;row<last;row++){
      const height=root.children[(row-first)*columns].getBoundingClientRect().height
      if(!height) continue
      const bottom=offsets[row]+height+gap
      shift=bottom-offsets[row+1]
      offsets[row+1]=bottom
    }
    if(shift) for(let row=last+1;row<offsets.length;row++) offsets[row]+=shift
    root.style.paddingTop=(inset+offsets[first])+'px'
    root.style.paddingBottom=(62+offsets.at(-1)-offsets[last])+'px'
    // Compensate for newly measured rows above the visible one.
    const delta=offsets[anchor]-before+reposition
    if(Math.abs(delta)>=0.5) window.scrollBy(0,delta)
  }
  function render(next,nextContext) {
    previous={entries,context}
    context=nextContext
    if(entries.length!==next.length) columns=0
    if(entries.length>limit && next.length<=limit) root.style.paddingTop=root.style.paddingBottom=''
    entries=next
    if(root.dataset.total!==String(entries.length)) root.dataset.total=entries.length
    if(entries.length<=limit) range(0,entries.length)
    else layout()
  }
  return {render,schedule,at:index=>root.children[index-start]}
}
