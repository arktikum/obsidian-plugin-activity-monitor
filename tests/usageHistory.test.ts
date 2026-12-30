import assert from 'node:assert/strict'
import { describe, it } from 'vitest'

import type { CpuUsage } from '../src/cpuUsage.ts'

import { addToHistory, getAgesMicros, getChartLimitNormalized, getCurrentReadings } from '../src/usageHistory.ts'

const reading = (seconds: number): CpuUsage[] => [{ owner: { type: 'idle' }, timeMicros: seconds * 1_000_000 }]

describe('getAges', () => {
  it('counts back from the latest reading', () => {
    assert.deepEqual(getAgesMicros([reading(1), reading(3), reading(2)]), [5_000_000, 2_000_000, 0])
  })
})

describe('addToHistory', () => {
  it('drops the readings older than a minute', () => {
    const history = [reading(1), reading(40), reading(15)]
    assert.deepEqual(addToHistory(history, reading(30)), [reading(40), reading(15), reading(30)])
  })
})

describe('getCurrentReadings', () => {
  it('takes the readings of the period', () => {
    const history = [9, 1, 1, 1, 1, 1].map(reading)
    assert.deepEqual(getCurrentReadings(history, 5), history.slice(1))
    assert.deepEqual(getCurrentReadings(history, 1), history.slice(5))
  })

  it('takes the same number of readings when they are a little shorter or longer', () => {
    for (const duration of [0.95, 1.05]) {
      const history = Array.from({ length: 8 }, () => reading(duration))
      assert.equal(getCurrentReadings(history, 5).length, 5)
      assert.equal(getCurrentReadings(history, 1).length, 1)
    }
  })

  it('takes all the readings of a short recording', () => {
    const history = [reading(1), reading(1)]
    assert.deepEqual(getCurrentReadings(history, 5), history)
  })
})

describe('getChartLimit', () => {
  it('takes the nearest limit above the highest share', () => {
    assert.equal(getChartLimitNormalized([]), 0.1)
    assert.equal(getChartLimitNormalized([0.02, 0.1]), 0.1)
    assert.equal(getChartLimitNormalized([0.3, 0.12]), 0.5)
    assert.equal(getChartLimitNormalized([0.9]), 1)
  })
})
