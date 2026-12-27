import { collector } from '@/public/business-settings/import.js'
import { readHours } from '@/public/business-settings/hours.js'
import { fields } from '@/public/business-settings/profile.js'
import { decodeEntities } from './html'

// One value to review. `from` says where in the source it was. `unsure` means a person has to correct it.
export type Found = ReturnType<typeof collector>['found'][number]
// One business to choose from: a website, or one of several locations.
export interface ImportChoice {
  name: string
  found: Found[]
  notes: string[]
}

type Field = keyof typeof fields

// Long descriptions are cut at the end of a sentence where possible. The user sees and can edit the result.
function shorten(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  return sentence > max / 2 ? cut.slice(0, sentence + 1) : `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).trimEnd()}…`
}

function plainText(raw: string): string {
  return decodeEntities(raw.slice(0, 8000).replace(/<[^<>]*>/g, ' ')).replace(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069<>]/g, ' ')
}

// Cleans what a provider or page sent, then passes it through the same checks as anything typed by hand.
export function listing(source: string) {
  const { found, suggest } = collector(source)
  function add(key: Field | 'handle', raw: string, from?: string) {
    const detail = from ? { from } : {}
    switch (key) {
      case 'hours': {
        const { text, sure } = readHours(plainText(raw))
        suggest(key, sure ? text : text.slice(0, Number(fields.hours[1])), sure ? detail : { ...detail, unsure: true })
        break
      }
      case 'about':
      case 'services':
      case 'ordering': suggest(key, shorten(plainText(raw).replace(/\s+/g, ' ').trim(), Number(fields[key][1])), detail); break
      case 'phone': suggest(key, plainText(raw).replace(/\s*(?:ext\.?|x|#)\s*\d+\s*$/i, ''), detail); break
      default: suggest(key, plainText(raw), detail)
    }
  }
  // Unclear hours are only worth showing when nothing clearer turned up.
  function results(): Found[] {
    const clearHours = found.some(({ key, unsure }) => key === 'hours' && !unsure)
    return found.filter(({ key, unsure }) => key !== 'hours' || !unsure || !clearHours)
  }
  return { add, results }
}
