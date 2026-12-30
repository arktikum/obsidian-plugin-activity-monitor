import { type CpuUsage, getTotalTimeMicros } from './cpuUsage.ts'

export const HISTORY_DURATION_MICROS = 60_000_000

/** Not less than 10%, so that a plugin that does almost nothing doesn't look busy. */
const CHART_LIMITS_NORMALIZED = [0.1, 0.25, 0.5, 1]

/** How long ago each reading ended. The readings go from the oldest to the latest. */
export function getAgesMicros(history: readonly (readonly CpuUsage[])[]): number[] {
  let ageMicros = 0
  return history
    .map(getTotalTimeMicros)
    .reverse()
    .map((durationMicros) => {
      const readingAgeMicros = ageMicros
      ageMicros += durationMicros
      return readingAgeMicros
    })
    .reverse()
}

export function addToHistory(history: readonly CpuUsage[][], usages: CpuUsage[]): CpuUsage[][] {
  const next = [...history, usages]
  const agesMicros = getAgesMicros(next)
  return next.filter((_, index) => (agesMicros[index] ?? 0) <= HISTORY_DURATION_MICROS)
}

/** Rounds the ages, because a reading takes a little more or less than a second. Always has the latest reading. */
export function getCurrentReadings(history: readonly CpuUsage[][], seconds: number): CpuUsage[][] {
  const agesMicros = getAgesMicros(history)
  return history.filter((_, index) => Math.round((agesMicros[index] ?? 0) / 1_000_000) < seconds)
}

/** The top of the charts. They share it, so their heights can be compared. */
export function getChartLimitNormalized(sharesNormalized: readonly number[]): number {
  const maxNormalized = Math.max(0, ...sharesNormalized)
  return CHART_LIMITS_NORMALIZED.find((limitNormalized) => maxNormalized <= limitNormalized) ?? 1
}
