// Safe for the browser. People type "$9.50" or "1,200" into a form. Anything that still isn't a
// number goes to the server as typed, so it's refused instead of being saved as empty or zero.
export function typedNumber(text: string): number | string {
  const value = Number(text.replace(/[$,\s]/g, ''))
  return Number.isFinite(value) ? value : text
}

export function typedCents(dollars: string): number | string {
  const value = typedNumber(dollars)
  return typeof value === 'number' ? Math.round(value * 100) : value
}
