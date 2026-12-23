import { Icon } from './Icon'

export function DevelopmentWarning({ showIcon = false }: { showIcon?: boolean }) {
  return <p className="dev-warning">
    {showIcon && <Icon name="warning" size={16} />}
    <strong>開発版です。実際の避難案内には使えません。</strong>
  </p>
}

export function ScreenHeader({ onBack, label = '戻る', title }: {
  onBack: () => void
  label?: string
  title?: string
}) {
  return <>
    <header className="sr-header">
      <button className="sr-back" onClick={onBack}><Icon name="back" size={20} />{label}</button>
      {title && <strong className="sr-header-title">{title}</strong>}
      <span className="dev-badge">開発版</span>
    </header>
    <DevelopmentWarning showIcon />
  </>
}
