// Optional site access is independent from whether a source is enabled.
// A broader web grant must never silently turn on the social integrations.
const sourceAccess = (()=>{
  async function enabled(source) {
    const site=lootSites[source]
    const list=await chrome.scripting.getRegisteredContentScripts({ids:[site.id]})
    return list.length>0 && chrome.permissions.contains({origins:site.matches})
  }
  async function enable(source) {
    const site=lootSites[source]
    // Request within the original click handler to keep the user gesture.
    if (!await chrome.permissions.request({origins:site.matches})) return false
    const current=await chrome.scripting.getRegisteredContentScripts({ids:[site.id]})
    if (!current.length) await chrome.scripting.registerContentScripts([site])
    return true
  }
  async function disable(source) {
    const site=lootSites[source]
    await chrome.scripting.unregisterContentScripts({ids:[site.id]})
    const web=source!=='Web' && await enabled('Web')
    if (!web) await chrome.permissions.remove({origins:site.matches})
    if (source!=='Web') {
      await chrome.runtime.sendMessage({action:'syncPreference',source,enabled:false})
    }
  }
  async function render() {
    const rows=document.getElementById('siteChoices')
    if (!rows || !chrome.scripting?.getRegisteredContentScripts) return
    const status=document.getElementById('siteStatus')
    rows.replaceChildren()
    for (const source of ['Facebook','Threads','Instagram','TikTok','YouTube','X','Web']) {
      const label=document.createElement('label')
      const toggle=document.createElement('input')
      toggle.type='checkbox'
      toggle.disabled=true
      label.append(toggle,source==='Web' ? 'Tombol gambar dan kutipan di semua situs' : source)
      rows.append(label)
      enabled(source).then(value=>{ toggle.checked=value; toggle.disabled=false })
        .catch(()=>{ status.textContent='Gagal membaca izin situs. Buka ulang pengaturan.' })
      toggle.onchange=async()=>{
        toggle.disabled=true
        try {
          if (toggle.checked) {
            if (!await enable(source)) {
              status.textContent='Izin belum diberikan. Fitur lain tetap bisa digunakan.'
              return
            }
          } else await disable(source)
          status.textContent='Muat ulang tab situs yang sudah terbuka untuk menerapkan perubahan.'
        } catch {
          status.textContent='Periksa izin situs Loot di pengaturan ekstensi Chrome.'
        } finally { await render() }
      }
    }
  }
  return {enable,enabled,disable,render}
})()
