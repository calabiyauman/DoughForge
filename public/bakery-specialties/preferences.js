// Shared by the settings form and server validation. Holiday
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

export const specialtyChoices = [...categories, 'Wedding cakes', 'Custom cakes', 'Gluten-free', 'Vegan', 'Cupcakes', 'Sourdough', 'Decorated cookies', 'Catering']

/**
 * categories, items and focusOnly choose which trend topics to look for.
 * specialties says what the bakery is known for. Older saves have no specialties.
 * @typedef {{categories: string[], items: string[], focusOnly: boolean, specialties?: string[]}} Preferences
 */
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
      Object.keys(input).some(k => !['categories', 'items', 'focusOnly', 'specialties'].includes(k)) ||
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
  const result = {
    categories: [...new Set(input.categories)],
    items: names,
    focusOnly: input.focusOnly && Boolean(input.categories.length || items.size),
  }
  if (!('specialties' in input)) return result
  return { ...result, specialties: validateKnownFor(input.specialties) }
}

/** @returns {string[]} */
function validateKnownFor(input) {
  if (!Array.isArray(input) || input.length > 30) throw Error('Choose up to 30 specialties.')
  const names = new Map()
  for (const item of input) {
    if (typeof item !== 'string' || item.length > 80 || !/[\p{L}\p{N}]/u.test(item) || /[\p{Cc}\p{Cf}<>]/u.test(item)) {
      throw Error('Use a plain specialty name of up to 80 characters.')
    }
    const name = item.normalize('NFC').trim().replace(/\s+/g, ' ')
    if (!names.has(key(name))) names.set(key(name), specialtyChoices.find(choice => key(choice) === key(name)) ?? name)
  }
  return [...names.values()]
}

/** What the bakery is known for. Older saves used their topic choices for both. @param {Preferences} prefs */
export function knownFor(prefs) {
  return prefs.specialties ?? [...prefs.categories, ...prefs.items].slice(0, 30)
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
  const mode = showAll ? 'Showing all' : prefs.focusOnly ? 'Only your topics' : 'Your topics first'
  return {
    rows: showAll ? rows : prefs.focusOnly ? matches : [...matches, ...other],
    summary: `${mode} · ${choices.join(', ')}`,
    note: matches.length ? `${matches.length} of ${rows.length} topics match.` :
      'No matching topics in these readings. Not every product is tracked.',
  }
}
