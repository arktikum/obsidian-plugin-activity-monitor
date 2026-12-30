import { type CpuUsage, getTotalTime } from './cpuUsage.ts'

/** Microseconds. */
export const HISTORY_DURATION = 60_000_000

/** Not less than 10%, so that a plugin that does almost nothing doesn't look busy. */
const CHART_LIMITS = [0.1, 0.25, 0.5, 1]

/** How many microseconds ago each reading ended. The readings go from the oldest to the latest. */
export function getAges(history: readonly (readonly CpuUsage[])[]): number[] {
  let age = 0
  return history
    .map(getTotalTime)
    .reverse()
    .map((duration) => {
      const readingAge = age
      age += duration
      return readingAge
    })
    .reverse()
}

export function addToHistory(history: readonly CpuUsage[][], usages: CpuUsage[]): CpuUsage[][] {
  const next = [...history, usages]
  const ages = getAges(next)
  return next.filter((_, index) => (ages[index] ?? 0) <= HISTORY_DURATION)
}

/** Rounds the ages, because a reading takes a little more or less than a second. Always has the latest reading. */
export function getCurrentReadings(history: readonly CpuUsage[][], seconds: number): CpuUsage[][] {
  const ages = getAges(history)
  return history.filter((_, index) => Math.round((ages[index] ?? 0) / 1_000_000) < seconds)
}

/** The top of the charts. They share it, so their heights can be compared. */
export function getChartLimit(shares: readonly number[]): number {
  const max = Math.max(0, ...shares)
  return CHART_LIMITS.find((limit) => max <= limit) ?? 1
}
