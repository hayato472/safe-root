import { useEffect, useRef, useState } from 'react'
import { places } from '../data/places'
import { loadOptions } from '../contact/routeOptions.mjs'
import type { Options } from '../models/RouteOptions'
import { createStatusController } from '../services/route-state.mjs'
import type { ScreenState, Selection } from '../models/RouteReview'

type OptionsState = 'loading' | 'ready' | 'error'
const matches = (items: readonly {id: string, name: string}[], table: Readonly<Record<string, string>>) =>
  items.length === Object.keys(table).length && new Set(items.map(item => item.id)).size === items.length &&
  items.every(item => table[item.id] === item.name)
const unavailable = () => !navigator.onLine || Boolean(navigator.serviceWorker?.controller)

export function useRouteReview() {
  const [options, setOptions] = useState<Options | null>(null)
  const [optionsState, setOptionsState] = useState<OptionsState>('loading')
  const [result, setResult] = useState<ScreenState | null>(null)
  const api = useRef<ReturnType<typeof createStatusController> | null>(null)
  const reload = useRef<() => void>(() => {})
  useEffect(() => {
    let active = true
    let loading: AbortController | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    let serial = 0
    const cancelLoad = () => {
      serial++
      loading?.abort()
      loading = null
      if (timer) clearTimeout(timer)
      timer = null
    }
    const control = createStatusController({
      clearRoute: () => { if (active) setResult(null) },
      onState: value => { if (active) setResult(value) },
    })
    api.current = control
    control.reset('idle')
    const load = () => {
      cancelLoad()
      setOptions(null)
      control.reset()
      if (unavailable() || document.hidden) { setOptionsState('error'); return }
      setOptionsState('loading')
      const request = new AbortController()
      const id = serial
      loading = request
      timer = setTimeout(() => request.abort(), 8000)
      loadOptions(request.signal).then(value => {
        if (!active || id !== serial) return
        if (request.signal.aborted || !matches(places.origins, value.origins) ||
            !matches(places.sites, value.sites)) throw new Error('地点情報の不一致')
        setOptions(value)
        setOptionsState('ready')
      }).catch(() => {
        if (active && id === serial) { setOptions(null); setOptionsState('error') }
      }).finally(() => {
        if (id === serial) { if (timer) clearTimeout(timer); timer = null; loading = null }
      })
    }
    reload.current = load
    const invalidate = () => { control.reset(); cancelLoad(); setOptions(null); setOptionsState('error') }
    const offline = () => { control.reset('offline'); cancelLoad(); setOptions(null); setOptionsState('error') }
    const hidden = () => { if (document.hidden) invalidate() }
    const restored = (e: PageTransitionEvent) => { if (e.persisted) invalidate() }
    window.addEventListener('offline', offline)
    window.addEventListener('pagehide', invalidate)
    window.addEventListener('pageshow', restored)
    document.addEventListener('visibilitychange', hidden)
    navigator.serviceWorker?.addEventListener('controllerchange', offline)
    load()
    return () => {
      active = false
      cancelLoad()
      window.removeEventListener('offline', offline)
      window.removeEventListener('pagehide', invalidate)
      window.removeEventListener('pageshow', restored)
      document.removeEventListener('visibilitychange', hidden)
      navigator.serviceWorker?.removeEventListener('controllerchange', offline)
      control.dispose()
      api.current = null
      reload.current = () => {}
    }
  }, [])

  function run(choice: Selection) {
    if (!options || unavailable() || document.hidden ||
      !Object.hasOwn(options.origins, choice.origin_id) || !Object.hasOwn(options.sites, choice.site_id)) {
      api.current?.reset('offline')
      return
    }
    void api.current?.run(choice)
  }
  return { optionsState, result, run, reset: () => api.current?.reset(), reload: () => reload.current() }
}
