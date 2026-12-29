import type { Area } from '@/lib/workspace/areas'

type Starter = { area: Area; label: string; prompt: string; tools: readonly string[]; pages: readonly string[] }

// Stands in for the home page of a bakery with no products yet.
const NEW_BAKERY = 'new-bakery'
const KITCHEN = ['/workspace/kitchen', '/workspace/kitchen/ingredients', '/workspace/kitchen/recipes', '/workspace/kitchen/recipe-lab', '/workspace/kitchen/history']
const ORDERS = ['/workspace/shop', '/workspace/shop/invoices']

// Starter questions. Each one names the tools it needs, so members only see
// questions the assistant can act on for their role. The area sets its color and icon.
export const SUGGESTIONS: readonly Starter[] = [
  {
    area: 'products', label: 'Add a product', prompt: 'I want to add a product. Help me work out the recipe, cost and price.',
    tools: ['propose_product'], pages: ['/workspace/products', NEW_BAKERY],
  },
  {
    area: 'products', label: 'Look over my products', prompt: 'Which of my products have no cost or description yet?',
    tools: ['list_catalog'], pages: ['/workspace/products', '/workspace/products/cutter'],
  },
  {
    area: 'kitchen', label: 'See what to make today', prompt: 'What do we need to make for today’s confirmed orders?',
    tools: ['get_production'], pages: ['/workspace', '/workspace/kitchen'],
  },
  {
    area: 'kitchen', label: 'Check for shortages', prompt: 'Will we run short of any ingredients for tomorrow’s orders?',
    tools: ['get_production', 'list_inventory'], pages: KITCHEN,
  },
  {
    area: 'orders', label: 'Review new requests', prompt: 'Which order requests are waiting for a reply?',
    tools: ['list_orders'], pages: ['/workspace', ...ORDERS],
  },
  {
    area: 'orders', label: 'Confirm an order', prompt: 'List the new order requests so I can choose one to confirm.',
    tools: ['list_orders', 'propose_order_change'], pages: ORDERS,
  },
  {
    area: 'orders', label: 'Mark an order ready', prompt: 'List today’s confirmed orders so I can choose one to mark ready.',
    tools: ['list_orders', 'propose_order_ready'], pages: ORDERS,
  },
  {
    area: 'marketing', label: 'Draft a promotion', prompt: 'Suggest a product to feature this weekend and prepare a campaign draft for it.',
    tools: ['list_catalog', 'propose_campaign_draft'], pages: ['/workspace', '/workspace/campaigns', '/workspace/calendar', '/workspace/photos', '/workspace/trends', '/workspace/context'],
  },
  {
    area: 'kitchen', label: 'Record a delivery or waste', prompt: 'I need to record an ingredient purchase or waste. Ask me for the details.',
    tools: ['list_inventory', 'propose_stock_change'], pages: KITCHEN,
  },
  {
    area: 'kitchen', label: 'Record waste', prompt: 'I need to record ingredient waste. Ask me for the details.',
    tools: ['list_inventory', 'propose_waste'], pages: KITCHEN,
  },
  {
    area: 'sales', label: 'See what sold', prompt: 'Which products sold best in the last 30 days?',
    tools: ['get_sales'], pages: ['/workspace', '/workspace/sales', '/workspace/sales/import', '/workspace/connections'],
  },
  {
    area: 'marketing', label: 'Plan for holidays', prompt: 'Which upcoming holidays should my bakery plan for?',
    tools: ['get_trends'], pages: ['/workspace/trends', '/workspace/campaigns', '/workspace/calendar', NEW_BAKERY],
  },
  {
    area: 'marketing', label: 'See what’s trending', prompt: 'What bakery items are trending right now that I could make?',
    tools: ['get_public_trends'], pages: ['/workspace/trends', '/workspace/products', '/workspace/campaigns', NEW_BAKERY],
  },
  {
    area: 'marketing', label: 'Create an image', prompt: 'Create a social media image for my bakery.',
    tools: ['generate_image'], pages: ['/workspace/photos', '/workspace/campaigns'],
  },
  {
    area: 'general', label: 'Check my bakery details', prompt: 'What hours, locations and weekly goals are saved for my bakery?',
    tools: ['get_bakery_profile'],
    pages: ['/workspace/onboarding', '/workspace/settings', '/workspace/site', '/workspace/support', NEW_BAKERY],
  },
]

export type Suggestion = Omit<Starter, 'tools'>

export function suggestionsFor(toolNames: string[]): Suggestion[] {
  return SUGGESTIONS.filter(({ tools }) => tools.every(tool => toolNames.includes(tool)))
    .map(({ area, label, prompt, pages }) => ({ area, label, prompt, pages }))
}

// This page's questions first, then the home page's.
export function pickSuggestions(suggestions: Suggestion[], pathname: string, { most = 3, newBakery = false } = {}): Suggestion[] {
  const on = (path: string) => suggestions.filter(({ pages }) => pages.includes(path))
  return Array.from(new Set([...(newBakery ? on(NEW_BAKERY) : []), ...on(pathname), ...on('/workspace')])).slice(0, most)
}
