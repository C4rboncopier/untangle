import type { SettingsStore, SoundName } from '../settings/settings'
import { synthesize } from './synth'

/** The same sound again within this time is left out, ms. */
const APART = 45

/**
 * Plays the interface sounds. Browsers allow audio only after the first click or key, which is
 * also when the first sound is asked for, so everything is set up then.
 */
export function createPlayer(settings: SettingsStore): (name: SoundName) => void {
  let context: AudioContext | null = null
  const made = new Map<SoundName, AudioBuffer>()
  const last = new Map<SoundName, number>()

  return (name) => {
    const { sound, volume, mutedSounds } = settings.getState()
    if (!sound || volume === 0 || mutedSounds.includes(name)) return
    const now = performance.now()
    if (now - (last.get(name) ?? Number.NEGATIVE_INFINITY) < APART) return
    last.set(name, now)
    try {
      context ??= new AudioContext({ latencyHint: 'interactive' })
      if (context.state === 'suspended') context.resume()
      let buffer = made.get(name)
      if (!buffer) {
        const samples = synthesize(name, context.sampleRate)
        buffer = context.createBuffer(1, samples.length, context.sampleRate)
        buffer.getChannelData(0).set(samples)
        made.set(name, buffer)
      }
      const source = context.createBufferSource()
      source.buffer = buffer
      // Real parts never sound exactly alike twice.
      source.playbackRate.value = 0.97 + Math.random() * 0.06
      const gain = context.createGain()
      // Squared, because loudness is not heard in a straight line.
      gain.gain.value = volume ** 2 * 1.4
      source.connect(gain).connect(context.destination)
      source.start()
    } catch (error) {
      // No audio device, or audio is blocked. Everything a sound says is also shown.
      console.warn('Sound is not available.', error)
    }
  }
}
