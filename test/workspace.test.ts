/** Workspace-browser adapter tests. */

import assert from 'node:assert/strict'
import test from 'node:test'
import type { ClientContextLike } from '../src/client/context.ts'
import { resolveWorkspaceBrowser } from '../src/client/workspace.ts'

function contextWithEntries(entries: readonly unknown[]): ClientContextLike {
  return {
    slots: {
      inject: () => undefined,
      register: () => undefined,
      entries: () => entries as never,
    },
    inject: () => undefined,
    effect: () => undefined,
  }
}

test('resolveWorkspaceBrowser finds the injected workspace open face', () => {
  const open = (): void => {}
  const unarchiveSession = async (): Promise<void> => {}
  const ctx = contextWithEntries([
    { inject: () => ({ unrelated: true }) },
    { inject: () => ({ open, unarchiveSession }) },
  ])
  const face = resolveWorkspaceBrowser(ctx)
  assert.equal(typeof face?.open, 'function')
  assert.equal(face?.unarchiveSession, unarchiveSession)
})

test('resolveWorkspaceBrowser skips faces without open and missing entries', () => {
  assert.equal(resolveWorkspaceBrowser(contextWithEntries([])), undefined)
  assert.equal(resolveWorkspaceBrowser(contextWithEntries([{}, { inject: () => ({ open: 'no' }) }])), undefined)
})

test('resolveWorkspaceBrowser ignores an inject face that throws', () => {
  const ctx = contextWithEntries([
    { inject: () => { throw new Error('render-only face') } },
    { inject: () => ({ open: () => {} }) },
  ])
  assert.equal(typeof resolveWorkspaceBrowser(ctx)?.open, 'function')
})
