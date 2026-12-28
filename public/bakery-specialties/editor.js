import { categories, productNames, unrestricted, validateSpecialties } from './preferences.js'

/** @typedef {ReturnType<typeof unrestricted>} Preferences */

/**
 * Only static markup and preset labels
 * enter HTML; bakery-specific strings are assigned through DOM properties.
 * @param {HTMLElement} host
 * @param {Preferences} initial
 * @param {(prefs: Preferences) => Promise<void>} save
 */
export function mountEditor(host, initial, save) {
  const options = (name, labels) => labels.map(label =>
    `<label><input type="checkbox" name="${name}" value="${label}">${label}</label>`).join('')
  host.innerHTML = `<form class="bk-specialties">
    <h2>Bakery specialties</h2>
    <p>Applies to all locations in this bakery.
      Personalize holiday topics without changing event listings.</p>
    <fieldset>
      <legend>Whole categories</legend>
      <p>Choose any that fit. For a narrower selection, skip the category and pick individual products.</p>
      <div class="bk-choices">${options('categories', categories)}</div>
    </fieldset>
    <details>
      <summary>Individual products <span></span></summary>
      <div class="bk-choices">${options('items', productNames)}</div>
    </details>
    <label>Other products
      <textarea rows="2" placeholder="Wedding cookies&#10;Cardamom knots"></textarea>
    </label>
    <p>One per line, up to 20. Custom names match tracked topics by name only.</p>
    <label class="bk-focus"><input type="checkbox" name="focusOnly">Show only matching topics</label>
    <p>Leave unchecked to see matches first, followed by other ideas. No choices means all topics.</p>
    <div class="bk-buttons">
      <button type="submit" class="primary">Save specialties</button>
      <button type="button" class="secondary">Clear all</button>
    </div>
    <div role="status"></div>
  </form>`
  const form = host.querySelector('form')
  const custom = form.querySelector('textarea')
  const status = form.querySelector('[role=status]')
  const count = form.querySelector('summary span')
  const boxes = [...form.querySelectorAll('input[type=checkbox]')]
  function update() {
    const total = form.querySelectorAll('[name=items]:checked').length
    count.textContent = total ? `(${total} selected)` : ''
    status.textContent = 'Unsaved changes'
  }
  function populate(prefs) {
    for (const box of boxes) {
      box.checked = box.name === 'focusOnly' ? prefs.focusOnly : prefs[box.name].includes(box.value)
    }
    custom.value = prefs.items.filter(name => !productNames.includes(name)).join('\n')
    form.querySelector('details').open = Boolean(form.querySelector('[name=items]:checked'))
    update()
  }
  populate(initial)
  status.textContent = ''
  form.oninput = update
  form.querySelector('button[type=button]').onclick = () => {
    populate(unrestricted())
    status.textContent = 'Save specialties to show all topics.'
  }
  form.onsubmit = async event => {
    event.preventDefault()
    const data = new FormData(form)
    try {
      const prefs = validateSpecialties({
        categories: data.getAll('categories'),
        items: [...data.getAll('items'), ...custom.value.split('\n').map(s => s.trim()).filter(Boolean)],
        focusOnly: data.has('focusOnly'),
      })
      for (const control of form.elements) control.disabled = true
      status.textContent = 'Saving specialties…'
      await save(prefs)
      populate(prefs)
      status.textContent = 'Bakery specialties saved.'
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Could not save specialties. Try again.'
    } finally {
      for (const control of form.elements) control.disabled = false
    }
  }
}
