export class WorkspaceError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'WorkspaceError'
    this.status = status
    this.code = code
  }
}

export class WorkspaceConfigError extends WorkspaceError {
  constructor(message = 'Your workspace isn’t available right now. Please try again later.') {
    super(503, 'workspace_unconfigured', message)
    this.name = 'WorkspaceConfigError'
  }
}

export class WorkspaceAuthError extends WorkspaceError {
  constructor(message = 'Sign in to open the bakery workspace.') {
    super(401, 'unauthenticated', message)
    this.name = 'WorkspaceAuthError'
  }
}

export class WorkspaceForbiddenError extends WorkspaceError {
  constructor(message = 'You do not have access to this bakery.') {
    super(403, 'forbidden', message)
    this.name = 'WorkspaceForbiddenError'
  }
}

export class WorkspaceSuspendedError extends WorkspaceError {
  // Next.js passes this to the error page in production, where the message is hidden.
  readonly digest = 'bakery_suspended'

  constructor(message = 'DoughForge has paused this bakery. Nothing has been deleted. Contact DoughForge to get it back.') {
    super(403, 'bakery_suspended', message)
    this.name = 'WorkspaceSuspendedError'
  }
}

export class WorkspaceNotFoundError extends WorkspaceError {
  constructor(message = 'The requested bakery record was not found.') {
    super(404, 'not_found', message)
    this.name = 'WorkspaceNotFoundError'
  }
}

export class WorkspaceValidationError extends WorkspaceError {
  readonly issues: string[]

  constructor(issues: string[]) {
    super(400, 'validation_failed', issues[0] ?? 'The submitted bakery data is invalid.')
    this.name = 'WorkspaceValidationError'
    this.issues = issues
  }
}

export class WorkspaceKillSwitchError extends WorkspaceError {
  readonly surface: string

  constructor(message: string, surface: string) {
    super(503, 'kill_switch', message)
    this.name = 'WorkspaceKillSwitchError'
    this.surface = surface
  }
}

export class WorkspaceExpiredError extends WorkspaceError {
  constructor(message = 'This bakery link has expired.') {
    super(410, 'expired', message)
    this.name = 'WorkspaceExpiredError'
  }
}
