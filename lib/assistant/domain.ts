import type { EmailKind } from '@/lib/orderEmail/types'
import type { WorkspaceAction } from '@/lib/workspace/authorization'
import { WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Bakery, Membership, WorkspaceActor } from '@/lib/workspace/types'
import { isCalendarDate } from '@/lib/workspace/validation'
import type { Creative, Turn } from './creative'
import { unsafeRecord } from './safety'

export type ToolContext = { store: WorkspaceStore; actor: WorkspaceActor; membership: Membership; creative?: Creative; turn?: Turn }
export type Scope = ToolContext & { bakery: Bakery; bakeryId: string }

export function invalid(message = 'Invalid assistant tool arguments.'): never {
  throw new WorkspaceValidationError([message])
}

// Only short business labels cross the model boundary. Never use this for
// customer fields, notes, imported text, URLs or other free-form records.
export function label(value: string): string {
  return value && value.length <= 120 && !unsafeRecord(value) && !/\p{Cc}/u.test(value)
    ? value : '[redacted]'
}

// A customer's name, typed by the public. Letters only: digits or symbols could be a
// phone number, address or link, so those names stay in the workspace.
export function customerName(value: string): string | null {
  const name = value.normalize('NFC').trim()
  return /^\p{L}[\p{L}\p{M} .,'’&-]{0,79}$/u.test(name) && !unsafeRecord(name) ? name : null
}

export function own<T extends { bakeryId: string }>(bakeryId: string, rows: T[]): T[] {
  return rows.filter(row => row.bakeryId === bakeryId)
}

export function target<T extends { id: string; bakeryId: string }>(bakeryId: string, id: string, row: T | null): T {
  if (!row || row.id !== id || row.bakeryId !== bakeryId) throw new WorkspaceNotFoundError()
  return row
}

// Keep strict Responses schemas and the server-side decoder in lockstep.
type Field<T> = { schema: Record<string, unknown>; parse: (value: unknown) => T }
type Fields = Record<string, Field<unknown>>
type Parsed<F extends Fields> = { [K in keyof F]: ReturnType<F[K]['parse']> }

export function object<F extends Fields>(fields: F): Field<Parsed<F>> {
  const keys = Object.keys(fields)
  const properties = Object.fromEntries(keys.map(key => [key, fields[key].schema]))
  return {
    schema: { type: 'object', properties, required: keys, additionalProperties: false },
    parse(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)
        || ![null, Object.prototype].includes(Object.getPrototypeOf(value))
        || Object.keys(value).length !== keys.length) invalid()
      return Object.fromEntries(keys.map(key => {
        if (!Object.prototype.hasOwnProperty.call(value, key)) invalid()
        return [key, fields[key].parse((value as Record<string, unknown>)[key])]
      })) as Parsed<F>
    },
  }
}

export function nullable<T>(field: Field<T>): Field<T | null> {
  return {
    schema: { anyOf: [field.schema, { type: 'null' }] },
    parse: value => value === null ? null : field.parse(value),
  }
}

export function lines<T>(field: Field<T>, max: number): Field<T[]> {
  return {
    schema: { type: 'array', items: field.schema, minItems: 1, maxItems: max },
    parse(value) {
      if (!Array.isArray(value) || !value.length || value.length > max) invalid()
      return Array.from(value, field.parse)
    },
  }
}

export function integer(minimum = 0, maximum = 1_000_000): Field<number> {
  return {
    schema: { type: 'integer', minimum, maximum },
    parse: value => typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum
      ? value : invalid(),
  }
}

export const flag: Field<boolean> = {
  schema: { type: 'boolean' },
  parse: value => typeof value === 'boolean' ? value : invalid(),
}

export function choice<T extends string>(values: readonly T[]): Field<T> {
  return {
    schema: { type: 'string', enum: values },
    parse: value => typeof value === 'string' && values.includes(value as T) ? value as T : invalid(),
  }
}

export function text(max: number, multiline = false): Field<string> {
  return {
    schema: { type: 'string', description: `1–${max} characters; no links, contacts or secrets.` },
    parse(value) {
      if (typeof value !== 'string' || !value.trim() || value.length > max || unsafeRecord(value)
        || /\p{Cc}/u.test(multiline ? value.replace(/\n/g, '') : value)) invalid()
      return value.trim()
    },
  }
}

export const date: Field<string> = {
  schema: { type: 'string', description: 'Local date YYYY-MM-DD.' },
  parse: value => typeof value === 'string' && isCalendarDate(value) ? value : invalid(),
}

export const page: Field<number> = integer(1, 1_000)
export function paged<T>(rows: T[], number: number, size: number) {
  return {
    total: rows.length, page: number, pages: Math.max(1, Math.ceil(rows.length / size)),
    rows: rows.slice((number - 1) * size, number * size),
  }
}

export const reference: Field<string> = {
  schema: { type: 'string', description: 'Short order reference such as 3F2A91BC. At least the first 4 characters.' },
  parse: value => typeof value === 'string' && /^#?[a-zA-Z0-9-]{4,40}$/.test(value.trim()) ? value.trim() : invalid(),
}

export const id: Field<string> = {
  schema: { type: 'string', description: 'Exact record ID from a workspace read. Never guess.' },
  parse: value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : invalid(),
}

// summary goes to the long-lived audit: our own words and saved product or
// ingredient names only, never chat text, new free text or customer details.
type Plan = {
  preview: string
  summary: string
  targetId?: string
  version?: unknown
  apply: () => Promise<unknown>
}
type Definition = {
  description: string
  actions: WorkspaceAction[]
  parameters: Record<string, unknown>
  // Offered only to members without this action, who can't use the fuller tool.
  unless?: WorkspaceAction
  // Needs the outside services.
  creative?: boolean
}
export type Tool = Definition & (
  | { read: (ctx: Scope, raw: unknown) => Promise<unknown> }
  | { prepare: (ctx: Scope, raw: unknown) => Promise<Plan & { args: unknown }>; customer?: CustomerLookup; email?: (raw: unknown) => EmailKind | null }
)
// Read afresh for our own confirmation card. Never part of a proposal or audit record.
type CustomerLookup = (ctx: Scope, targetId: string) => Promise<string>

export function read<F extends Fields>(
  description: string, actions: WorkspaceAction[], fields: F,
  run: (ctx: Scope, args: Parsed<F>) => Promise<unknown>,
): Tool {
  const input = object(fields)
  return { description, actions, parameters: input.schema, read: (ctx, raw) => run(ctx, input.parse(raw)) }
}

export function write<F extends Fields>(
  description: string, actions: WorkspaceAction[], fields: F,
  plan: (ctx: Scope, args: Parsed<F>) => Promise<Plan>,
  // email names the customer email our own card may offer. The model is never told its address or text.
  { customer, unless, email }: { customer?: CustomerLookup; unless?: WorkspaceAction; email?: (args: Parsed<F>) => EmailKind | null } = {},
): Tool {
  const input = object(fields)
  return {
    description: `${description} Proposal only; requires human confirmation.`,
    actions, parameters: input.schema, customer, unless, email: email && (raw => email(input.parse(raw))),
    async prepare(ctx, raw) {
      const args = input.parse(raw)
      return { args, ...await plan(ctx, args) }
    },
  }
}
