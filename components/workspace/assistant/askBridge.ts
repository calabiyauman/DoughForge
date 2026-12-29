export const ASK_EVENT = 'doughforge:ask'

let waiting: string | null = null

export function askAssistant(prompt: string) {
  waiting = prompt
  document.getElementById('ask')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  window.dispatchEvent(new Event(ASK_EVENT))
}

export function takeAsk(): string | null {
  const prompt = waiting
  waiting = null
  return prompt
}
