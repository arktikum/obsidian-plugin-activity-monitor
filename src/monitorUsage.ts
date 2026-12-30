import type { CpuProfile } from './cpuUsage.ts'
import type { HeapProfile } from './memoryUsage.ts'

import { openInspector } from './inspector.ts'
import { measure, type Measurement } from './measure.ts'

export interface UsageRecording {
  profile: CpuProfile
  start: Measurement
  stop: Measurement
  /** Isn't in every recording. */
  memory: { profile: HeapProfile; reading: Measurement } | null
}

export interface MonitoringOptions {
  /** Milliseconds between the updates. */
  updateInterval: number
  /** Microseconds. */
  samplingInterval: number
  /** Null turns the memory off. A reading makes V8 collect the garbage, so it's too slow for every update. */
  memory: { updatesPerReading: number; samplingBytes: number } | null
  /** Stops the monitoring. The last recording comes after that. */
  signal: AbortSignal
  onUpdate: (recording: UsageRecording) => void
}

const BACKGROUND_PROFILE = 'plugin-activity-monitor'
/** Keeps the background profile small. */
const BACKGROUND_PROFILE_UPDATES = 10

/** The profiler gives its data only when it stops, so it's restarted for every update. */
export async function monitorUsage({
  updateInterval,
  samplingInterval,
  memory,
  signal,
  onUpdate,
}: MonitoringOptions): Promise<void> {
  const inspector = openInspector()
  const readMemory = async (): Promise<UsageRecording['memory']> => {
    const { result, measurement } = await measure(() =>
      inspector.request<{ profile: HeapProfile }>('HeapProfiler.getSamplingProfile')
    )
    return { profile: result.profile, reading: measurement }
  }

  try {
    await inspector.send('Profiler.enable')
    await inspector.send('Profiler.setSamplingInterval', { interval: samplingInterval })
    if (memory) {
      await inspector.send('HeapProfiler.enable')
      await inspector.send('HeapProfiler.startSampling', { samplingInterval: memory.samplingBytes })
    }

    for (let update = 1; !signal.aborted; update++) {
      const start = await measure(() => inspector.send('Profiler.start'))
      if (update % BACKGROUND_PROFILE_UPDATES === 1) {
        renewBackgroundProfile()
      }
      await wait(updateInterval, signal)
      const stop = await measure(() => inspector.request<{ profile: CpuProfile }>('Profiler.stop'))

      // Comes between two CPU profiles, so its pause isn't a part of the CPU usage.
      const isMemoryRead = memory !== null && (signal.aborted || update % memory.updatesPerReading === 0)
      onUpdate({
        profile: stop.result.profile,
        start: start.measurement,
        stop: stop.measurement,
        memory: isMemoryRead ? await readMemory() : null,
      })
    }
  } finally {
    inspector.close()
  }
}

/**
 * Starting the first profile takes V8 tens of milliseconds, because it goes through all the loaded functions. While
 * another profile is open, a restart takes a few. Detaching the debugger closes this one too.
 */
function renewBackgroundProfile(): void {
  console.profileEnd(BACKGROUND_PROFILE)
  console.profile(BACKGROUND_PROFILE)
}

/** Ends early when the signal is aborted. */
function wait(duration: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }

    const finish = (): void => {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = window.setTimeout(finish, duration)
    signal.addEventListener('abort', finish)
  })
}
