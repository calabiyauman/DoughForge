import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { workspaceStyles } from '../components/workspace/workspace.css'

test('shared stylesheets reach the page unescaped, so ">" selectors work before React loads', () => {
  assert.match(workspaceStyles, />/)
  assert.doesNotMatch(workspaceStyles, /<\//)
  const chrome = readFileSync('components/brand/AppChrome.tsx', 'utf8')
  assert.match(chrome, /<style dangerouslySetInnerHTML=\{\{ __html: styles \}\} \/>/)
  assert.doesNotMatch(chrome, /<style>/)
})
