import type { SettingsStore } from '@/lib/business-settings/store'
import { assertMembershipAction } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { readHours } from '@/public/business-settings/hours.js'
import { validateProfile } from '@/public/business-settings/profile.js'

export type AccessStore = Pick<WorkspaceStore, 'findMembershipsByUser' | 'getBakery'>

export async function resolveBakery(store: AccessStore, actor: WorkspaceActor | null) {
  if (!actor?.userId) throw new WorkspaceAuthError()
  const [member] = await store.findMembershipsByUser(actor.userId)
  if (!member) throw new WorkspaceNotFoundError()
  if (member.userId !== actor.userId) throw new WorkspaceForbiddenError()
  assertMembershipAction(member, member.bakeryId, 'update-bakery')
  const bakery = await store.getBakery(member.bakeryId)
  if (!bakery?.onboardingComplete || bakery.id !== member.bakeryId) throw new WorkspaceNotFoundError()
  return bakery
}

export async function loadSettings(store: AccessStore, settings: SettingsStore, actor: WorkspaceActor | null) {
  const bakery = await resolveBakery(store, actor)
  const saved = await settings.read(bakery.id)
  // Seed the first draft only. These are listing details, not scheduling or shop overrides.
  const values = {
    name: bakery.name,
    hours: readHours(bakery.hours.map(h => `${h.day}: ${h.closed ? 'Closed' : `${h.open}–${h.close}`}`).join('\n')).text,
    notice: `${bakery.defaultLeadTimeHours} hours`,
  }
  return {
    bakeryId: bakery.id,
    revision: saved?.revision ?? 0,
    profile: saved?.profile ?? { values, sources: {} },
  }
}

export async function saveSettings(store: AccessStore, settings: SettingsStore, actor: WorkspaceActor | null, input: unknown) {
  const bakery = await resolveBakery(store, actor)
  if (!input || typeof input !== 'object' || !('bakeryId' in input) || input.bakeryId !== bakery.id) {
    throw new WorkspaceForbiddenError()
  }
  if (!('revision' in input) || typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision)
    || input.revision < 0 || !('profile' in input) || Object.keys(input).length !== 3) {
    throw new WorkspaceValidationError(['Submit only the reviewed business profile and its revision.'])
  }
  let profile
  try {
    profile = validateProfile(input.profile)
  } catch (error) {
    throw new WorkspaceValidationError([error instanceof Error ? error.message : 'Check your business profile.'])
  }
  return settings.write(bakery.id, input.revision, profile)
}

export async function readSettingsRequest(request: Request): Promise<unknown> {
  const invalid = () => new WorkspaceValidationError(['Send a JSON profile up to 32 KB.'])
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '') ||
      !request.body || Number(request.headers.get('content-length')) > 32768) throw invalid()
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 32768) {
      await reader.cancel()
      throw invalid()
    }
    text += decoder.decode(value, { stream: true })
  }
  try { return JSON.parse(text + decoder.decode()) } catch { throw invalid() }
}
