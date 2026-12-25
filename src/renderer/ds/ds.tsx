// Компоненты дизайн-системы Крайса (React). Названия и варианты — как в Figma.
import { tx } from '../i18n'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export const tagVar = (color: string) => (color === 'Blocked' ? 'var(--danger)' : `var(--tag-${color.toLowerCase()})`)
export const memberVar = (color: string) => `var(--tag-${(color || 'Blue').toLowerCase()})`

export function IconLoading({ size = 12, spin = true }: { size?: number; spin?: boolean }) {
  return <svg className={spin ? 'spin' : ''} width={size} height={size} viewBox="0 0 16 16" fill="none"><path d="M8 2C9.18669 2 10.3467 2.35189 11.3334 3.01118C12.3201 3.67047 13.0892 4.60754 13.5433 5.7039C13.9974 6.80026 14.1162 8.00666 13.8847 9.17054C13.6532 10.3344 13.0818 11.4035 12.2426 12.2426C11.4035 13.0818 10.3344 13.6532 9.17054 13.8847C8.00666 14.1162 6.80026 13.9974 5.7039 13.5433C4.60754 13.0892 3.67047 12.3201 3.01118 11.3334C2.35189 10.3467 2 9.18669 2 8" strokeWidth="1.5" stroke="var(--warning)" /></svg>
}
export function IconCalendar() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--text-secondary)" strokeWidth="1.5"><path d="M2 3.5H14V14.5H2V3.5Z" /><path d="M2 7H14" /><path d="M5 1V5" /><path d="M11 1V5" /></svg>
}
export function Logo({ size = 56, online = true }: { size?: number; online?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 56 56" fill="none"><rect width="56" height="56" fill="var(--accent)" /><text fill="white" fontFamily="Tektur" fontSize="30" fontWeight="700" letterSpacing="-0.02em" x="19" y="39">{tx("К")}</text>{online && <circle cx="44" cy="12" r="5" fill="var(--success)" strokeWidth="2" stroke="var(--accent)" />}</svg>
}

type BtnType = 'Primary' | 'Secondary' | 'Ghost' | 'Danger'
export function Button({ type = 'Primary', children, wide, className = '', ...p }: { type?: BtnType; wide?: boolean } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'>) {
  return <button className={`btn btn-${type.toLowerCase()} ${wide ? 'wide' : ''} ${className}`} {...p}>{children}</button>
}
export const IconButton = ({ glyph, title, onClick, sm }: { glyph: string; title?: string; onClick?: (e: React.MouseEvent) => void; sm?: boolean }) => <button className={`ibtn ${sm ? 'sm' : ''}`} title={title} onClick={onClick}>{glyph}</button>

export function Tag({ color, label, onRemove }: { color: string; label: string; onRemove?: () => void }) {
  return <span className={`tag ${color === 'Blocked' ? 'blocked' : ''}`} style={{ '--c': tagVar(color) } as any}><i /><span>{label}</span>{onRemove && <button className="x" onClick={(e) => { e.stopPropagation(); onRemove() }}>×</button>}</span>
}
export const PRIO = [tx("Низкий"), tx("Обычный"), tx("Высокий"), tx("Критичный")]
export const Priority = ({ level, wide }: { level: number; wide?: boolean }) => <span className={`prio l${level}`} style={wide ? { flex: 1 } : undefined}><b>{PRIO[level]}</b><span className="scale"><i /><i /><i /></span></span>

export interface MemberLike { peer: string; name: string; color: string }
export function Avatar({ m, size = 20, ring }: { m?: MemberLike | null; size?: number; ring?: boolean }) {
  const fs = size <= 16 ? 8.8 : size >= 40 ? 18 : size >= 28 ? 13 : 11
  return <span className={`av ${ring ? 'ring' : ''}`} title={m?.name} style={{ width: size, height: size, fontSize: fs, lineHeight: 1, '--c': memberVar(m?.color || 'Blue') } as any}>{(m?.name || '?').trim()[0]?.toUpperCase() || '?'}</span>
}
export function Fence({ people, size = 16, max = 3 }: { people: MemberLike[]; size?: number; max?: number }) {
  const shown = people.slice(0, people.length > max ? max - 1 : max)
  return <span className="fence">{shown.map((m) => <Avatar key={m.peer} m={m} size={size} ring />)}{people.length > shown.length && <span className="more">+{people.length - shown.length}</span>}</span>
}

export function Delivery({ state, people = [], mark, onClick }: { state: 'own' | 'part' | 'conflict'; people?: MemberLike[]; mark?: boolean; onClick?: (e: React.MouseEvent) => void }) {
  const text = state === 'own' ? tx("Только у тебя") : state === 'part' ? tx("Не дошло до") : tx("Конфликт версий")
  const Tag = onClick ? 'button' : 'div'
  return <Tag className={`dlv ${state} ${mark ? 'mark' : ''}`} onClick={onClick ? (e: any) => { e.stopPropagation(); onClick(e) } : undefined}>
    <span className="ico" /><span className="txt">{text}</span>
    {state !== 'own' && people.length > 0 && <span className="who"><Fence people={people} size={mark ? 14 : 16} /></span>}
  </Tag>
}

export function SyncStatus({ state, text, onClick }: { state: 'Ok' | 'Pending' | 'Offline'; text: string; onClick?: () => void }) {
  return <button className={`sync ${state.toLowerCase()}`} onClick={onClick}>{state === 'Pending' ? <IconLoading /> : <span className="ind" />}{text}</button>
}

export function Input({ value, onChange, placeholder, state, hint, type = 'text', autoFocus, onEnter, onEscape, big, className = '', ...rest }: { value: string; onChange: (v: string) => void; placeholder?: string; state?: 'Error' | 'Disabled'; hint?: string; type?: string; autoFocus?: boolean; onEnter?: () => void; onEscape?: () => void; big?: boolean; className?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  return <label className={`field ${state === 'Error' ? 'error' : ''} ${state === 'Disabled' ? 'disabled' : ''} ${className}`} style={big ? { minHeight: 48 } : rest.style}>
    <input type={type} value={value} placeholder={placeholder} autoFocus={autoFocus} disabled={state === 'Disabled'} onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter() } if (e.key === 'Escape' && onEscape) onEscape() }} {...rest} style={undefined} />
    {hint && <span className="hint">{hint}</span>}
  </label>
}
export function Select({ value, placeholder, onClick, open, style, children }: { value?: React.ReactNode; placeholder?: string; onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void; open?: boolean; style?: React.CSSProperties; children?: React.ReactNode }) {
  return <button className={`field ${open ? 'open' : ''}`} style={style} onClick={onClick}>{children}<span className={`val ${value ? '' : 'ph'}`}>{value || placeholder}</span><span className="arr">↓</span></button>
}
export function FilterChip({ label, state = 'Default', onClick, onReset }: { label: string; state?: 'Default' | 'Open' | 'Active'; onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void; onReset?: () => void }) {
  return <button className={`chip ${state.toLowerCase()}`} onClick={onClick}>{label}{state === 'Active' && onReset ? <span className="arr" onClick={(e) => { e.stopPropagation(); onReset() }}>×</span> : <span className="arr">↓</span>}</button>
}
export const DatePickerField = ({ text, open, onClick }: { text: string; open?: boolean; onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void }) => <button className={`field dates ${open ? 'open' : ''}`} onClick={onClick}><IconCalendar /><span className="val">{text}</span><span className="arr">↓</span></button>

