// The bakery-notes importer reads zip files with zlib. The public demo doesn't offer it.
export function inflateRawSync(): never {
  throw new Error('Zip files aren’t available in the demo.')
}
