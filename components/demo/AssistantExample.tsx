import { useState } from 'react'
import { ActionReview } from '@/components/workspace/assistant/ActionReview'
import assistantStyles from '@/components/workspace/assistant/assistant.module.css'
import { EXAMPLES, type DemoAssistant, type ExampleId } from '@/lib/demo/assistant'
import styles from './demo.module.css'

export function AssistantExample({ assistant }: { assistant: DemoAssistant }) {
  const [messages, setMessages] = useState<{ question: string; reply: string }[]>([])
  const [asking, setAsking] = useState(false)

  async function ask(id: ExampleId, question: string) {
    setAsking(true)
    let reply = 'This example couldn’t run. Reset the demo to try again.'
    try {
      reply = await assistant.ask(id)
    } catch { /* The reply above says what to do. */ }
    setMessages((current) => [...current, { question, reply }])
    setAsking(false)
  }

  return (
    <div className={`${assistantStyles.assistant} ${styles.example}`}>
      <p className={assistantStyles.notice}>
        <strong>Example conversation.</strong> These replies were written in advance and no AI runs in this demo. The review card is the real one:
        nothing changes until you confirm it.
      </p>
      <div className={styles.columns}>
        <section className={`${assistantStyles.chat} ${styles.chat}`} aria-labelledby="examples-title">
          <h2 id="examples-title">Choose a question</h2>
          <div className={styles.questions}>
            {EXAMPLES.map(({ id, question }) => (
              <button key={id} type="button" className="secondary" disabled={asking} onClick={() => void ask(id, question)}>{question}</button>
            ))}
          </div>
          <div role="log" aria-label="Example conversation" className={styles.log}>
            {messages.map(({ question, reply }, index) => (
              <div key={index}>
                <p className={styles.question}><span className="overline">You</span>{question}</p>
                <p><span className="overline">Example reply</span>{reply}</p>
              </div>
            ))}
          </div>
        </section>
        <ActionReview
          key={messages.length} session={assistant.session} threadId={messages.length ? 'demo' : null}
          responding={false} revision={messages.length} note="Confirmed changes show up in the rest of this demo. Proposals expire after five minutes."
        />
      </div>
    </div>
  )
}
