import { categories, knownFor, productNames, specialtyChoices, validateSpecialties } from './preferences.js'

/** @typedef {import('./preferences.js').Preferences} Preferences */

/**
 * Only static markup and preset labels
 * enter HTML; bakery-specific strings are assigned through DOM properties.
 * @param {HTMLElement} host
 * @param {Preferences} initial
 * @param {(prefs: Preferences) => Promise<void>} save
 * @param {{beforeSave?: () => Promise<void>}} [options]
 */
export function mountEditor(host, initial, save, { beforeSave } = {}) {
  const options = (name, labels) => labels.map(label =>
    `<label><input type="checkbox" name="${name}" value="${label}">${label}</label>`).join('')
  host.innerHTML = `<form class="bk-specialties">
    <h2>Specialties and topics</h2>
    <fieldset class="bk-section">
      <legend>What is your bakery known for?</legend>
      <p>Your specialties describe what you make best. DoughForge uses them to suggest products and posts that fit your bakery.</p>
      <div class="bk-choices">${options('specialties', specialtyChoices)}</div>
      <label>Other specialties
        <textarea name="otherSpecialties" rows="2" placeholder="Kolaches, almond croissants"></textarea>
      </label>
      <p>Separate each one with a comma or a new line.</p>
    </fieldset>
    <fieldset class="bk-section" id="trend-topics">
      <legend>Which topics do you want to follow?</legend>
      <p>Choose what to look for on the Trends page. This can be different from your specialties, for example something you’re thinking of adding.</p>
      <div class="bk-buttons"><button type="button" class="secondary" data-copy>Use my specialties</button></div>
      <p class="bk-label">Categories</p>
      <div class="bk-choices">${options('categories', categories)}</div>
      <details>
        <summary>Individual products <span></span></summary>
        <div class="bk-choices">${options('items', productNames)}</div>
      </details>
      <label>Other topics
        <textarea name="otherTopics" rows="2" placeholder="Wedding cookies&#10;Cardamom knots"></textarea>
      </label>
      <p>One per line, up to 20. A topic you type matches a trend with the same name.</p>
      <div class="bk-explain">
        <label class="bk-focus"><input type="checkbox" name="focusOnly" aria-describedby="bk-focus-help">Show only matching topics</label>
        <p id="bk-focus-help">When this is on, the Trends page hides every topic you didn’t choose above. When it’s off, your topics appear first and the rest follow. If you choose no topics, you see everything.</p>
      </div>
    </fieldset>
    <div class="bk-buttons">
      <button type="submit" class="primary">Save specialties and topics</button>
      <button type="button" class="secondary" data-clear>Clear all</button>
    </div>
    <div role="status"></div>
  </form>`
  const form = host.querySelector('form')
  const custom = form.querySelector('[name=otherTopics]')
  const other = form.querySelector('[name=otherSpecialties]')
  const status = form.querySelector('[role=status]')
  const count = form.querySelector('summary span')
  const boxes = [...form.querySelectorAll('input[type=checkbox]')]
  let dirty = false
  function tally() {
    const total = form.querySelectorAll('[name=items]:checked').length
    count.textContent = total ? `(${total} selected)` : ''
  }
  function update() {
    tally()
    dirty = true
    status.textContent = 'Unsaved changes'
  }
  function populate(prefs) {
    const known = knownFor(prefs)
    for (const box of boxes) {
      if (box.name === 'focusOnly') box.checked = prefs.focusOnly
      else if (box.name === 'specialties') box.checked = known.includes(box.value)
      else box.checked = prefs[box.name].includes(box.value)
    }
    other.value = known.filter(name => !specialtyChoices.includes(name)).join('\n')
    custom.value = prefs.items.filter(name => !productNames.includes(name)).join('\n')
    form.querySelector('details').open = Boolean(form.querySelector('[name=items]:checked'))
    tally()
  }
  function read() {
    const data = new FormData(form)
    return validateSpecialties({
      categories: data.getAll('categories'),
      items: [...data.getAll('items'), ...custom.value.split('\n').map(s => s.trim()).filter(Boolean)],
      focusOnly: data.has('focusOnly'),
      specialties: [...data.getAll('specialties'), ...other.value.split(/[\n,]/).map(s => s.trim()).filter(Boolean)],
    })
  }
  async function persist() {
    const prefs = read()
    for (const control of form.elements) control.disabled = true
    status.textContent = 'Saving specialties and topics…'
    try {
      await save(prefs)
      populate(prefs)
      dirty = false
      status.textContent = 'Specialties and topics saved.'
    } finally {
      for (const control of form.elements) control.disabled = false
    }
  }
  populate(initial)
  form.oninput = update
  form.querySelector('[data-copy]').onclick = () => {
    const chosen = [...boxes.filter(box => box.name === 'specialties' && box.checked).map(box => box.value),
      ...other.value.split(/[\n,]/).map(s => s.trim()).filter(Boolean)]
    if (!chosen.length) {
      status.textContent = 'Choose your specialties above first.'
      return
    }
    const extra = new Set(custom.value.split('\n').map(s => s.trim()).filter(Boolean))
    for (const name of chosen) {
      const box = boxes.find(entry => (entry.name === 'categories' || entry.name === 'items') && entry.value.toLowerCase() === name.toLowerCase())
      if (box) box.checked = true
      else extra.add(name)
    }
    custom.value = [...extra].join('\n')
    form.querySelector('details').open = Boolean(form.querySelector('[name=items]:checked'))
    update()
  }
  form.querySelector('[data-clear]').onclick = () => {
    populate({ categories: [], items: [], focusOnly: false, specialties: [] })
    dirty = true
    status.textContent = 'Save to clear your specialties and topics.'
  }
  form.onsubmit = async event => {
    event.preventDefault()
    try {
      read()
      if (beforeSave) await beforeSave()
      await persist()
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Could not save specialties. Try again.'
    }
  }
  return {
    dirty: () => dirty,
    async saveIfDirty() {
      if (!dirty) return
      try { await persist() } catch (error) {
        status.textContent = error instanceof Error ? error.message : 'Could not save specialties. Try again.'
        throw error
      }
    },
  }
}
