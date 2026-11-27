import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SessionRowView } from '../src/shared/types.ts'
import { formatBytes, formatCount, formatDateTime, truncate } from '../src/client/format.ts'
import { createTranslator, errorForCode } from '../src/client/locales.ts'
import {
  filterRows,
  isAllSelected,
  NO_PROJECT_KEY,
  projectKeyOf,
  projectLabelOf,
  projectOptions,
  pruneSelection,
  selectedBytes,
  toggleSelection,
} from '../src/client/settings-logic.ts'

function row(overrides: Partial<SessionRowView> & { id: string }): SessionRowView {
  return {
    id: overrides.id,
    title: overrides.title ?? overrides.id,
    displayTitle: overrides.displayTitle ?? overrides.title ?? overrides.id,
    createdAt: overrides.createdAt ?? 1_700_000_000_000,
    updatedAt: overrides.updatedAt ?? 1_700_000_000_000,
    sizeBytes: overrides.sizeBytes ?? 100,
    childCount: overrides.childCount ?? 0,
    childBytes: overrides.childBytes ?? 0,
    archived: overrides.archived ?? false,
    pinned: overrides.pinned ?? false,
    live: overrides.live ?? false,
    running: overrides.running ?? false,
    deletable: overrides.deletable ?? true,
    ...overrides.cwd === undefined ? {} : { cwd: overrides.cwd },
    ...overrides.blockedReason === undefined ? {} : { blockedReason: overrides.blockedReason },
  }
}

test('filterRows searches titles, then applies filter and sort', () => {
  const rows = [
    row({ id: 'a', title: 'Alpha', cwd: 'E:/work/alpha', updatedAt: 3, sizeBytes: 300 }),
    row({ id: 'b', title: 'Beta', cwd: 'E:/work/beta', updatedAt: 2, sizeBytes: 100, archived: true }),
    row({ id: 'c', title: 'Gamma', updatedAt: 1, sizeBytes: 200, deletable: false, blockedReason: 'live' }),
  ]
  assert.deepEqual(filterRows(rows, 'beta', 'all', 'updated', 'en').map(item => item.id), ['b'])
  assert.deepEqual(filterRows(rows, 'ALPHA', 'all', 'updated', 'en').map(item => item.id), ['a'])
  assert.deepEqual(filterRows(rows, 'work/beta', 'all', 'updated', 'en'), [])
  assert.deepEqual(filterRows(rows, 'c', 'all', 'updated', 'en'), [])
  assert.deepEqual(filterRows(rows, '', 'deletable', 'updated', 'en').map(item => item.id), ['a', 'b'])
  assert.deepEqual(filterRows(rows, '', 'archived', 'updated', 'en').map(item => item.id), ['b'])
  assert.deepEqual(filterRows(rows, '', 'blocked', 'updated', 'en').map(item => item.id), ['c'])
  assert.deepEqual(filterRows(rows, '', 'all', 'size', 'en').map(item => item.id), ['a', 'c', 'b'])
  assert.deepEqual(filterRows(rows, '', 'all', 'title', 'en').map(item => item.id), ['a', 'b', 'c'])
  assert.deepEqual(filterRows(rows, '', 'all', 'updated', 'en').map(item => item.id), ['a', 'b', 'c'])
})

test('selection helpers prune, toggle, and sum only deletable rows', () => {
  const rows = [
    row({ id: 'a', sizeBytes: 100 }),
    row({ id: 'b', sizeBytes: 200, deletable: false, blockedReason: 'live' }),
    row({ id: 'c', sizeBytes: 300 }),
  ]
  const selected = toggleSelection(toggleSelection(new Set<string>(), 'a', true), 'c', true)
  assert.deepEqual([...selected], ['a', 'c'])
  assert.equal(selectedBytes(rows, selected), 400)
  assert.equal(isAllSelected(rows.filter(item => item.deletable), selected), true)
  assert.equal(isAllSelected(rows, selected), false)
  assert.deepEqual([...pruneSelection(new Set(['a', 'b', 'missing']), rows)], ['a'])
})

test('project helpers group by cwd and keep duplicate basenames distinct', () => {
  const rows = [
    row({ id: 'a', cwd: 'E:/work/alpha' }),
    row({ id: 'b', cwd: 'E:/work/alpha' }),
    row({ id: 'c', cwd: 'E:/other/alpha' }),
    row({ id: 'd' }),
  ]
  assert.equal(projectKeyOf(rows[0]!), 'E:/work/alpha')
  assert.equal(projectKeyOf(rows[3]!), NO_PROJECT_KEY)
  assert.equal(projectLabelOf(NO_PROJECT_KEY), '')
  assert.equal(projectLabelOf('E:/work/alpha'), 'alpha')
  const options = projectOptions(rows)
  assert.equal(options.length, 3)
  assert.deepEqual(options.find(option => option.key === 'E:/work/alpha'), {
    key: 'E:/work/alpha', label: 'work/alpha', count: 2,
  })
  assert.deepEqual(options.find(option => option.key === 'E:/other/alpha'), {
    key: 'E:/other/alpha', label: 'other/alpha', count: 1,
  })
  assert.equal(options[options.length - 1]?.key, NO_PROJECT_KEY)
  assert.deepEqual(
    filterRows(rows, '', 'all', 'updated', 'en', 'E:/work/alpha').map(item => item.id),
    ['a', 'b'],
  )
  assert.deepEqual(
    filterRows(rows, '', 'all', 'updated', 'en', NO_PROJECT_KEY).map(item => item.id),
    ['d'],
  )
})

test('formatBytes uses binary units without noisy decimals', () => {
  assert.equal(formatBytes(0, 'en'), '0 B')
  assert.equal(formatBytes(1023, 'en'), '1,023 B')
  assert.equal(formatBytes(1536, 'en'), '1.5 KB')
  assert.equal(formatBytes(1024 * 1024, 'en'), '1 MB')
  assert.equal(formatBytes(1024 * 1024 * 1024, 'en'), '1 GB')
})

test('formatCount and truncate are locale-aware and bounded', () => {
  assert.equal(formatCount(1234, 'en'), '1,234')
  assert.equal(truncate('abcdef', 4), 'abc…')
  assert.equal(truncate('abc', 4), 'abc')
  assert.equal(truncate('abcdef', 0), '')
  assert.notEqual(formatDateTime(0, 'en'), '')
  assert.match(formatDateTime(Date.UTC(2023, 0, 1), 'en'), /2023/u)
})

test('translator substitutes placeholders and maps result codes', () => {
  const zh = createTranslator('zh')
  assert.match(zh('selected', { n: 3 }), /3/u)
  assert.equal(zh('errorLive'), '该会话当前已打开，请切换到其他会话后再试。')
  assert.equal(errorForCode('live', zh), zh('errorLive'))
  assert.equal(errorForCode('child-live', zh), zh('errorChildLive'))
  assert.equal(errorForCode('unknown', zh), zh('errorGeneric'))
  const en = createTranslator('en')
  assert.equal(en('confirmTrash'), 'Move to trash')
})
