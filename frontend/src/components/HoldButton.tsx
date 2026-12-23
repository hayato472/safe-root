import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'

export function HoldButton({ onHold }: { onHold: () => void }) {
  const timer = useRef<number | undefined>(undefined)
  const [holding, setHolding] = useState(false)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function stop() {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setHolding(false)
  }

  function start() {
    if (timer.current !== undefined) return
    setHolding(true)
    timer.current = window.setTimeout(() => {
      stop()
      onHold()
    }, 900)
  }

  function pointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    start()
  }

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault()
    start()
  }

  return <button className="action-secondary hold-button" data-holding={holding}
    onPointerDown={pointerDown} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onKeyDown={keyDown} onKeyUp={stop} onBlur={stop} onContextMenu={event => event.preventDefault()}>
    デモナビを終了（長押し）
  </button>
}
