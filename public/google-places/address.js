/**
 * @typedef {{placeId: string, main: string, rest: string}} Suggestion
 * @typedef {{address: string, city: string, region: string, zip: string}} StreetAddress
 */

export const GOOGLE_MAPS_LOGO = '/google-places/google-maps.svg'
const WAIT = 300
const MIN = 4
const MAX = 200
let made = 0

/**
 * @param {Record<string, string>} body
 * @param {AbortSignal} [signal]
 */
export async function askPlaces(body, signal) {
  const response = await fetch('/api/workspace/places', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', signal,
  }).catch(error => {
    if (error?.name === 'AbortError') throw error
    return null
  })
  const result = await response?.json().catch(() => null)
  if (!response?.ok || !result) throw new Error(result?.error || 'We couldn’t reach Google Maps. Check your connection and try again.')
  return result
}

function element(tag, className, text = '') {
  const node = document.createElement(tag)
  node.className = className
  if (text) node.textContent = text
  return node
}

/**
 * Suggests street addresses while someone types in `input`.
 * @param {HTMLInputElement} input
 * @param {HTMLElement} after Where the suggestions go.
 * @param {(address: StreetAddress) => void} choose
 * @returns {() => void} Removes the suggestions.
 */
export function addressSuggestions(input, after, choose) {
  const id = `gp-address-${++made}`
  const box = element('div', 'gp-suggest')
  box.hidden = true
  const list = element('ul', 'gp-options')
  list.id = id
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-label', 'Address suggestions')
  const logo = document.createElement('img')
  logo.className = 'gp-logo'
  logo.src = GOOGLE_MAPS_LOGO
  logo.alt = 'Google Maps'
  logo.width = 98
  logo.height = 18
  logo.setAttribute('translate', 'no')
  box.append(list, logo)
  const note = element('p', 'gp-note')
  note.setAttribute('role', 'status')
  after.after(box, note)

  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-autocomplete', 'list')
  input.setAttribute('aria-controls', id)
  input.setAttribute('aria-expanded', 'false')
  input.setAttribute('autocomplete', 'off')

  /** @type {Suggestion[]} */
  let shown = []
  let active = -1
  let session = ''
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  /** @type {AbortController | null} */
  let pending = null
  let choosing = false
  let quiet = false

  function stop() {
    clearTimeout(timer)
    pending?.abort()
    pending = null
  }

  function close() {
    stop()
    shown = []
    active = -1
    list.replaceChildren()
    box.hidden = true
    input.setAttribute('aria-expanded', 'false')
    input.removeAttribute('aria-activedescendant')
  }

  function highlight(index) {
    active = index
    Array.from(list.children).forEach((option, i) => option.setAttribute('aria-selected', String(i === index)))
    if (index < 0) input.removeAttribute('aria-activedescendant')
    else {
      input.setAttribute('aria-activedescendant', `${id}-${index}`)
      list.children[index]?.scrollIntoView({ block: 'nearest' })
    }
  }

  /** @param {Suggestion} suggestion */
  async function pick(suggestion) {
    close()
    choosing = true
    const typed = input.value
    const token = session
    session = ''
    note.textContent = 'Filling in your address…'
    try {
      const { address } = await askPlaces({ action: 'address', placeId: suggestion.placeId, session: token })
      if (input.value !== typed || !input.isConnected) return
      input.value = address.address
      quiet = true
      input.dispatchEvent(new Event('input', { bubbles: true }))
      quiet = false
      choose(address)
      note.textContent = 'Address filled in. Check it and add a suite or unit if you need one.'
    } catch (error) {
      note.textContent = error instanceof Error ? error.message : 'Type your address in yourself.'
    } finally {
      choosing = false
      if (note.textContent === 'Filling in your address…') note.textContent = ''
    }
  }

  /** @param {Suggestion[]} suggestions */
  function show(suggestions) {
    shown = suggestions
    active = -1
    list.replaceChildren(...suggestions.map((suggestion, index) => {
      const option = element('li', 'gp-option')
      option.id = `${id}-${index}`
      option.setAttribute('role', 'option')
      option.setAttribute('aria-selected', 'false')
      option.append(element('strong', '', suggestion.main))
      if (suggestion.rest) option.append(element('span', '', suggestion.rest))
      // Keep focus in the box so it doesn't close before the choice lands.
      option.addEventListener('mousedown', event => event.preventDefault())
      option.addEventListener('click', () => void pick(suggestion))
      return option
    }))
    box.hidden = !suggestions.length
    input.setAttribute('aria-expanded', String(suggestions.length > 0))
  }

  function onInput() {
    if (quiet) return
    stop()
    note.textContent = ''
    const text = input.value.trim()
    if (text.length < MIN || text.length > MAX) {
      close()
      return
    }
    timer = setTimeout(async () => {
      session ||= crypto.randomUUID()
      const controller = new AbortController()
      pending = controller
      try {
        const { suggestions } = await askPlaces({ action: 'suggest', input: text, session }, controller.signal)
        if (pending !== controller || document.activeElement !== input) return
        pending = null
        show(suggestions)
      } catch (error) {
        if (pending !== controller) return
        close()
        note.textContent = error instanceof Error ? error.message : ''
      }
    }, WAIT)
  }

  /** @param {KeyboardEvent} event */
  function onKey(event) {
    if (event.isComposing || box.hidden || !shown.length) return
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        highlight((active + 1) % shown.length)
        break
      case 'ArrowUp':
        event.preventDefault()
        highlight(active <= 0 ? shown.length - 1 : active - 1)
        break
      case 'Enter':
        event.preventDefault()
        if (active >= 0) void pick(shown[active])
        else close()
        break
      case 'Escape':
        event.preventDefault()
        close()
        break
    }
  }

  function onBlur() {
    if (!choosing) close()
  }

  input.addEventListener('input', onInput)
  input.addEventListener('keydown', onKey)
  input.addEventListener('blur', onBlur)
  return () => {
    close()
    input.removeEventListener('input', onInput)
    input.removeEventListener('keydown', onKey)
    input.removeEventListener('blur', onBlur)
    box.remove()
    note.remove()
  }
}
