import assert from 'node:assert/strict'
import test from 'node:test'
import { unsafeChat, unsafeRecord } from '@/lib/assistant/safety'

// Key-shaped values are joined at run time so scanners don't flag this file.
const key = (...parts: string[]) => parts.join('')

test('ordinary bakery text passes in chat and in saved records', () => {
  for (const value of [
    'Our secret recipe', 'Secret Garden Cake', 'Order by 2026-12-24', 'Secret Santa cookie box', 'The secret is brown butter',
    'Our secret: 2 cups of butter', 'A token of thanks', 'Gluten-free and risk-free', 'Buy 2 dozen @ $30', 'Pick up 12/24/2026 at 10:30, or 12/26/2026 at 14:00',
    'Bake 12 24 36 48 60 rolls', 'Only $1,250.00 for 100 guests', 'Order between 2026-12-20 and 2026-12-24', 'Password-protected cookie jar',
    'Bear claws and pinwheels', 'Rolling pin 2026', 'Authorised for 40 loaves', 'Crème brûlée tart 🥧', 'Batch 2026-12-24 needs 1200 g flour',
    'Chocolate-chip-and-sea-salt-cookies', 'Task-force tasting', 'API stands for apple pie, iced',
  ]) {
    assert.equal(unsafeChat(value), false, `chat: ${value}`)
    assert.equal(unsafeRecord(value), false, `record: ${value}`)
  }
})

test('credentials, payment numbers and contact details still fail in both', () => {
  for (const value of [
    key('sk', '-proj-abcdefghijklmnop1234'), key('sk', '_live_abcdefghijkl1234'), key('ghp', '_abcdefghijklmnop1234'), key('xoxb', '-1234567890-abcdef'),
    key('AKIA', 'IOSFODNN7EXAMPLE'), key('AIza', 'SyA1234567890abcdefghijk'), key('eyJ', 'hbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc'),
    key('-----BEGIN ', 'PRIVATE KEY-----'), 'api key: not-a-key', 'API key is abc', 'password: hunter2', 'my password is flour', 'password hunter22',
    'passcode = 1234', 'client secret: abc123', 'secret=abcdefgh', 'secret: a1b2c3d4', 'token is 9f8e7d6c', 'Bearer abc.def.ghi123', 'Authorization: Basic abc',
    'mongodb+srv://user:pass@host', 'postgres://user:pass@host/db', 'cvv 123', 'PIN is 4321', key('a1b2c3d4e5f6', 'a7b8c9d0e1f2a3b4c5d6e7f8'),
    '4111 1111 1111 1111', '4111-1111-1111-1111', '4111111111111111', '3782 822463 10005', '4 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1', '４１１１ １１１１ １１１１ １１１１',
    '123-45-6789', '617-555-1234', '(617) 555-1234', '617.555.1234', '555-111-2233', '+44 20 7946 0958', '6175551234',
    'Call 617-555-1234 by 2026-12-24', 'customer@example.test', 'cus\u200btomer@example.test', 'https://example.test/x',
  ]) {
    assert.equal(unsafeChat(value), true, `chat: ${value}`)
    assert.equal(unsafeRecord(value), true, `record: ${value}`)
  }
})

test('saved records also refuse handles, web addresses, markup, short phone numbers and hidden characters', () => {
  for (const value of ['Follow @littleloaves', 'littleloaves.com', 'www.littleloaves', '<b>Sale</b>', 'Call 555-1234', 'Hidden\u202Ename', 'Zero\u200bwidth', 'Order 1234567']) {
    assert.equal(unsafeRecord(value), true, value)
  }
})
