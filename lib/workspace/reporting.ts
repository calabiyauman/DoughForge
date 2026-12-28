import { LEFT_AFTER_COST } from '@/lib/workspace/productCost'
import { formatCents } from '@/lib/workspace/sales'
import type {
  AdSpendRecord,
  Bakery,
  Campaign,
  CatalogItem,
  DateSpan,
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
  'Estimated hours saved = (campaign drafts saved × 0.25) + (distinct dates with confirmed, ready, or completed orders × 0.50) + (completed orders × 0.20). This is an estimate, not measured time.'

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

// First and last day in the records, so every total can say what it covers.
function daysCovered(days: Array<{ from: string; to: string }>): DateSpan | null {
  if (!days.length) return null
  return days.reduce((span, day) => ({ from: day.from < span.from ? day.from : span.from, to: day.to > span.to ? day.to : span.to }))
}

function catalogById(catalog: CatalogItem[]): Map<string, CatalogItem> {
  return new Map(catalog.map((item) => [item.id, item]))
}

function catalogByName(catalog: CatalogItem[]): Map<string, CatalogItem> {
  const mapped = new Map<string, CatalogItem>()
  // The first of two products with the same name, as in salesReport.ts.
  for (const item of catalog) {
    if (!mapped.has(normalizeName(item.name))) mapped.set(normalizeName(item.name), item)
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
      contributionNote: 'No product cost saved.',
    }
  }
  // Refunds have a negative quantity, so they give back both the revenue and the cost of the sale.
  const lineCostCents = Math.round(costCents * quantity)
  return {
    source,
    name,
    quantity,
    revenueCents,
    costCents: lineCostCents,
    contributionCents: revenueCents - lineCostCents,
    contributionStatus: 'ok',
    contributionNote: `Uses the product cost saved now, ${formatCents(costCents)} each.`,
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
  // Refunds can bring a real total to zero or below; that is still a result, not missing data.
  const hasRevenue = profitLines.some((line) => line.revenueCents !== 0)
  const contributionStatus = contributionStatusFor(knownLines.length > 0, missingCostLines.length > 0, hasRevenue)
  const contributionCents = contributionStatus === 'ok' ? knownContributionCents : null
  const uncostedRevenueCents = missingCostLines.reduce((total, line) => total + line.revenueCents, 0)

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
  if (!hasRevenue) {
    unavailable.push('No completed orders or imported sales yet.')
  }
  const adSpendCents = adSpend.reduce((total, record) => total + record.amountCents, 0)
  const adSpendStatus: LocalReportAdSpendStatus = 'ok'

  return {
    generatedForDate: today,
    timezone: bakery.timezone,
    covers: {
      importedSales: daysCovered(sales.map((row) => ({ from: row.periodStart ?? row.soldOn, to: row.soldOn }))),
      completedOrders: daysCovered(requests.filter(({ status }) => status === 'completed').map(({ preferredDate }) => ({ from: preferredDate, to: preferredDate }))),
      adSpend: daysCovered(adSpend.map(({ spentOn }) => ({ from: spentOn, to: spentOn }))),
    },
    profit: {
      uncostedRevenueCents,
      completedRequestItemRevenueCents,
      completedRequestDeliveryFeeCents,
      importedSalesRevenueCents,
      itemRevenueCents,
      contributionCents,
      knownContributionCents,
      contributionStatus,
      contributionNote: contributionStatus === 'ok'
        ? `${formatCents(contributionCents ?? 0)} ${LEFT_AFTER_COST}, from ${formatCents(knownRevenueCents)} in sales.`
        : contributionStatus === 'partial'
          ? `${formatCents(knownContributionCents ?? 0)} ${LEFT_AFTER_COST}, from the ${formatCents(knownRevenueCents)} in sales with a product cost saved. The other ${formatCents(uncostedRevenueCents)} has no product cost saved, so it isn’t in that number.`
          : hasRevenue ? 'Add what each product costs to make to see what’s left after product cost.' : 'No sales yet.',
      lines: profitLines,
    },
    adSpend: {
      status: adSpendStatus,
      cents: adSpendCents,
      recordCount: adSpend.length,
      note: adSpend.length === 0
        ? 'No ad spend recorded yet. Only what you enter yourself is counted.'
        : `Ad spend is $${(adSpendCents / 100).toFixed(2)} from ${adSpend.length} record${adSpend.length === 1 ? '' : 's'}. Only what you enter yourself is counted.`,
    },
    repeatSales: {
      repeatCustomerCount: repeatCustomers.length,
      repeatOrderCount: repeatCustomers.reduce((total, customer) => total + customer.orderCount, 0),
      customers: repeatCustomers,
      importedSalesNote: 'Sales files don’t say who the customer was, so repeat customers come from DoughForge orders only.',
    },
    lostOrders: {
      declinedCount: declinedRequests.length,
      waitlistedNeverConfirmedCount: waitlistedNeverConfirmed.length,
      capacityRejectedCount: waitlistedNeverConfirmed.length,
      lostOrderCount: lostRequests.length,
      note: 'Missed orders are requests you declined, plus waitlisted ones you never confirmed. Requests over your daily limit go on the waitlist.',
    },
    hoursSaved: {
      campaignDraftsSaved,
      productionListDates,
      completedOrders,
      estimatedHoursSaved,
      formula: HOURS_SAVED_FORMULA,
      note: 'Production-list dates are the days with confirmed, ready or completed orders.',
    },
    unavailable,
  }
}
