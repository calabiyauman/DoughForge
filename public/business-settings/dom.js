import { fields, linkFields } from './profile.js'

/**
 * @template {keyof HTMLElementTagNameMap} T
 * @param {T} tag
 * @returns {HTMLElementTagNameMap[T]}
 */
export function node(tag, text = '', className = '') {
  const element = document.createElement(tag)
  if (text) element.textContent = text
  if (className) element.className = className
  return element
}

export function action(text, primary = false) {
  const button = node('button', text, primary ? 'primary' : 'secondary')
  button.type = 'button'
  return button
}

export function link(text, href) {
  const anchor = node('a', text, 'bs-link')
  anchor.href = href
  return anchor
}

export function status() {
  const area = node('p')
  area.setAttribute('role', 'status')
  return area
}

/** The same box for a detail wherever it can be edited. @param {string} key */
export function fieldInput(key) {
  const [, max] = fields[key]
  const input = node(max > 300 && !linkFields.includes(key) ? 'textarea' : 'input')
  input.maxLength = Number(max)
  if (input instanceof HTMLInputElement) {
    if (key === 'phone') input.type = 'tel'
    if (key === 'email') input.type = 'email'
  }
  return input
}
