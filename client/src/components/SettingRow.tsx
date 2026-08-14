type Props = {
  label: string
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  disabled: boolean
  onChange: (v: number) => void
}

export default function SettingRow({ label, value, min, max, step = 1, suffix = '', disabled, onChange }: Props) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1 }}>{label}</span>
      <button className="btn" disabled={disabled || value - step < min} onClick={() => onChange(value - step)}>−</button>
      <span style={{ minWidth: 56, textAlign: 'center', fontWeight: 700 }}>{value}{suffix}</span>
      <button className="btn" disabled={disabled || value + step > max} onClick={() => onChange(value + step)}>+</button>
    </div>
  )
}
