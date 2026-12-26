export function normalizeMongoUri(uri: string): string {
  try {
    const parsed = new URL(uri)
    if (parsed.searchParams.get('w') === 'major') {
      parsed.searchParams.set('w', 'majority')
    }
    return parsed.toString()
  } catch {
    return uri.replace(/([?&]w=)major(?=&|$)/i, '$1majority')
  }
}
