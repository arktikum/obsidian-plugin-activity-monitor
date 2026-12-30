export interface Measurement {
  durationMillis: number
  /** The longest time when Obsidian couldn't react to anything. */
  longestPauseMillis: number
}

export async function measure<T>(action: () => Promise<T>): Promise<{ result: T; measurement: Measurement }> {
  const startMillis = performance.now()
  let lastTickMillis = startMillis
  let longestPauseMillis = 0
  const tick = (): void => {
    const nowMillis = performance.now()
    longestPauseMillis = Math.max(longestPauseMillis, nowMillis - lastTickMillis)
    lastTickMillis = nowMillis
  }

  const timer = window.setInterval(tick, 1)
  try {
    const result = await action()
    tick()
    return { result, measurement: { durationMillis: performance.now() - startMillis, longestPauseMillis } }
  } finally {
    window.clearInterval(timer)
  }
}
