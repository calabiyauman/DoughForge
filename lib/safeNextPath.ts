// Where to go after signing in. The address comes from a link anyone can write, so only a
// path on this site is used. Everything that accepts ?next= must go through here.
export function safeNextPath(value: unknown, fallback = '/workspace'): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback
  // Browsers read "\" as "/" and drop some control characters, so neither is allowed anywhere.
  if (/[\p{Cc}\\]/u.test(value)) return fallback

  // The query and hash can't change the site, so they may hold encoded characters.
  let path = value.split(/[?#]/, 1)[0]
  try {
    for (let next = decodeURIComponent(path); next !== path; next = decodeURIComponent(path)) path = next
  } catch {
    return fallback
  }
  // Dot segments too: "/.//host" becomes "//host" once it's resolved.
  return /[\p{Cc}\\]|\/\/|\/\.\.?(\/|$)/u.test(path) ? fallback : value
}
