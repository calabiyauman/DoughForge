// A backstop for likely credentials, payment numbers and contact details, not
// complete redaction. Match the shape of a real value: words such as "secret",
// "token" and "order by 2026-12-24" are ordinary bakery text.

const credentials = [
  /\b(?:sk|pk|rk)[-_][a-z0-9][a-z0-9_-]{7,}/i,
  /\b(?:gh[oprsu]_[a-z0-9]{8,}|github_pat_\w{8,}|xox[abeprs]-[a-z0-9-]{8,})/i,
  /\b(?:(?:AKIA|ASIA)[0-9A-Z]{16}\b|AIza[\w-]{20,}|eyJ[\w-]{8,}\.[\w-]{8,})/,
  /-----BEGIN [A-Z ]+-----/,
  /\b(?:pass(?:word|code|phrase)|pwd|(?:api|access|private|secret|signing)[ _-]?key|client[ _-]?secret|auth(?:orization)?(?:[ _-](?:token|code|header))?)\s*(?:[:=]|\bis\b)\s*\S/i,
  /\b(?:password|passcode|passphrase|(?:api|access|private|secret)[ _-]?key)\s+(?=\S*\d)\S{4,}/i,
  /\b(?:secret|token)\s*(?:[:=]|\bis\b)\s*["']?(?=[^\s"']*\d)[^\s"']{6,}/i,
  /\b(?:secret|token)=\S{6,}/i,
  /\bbearer\s+(?=\S*[\d._-])[a-z0-9._~+/=-]{8,}/i,
  /\b(?:cvv|cvc|cv2)2?\b\D{0,6}\d{3,4}\b/i,
  /\bpin\b(?: code| number)?\s*(?:[:=]|\bis\b)\s*\d{4,8}\b/i,
  // Long unbroken values that mix letters and digits.
  /(?<![a-z0-9])(?=[a-z_+/=]*\d)(?=[\d_+/=]*[a-z])[a-z0-9_+/=]{32,}/i,
  /(?<![a-z0-9])(?=[a-z_-]*\d)[a-z0-9_=-]{45,}/i,
]
const links = /\b[a-z][a-z0-9+.-]*:\/\//i
const email = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
const recordOnly = /@\s?[a-z_]|[<>]|www\.|[a-z0-9-]+\.[a-z]{2,}\b|\b\d{3}[ .-]\d{4}\b|\d{7,}/i
const hidden = /[\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u
const phones = /(?<!\d)(?:\+?\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]*\d{3}[ .-]*\d{4}(?!\d)|\+\d[\d ().-]{7,}\d/
const taxId = /(?<!\d)\d{3}-\d{2}-\d{4}(?!\d)/

// Dates, times and prices are long runs of digits that are never contact details.
const ordinaryNumbers = /(?<![\d-])\d{4}-\d{1,2}-\d{1,2}(?:T[\d:.]+Z?)?(?![\d-])|(?<![\d/])\d{1,2}\/\d{1,2}(?:\/(?:\d{4}|\d{2}))?(?![\d/])|(?<![\d:])\d{1,2}:\d{2}(?::\d{2})?(?![\d:])|[$€£]\s?\d{1,3}(?:(?:,\d{3})+|\d{0,4})(?:\.\d{1,2})?(?![\d,-])/g

function validCard(text: string): boolean {
  let sum = 0
  Array.from(text.replace(/\D/g, '')).reverse().forEach((digit, index) => {
    const value = Number(digit) * (index % 2 ? 2 : 1)
    sum += value > 9 ? value - 9 : value
  })
  return sum % 10 === 0
}

function hasPrivateNumber(text: string): boolean {
  const numbers = text.replace(ordinaryNumbers, ' ~ ')
  return taxId.test(numbers) || phones.test(numbers) || /\d{9,}/.test(numbers)
    || (numbers.match(/(?<!\d)[2-6](?:[ .-]*\d){12,18}(?!\d)/g) ?? []).some(validCard)
}

// Chat messages, before they are stored or sent to the model, and model replies.
export function unsafeChat(value: string): boolean {
  const text = value.normalize('NFKC').replace(/\p{Cf}/gu, '')
  return links.test(text) || email.test(text) || credentials.some(pattern => pattern.test(text)) || hasPrivateNumber(text)
}

// Short business labels and text saved to a record: also no handles, web addresses, markup or hidden characters.
export function unsafeRecord(value: string): boolean {
  const text = value.normalize('NFKC')
  return hidden.test(value) || unsafeChat(value) || recordOnly.test(text.replace(ordinaryNumbers, ' ~ '))
}