export const Checkbox = ({ on, label, onChange }: { on: boolean; label?: React.ReactNode; onChange: (v: boolean) => void }) => <button className={`check ${on ? 'on' : ''}`} onClick={() => onChange(!on)}><span className="box">{on ? '✓' : ''}</span>{label}</button>
export const Radio = ({ on, label, onChange }: { on: boolean; label?: React.ReactNode; onChange: () => void }) => <button className={`check radio ${on ? 'on' : ''}`} onClick={onChange}><span className="dot" />{label}</button>
export const Toggle = ({ on, label, onChange, disabled }: { on: boolean; label?: string; onChange: (v: boolean) => void; disabled?: boolean }) => <button className={`toggle ${on ? 'on' : ''}`} disabled={disabled} style={disabled ? { opacity: .45 } : undefined} onClick={() => onChange(!on)}><span className="sw" />{label}</button>
export function Segment({ items, value, onChange, tall }: { items: { v: string; label: string }[]; value: string; onChange: (v: any) => void; tall?: boolean }) {
  return <div className={`seg ${tall ? 'tall' : ''}`}>{items.map((i) => <button key={i.v} className={i.v === value ? 'on' : ''} onClick={() => onChange(i.v)}>{i.label}</button>)}</div>
}
export const NavItem = ({ n, label, on, badge, onClick }: { n: string; label: string; on?: boolean; badge?: string; onClick?: () => void }) => <button className={`nav ${on ? "on" : ""}`} title={label} onClick={onClick}><span className="n">{n}</span><span className="l">{label}</span>{badge && <span className="badge">{badge}</span>}</button>
export const MenuItem = ({ label, right, state, onClick, children, disabled }: { label: React.ReactNode; right?: React.ReactNode; state?: 'Selected' | 'Danger'; onClick?: (e: React.MouseEvent) => void; children?: React.ReactNode; disabled?: boolean }) =>
  <button className={`mi ${state === 'Selected' ? 'on' : ''} ${state === 'Danger' ? 'danger' : ''}`} disabled={disabled} onClick={onClick}>{children}<span className="lbl">{label}</span>{right !== undefined && <span className="right">{right}</span>}</button>
