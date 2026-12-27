import { MemoryEmailLog } from '@/lib/orderEmail/log'
import {
  changeOrderStatus, listOrderEmails, previewOrderEmail, sendOrderEmail, type OrderEmails,
} from '@/lib/orderEmail/service'
import { EMAIL_KINDS, type EmailStatus } from '@/lib/orderEmail/types'
import { todayItems } from '@/lib/workspace/dailyWork'
import { WorkspaceError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { parseSalesImportInput } from '@/lib/workspace/salesImport'
import {
  addCatalogItem, addIngredient, approveCampaignDraft, confirmSalesImport, generateCampaignDraft, getBakeryReport, getProductionList,
  getWorkspaceSnapshot, previewSalesImport, recordIngredientPurchase, recordIngredientWaste, saveCampaignDraft, saveRecipe,
  updateCatalogItem, updateIngredient,
} from '@/lib/workspace/service'
import {
  parseCampaignDraftInput, parseCatalogItemInput, parseIngredientInput, parseInventoryEventInput, parseMarketingDraftInput,
  parseProductionDate, parseProductionLocationId, parseRecipeInput, parseRequestStatus, parseStockCorrection,
} from '@/lib/workspace/validation'
import { createSampleBakery, DEMO_ACTOR, DEMO_REPLY_TO, DEMO_SENDER, type SampleBakery } from './sample'

// The public demo's whole backend. It runs in the visitor's tab, on the same rules as the
// signed-in workspace but with an in-memory store. Never add a network call, a session or
// a server import here: tests/public-demo.test.ts checks for them.

export type DemoWorld = SampleBakery & { emails: OrderEmails }

export async function createDemoWorld(now?: Date): Promise<DemoWorld> {
  const sample = await createSampleBakery(now)
  return {
    ...sample,
    emails: {
      // Accepts every email and does nothing with it.
      channel: { from: DEMO_SENDER, dailyLimit: 1_000, provider: { send: async () => ({ state: 'sent', messageId: 'demo' }) } },
      log: new MemoryEmailLog(sample.store),
      contactEmail: async () => DEMO_REPLY_TO,
    },
  }
}

export function demoEmailStatus(status: EmailStatus): EmailStatus {
  return status.state === 'sent' ? { ...status, message: 'Demo only. No real email was sent.' } : status
}

export async function readDemo({ store, emails, membership, today }: DemoWorld) {
  const snapshot = await getWorkspaceSnapshot(store, DEMO_ACTOR)
  if (!snapshot) throw new WorkspaceNotFoundError()
  const results = await listOrderEmails(emails, membership.bakeryId)
  return {
    // The store hands out its own arrays, so copy before React compares them.
    snapshot: structuredClone(snapshot),
    report: await getBakeryReport(store, DEMO_ACTOR),
    production: await getProductionList(store, DEMO_ACTOR),
    emailResults: Object.fromEntries(Object.entries(results).map(([key, status]) => [key, demoEmailStatus(status)])),
    todo: todayItems({ ...snapshot, role: snapshot.membership.role, today }),
  }
}

export type DemoView = Awaited<ReturnType<typeof readDemo>>

function parseKind(value: unknown) {
  const kind = EMAIL_KINDS.find((entry) => entry === value)
  if (!kind) throw new WorkspaceValidationError(['Choose the confirmed or ready email.'])
  return kind
}

// Follows the routes in app/api/workspace that the demo's components use.
async function answer({ store, emails }: DemoWorld, method: string, url: URL, body: Record<string, unknown>): Promise<unknown> {
  const [area, id = '', action = ''] = url.pathname.replace('/api/workspace/', '').split('/')
  const actor = DEMO_ACTOR
  switch (`${method} ${area}`) {
    case 'PATCH requests':
      return changeOrderStatus(store, actor, async () => emails, id, parseRequestStatus(body.status), { fingerprint: body.emailFingerprint })
    case 'GET requests':
      return { preview: await previewOrderEmail(store, actor, emails, { orderId: id, kind: parseKind(url.searchParams.get('kind')) }) }
    case 'POST requests':
      return {
        email: await sendOrderEmail(store, actor, emails, { orderId: id, kind: parseKind(body.kind) }, {
          fingerprint: body.fingerprint, acceptDuplicate: body.acceptDuplicate,
        }),
      }
    case 'GET production':
      return {
        production: await getProductionList(
          store, actor, parseProductionDate(url.searchParams.get('date')), undefined, parseProductionLocationId(url.searchParams.get('locationId'))
        ),
      }
    case 'POST ingredients': return { ingredient: await addIngredient(store, actor, parseIngredientInput(body)) }
    case 'PATCH ingredients':
      return updateIngredient(store, actor, id, parseIngredientInput(body), undefined, undefined, parseStockCorrection(body))
    case 'POST recipes': return { recipe: await saveRecipe(store, actor, parseRecipeInput(body)) }
    case 'POST inventory':
      if (id === 'waste') return recordIngredientWaste(store, actor, parseInventoryEventInput(body, 'waste'))
      if (id === 'purchase') return recordIngredientPurchase(store, actor, parseInventoryEventInput(body, 'purchase'))
      break
    case 'POST catalog': return { item: await addCatalogItem(store, actor, parseCatalogItemInput(body)) }
    case 'PATCH catalog': {
      const expected = typeof body.expectedUpdatedAt === 'string' ? { updatedAt: body.expectedUpdatedAt } : undefined
      return { item: await updateCatalogItem(store, actor, id, parseCatalogItemInput(body), undefined, expected) }
    }
    case 'POST photos': throw new WorkspaceValidationError(['Photo uploads are turned off in the demo.'])
    case 'POST campaigns':
      if (action === 'approve') return { campaign: await approveCampaignDraft(store, actor, id) }
      if (id === 'generate') return generateCampaignDraft(store, actor, parseMarketingDraftInput(body))
      if (!id) return { campaign: await saveCampaignDraft(store, actor, parseCampaignDraftInput(body)) }
      break
    case 'POST sales': {
      const input = parseSalesImportInput(body)
      if (id === 'preview') return { preview: await previewSalesImport(store, actor, input) }
      const { sales, skipped } = await confirmSalesImport(store, actor, input)
      return { imported: sales.length, skipped, sales: sales.slice(0, 50) }
    }
  }
  throw new WorkspaceNotFoundError('This isn’t part of the demo.')
}

function reply(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })
}

// Stands in for fetch in the workspace components. Nothing leaves the tab.
export async function demoRequest(world: DemoWorld, url: string, init: RequestInit = {}): Promise<Response> {
  try {
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : {}
    // Copied, so a component can't change a saved record by holding on to it.
    return reply(await answer(world, init.method ?? 'GET', new URL(url, 'https://demo.invalid'), body as Record<string, unknown>))
  } catch (error) {
    if (error instanceof WorkspaceError) return reply({ error: error.message, code: error.code }, error.status)
    return reply({ error: 'The demo couldn’t do that. Reset it to start again.' }, 500)
  }
}
