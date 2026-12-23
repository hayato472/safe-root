import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { normalizePhone, writeContact } from '../repositories/preferences'

export function SettingsDialog({ number, onSave, onClose }: {
  number: string
  onSave: (number: string) => void
  onClose: () => void
}) {
  const title = useId()
  const [message, setMessage] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = input.current?.value.trim() ?? ''
    const normalized = normalizePhone(value)
    if (value && !normalized) {
      setMessage('電話番号を10〜15桁で入力してください。')
      return
    }
    if (!writeContact(normalized)) {
      setMessage('このブラウザでは電話番号を保存できません。')
      return
    }
    onSave(normalized)
    dialog.current?.close()
  }

  return <dialog ref={dialog} onClose={onClose} aria-labelledby={title} className="settings-dialog">
    <h2 id={title}>設定</h2>
    <form onSubmit={save}>
      <label htmlFor="contact-phone">安否連絡に使う電話番号</label>
      <input id="contact-phone" ref={input} type="tel" autoComplete="off" maxLength={32} defaultValue={number}
        placeholder="市外局番から入力" />
      <p>番号はこのブラウザに保存します。削除するには空欄で保存してください。</p>
      {message && <p role="alert">{message}</p>}
      <button className="action-primary" type="submit">保存</button>
      <button className="action-secondary" type="button" onClick={() => dialog.current?.close()}>閉じる</button>
    </form>
  </dialog>
}
