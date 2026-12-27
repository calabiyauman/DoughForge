import { action, fieldInput, node, status } from './dom.js'
import { fields, normalizeField } from './profile.js'

/** @typedef {ReturnType<typeof import('./import.js').compareProfile>[number]} Row */
/** @typedef {{key: string, value: string, source: string}} Change */

let groups = 0

const sourceText = ({ source, from }) => `From ${source}${from ? ` · ${from}` : ''}`

// One detail: tick it to import it, or choose between the current value and the new one.
function detail(rows, changed) {
  const [first, ...others] = rows
  const { key, current, conflict, unsure } = first
  const label = String(fields[key][0])
  const box = node('fieldset', '', 'bs-item')
  const legend = node('legend', label)
  const input = fieldInput(key)
  input.value = first.value
  input.setAttribute('aria-label', conflict ? `New: ${label}` : label)
  let row = first
  const origin = node('small', sourceText(first))
  const problem = node('small', '', 'bs-error')
  problem.setAttribute('role', 'alert')

  const pick = node('input')
  const pickLabel = node('label', '', 'bs-pick')
  if (conflict) {
    const name = `bs-choice-${++groups}`
    const keep = node('input')
    keep.type = pick.type = 'radio'
    keep.name = pick.name = name
    keep.checked = true
    keep.onchange = changed
    const keepLabel = node('label', '', 'bs-pick')
    const now = node('span')
    now.append(node('b', 'Keep what you have'), node('span', current, 'bs-value'))
    keepLabel.append(keep, now)
    pickLabel.append(pick, node('b', 'Use this instead'))
    box.append(legend, keepLabel, pickLabel)
  } else {
    pick.type = 'checkbox'
    pick.checked = !unsure
    pickLabel.append(pick, node('b', 'Import this'))
    box.append(legend, pickLabel)
  }
  pick.onchange = changed
  const choose = () => {
    pick.checked = true
    problem.textContent = ''
    changed()
  }
  input.oninput = choose
  box.append(input, origin)

  if (unsure) box.append(node('small', 'We couldn’t read these hours clearly, so this is the text as we found it. Correct it here to import it.', 'bs-warning'))
  if (key === 'address') box.append(node('small', 'Bake from home? Leave this out if you don’t want your home address in your listing.', 'bs-warning'))
  if (others.length) {
    const more = node('div', '', 'bs-actions bs-others')
    more.append(node('small', 'Also found:'))
    for (const other of others.slice(0, 4)) {
      const use = action(other.value)
      use.setAttribute('aria-label', `Use ${other.value} for ${label}`)
      use.onclick = () => {
        input.value = other.value
        row = other
        origin.textContent = sourceText(other)
        choose()
      }
      more.append(use)
    }
    box.append(more)
  }
  box.append(problem)

  return {
    box,
    chosen: () => pick.checked,
    /** @returns {Change} */
    read() {
      try {
        const value = normalizeField(key, input.value)
        if (!value) throw Error('Enter something here, or leave this one out.')
        return { key, value, source: row.source }
      } catch (error) {
        problem.textContent = error.message
        input.focus()
        throw error
      }
    },
  }
}

/**
 * The one screen every import goes through. Nothing is saved until Confirm.
 * @param {{rows: Row[], notes: string[], confirm: (changes: Change[]) => Promise<void>, cancel: () => void}} options
 */
export function reviewScreen({ rows, notes, confirm, cancel }) {
  const screen = node('section', '', 'bs-review bs-stack')
  screen.setAttribute('aria-label', 'Check your details')
  const heading = node('h2', 'Check your details')
  heading.tabIndex = -1
  const message = status()
  const save = action('Confirm import', true)
  const back = action('Cancel')
  const body = node('fieldset', '', 'bs-stack')

  const details = Object.keys(fields).map(key => rows.filter(row => row.key === key)).filter(same => same.length).map(same => detail(same, update))

  function update() {
    const count = details.filter(({ chosen }) => chosen()).length
    save.textContent = count ? `Confirm import (${count})` : 'Confirm import'
    save.disabled = !count
    message.className = ''
    message.textContent = count ? 'Nothing is saved until you confirm.' : 'Nothing is chosen yet.'
  }
  update()

  save.onclick = async () => {
    if (save.disabled) return
    let changes
    try { changes = details.filter(({ chosen }) => chosen()).map(({ read }) => read()) } catch { return }
    save.disabled = body.disabled = back.disabled = true
    message.className = ''
    message.textContent = 'Saving…'
    try {
      await confirm(changes)
    } catch (error) {
      save.disabled = body.disabled = back.disabled = false
      message.className = 'bs-error'
      message.textContent = error.message || 'Could not save. Try again.'
    }
  }
  back.onclick = cancel

  const clash = rows.some(({ conflict }) => conflict)
  screen.append(heading, node('p', `New details are ticked and ready.${clash ? ' Where you already have something different, we keep yours unless you choose the new one.' : ''} You can edit anything here.`))
  for (const note of notes) screen.append(node('p', note, 'bs-note'))
  body.append(...details.map(({ box }) => box))
  const bar = node('div', '', 'bs-actions bs-save')
  bar.append(message, back, save)
  screen.append(body, bar)
  return { screen, focus: () => heading.focus() }
}

/**
 * For an account with several locations.
 * @template {{name: string}} T
 * @param {T[]} choices @param {(choice: T) => void} choose @param {() => void} cancel
 */
export function choiceScreen(choices, choose, cancel) {
  const screen = node('section', '', 'bs-review bs-stack')
  const heading = node('h2', 'Which location?')
  heading.tabIndex = -1
  const list = node('div', '', 'bs-stack')
  for (const choice of choices) {
    const button = action(choice.name)
    button.classList.add('bs-location')
    const address = choice.found.find(({ key }) => key === 'address')
    if (address) button.append(node('small', address.value))
    button.onclick = () => choose(choice)
    list.append(button)
  }
  const back = action('Cancel')
  back.onclick = cancel
  const actions = node('div', '', 'bs-actions')
  actions.append(back)
  screen.append(heading, node('p', 'Choose the one to import. You’ll check its details next.'), list, actions)
  return { screen, focus: () => heading.focus() }
}
