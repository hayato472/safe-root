import { Icon } from './Icon'

export function DevelopmentWarning({ showIcon = false }: { showIcon?: boolean }) {
  return <p className="dev-warning">
    {showIcon && <Icon name="warning" />}
    <strong>開発中のため、実際の避難案内には使えません。</strong>
  </p>
}

export function ScreenHeader({ onBack, label = '戻る' }: { onBack: () => void, label?: string }) {
  return <>
    <header className="sr-header">
      <button className="sr-back" onClick={onBack}>← {label}</button>
      <span className="dev-badge">開発版</span>
    </header>
    <DevelopmentWarning />
  </>
}
