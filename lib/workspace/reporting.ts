import type {
  AdSpendRecord,
  Bakery,
  Campaign,
  CatalogItem,
  LocalBakeryReport,
  LocalReportAdSpendStatus,
  LocalReportContributionStatus,
  LocalReportProfitLine,
  RequestStatus,
  SalesRow,
  ShopRequest,
} from '@/lib/workspace/types'

export const HOURS_SAVED_PER_CAMPAIGN_DRAFT = 0.25
export const HOURS_SAVED_PER_PRODUCTION_LIST_DATE = 0.5
export const HOURS_SAVED_PER_COMPLETED_ORDER = 0.2

export const HOURS_SAVED_FORMULA =
  'Estimated hours saved = (campaign drafts saved × 0.25) + (distinct dates with confirmed, ready, or completed orders × 0.50) + (completed orders × 0.20). This is a local planning estimate, not measured bakery time.'

function calendarDateInTimeZone(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase()
}

function requestCountsTowardRepeatSales(status: RequestStatus): boolean {
  switch (status) {
    case 'confirmed':
    case 'ready':
    case 'completed':
      return true
    case 'waitlisted':
    case 'requested':
    case 'declined':
      return false
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

function requestIsLostOrder(status: RequestStatus): boolean {
  switch (status) {
    case 'declined':
    case 'waitlisted':
      return true
    case 'requested':
    case 'confirmed':
    case 'ready':
    case 'completed':
      return false
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

function requestCountsTowardProductionList(status: RequestStatus): boolean {
  switch (status) {
    case 'confirmed':
    case 'ready':
    case 'completed':
      return true
    case 'waitlisted':
    case 'requested':
    case 'declined':
      return false
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

function catalogById(catalog: CatalogItem[]): Map<string, CatalogItem> {
  return new Map(catalog.map((item) => [item.id, item]))
}

function catalogByName(catalog: CatalogItem[]): Map<string, CatalogItem> {
  const mapped = new Map<string, CatalogItem>()
  for (const item of catalog) {
    mapped.set(normalizeName(item.name), item)
  }
  return mapped
}

function contributionStatusFor(knownCost: boolean, missingCost: boolean, hasRevenue: boolean): LocalReportContributionStatus {
  if (!hasRevenue) return 'unavailable'
  if (knownCost && missingCost) return 'partial'
  if (knownCost) return 'ok'
  return 'unavailable'
}

function profitLine(
  source: LocalReportProfitLine['source'],
  name: string,
  quantity: number,
  revenueCents: number,
  costCents: number | null
): LocalReportProfitLine {
  if (costCents == null) {
    return {
      source,
      name,
      quantity,
      revenueCents,
      costCents: null,
      contributionCents: null,
      contributionStatus: 'unavailable',
      contributionNote: 'Contribution unavailable because item cost is not recorded.',
    }
  }
  const lineCostCents = costCents * quantity
  return {
    source,
    name,
    quantity,
    revenueCents,
    costCents: lineCostCents,
    contributionCents: revenueCents - lineCostCents,
    contributionStatus: 'ok',
    contributionNote: `Contribution uses recorded catalog cost of $${(costCents / 100).toFixed(2)} per item.`,
  }
}

export function buildLocalBakeryReport(
  bakery: Bakery,
  catalog: CatalogItem[],
  sales: SalesRow[],
  requests: ShopRequest[],
  campaigns: Campaign[],
  now: Date = new Date(),
  adSpend: AdSpendRecord[] = []
): LocalBakeryReport {
  const today = calendarDateInTimeZone(now, bakery.timezone)
  const byId = catalogById(catalog)
  const byName = catalogByName(catalog)

  const repeatCounts = new Map<string, { email: string; customerNames: Set<string>; orderCount: number }>()
  for (const request of requests) {
    if (!requestCountsTowardRepeatSales(request.status)) continue
    const email = normalizeEmail(request.email)
    if (!email) continue
    const current = repeatCounts.get(email) ?? { email, customerNames: new Set<string>(), orderCount: 0 }
    current.orderCount += 1
    if (request.customerName.trim()) current.customerNames.add(request.customerName.trim())
    repeatCounts.set(email, current)
  }
  const repeatCustomers = [...repeatCounts.values()]
    .filter((entry) => entry.orderCount > 1)
    .map((entry) => ({
      email: entry.email,
      customerNames: [...entry.customerNames],
      orderCount: entry.orderCount,
    }))
    .sort((left, right) => right.orderCount - left.orderCount || left.email.localeCompare(right.email))

  const declinedRequests = requests.filter((request) => request.status === 'declined')
  const waitlistedNeverConfirmed = requests.filter((request) => request.status === 'waitlisted')
  const lostRequests = requests.filter((request) => requestIsLostOrder(request.status))

  const profitLines: LocalReportProfitLine[] = []
  let completedRequestItemRevenueCents = 0
  let completedRequestDeliveryFeeCents = 0
  let importedSalesRevenueCents = 0

  for (const request of requests) {
    if (request.status !== 'completed') continue
    completedRequestItemRevenueCents += request.estimatedSubtotalCents
    completedRequestDeliveryFeeCents += request.estimatedDeliveryFeeCents
    for (const line of request.items) {
      const item = byId.get(line.catalogItemId) ?? byName.get(normalizeName(line.name)) ?? null
      profitLines.push(profitLine(
        'completed_request',
        line.name,
        line.quantity,
        line.unitPriceCents * line.quantity,
        item?.costCents ?? null
      ))
    }
  }

  for (const row of sales) {
    importedSalesRevenueCents += row.revenueCents
    const item = byName.get(normalizeName(row.itemName)) ?? null
    profitLines.push(profitLine(
      'imported_sale',
      row.itemName,
      row.quantity,
      row.revenueCents,
      item?.costCents ?? null
    ))
  }

  const knownLines = profitLines.filter((line) => line.contributionStatus === 'ok')
  const missingCostLines = profitLines.filter((line) => line.contributionStatus === 'unavailable')
  const knownRevenueCents = knownLines.reduce((total, line) => total + line.revenueCents, 0)
  const knownCostCents = knownLines.reduce((total, line) => total + (line.costCents ?? 0), 0)
  const knownContributionCents = knownLines.length > 0 ? knownRevenueCents - knownCostCents : null
  const itemRevenueCents = completedRequestItemRevenueCents + importedSalesRevenueCents
  const contributionStatus = contributionStatusFor(knownLines.length > 0, missingCostLines.length > 0, itemRevenueCents > 0)
  const contributionCents = contributionStatus === 'ok' ? knownContributionCents : null

  const campaignDraftsSaved = campaigns.length
  const productionListDates = new Set(
    requests.filter((request) => requestCountsTowardProductionList(request.status)).map((request) => request.preferredDate)
  ).size
  const completedOrders = requests.filter((request) => request.status === 'completed').length
  const estimatedHoursSaved = Number((
    campaignDraftsSaved * HOURS_SAVED_PER_CAMPAIGN_DRAFT
    + productionListDates * HOURS_SAVED_PER_PRODUCTION_LIST_DATE
    + completedOrders * HOURS_SAVED_PER_COMPLETED_ORDER
  ).toFixed(2))

  const unavailable: string[] = []
  if (itemRevenueCents === 0) {
    unavailable.push('No completed requests or imported sales are available for profit yet.')
  }
  if (missingCostLines.length > 0) {
    unavailable.push('Contribution stays unavailable for sales whose catalog cost is not recorded.')
  }
  if (catalog.every((item) => item.costCents == null) && itemRevenueCents > 0) {
    unavailable.push('No catalog item has a recorded cost, so contribution is unavailable.')
  }
  const adSpendCents = adSpend.reduce((total, record) => total + record.amountCents, 0)
  const adSpendStatus: LocalReportAdSpendStatus = 'ok'
  unavailable.push('Imported sales rows do not include customer emails, so repeat sales use confirmed, ready, and completed request emails only.')
  unavailable.push('Capacity overflow is stored as a waitlisted request. There is no separate capacity-rejection record.')

  return {
    generatedForDate: today,
    timezone: bakery.timezone,
    profit: {
      completedRequestItemRevenueCents,
      completedRequestDeliveryFeeCents,
      importedSalesRevenueCents,
      itemRevenueCents,
      contributionCents,
      knownContributionCents,
      contributionStatus,
      contributionNote: contributionStatus === 'ok'
        ? `Estimated item contribution is $${((contributionCents ?? 0) / 100).toFixed(2)} from recorded catalog cost and completed or imported item revenue.`
        : contributionStatus === 'partial'
          ? `Known contribution on costed items is $${((knownContributionCents ?? 0) / 100).toFixed(2)}. Overall contribution stays unavailable because some items have no recorded cost.`
          : 'Contribution unavailable because item cost is not recorded for these sales.',
      lines: profitLines,
    },
    adSpend: {
      status: adSpendStatus,
      cents: adSpendCents,
      recordCount: adSpend.length,
      note: adSpend.length === 0
        ? 'No local ad spend is recorded. Ad platforms are not connected, and this total uses only bakery-entered records.'
        : `Local ad spend is $${(adSpendCents / 100).toFixed(2)} from ${adSpend.length} bakery-entered record${adSpend.length === 1 ? '' : 's'}. Ad platforms are not connected.`,
    },
    repeatSales: {
      repeatCustomerCount: repeatCustomers.length,
      repeatOrderCount: repeatCustomers.reduce((total, customer) => total + customer.orderCount, 0),
      customers: repeatCustomers,
      importedSalesNote: 'Imported sales rows do not include customer emails, so they are omitted from repeat-sale identity.',
    },
    lostOrders: {
      declinedCount: declinedRequests.length,
      waitlistedNeverConfirmedCount: waitlistedNeverConfirmed.length,
      capacityRejectedCount: waitlistedNeverConfirmed.length,
      lostOrderCount: lostRequests.length,
      note: 'Lost orders are declined requests plus waitlisted requests that never became confirmed. Capacity overflow is stored as waitlisted.',
    },
    hoursSaved: {
      campaignDraftsSaved,
      productionListDates,
      completedOrders,
      estimatedHoursSaved,
      formula: HOURS_SAVED_FORMULA,
      note: 'Production lists are generated on demand and are not stored, so the estimate uses distinct dates with confirmed, ready, or completed orders. This is not a measured time study.',
    },
    unavailable,
  }
}
