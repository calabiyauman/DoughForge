// Shared by the server and the browser.
export const SETUP_STEPS = [
  { id: 'profile', title: 'Bakery profile', text: 'Your name, locations, hours and goals.', href: '/workspace/onboarding' },
  { id: 'details', title: 'Business and contact details', text: 'Import your listing or type your phone, email and address.', href: '/workspace/settings' },
  { id: 'specialties', title: 'Specialties and topics', text: 'What you’re known for, and the trends you want to follow.', href: '/workspace/settings#bakery-specialties' },
  { id: 'connections', title: 'Connected Accounts', text: 'Connect Square, Facebook or Instagram, or see how to bring in your other tools.', href: '/workspace/connections' },
  { id: 'products', title: 'Products', text: 'Add what you sell, or pick a trending idea.', href: '/workspace/products' },
  { id: 'sales', title: 'Sales history', text: 'Import sales from your register or a spreadsheet.', href: '/workspace/sales/import' },
] as const

export type SetupStepId = (typeof SETUP_STEPS)[number]['id']
export type SetupState = { active: boolean; done: SetupStepId[]; skipped: SetupStepId[] }
export type SetupStep = { id: SetupStepId; title: string; text: string; href: string; status: 'done' | 'skipped' | 'todo' }
export type SetupView = { active: boolean; steps: SetupStep[]; finished: number; next: SetupStepId | null }

export const isSetupStep = (value: unknown): value is SetupStepId => SETUP_STEPS.some(({ id }) => id === value)

export function setupHref(id: SetupStepId): string {
  const step = SETUP_STEPS.find(entry => entry.id === id)!
  const [path, hash] = step.href.split('#')
  return `${path}?setup=${id}${hash ? `#${hash}` : ''}`
}

export function setupView(state: SetupState, detected: readonly SetupStepId[]): SetupView {
  const steps = SETUP_STEPS.map((step): SetupStep => ({
    ...step,
    status: state.done.includes(step.id) || detected.includes(step.id) ? 'done' : state.skipped.includes(step.id) ? 'skipped' : 'todo',
  }))
  const finished = steps.filter(({ status }) => status !== 'todo').length
  return { active: state.active, steps, finished, next: steps.find(({ status }) => status === 'todo')?.id ?? null }
}

export type SetupChange =
  | { action: 'done' | 'skip' | 'reopen'; step: SetupStepId }
  | { action: 'finish' | 'start' }

export function readSetupChange(body: unknown): SetupChange | null {
  if (!body || typeof body !== 'object') return null
  const { action, step } = body as Record<string, unknown>
  if (action === 'finish' || action === 'start') return { action }
  if ((action === 'done' || action === 'skip' || action === 'reopen') && isSetupStep(step)) return { action, step }
  return null
}

export function changeSetup(state: SetupState, change: SetupChange): SetupState {
  switch (change.action) {
    case 'finish': return { ...state, active: false }
    case 'start': return { ...state, active: true }
    case 'done':
    case 'skip':
    case 'reopen': {
      const done = state.done.filter(id => id !== change.step)
      const skipped = state.skipped.filter(id => id !== change.step)
      if (change.action === 'done') done.push(change.step)
      if (change.action === 'skip') skipped.push(change.step)
      return { ...state, done, skipped }
    }
    default: {
      const exhaustive: never = change
      return exhaustive
    }
  }
}
