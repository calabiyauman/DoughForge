import { mountEditor } from './editor.js'
import { recommend, unrestricted, validateSpecialties } from './preferences.js'

// Never read or send private workspace settings from the public sandbox.
const storageKey = 'doughforge.studio-demo.specialties.v1'
const overrides = new Set()
function read() {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) return validateSpecialties(JSON.parse(saved))
  } catch {
    // Old or unavailable browser storage must not hide the public feed.
  }
  return unrestricted()
}

customElements.define('demo-bakery-specialties', class extends HTMLElement {
  connectedCallback() {
    if (online) return
    mountEditor(this, read(), async prefs => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(prefs))
      } catch {
        throw Error('Enable browser storage to save specialties in this demo.')
      }
      overrides.clear()
    }, true)
  }
})

window.studioSpecialties = rows => {
  const all = overrides.has(tab)
  const result = recommend(rows, online ? unrestricted() : read(), all)
  return {
    rows: result.rows,
    banner: `<div class="bk-summary">
      ${result.summary ? `<div><strong>${esc(result.summary)}</strong><small>${esc(result.note)}</small></div>
        <button type="button" data-specialties="toggle">${all ? 'Use specialties' : 'Show all'}</button>` : ''}
      <button type="button" class="link" data-specialties="edit">Edit specialties</button>
    </div>`,
  }
}

document.addEventListener('click', event => {
  const control = event.target.closest('#radar [data-specialties]')
  if (!control) return
  if (control.dataset.specialties === 'edit') {
    go('Settings')
    document.querySelector('demo-bakery-specialties')?.focus()
    return
  }
  if (overrides.has(tab)) overrides.delete(tab)
  else overrides.add(tab)
  if (tab === 'Radar') redrawRows()
  else paintRadar()
  document.querySelector('[data-specialties="toggle"]')?.focus({ preventScroll: true })
})

// The classic Studio shell can finish loading its cached feed before this module.
if (document.querySelector('#readings, #holiday-report')) paintRadar()
