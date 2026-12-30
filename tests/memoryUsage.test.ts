import assert from 'node:assert/strict'
import { describe, it } from 'vitest'

import { getMemoryUsage, type HeapProfileNode } from '../src/memoryUsage.ts'

const node = (url: string, selfSize: number, children: HeapProfileNode[] = []): HeapProfileNode => ({
  callFrame: { url },
  selfSize,
  children,
})

describe('getMemoryUsage', () => {
  it('gives the memory to the nearest plugin that called the code', () => {
    const head = node('', 1, [
      node('app://obsidian.md/app.js', 2, [
        node('plugin:dataview', 10, [node('app://obsidian.md/app.js', 20, [node('plugin:calendar', 100)])]),
      ]),
      node('plugin:dataview', 5),
    ])
    assert.deepEqual(
      getMemoryUsage({ head }),
      new Map([
        ['obsidian', 3],
        ['plugin:dataview', 35],
        ['plugin:calendar', 100],
      ])
    )
  })
})
