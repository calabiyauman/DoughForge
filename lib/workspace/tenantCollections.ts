// Every collection whose rows belong to one bakery through bakeryId. Deleting or
// restoring a bakery clears them all, so add each new tenant collection here.
export const TENANT_COLLECTIONS = [
  'memberships',
  'locations',
  'campaigns',
  'ideas',
  'reminderAnswers',
  'catalog',
  'photos',
  'sales',
  'requests',
  'orderCapacityGates',
  'invoices',
  'ingredients',
  'recipes',
  'inventoryEvents',
  'analyticsEvents',
  'adSpend',
  'aiContextImports',
  'assistantThreads',
  'assistantLimits',
  'assistantAudit',
  'assistantUsage',
  'orderEmails',
  'orderEmailLimits',
  'automaticOrderEmailLimits',
  'bakeryConnections',
  'connectionStates',
  'connectionAccounts',
  'connectionAudit',
  'profileImportLimits',
  'facebookPosts',
  'inboxConversations',
  'inboxMessages',
  'inboxSends',
  'inboxPulses',
] as const

// DoughForge's own records about a bakery. Deleting the bakery removes them. Restoring a
// backup doesn't: a bakery owner must not be able to lift a suspension or raise a budget.
export const OWNER_ONLY_COLLECTIONS = ['bakeryControls', 'bakeryNotes'] as const
