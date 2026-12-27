import { mountEditor } from './editor.js'
import { demoSources } from './sample.js'

// Keep the original studio form as a fallback and reuse its current preference controls.
customElements.define('demo-business-settings', class extends HTMLElement {
  connectedCallback() {
    queueMicrotask(() => {
      if (!this.isConnected || online) return
      const original = this.querySelector('form.panel')
      if (!original) return
      const preferences = document.createElement('section')
      preferences.className = 'bs-grid'
      const heading = document.createElement('h2')
      heading.textContent = 'Studio preferences'
      preferences.append(heading)
      for (const child of [...original.children]) {
        if (!child.matches('button') && !child.querySelector('[name=name],[name=owner]')) preferences.append(child)
      }
      const initial = {
        values: { ...state.businessProfile?.values, name: state.name, contact: state.owner },
        sources: state.businessProfile?.sources || {},
      }
      mountEditor(this, initial, async (profile, form) => {
        // An import saves only the details that were confirmed.
        const data = form && new FormData(form)
        if (data) for (const control of preferences.querySelectorAll('[name]')) state[control.name] = data.get(control.name)
        state.name = profile.values.name
        state.owner = profile.values.contact
        state.businessProfile = profile
        delete state.snooze['Weekly specials-1']
        save()
        await saving
        notifyUser(form ? 'Preferences saved in this browser' : 'Details saved in this browser')
      }, { sources: demoSources, preferences })
    })
  }
})
