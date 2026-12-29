// The two forms on the Business details page save each other's unsaved changes.
export type SettingsPart = { dirty: () => boolean; saveIfDirty: () => Promise<void> }

const parts = new Map<string, SettingsPart>()

export const SETTINGS_SAVED = 'doughforge:settings-saved'

export function registerSettingsPart(name: string, part: SettingsPart) {
  parts.set(name, part)
  return () => { if (parts.get(name) === part) parts.delete(name) }
}

export async function saveOtherSettings(name: string) {
  for (const [other, part] of parts) if (other !== name) await part.saveIfDirty()
}

export async function saveAllSettings() {
  for (const part of parts.values()) await part.saveIfDirty()
}

export function announceSettingsSaved() {
  window.dispatchEvent(new Event(SETTINGS_SAVED))
}
