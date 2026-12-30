import assert from 'node:assert/strict'
import { describe, it } from 'vitest'

import {
  type CpuProfile,
  type CpuProfileNode,
  getCpuUsage,
  getPluginId,
  getUsageRows,
  mergeCpuUsage,
} from '../src/cpuUsage.ts'

const node = (id: number, functionName: string, url = '', children: number[] = []): CpuProfileNode => ({
  id,
  callFrame: { functionName, url },
  children,
})

const APP_URL = 'app://obsidian.md/app.js'
const NODES = [
  node(1, '(root)', '', [2, 3, 4, 5]),
  node(2, '(idle)'),
  node(3, '(program)'),
  node(4, '(garbage collector)'),
  node(5, 'onFileChange', APP_URL, [6, 9]),
  node(6, 'refresh', 'plugin:dataview', [7]),
  node(7, 'readFile', APP_URL, [8]),
  node(8, 'patchedRead', 'plugin:calendar'),
  node(9, 'render', APP_URL),
]

const SAMPLE_TIME_MICROS = 1000

const getTimesMicros = (samples: number[]): Record<string, number> => {
  const profile: CpuProfile = { nodes: NODES, samples, timeDeltas: [0, ...samples.map(() => SAMPLE_TIME_MICROS)] }
  return Object.fromEntries(
    getCpuUsage(profile).map(({ owner, timeMicros }) => [owner.type === 'plugin' ? owner.id : owner.type, timeMicros])
  )
}

describe('getPluginId', () => {
  it('reads the id from both kinds of urls', () => {
    assert.equal(getPluginId('plugin:dataview'), 'dataview')
    assert.equal(getPluginId('plugin:my%20plugin'), 'my plugin')
    assert.equal(getPluginId('app://obsidian.md/_plugin/abc/.obsidian%2Fplugins%2Fx?id=dataview&debug=1'), 'dataview')
  })

  it('ignores other scripts', () => {
    assert.equal(getPluginId(APP_URL), null)
    assert.equal(getPluginId(''), null)
  })
})

describe('getCpuUsage', () => {
  it('gives the functions of Obsidian to the plugin that called them', () => {
    assert.deepEqual(getTimesMicros([7, 9]), { dataview: 1000, obsidian: 1000 })
  })

  it('takes the nearest plugin when one calls another', () => {
    assert.deepEqual(getTimesMicros([8]), { calendar: 1000 })
  })

  it('separates idle time, native work and garbage collection', () => {
    assert.deepEqual(getTimesMicros([2, 3, 4, 6]), { idle: 1000, browser: 1000, gc: 1000, dataview: 1000 })
  })

  it('uses the time until the next sample', () => {
    const usages = getCpuUsage({ nodes: NODES, samples: [6, 2], timeDeltas: [500, 3000, 1000] })
    assert.deepEqual(
      usages.map(({ timeMicros }) => timeMicros),
      [3000, 1000]
    )
  })

  it('has no usage without samples', () => {
    assert.deepEqual(getCpuUsage({ nodes: NODES, samples: [], timeDeltas: [] }), [])
  })
})

describe('mergeCpuUsage', () => {
  it('adds up the times of each owner and puts the busiest first', () => {
    const dataview = { type: 'plugin', id: 'dataview' } as const
    const calendar = { type: 'plugin', id: 'calendar' } as const
    assert.deepEqual(
      mergeCpuUsage([
        { owner: calendar, timeMicros: 3 },
        { owner: dataview, timeMicros: 2 },
        { owner: dataview, timeMicros: 5 },
      ]),
      [
        { owner: dataview, timeMicros: 7 },
        { owner: calendar, timeMicros: 3 },
      ]
    )
  })
})

describe('getUsageRows', () => {
  const dataview = { type: 'plugin', id: 'dataview' } as const
  const calendar = { type: 'plugin', id: 'calendar' } as const
  const idle = { type: 'idle' } as const

  it('has the share of each reading, and the most time in total first', () => {
    const history = [
      [
        { owner: dataview, timeMicros: 5 },
        { owner: idle, timeMicros: 5 },
      ],
      [
        { owner: calendar, timeMicros: 1 },
        { owner: idle, timeMicros: 3 },
      ],
    ]
    const total = [
      { owner: calendar, timeMicros: 90 },
      { owner: idle, timeMicros: 8 },
      { owner: dataview, timeMicros: 5 },
    ]
    assert.deepEqual(getUsageRows(history, history, total, []), [
      { owner: calendar, sharesNormalized: [0, 0.25], currentShareNormalized: 1 / 14, totalTimeMicros: 90 },
      { owner: idle, sharesNormalized: [0.5, 0.75], currentShareNormalized: 8 / 14, totalTimeMicros: 8 },
      { owner: dataview, sharesNormalized: [0.5, 0], currentShareNormalized: 5 / 14, totalTimeMicros: 5 },
    ])
  })

  it('has the plugins that have not used the CPU, and each plugin only once', () => {
    const usages = [{ owner: dataview, timeMicros: 5 }]
    assert.deepEqual(getUsageRows([usages], [usages], usages, ['dataview', 'calendar']), [
      { owner: dataview, sharesNormalized: [1], currentShareNormalized: 1, totalTimeMicros: 5 },
      { owner: calendar, sharesNormalized: [0], currentShareNormalized: 0, totalTimeMicros: 0 },
    ])
  })
})
