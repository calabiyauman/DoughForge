import type { Db } from 'mongodb'
import { BAKERY_CONTROLS, type BakeryControls } from './suspension'

export const MAX_BUDGET_USD = 10_000

// takeTurn in lib/assistant/mongo.ts checks bakeryBudgetUsd before every message. If that
// ever stops, set this to false so the admin pages say a saved budget isn't enforced.
export const AI_BUDGET_ENFORCED: boolean = true

// Null means the bakery has no budget of its own, so the standard one applies.
export async function bakeryBudgetUsd(db: Db, bakeryId: string): Promise<number | null> {
  return (await db.collection<BakeryControls>(BAKERY_CONTROLS).findOne({ _id: bakeryId }))?.monthlyBudgetUsd ?? null
}

export async function setBakeryBudget(db: Db, bakeryId: string, monthlyBudgetUsd: number | null): Promise<void> {
  await db.collection<BakeryControls>(BAKERY_CONTROLS).updateOne(
    { _id: bakeryId },
    { $set: { bakeryId, monthlyBudgetUsd }, $setOnInsert: { suspended: false, changedAt: new Date() } },
    { upsert: true }
  )
}
