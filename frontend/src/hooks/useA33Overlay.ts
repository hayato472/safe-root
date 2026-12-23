import { useEffect, useRef, useState } from 'react'
import { loadA33 } from '../contact/landslide'
import type { A33Overlay } from '../models/A33Overlay'
type LayerState = 'loading' | 'ready' | 'error'
const unavailable = () => !navigator.onLine || Boolean(navigator.serviceWorker?.controller)

export function useA33Overlay() {
  const [data, setData] = useState<A33Overlay | null>(null)
  const [state, setState] = useState<LayerState>('loading')
  const [visible, setVisible] = useState(true)
  const retry = useRef<() => void>(() => {})
  useEffect(() => {
    let active = true
    let pending: AbortController | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    let serial = 0
    function cancel() {
      serial++
      pending?.abort()
      pending = null
      if (timer) clearTimeout(timer)
      timer = null
    }
    function load() {
      cancel()
      setData(null)
      if (unavailable() || document.hidden) { setState('error'); return }
      setState('loading')
      const request = new AbortController()
      const id = serial
      pending = request
      timer = setTimeout(() => request.abort(), 8000)
      loadA33(request.signal).then(result => {
        if (!active || id !== serial) return
        if (request.signal.aborted) throw new Error('aborted')
        setData(result)
        setState('ready')
      }).catch(() => {
        if (active && id === serial) { setData(null); setState('error') }
      }).finally(() => {
        if (id === serial) { if (timer) clearTimeout(timer); timer = null; pending = null }
      })
    }
    function clear() {
      cancel()
      setData(null)
      setState('error')
    }
    function hidden() { if (document.hidden) clear() }
    function restored(event: PageTransitionEvent) { if (event.persisted) clear() }
    retry.current = load
    window.addEventListener('offline', clear)
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', restored)
    document.addEventListener('visibilitychange', hidden)
    navigator.serviceWorker?.addEventListener('controllerchange', clear)
    load()
    return () => {
      active = false
      cancel()
      window.removeEventListener('offline', clear)
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', restored)
      document.removeEventListener('visibilitychange', hidden)
      navigator.serviceWorker?.removeEventListener('controllerchange', clear)
      retry.current = () => {}
    }
  }, [])
  return { data, state, visible, setVisible, retry: () => retry.current() }
}
