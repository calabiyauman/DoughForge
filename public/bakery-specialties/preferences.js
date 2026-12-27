// Shared by Studio, the authenticated editor and server validation. Holiday
// readings don't carry categories, so list the known product pairings here.
export const products = {
  Bread: ['Bagels', 'Sourdough', 'Easter bread', 'Hot cross bun'],
  Cakes: ['Carrot cake', 'Cheesecake', 'Cupcakes', 'Shortcake'],
  Cookies: ['Chocolate chip cookies', 'Gingerbread', 'Macarons'],
  Desserts: ['Brownies', 'Tiramisu'],
  Pastries: ['Cinnamon rolls', 'Croissants'],
  Pies: ['Apple pie', 'Pecan pie', 'Pumpkin pie'],
}
export const categories = Object.keys(products)
export const productNames = Object.values(products).flat().sort()

/** @typedef {{categories: string[], items: string[], focusOnly: boolean}} Preferences */
/** @returns {Preferences} */
export const unrestricted = () => ({ categories: [], items: [], focusOnly: false })

const key = name => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
const known = new Map()
for (const [category, names] of Object.entries(products)) {
  for (const name of names) {
    const product = { category, name }
    known.set(key(name), product)
    // Include singular / plural forms of these specific English product names.
    known.set(key(name.endsWith('s') ? name.slice(0, -1) : name + 's'), product)
  }
}
const canonical = name => known.get(key(name))?.name ?? key(name)

/** @returns {Preferences} */
export function validateSpecialties(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !['categories', 'items', 'focusOnly'].includes(k)) ||
      typeof input.focusOnly !== 'boolean' || !Array.isArray(input.categories) ||
      input.categories.length > categories.length || input.categories.some(c => !categories.includes(c)) ||
      !Array.isArray(input.items) || input.items.length > productNames.length + 20) {
    throw Error('Check your specialty selections.')
  }
  const items = new Map()
  for (const item of input.items) {
    if (typeof item !== 'string' || item.length > 80 || !/[\p{L}\p{N}]/u.test(item) ||
        /[\p{Cc}\p{Cf}<>]/u.test(item)) {
      throw Error('Use a plain product name of up to 80 characters per line.')
    }
    const name = item.normalize('NFC').trim().replace(/\s+/g, ' ')
    items.set(canonical(name), known.get(key(name))?.name ?? name)
  }
  const names = [...items.values()]
  if (names.filter(n => !productNames.includes(n)).length > 20) throw Error('Enter up to 20 custom products.')
  return {
    categories: [...new Set(input.categories)],
    items: names,
    focusOnly: input.focusOnly && Boolean(input.categories.length || items.size),
  }
}

/**
 * Keep source rows and their existing sort order within each group. Membership
 * in a category is not inferred from partial words like "cake" in "cupcake".
 * @template {{name: string, category?: string}} T
 * @param {T[]} rows
 * @param {Preferences} prefs
 */
export function recommend(rows, prefs, showAll = false) {
  const choices = [...prefs.categories, ...prefs.items]
  if (!choices.length) return { rows, summary: '', note: '' }
  const selected = new Set(prefs.items.map(canonical))
  const matches = []
  const other = []
  for (const row of rows) {
    const category = row.category ?? known.get(key(row.name))?.category
    const match = selected.has(canonical(row.name)) || (category && prefs.categories.includes(category))
    if (match) matches.push(row)
    else other.push(row)
  }
  const mode = showAll ? 'Showing all' : prefs.focusOnly ? 'Specialties only' : 'Specialties first'
  return {
    rows: showAll ? rows : prefs.focusOnly ? matches : [...matches, ...other],
    summary: `${mode} · ${choices.join(', ')}`,
    note: matches.length ? `${matches.length} of ${rows.length} topics match.` :
      'No matching topics in these readings. Not every product is tracked.',
  }
}
