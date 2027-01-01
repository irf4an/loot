// Listen only during a save started by a person on Facebook. The native menu
// and collection dialog stay entirely under the site's control.
const facebookSave = (() => {
  const save = /^(?:save(?: (?:this )?(?:post|video|reel|photo|link|item))?|simpan(?: (?:postingan|kiriman|video|reel|foto|tautan|item)(?: ini)?)?)$/i
  const unsave = /^(?:unsave|remove from saved|batal(?:kan)? simpan|hapus (?:\w+ )?dari (?:item )?tersimpan)\b/i
  const feedback = '[role="status"],[role="alert"],[aria-live="polite"],[aria-live="assertive"],[data-testid*="toast" i]'
  const dialog = '[role="dialog"],[role="alertdialog"],[aria-modal="true"]'
  const ignored = '[data-loot-toast],[hidden],[aria-hidden="true"],[inert]'
  const waiting = []
  const observer = new MutationObserver(onChanges)

  function text(node) {
    return (node.getAttribute('aria-label') || node.innerText || node.textContent || '').trim().replace(/\s+/g, ' ')
  }

  function control(target) {
    const row = target.closest('[role="menuitem"],[role="menuitemcheckbox"]') ||
      target.closest('button,[role="button"],[role="option"]')
    if (!row || row.closest(ignored) || row.matches('[aria-pressed="true"],[aria-checked="true"],[aria-disabled="true"],:disabled')) return
    const label = text(row)
    if (unsave.test(label)) return
    // The menu may include a second line such as "Add to your saved items".
    if (save.test(label)) return { row, label }
    for (const part of row.querySelectorAll('span,[dir="auto"]')) {
      if (!part.closest(ignored) && save.test(text(part))) return { row, label: text(part) }
    }
  }

  function finish(request, outcome) {
    const index = waiting.indexOf(request)
    if (index < 0) return
    waiting.splice(index, 1)
    clearTimeout(request.timer)
    if (!waiting.length) observer.disconnect()
    request.resolve(outcome)
  }

  function expire(request, delay) {
    clearTimeout(request.timer)
    request.timer = setTimeout(() => finish(request, 'timeout'), delay)
  }

  function wait(row) {
    return new Promise(resolve => {
      const request = { row, resolve, menu: row.closest('[role="menu"]') }
      waiting.push(request)
      expire(request, 12000)
      if (waiting.length === 1) {
        observer.observe(document.body, {
          subtree: true, childList: true, characterData: true, attributes: true,
          attributeFilter: ['aria-pressed','aria-checked','aria-label','aria-hidden','hidden']
        })
      }
    })
  }

  function cancel(event) {
    if (!waiting.length || !event.isTrusted) return
    const button = event.target.closest?.('button,[role="button"]')
    if (event.key !== 'Escape' && (!button || !/^(?:cancel|close|batal|tutup)$/i.test(text(button)))) return
    const request = waiting.find(item => item.chooser?.isConnected &&
      (event.key === 'Escape' || item.chooser.contains(button)))
    if (request) finish(request, 'cancelled')
  }

  function outcome(value, live) {
    if (!value || value.length > 350) return
    if (/^(?:(?:we )?could(?:n.t| not) save|unable to save|error saving|failed to save|something went wrong|(?:post|video|reel|link|photo) (?:was )?not saved|gagal menyimpan|tidak (?:dapat|bisa) menyimpan|terjadi kesalahan|(?:postingan|video|reel|foto) gagal disimpan)\b/i.test(value)) return 'failed'
    if (/^(?:(?:your |this )?(?:post|video|link|reel|photo|item) (?:was |has been )?(?:successfully )?saved|(?:you.ve |you have )?saved (?:this|the|to|in|under)\b|added to (?:your )?(?:saved|collection))/i.test(value)) return 'saved'
    if (/^(?:(?:postingan|kiriman|foto|video|reel|tautan|item) (?:telah |berhasil )?(?:tersimpan|disimpan)|(?:berhasil|telah) disimpan|(?:disimpan|tersimpan|ditambahkan) (?:ke|di|dalam)\b|(?:anda|kamu) (?:telah )?menyimpan)/i.test(value)) return 'saved'
    if (live && /^(?:saved|tersimpan|disimpan|successfully saved)[.!]?(?:\s*(?:undo|urungkan|view|lihat|edit|change|ubah|close|tutup)\b.*)?$/i.test(value)) return 'saved'
  }

  function onChanges(records) {
    // A menu label or pressed state is tied to one particular card. Global
    // success messages arrive separately, so consume each new message once.
    const nodes = new Set()
    for (const record of records) {
      const mutations = record.type === 'childList' ? record.addedNodes : [record.target]
      for (const mutation of mutations) {
        const node = mutation.nodeType === Node.TEXT_NODE ? mutation.parentElement : mutation
        if (node?.nodeType === Node.ELEMENT_NODE && node.isConnected && !node.closest(ignored)) nodes.add(node)
      }
    }
    if (!waiting.length) return
    const messages = new Set()
    for (const node of nodes) {
      const live = node.closest(feedback)
      if (live) messages.add(live)
      else if (node.matches('span,div') && !node.closest(dialog + ',[role="navigation"],nav,button,a,[role="button"]') &&
          node.textContent.length < 350 && outcome(node.textContent.trim(), false)) messages.add(node)
      for (const child of node.querySelectorAll(feedback)) messages.add(child)
      const chooser = node.closest(dialog) || node.querySelector(dialog)
      const heading = chooser?.querySelector('h1,h2,h3,[role="heading"]')
      if (chooser && /^(?:save to|choose a collection|select a collection|simpan ke|pilih koleksi)\b/i.test(text(heading || chooser))) {
        const request = waiting[0]
        if (request && !request.chooser) {
          request.chooser = chooser
          expire(request, 90000)
        }
      }
    }

    const confirmed = new Set()
    for (const request of waiting) {
      const {row, menu} = request
      if (row.matches('[aria-pressed="true"],[aria-checked="true"]') || unsave.test(text(row)) || /^(saved|tersimpan|disimpan)$/i.test(text(row)) ||
          (menu?.isConnected && [...menu.querySelectorAll('[role="menuitem"]')].some(item => unsave.test(text(item))))) {
        confirmed.add(request)
      }
    }
    for (const message of messages) {
      if (message.closest(ignored + ',[role="menu"],[role="article"],article,[role="feed"]')) continue
      const live = message.matches(feedback)
      const result = outcome(text(message), live) || outcome(message.textContent.trim(), live)
      if (result === 'failed') return finish(waiting[0], 'failed')
      if (result === 'saved') {
        if (!confirmed.size) confirmed.add(waiting[0])
        break
      }
    }
    for (const request of confirmed) finish(request, 'saved')
  }

  function hasSaveOption(row) {
    return [row, ...row.querySelectorAll('span,[dir="auto"]')].some(node =>
      !node.closest(ignored) && (save.test(text(node)) || unsave.test(text(node))))
  }

  return { control, wait, cancel, hasSaveOption }
})()
