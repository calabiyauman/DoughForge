// On its own so the admin log can list these without loading the booking code.
export const DEMO_ADMIN_ACTIONS = ['save-demo-settings', 'set-demo-time', 'cancel-demo', 'finish-demo', 'note-demo'] as const
export type DemoAdminAction = (typeof DEMO_ADMIN_ACTIONS)[number]
