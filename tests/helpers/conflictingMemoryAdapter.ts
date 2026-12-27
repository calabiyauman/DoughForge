import type { BetterAuthOptions } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'

type Row = Record<string, unknown>
export type MemoryDb = Record<string, Row[]>

// Better Auth's in-memory adapter gives each transaction its own copy and never checks for
// conflicts, so two overlapping ones can both use up the same row. MongoDB refuses the
// second write and its driver runs that transaction again on fresh data. This does the same:
// if a row this transaction changed or removed was changed or removed meanwhile, start again.
export function conflictingMemoryAdapter(db: MemoryDb) {
  return (options: BetterAuthOptions): ReturnType<ReturnType<typeof memoryAdapter>> => {
    const live = memoryAdapter(db)(options)
    return {
      ...live,
      async transaction(run) {
        for (;;) {
          const before = structuredClone(db)
          const copy = structuredClone(db)
          const result = await run(memoryAdapter(copy)(options))
          // Nothing below waits, so no other transaction can commit in between.
          if (commit(db, before, copy)) return result
        }
      },
    }
  }
}

function commit(db: MemoryDb, before: MemoryDb, copy: MemoryDb): boolean {
  const same = (a: Row | undefined, b: Row | undefined) => JSON.stringify(a) === JSON.stringify(b)
  const find = (rows: Row[], id: unknown) => rows.find(row => row.id === id)
  const touched = Object.keys(before).map(model => ({
    model, rows: before[model].filter(row => !same(row, find(copy[model], row.id))),
  }))
  if (touched.some(({ model, rows }) => rows.some(row => !same(row, find(db[model], row.id))))) return false
  for (const { model, rows } of touched) {
    db[model] = [
      ...db[model].flatMap((row): Row[] => {
        if (!find(rows, row.id)) return [row]
        const changed = find(copy[model], row.id)
        return changed ? [changed] : []
      }),
      ...copy[model].filter(row => !find(before[model], row.id)),
    ]
  }
  return true
}