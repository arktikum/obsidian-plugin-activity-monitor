import assert from 'node:assert/strict'
import { describe, it } from 'vitest'

import type { CpuOwner } from '../src/cpuUsage.ts'

import { DEFAULT_SORT, getNextSort, type Sort, type SortableRow, sortRows } from '../src/usageSort.ts'

const row = (owner: CpuOwner, name: string, timeMicros: number, memory: number | null): SortableRow => ({
  usage: { owner, sharesNormalized: [], currentShareNormalized: timeMicros / 100, totalTimeMicros: timeMicros },
  name,
  memory,
})
const plugin = (name: string, timeMicros: number, memory: number | null): SortableRow =>
  row({ type: 'plugin', id: name }, name, timeMicros, memory)

const ROWS = [
  row({ type: 'idle' }, 'Idle', 90, null),
  plugin('Tasks', 2, 30),
  row({ type: 'obsidian' }, 'Obsidian', 4, 7),
  plugin('calendar', 3, 10),
  plugin('Dataview', 1, 20),
]
const getNames = (sort: Sort): string[] => sortRows(ROWS, sort).map(({ name }) => name)

describe('sortRows', () => {
  it('sorts the plugins and the rest separately in both directions', () => {
    for (const column of ['current', 'total'] as const) {
      assert.deepEqual(getNames({ column, direction: 'descending' }), [
        'calendar',
        'Tasks',
        'Dataview',
        'Idle',
        'Obsidian',
      ])
      assert.deepEqual(getNames({ column, direction: 'ascending' }), [
        'Dataview',
        'Tasks',
        'calendar',
        'Obsidian',
        'Idle',
      ])
    }
  })

  it('ignores the case of the names', () => {
    assert.deepEqual(getNames({ column: 'name', direction: 'ascending' }), [
      'calendar',
      'Dataview',
      'Tasks',
      'Idle',
      'Obsidian',
    ])
  })

  it('has the unknown memory last in both directions', () => {
    assert.deepEqual(getNames({ column: 'memory', direction: 'descending' }).slice(3), ['Obsidian', 'Idle'])
    assert.deepEqual(getNames({ column: 'memory', direction: 'ascending' }).slice(3), ['Obsidian', 'Idle'])
  })
})

describe('getNextSort', () => {
  it('starts with the highest numbers and the first names, then reverses', () => {
    assert.deepEqual(getNextSort(DEFAULT_SORT, 'current'), { column: 'current', direction: 'ascending' })
    assert.deepEqual(getNextSort(DEFAULT_SORT, 'total'), { column: 'total', direction: 'descending' })
    assert.deepEqual(getNextSort(DEFAULT_SORT, 'name'), { column: 'name', direction: 'ascending' })
  })
})
