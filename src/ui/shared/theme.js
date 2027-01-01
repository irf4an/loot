// Shared preference for the collection and the toolbar popup.
;(() => {
  const system = window.matchMedia?.('(prefers-color-scheme: dark)')
  const control = document.getElementById('theme')
  let mode = 'system'
  function apply(value) {
    mode = ['light','dark'].includes(value) ? value : 'system'
    document.documentElement.dataset.theme = mode === 'system' ? (system?.matches ? 'dark' : 'light') : mode
    if (control) control.value = mode
  }
  apply(mode)
  system?.addEventListener('change',()=>apply(mode))
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area === 'local' && changes['loot:theme']) apply(changes['loot:theme'].newValue)
  })
  chrome.storage.local.get('loot:theme').then(data=>apply(data['loot:theme'])).catch(()=>{})
  if (control) control.onchange = async ()=>{
    const choice = control.value
    try {
      await chrome.storage.local.set({'loot:theme':choice})
      apply(choice)
    } catch {
      control.value = mode
      document.getElementById('backupStatus').textContent = 'Tema belum tersimpan. Cek ruang penyimpanan.'
    }
  }
})()