export const SpecCell = ({ k, v, alert }: { k: string; v: React.ReactNode; alert?: boolean }) => <div className={`spec ${alert ? 'alert' : ''}`}><span className="k">{k}</span><span className="v">{v}</span></div>
export const ColumnHeader = ({ title, count }: { title: string; count: number }) => <div className="colhead"><span>{title}</span><span className="cnt">[{String(count).padStart(2, '0')}]</span></div>
export const HistoryEntry = ({ m, action, time, local }: { m?: MemberLike; action: React.ReactNode; time: string; local?: boolean }) => <div className={`hist ${local ? 'local' : ''}`} title={local ? tx("Эта правка пока только у тебя") : undefined}><Avatar m={m} /><span className="act">{action}</span><span className="tm">{local ? tx("только у тебя · ") : ''}{time}</span></div>
export const ChoiceCard = ({ title, note, on, onClick }: { title: string; note?: string; on: boolean; onClick: () => void }) => <button className={`choice ${on ? 'on' : ''}`} onClick={onClick}><span className={`check radio ${on ? 'on' : ''}`}><span className="dot" /></span><span className="t"><b>{title}</b>{note && <span>{note}</span>}</span></button>
export const LabelRow = ({ color, name, count, onDelete, onClick }: { color: string; name: string; count: string; onDelete?: () => void; onClick?: () => void }) => <div className="lrow"><button onClick={onClick} disabled={!onClick}><Tag color={color} label={name} /></button><span className="grow" /><span className="cnt">{count}</span>{onDelete ? <button className="del" onClick={onDelete}>×</button> : <span className="del" />}</div>
export const Tab = ({ label, on, onClick }: { label: string; on?: boolean; onClick?: () => void }) => <button className={`tab ${on ? 'on' : ''}`} onClick={onClick}>{label}</button>
export const LinkRow = ({ text, onOpen, onRemove }: { text: string; onOpen?: () => void; onRemove?: () => void }) => <div className="link"><span className="g">↗</span><button className="u" onClick={onOpen}>{text}</button>{onRemove && <button className="rm" onClick={onRemove}>×</button>}</div>
export const Metric = ({ name, value, note, accent, warn }: { name: string; value: string; note?: string; accent?: boolean; warn?: boolean }) => <div className={`metric ${accent ? 'accent' : ''}`}><span className="n">{name}</span><span className="v" style={warn ? { color: 'var(--warning)' } : undefined}>{value}</span>{note && <span className="e">{note}</span>}</div>

export function Dialog({ title, text, children, onClose, wide, actions, colActions, style }: { title: string; text?: React.ReactNode; children?: React.ReactNode; onClose?: () => void; wide?: boolean | 'x'; actions?: React.ReactNode; colActions?: boolean; style?: React.CSSProperties }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return createPortal(<div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
    <div className={`dialog ${wide === 'x' ? 'xwide' : wide ? 'wide' : ''}`} style={style}>
      <h3>{title}</h3>{text && <p className="txt">{text}</p>}{children}
      {actions && <div className={`acts ${colActions ? 'col' : ''}`}>{actions}</div>}
    </div></div>, document.body)
}

export function Toast({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return <div className="toast"><span>{text}</span>{action && <button onClick={onAction}>{action}</button>}</div>
}

// Popover: всплывает у элемента, закрывается кликом мимо и Esc
export function Popover({ anchor, onClose, children, width, align = 'left', pad, side = 'bottom' }: { anchor: DOMRect | { x: number; y: number }; onClose: () => void; children: React.ReactNode; width?: number; align?: 'left' | 'right'; pad?: boolean; side?: 'bottom' | 'right' }) {
  const ref = useRef<HTMLDivElement>(null); const [pos, setPos] = useState<{ left: number; top: number }>({ left: -9999, top: -9999 })
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return
    const r = el.getBoundingClientRect(); const a: any = anchor
    let left = 'width' in a ? (side === 'right' ? a.right + 4 : align === 'right' ? a.right - r.width : a.left) : a.x
    let top = 'width' in a ? (side === 'right' ? a.top : a.bottom + 4) : a.y
    if (left + r.width > innerWidth - 8) left = innerWidth - 8 - r.width
    if (top + r.height > innerHeight - 8) top = Math.max(48, ('height' in a && side !== 'right' ? a.top - r.height - 4 : innerHeight - 8 - r.height))
    setPos({ left: Math.max(8, left), top })
  }, [anchor])
  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    setTimeout(() => window.addEventListener('mousedown', down)); window.addEventListener('keydown', key)
    return () => { window.removeEventListener('mousedown', down); window.removeEventListener('keydown', key) }
  }, [onClose])
  return createPortal(<div ref={ref} className={`pop ${pad ? 'pad' : ''}`} style={{ ...pos, width }} onMouseDown={(e) => e.stopPropagation()}>{children}</div>, document.body)
}

// удобный хук для выпадающих меню
export function usePop<T = string>() {
  const [st, setSt] = useState<{ key: T; rect: DOMRect } | null>(null)
  return { open: (key: T) => (e: React.MouseEvent) => { e.stopPropagation(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setSt((s) => (s && s.key === key ? null : { key, rect: r })) }, close: () => setSt(null), key: st?.key, rect: st?.rect }
}
