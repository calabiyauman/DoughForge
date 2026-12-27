import { action, fieldInput, node, status } from './dom.js'
import { compareProfile } from './import.js'
import { importPanel } from './panel.js'
import { fields, linkFields, normalizeField, validateProfile } from './profile.js'
import { choiceScreen, reviewScreen } from './review.js'

const groups = [
  ['Business identity', ['name', 'category', 'about']],
  ['Contact details', ['contact', 'phone', 'email', 'address']],
  ['Hours & services', ['hours', 'services', 'notice', 'orderUrl', 'ordering']],
  ['Website & social profiles', ['website', 'google', 'facebook', 'instagram', 'tiktok', 'pinterest', 'youtube', 'otherUrl']],
]

/**
 * @param {HTMLElement} host
 * @param {ReturnType<typeof validateProfile>} initial
 * @param {(profile: ReturnType<typeof validateProfile>, form: HTMLFormElement|null) => Promise<void>} save No form when an import is being saved.
 * @param {{sources?: import('./panel.js').ImportSource[], preferences?: HTMLElement|null}} [options]
 */
export function mountEditor(host, initial, save, { sources = [], preferences = null } = {}) {
  const editor = node('div', '', 'bs-editor bs-stack')
  const form = node('form', '', 'bs-form')
  form.autocomplete = 'off'
  const body = node('fieldset', '', 'bs-stack')
  /** @type {Record<string, {input: HTMLInputElement|HTMLTextAreaElement, origin: HTMLElement}>} */
  const controls = {}
  const attribution = { ...initial.sources }
  // What was last saved. An import adds to this, so it never saves half-finished edits in the form.
  let saved = initial
  const read = () => Object.fromEntries(Object.keys(controls).map(key => [key, controls[key].input.value]))
  const message = status()
  const notice = status()
  notice.className = 'bs-ok'
  const submit = action(preferences ? 'Save preferences' : 'Save business settings', true)
  submit.type = 'submit'
  const showDirty = () => { message.textContent = 'Unsaved changes'; message.className = '' }
  form.oninput = () => { showDirty(); notice.textContent = '' }
  for (const [title, keys] of groups) {
    const section = node('section', '', 'bs-grid')
    section.append(node('h2', String(title)))
    if (title === 'Website & social profiles') section.append(node('p', 'Use public links that start with https, or @handles for social profiles. Extra tracking text in a link is removed, so check that it still opens.'))
    for (const key of keys) {
      const [labelText, , placeholder] = fields[key]
      const label = node('label', String(labelText), ['about', 'ordering'].includes(key) ? 'bs-wide' : '')
      const input = fieldInput(key)
      input.name = key
      input.value = initial.values[key] || ''
      input.required = key === 'name' || (key === 'contact' && !!preferences)
      input.placeholder = String(placeholder || (linkFields.includes(key) ? 'https://' : ''))
      const origin = node('small', attribution[key] ? `From ${attribution[key]}` : '')
      input.oninput = () => { delete attribution[key]; origin.textContent = '' }
      controls[key] = { input, origin }
      label.append(input, origin)
      section.append(label)
    }
    body.append(section)
  }
  if (preferences) body.append(preferences)
  const bar = node('div', '', 'bs-actions bs-save')
  bar.append(message, submit)
  body.append(bar)

  // Shows one step of an import in place of everything else.
  /** @type {HTMLElement|null} */
  let step = null
  function show(next) {
    step?.remove()
    step = next?.screen ?? null
    panel.hidden = form.hidden = !!step
    if (step) editor.append(step)
    if (next) next.focus()
    else focusPanel()
  }

  async function confirm(changes) {
    const values = { ...saved.values }
    const from = { ...saved.sources }
    for (const { key, value, source } of changes) {
      values[key] = value
      from[key] = source
    }
    const profile = validateProfile({ values, sources: from })
    await save(profile, null)
    saved = profile
    for (const { key } of changes) {
      controls[key].input.value = profile.values[key]
      attribution[key] = profile.sources[key]
      controls[key].origin.textContent = `From ${attribution[key]}`
    }
    const current = read()
    const unsaved = Object.keys(controls).some(key => current[key].trim() !== (saved.values[key] || ''))
    show(null)
    notice.textContent = `${changes.length === 1 ? '1 detail' : `${changes.length} details`} imported and saved.${unsaved ? ' Your other edits below aren’t saved yet.' : ''}`
    if (unsaved) showDirty()
    else { message.textContent = 'Saved'; message.className = 'bs-ok' }
  }

  function start(choices, done = () => undefined) {
    notice.textContent = ''
    const review = choice => {
      const rows = compareProfile(choice.found, read())
      if (!rows.length) {
        return [...choice.notes, choice.found.length ? 'Everything we found already matches what you have.' : 'We didn’t find any business details there. Try “Other ways to import”.'].join(' ')
      }
      show(reviewScreen({ rows, notes: choice.notes, confirm: async changes => { await confirm(changes); done() }, cancel: () => show(null) }))
      return ''
    }
    if (!choices.length) return 'We didn’t find an open location to import.'
    if (choices.length === 1) return review(choices[0])
    show(choiceScreen(choices, choice => {
      const nothing = review(choice)
      if (nothing) { show(null); notice.textContent = `${choice.name}: ${nothing}` }
    }, () => show(null)))
    return ''
  }

  const { panel, focus: focusPanel } = importPanel(sources, read, start)
  form.onsubmit = async event => {
    event.preventDefault()
    if (submit.disabled) return
    try {
      const values = read()
      for (const [key, value] of Object.entries(values)) {
        try { normalizeField(key, value) } catch (error) { controls[key].input.focus(); throw error }
      }
      const profile = validateProfile({ values, sources: attribution })
      submit.disabled = true
      panel.inert = true
      message.textContent = 'Saving…'
      const pending = save(profile, form)
      body.disabled = true
      await pending
      saved = profile
      for (const key of Object.keys(controls)) controls[key].input.value = profile.values[key] || ''
      message.textContent = 'Saved'
      message.className = 'bs-ok'
    } catch (error) {
      message.textContent = error.message || 'Could not save. Try again.'
      message.className = 'bs-error'
    } finally {
      panel.inert = body.disabled = submit.disabled = false
    }
  }
  form.append(body)
  editor.append(notice, panel, form)
  host.replaceChildren(editor)
}
