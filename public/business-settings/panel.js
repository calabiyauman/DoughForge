import { action, link, node, status } from './dom.js'
import { maxBytes, previewProfile } from './import.js'
import { pasteSources } from './profile.js'

/**
 * One place to import from. Give it `run` for a button, `href` for a link, or neither.
 * @typedef {{
 *   title: string, text: string, badge?: string, button?: string, busy?: string, href?: string,
 *   address?: string, confirms?: string,
 *   run?: (address: string) => Promise<{choices: Choice[]}>
 * }} ImportSource
 * @typedef {{name: string, notes: string[], found: ReturnType<typeof import('./import.js').collector>['found']}} Choice
 */

// Honest about what isn't there: no button, because pressing it couldn't work.
/** @type {ImportSource[]} */
export const comingSources = [
  { title: 'Google Business Profile', badge: 'Coming after approval', text: 'Google has to approve DoughForge first. For now, copy your details into “Other ways to import”.' },
  { title: 'Facebook and Instagram', badge: 'Coming after approval', text: 'Meta, which owns both, has to approve DoughForge first. For now, copy your details into “Other ways to import”.' },
]

const hints = {
  'Website / other': 'Paste one detail per line, like the example. A web address on its own adds only the link.',
  Facebook: 'Copy the About and contact details from your Page, with its web address.',
  'Google Business Profile': 'Copy your name, phone, address and hours from your profile.',
  Instagram: 'Paste your bio, @handle and links, or choose the profile file from your Instagram download.',
  TikTok: 'Paste your @handle and bio, or choose the profile file from your TikTok download.',
  Pinterest: 'Paste your profile name, @handle, description and website.',
  YouTube: 'Copy your channel details, @handle and business links.',
  vCard: 'Choose one contact card file (.vcf).',
}

function sourceCard(source, start) {
  const { title, text, badge, button, busy = 'Importing…', href, address, confirms, run } = source
  const card = node('section', '', run ? 'bs-source bs-ready' : 'bs-source')
  const heading = node('h3', title)
  if (badge) heading.append(' ', node('span', badge, 'bs-badge'))
  card.append(heading, node('p', text))
  if (href) card.append(link(button, href))
  if (!run) return card

  const info = status()
  const go = action(button, true)
  let input
  if (address !== undefined) {
    const label = node('label', 'Website address')
    input = node('input')
    // Not type="url": that would refuse "www.example.com".
    input.inputMode = 'url'
    input.autocomplete = 'url'
    input.autocapitalize = 'none'
    input.spellcheck = false
    input.placeholder = 'www.yourbakery.com'
    input.maxLength = 500
    input.value = address
    input.onkeydown = event => {
      if (event.key !== 'Enter' || event.isComposing) return
      event.preventDefault()
      go.click()
    }
    label.append(input)
    card.append(label)
  }
  go.onclick = async () => {
    if (input && !input.value.trim()) {
      info.className = 'bs-error'
      info.textContent = 'Enter your website address first.'
      input.focus()
      return
    }
    go.disabled = true
    if (input) input.disabled = true
    info.className = ''
    info.textContent = busy
    try {
      const { choices } = await run(input?.value.trim() ?? '')
      info.textContent = start(choices)
    } catch (error) {
      info.className = 'bs-error'
      info.textContent = error.message || 'That didn’t work. Try again.'
    } finally {
      go.disabled = false
      if (input) input.disabled = false
    }
  }
  card.append(go)
  if (confirms) card.append(node('small', confirms))
  card.append(info)
  return card
}

function otherWays(read, start) {
  const details = node('details', '', 'bs-other')
  const content = node('div', '', 'bs-stack')
  const source = node('select')
  source.setAttribute('aria-label', 'Where the details come from')
  for (const name of pasteSources) source.add(new Option(name, name))
  const hint = node('p')
  const paste = node('textarea')
  paste.setAttribute('aria-label', 'Your business details')
  paste.placeholder = 'Business name: Flour House\nEmail: orders@example.com\nHours: Mon–Fri 8 am–4 pm'
  paste.autocomplete = 'off'
  paste.spellcheck = false
  const file = node('input')
  file.type = 'file'
  file.accept = '.json,.jsonld,.txt,.vcf,.vcard,.html,.htm'
  const fileLabel = node('label', 'Or choose one file, up to 128 KB: a contact card, text file, saved web page or profile download')
  fileLabel.append(file)
  const next = action('Review details', true)
  const info = status()
  const showHint = () => {
    info.textContent = ''
    hint.textContent = hints[source.value]
  }
  showHint()
  const clear = () => { file.value = ''; paste.value = ''; showHint() }
  source.onchange = showHint
  paste.oninput = () => { file.value = ''; showHint() }
  file.onchange = () => { if (file.files.length) paste.value = ''; showHint() }
  next.onclick = async () => {
    const selected = file.files[0]
    next.disabled = true
    info.className = ''
    try {
      if (selected && (!/\.(json(ld)?|txt|vcf|vcard|html?)$/i.test(selected.name) || selected.size > maxBytes)) {
        throw Error('Choose one of the file types listed, up to 128 KB.')
      }
      const text = selected ? await selected.text() : paste.value
      if (selected !== file.files[0]) return
      const found = previewProfile(text, source.value, read()).map(({ key, value, source: from }) => ({ key, value, source: from }))
      info.textContent = start([{ name: source.value, notes: [], found }], clear)
    } catch (error) {
      info.className = 'bs-error'
      info.textContent = selected && error instanceof DOMException ? 'Could not read this file.' : error.message
    } finally {
      next.disabled = false
    }
  }
  const actions = node('div', '', 'bs-actions')
  actions.append(next)
  content.append(
    node('p', 'Paste your own public business details, or choose a file. Leave out passwords, customer details and follower lists. Only the details you confirm are saved.'),
    source, hint, paste, fileLabel, actions, info,
  )
  details.append(node('summary', 'Other ways to import'), content)
  return details
}

/**
 * @param {ImportSource[]} sources
 * @param {() => Record<string, string>} read
 * @param {(choices: Choice[], done?: () => void) => string} start Opens the review, or returns why there is nothing to review.
 */
export function importPanel(sources, read, start) {
  const panel = node('section', '', 'bs-import bs-stack')
  const heading = node('h2', 'Import your business details')
  heading.tabIndex = -1
  const cards = node('div', '', 'bs-sources')
  cards.append(...sources.map(source => sourceCard(source, start)))
  panel.append(heading, node('p', 'Bring in what you’ve already written somewhere else. You check everything before it’s saved.'), cards, otherWays(read, start))
  return { panel, focus: () => heading.focus() }
}
