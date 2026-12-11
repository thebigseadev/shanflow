// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { AgentEngine, ModelId } from '@shared/protocol'
import { useStore } from '../../store'
import { useEscape } from '../lib/overlay/escape'
import type { RichInputHandle } from './RichInput'

export type VoicePhase = 'idle' | 'requesting' | 'recording' | 'transcribing'

export type VoiceErrorAction = 'mic-settings' | 'provider-settings'

export interface VoiceError {
  message: string
  action?: VoiceErrorAction
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus'
]

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm'
  }
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
}

function stopStream(stream: MediaStream | null): void {
  if (!stream) return
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // ignore track stop failures
    }
  }
}

export function useVoiceInput(opts: {
  rich: RefObject<RichInputHandle | null>
  sync: () => string
  engine: AgentEngine
  model: ModelId
}) {
  const { rich, sync, engine, model } = opts
  const speechLanguage = useStore((s) => s.speechLanguage)
  const speechDeviceId = useStore((s) => s.speechDeviceId)
  const openSettings = useStore((s) => s.openSettings)

  const [phase, setPhase] = useState<VoicePhase>('idle')
  const [elapsedSec, setElapsedSec] = useState(0)
  const [error, setError] = useState<VoiceError | null>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const cancelledRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = undefined
    }
  }, [])

  const showError = useCallback((next: VoiceError) => {
    setError(next)
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current)
    errorTimerRef.current = setTimeout(() => setError(null), 9000)
  }, [])

  const clearError = useCallback(() => {
    setError(null)
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current)
      errorTimerRef.current = undefined
    }
  }, [])

  const cleanupMedia = useCallback(() => {
    clearTimer()
    const rec = recorderRef.current
    recorderRef.current = null
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop()
      } catch {
        // ignore
      }
    }
    stopStream(streamRef.current)
    streamRef.current = null
    chunksRef.current = []
    setElapsedSec(0)
  }, [clearTimer])

  const cancel = useCallback(() => {
    cancelledRef.current = true
    cleanupMedia()
    setPhase('idle')
  }, [cleanupMedia])

  useEscape(phase === 'recording', cancel)

  useEffect(() => {
    return () => {
      cancelledRef.current = true
      cleanupMedia()
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current)
    }
  }, [cleanupMedia])

  const insertTranscript = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim()
      if (!trimmed) return
      const input = rich.current
      if (!input) return
      const before = input.textBeforeCaret()
      const needsSpace = before.length > 0 && !/\s$/.test(before)
      input.insertText(needsSpace ? ` ${trimmed}` : trimmed)
      sync()
    },
    [rich, sync]
  )

  const start = useCallback(async () => {
    if (phase !== 'idle') return
    clearError()
    cancelledRef.current = false
    setPhase('requesting')

    try {
      const perm = await window.api.requestMicPermission()
      if (perm === 'denied' || perm === 'restricted') {
        setPhase('idle')
        showError({
          message: 'Microphone access is denied. Enable it in System Settings to use voice input.',
          action: 'mic-settings'
        })
        return
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setPhase('idle')
        showError({ message: 'Microphone capture is unavailable in this environment.' })
        return
      }

      const audioConstraints: MediaTrackConstraints | boolean = speechDeviceId
        ? { deviceId: { ideal: speechDeviceId } }
        : true
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints })
      if (cancelledRef.current) {
        stopStream(stream)
        setPhase('idle')
        return
      }

      streamRef.current = stream
      chunksRef.current = []
      const mimeType = pickRecorderMimeType()
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      recorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }

      recorder.onerror = () => {
        cleanupMedia()
        setPhase('idle')
        showError({ message: 'Microphone recording stopped unexpectedly.' })
      }

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current
        const recordedMime = recorder.mimeType || mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: recordedMime })
        chunksRef.current = []
        stopStream(streamRef.current)
        streamRef.current = null
        recorderRef.current = null
        clearTimer()
        setElapsedSec(0)

        if (wasCancelled) {
          setPhase('idle')
          return
        }

        if (blob.size === 0) {
          setPhase('idle')
          showError({ message: 'No audio was captured. Try speaking a bit longer.' })
          return
        }

        setPhase('transcribing')
        void (async () => {
          try {
            const audio = new Uint8Array(await blob.arrayBuffer())
            const res = await window.api.transcribeAudio({
              audio,
              mimeType: recordedMime,
              language: speechLanguage,
              engine,
              model
            })
            if (cancelledRef.current) return
            if (!res.ok) {
              showError({
                message: res.message,
                ...(res.code === 'missing-key' ? { action: 'provider-settings' as const } : {})
              })
              return
            }
            if (!res.text.trim()) {
              showError({ message: 'No speech detected in the recording.' })
              return
            }
            insertTranscript(res.text)
          } catch (err) {
            if (!cancelledRef.current) {
              showError({
                message: err instanceof Error ? err.message : 'Transcription failed.'
              })
            }
          } finally {
            setPhase('idle')
          }
        })()
      }

      recorder.start(250)
      setElapsedSec(0)
      setPhase('recording')
      timerRef.current = setInterval(() => {
        setElapsedSec((n) => n + 1)
      }, 1000)
    } catch (err) {
      cleanupMedia()
      setPhase('idle')
      const name = err instanceof Error ? err.name : ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        showError({
          message: 'Microphone permission was denied. Enable it in System Settings.',
          action: 'mic-settings'
        })
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        showError({ message: 'No microphone was found on this device.' })
      } else {
        showError({
          message: err instanceof Error ? err.message : 'Could not access the microphone.'
        })
      }
    }
  }, [
    phase,
    clearError,
    speechDeviceId,
    cleanupMedia,
    clearTimer,
    speechLanguage,
    engine,
    model,
    insertTranscript,
    showError
  ])

  const stop = useCallback(() => {
    const rec = recorderRef.current
    if (!rec || rec.state === 'inactive') return
    clearTimer()
    rec.stop()
  }, [clearTimer])

  const toggle = useCallback(() => {
    if (phase === 'recording') {
      stop()
    } else if (phase === 'idle') {
      void start()
    }
  }, [phase, start, stop])

  const runErrorAction = useCallback(() => {
    if (!error?.action) return
    const action = error.action
    clearError()
    if (action === 'mic-settings') {
      void window.api.openMicPermissionSettings()
    } else if (action === 'provider-settings') {
      openSettings('claude')
    }
  }, [error, clearError, openSettings])

  return {
    phase,
    elapsedSec,
    error,
    clearError,
    runErrorAction,
    toggle,
    cancel
  }
}

export type VoiceInputVM = ReturnType<typeof useVoiceInput>
