export interface Measurement {
  /** Milliseconds. */
  duration: number
  /** The longest time in milliseconds when Obsidian couldn't react to anything. */
  longestPause: number
}

export async function measure<T>(action: () => Promise<T>): Promise<{ result: T; measurement: Measurement }> {
  const startTime = performance.now()
  let lastTick = startTime
  let longestPause = 0
  const tick = (): void => {
    const now = performance.now()
    longestPause = Math.max(longestPause, now - lastTick)
    lastTick = now
  }

  const timer = window.setInterval(tick, 1)
  try {
    const result = await action()
    tick()
    return { result, measurement: { duration: performance.now() - startTime, longestPause } }
  } finally {
    window.clearInterval(timer)
  }
}
