import OpenAI from 'openai'
import { NO_REASONING, TEXT_MODEL } from '@/lib/openaiModels'
import { allowDemoAi, demoVisitor, readDemoQuestion } from '@/lib/demo/publicAi'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const fail = (error: string, status: number) => Response.json({ error }, { status })

export async function POST(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || request.headers.get('sec-fetch-site') === 'cross-site') {
    return fail('Ask from the demo.', 403)
  }
  if (!allowDemoAi(`assistant:${demoVisitor(request)}`)) return fail('That’s enough questions for now. Try again in a little while.', 429)
  if (!process.env.OPENAI_API_KEY?.trim()) return fail('The demo assistant is unavailable right now.', 503)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return fail('Ask a question about the sample bakery.', 400)
  }
  const input = readDemoQuestion(body)
  if (!input) return fail('Ask a question about the sample bakery.', 400)

  try {
    const client = new OpenAI({ timeout: 20_000, maxRetries: 0 })
    const response = await client.responses.create({
      model: TEXT_MODEL,
      reasoning: NO_REASONING,
      store: false,
      max_output_tokens: 350,
      instructions: 'You are DoughForge, helping someone try a made-up bakery called Sample Street Bakery. Answer only from the bakery notes, in plain sentences with no markdown. Use the numbers in those notes. When you give a sales number, say it covers the last 7 days. Do not invent sales, orders or stock. Do not ask for customer emails, phone numbers or payment details. Price minus product cost is not profit. Keep the reply under 80 words. If they ask to change an order, a price or stock, say what you can prepare and that nothing changes until they confirm the card. If the notes do not cover the question, say so and suggest a question the notes can answer.',
      input: [
        { role: 'user', content: `Bakery notes:\n${input.brief}` },
        ...input.history.flatMap((turn) => [
          { role: 'user' as const, content: turn.question },
          { role: 'assistant' as const, content: turn.reply },
        ]),
        { role: 'user', content: input.question },
      ],
    })
    const reply = response.output_text?.replace(/\*\*/g, '').trim()
    if (!reply) return fail('The demo assistant couldn’t answer just now. Try again.', 502)
    return Response.json({ reply }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return fail('The demo assistant couldn’t answer just now. Try again.', 502)
  }
}
