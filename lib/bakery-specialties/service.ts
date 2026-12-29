import type { Db } from 'mongodb'
import { assertMembershipAction, roleAllows } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { ignoreSuccessfulWriteConcern } from '@/lib/workspace/mongoWrite'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { unrestricted, validateSpecialties } from '@/public/bakery-specialties/preferences.js'

type Access = Pick<WorkspaceStore, 'findMembershipsByUser' | 'getBakery'>
type Saved = { revision: number; preferences: ReturnType<typeof validateSpecialties> }
type Tenant = { _id: string; id: string; bakerySpecialties?: Saved }

// Independent revision: a listing import or an unrelated profile save must never
// reset recommendation choices. Tenant deletion removes both sets of settings.
export function specialtyStore(db: Db) {
  const tenants = db.collection<Tenant>('bakeries')
  return {
    async read(id: string): Promise<Saved> {
      const doc = await tenants.findOne({ id }, { projection: { bakerySpecialties: 1 } })
      if (!doc) throw new WorkspaceNotFoundError()
      const saved = doc.bakerySpecialties
      return saved ? { revision: saved.revision, preferences: validateSpecialties(saved.preferences) }
        : { revision: 0, preferences: unrestricted() }
    },
    async write(id: string, { revision, preferences }: Saved): Promise<Saved> {
      const saved = { revision: revision + 1, preferences }
      const result = await ignoreSuccessfulWriteConcern(tenants.updateOne(
        { id, 'bakerySpecialties.revision': revision === 0 ? { $exists: false } : revision },
        { $set: { bakerySpecialties: saved } },
      ), null)
      const matched = result ? result.matchedCount === 1
        : (await tenants.findOne({ id }, { projection: { bakerySpecialties: 1 } }))?.bakerySpecialties?.revision === saved.revision
      if (!matched) {
        throw new WorkspaceError(409, 'specialties_changed', 'Specialties changed elsewhere. Reload before saving.')
      }
      return saved
    },
  }
}

function parseUpdate(input: unknown, bakeryId: string): Saved {
  if (!input || typeof input !== 'object' || !('bakeryId' in input) || input.bakeryId !== bakeryId) {
    throw new WorkspaceForbiddenError()
  }
  if (!('preferences' in input) || !('revision' in input) || Object.keys(input).length !== 3 ||
      typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision) || input.revision < 0) {
    throw new WorkspaceValidationError(['Submit only specialties and their revision.'])
  }
  try {
    return { revision: input.revision, preferences: validateSpecialties(input.preferences) }
  } catch (error) {
    throw new WorkspaceValidationError([error instanceof Error ? error.message : 'Check your specialties.'])
  }
}

export async function bakerySpecialties(
  access: Access, settings: ReturnType<typeof specialtyStore>, actor: WorkspaceActor | null,
  update?: { body: unknown },
) {
  if (!actor?.userId) throw new WorkspaceAuthError()
  const [member] = await access.findMembershipsByUser(actor.userId)
  if (!member || member.userId !== actor.userId) throw new WorkspaceForbiddenError()
  assertMembershipAction(member, member.bakeryId, update ? 'update-bakery' : 'read-bakery')
  const bakery = await access.getBakery(member.bakeryId)
  if (!bakery?.onboardingComplete || bakery.id !== member.bakeryId) throw new WorkspaceNotFoundError()
  const saved = update ? await settings.write(bakery.id, parseUpdate(update.body, bakery.id))
    : await settings.read(bakery.id)
  return { bakeryId: bakery.id, editable: roleAllows(member.role, 'update-bakery'), ...saved }
}
