// The parts of node:crypto that lib/workspace uses, for the public demo's browser bundle.
// Hashes here only detect changes within one tab. next.config.js swaps this in for client
// builds only, so servers keep the real module. Checked against it in tests/public-demo.test.ts.

export function randomUUID(): string {
  // crypto.randomUUID is missing on plain-HTTP pages.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return hex(bytes).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const PRIMES = Array.from({ length: 312 }, (_, index) => index).filter((n) => {
  for (let divisor = 2; divisor * divisor <= n; divisor++) if (n % divisor === 0) return false
  return n > 1
})
const fraction = (value: number) => Math.floor((value % 1) * 2 ** 32)
const ROUND = PRIMES.map((prime) => fraction(Math.cbrt(prime)))
const START = PRIMES.slice(0, 8).map((prime) => fraction(Math.sqrt(prime)))
const rotate = (word: number, by: number) => (word >>> by) | (word << (32 - by))

function sha256(text: string): string {
  const input = new TextEncoder().encode(text)
  const bytes = new Uint8Array(Math.ceil((input.length + 9) / 64) * 64)
  bytes.set(input)
  bytes[input.length] = 0x80
  const view = new DataView(bytes.buffer)
  view.setUint32(bytes.length - 8, Math.floor(input.length / 2 ** 29))
  view.setUint32(bytes.length - 4, input.length << 3)

  const state = START.slice()
  const words = new Array<number>(64)
  for (let block = 0; block < bytes.length; block += 64) {
    let [a, b, c, d, e, f, g, h] = state
    for (let i = 0; i < 64; i++) {
      if (i < 16) words[i] = view.getUint32(block + i * 4)
      else {
        const [x, y] = [words[i - 15], words[i - 2]]
        words[i] = (words[i - 16] + words[i - 7]
          + (rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)) + (rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10))) | 0
      }
      const first = (h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + ROUND[i] + words[i]) | 0
      const second = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
      ;[a, b, c, d, e, f, g, h] = [(first + second) | 0, a, b, c, (d + first) | 0, e, f, g]
    }
    ;[a, b, c, d, e, f, g, h].forEach((word, index) => { state[index] = (state[index] + word) | 0 })
  }
  return state.map((word) => (word >>> 0).toString(16).padStart(8, '0')).join('')
}

export function createHash(algorithm: 'sha256') {
  if (algorithm !== 'sha256') throw new Error('Only sha256 is available in the demo.')
  let text = ''
  const hash = {
    update(value: string) {
      text += value
      return hash
    },
    digest(encoding: 'hex') {
      if (encoding !== 'hex') throw new Error('Only hex is available in the demo.')
      return sha256(text)
    },
  }
  return hash
}
