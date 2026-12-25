// C · Команда и связь: C1, C3, C7–C9, C14, C15, F10, F23, F24 + раздел «Связь» (диагностика, брандмауэр, адрес вручную)
import React, { useEffect, useState } from 'react'
import { Button, Avatar, Dialog, Popover, MenuItem, Radio, Input, Toast } from '../ds/ds'
import { useApp } from '../App'
import { k, ago, activeMembers, plural, when, copy } from '../lib'

export function MembersView() {
  const { board: b, act, invite, say } = useApp()
  const [menu, setMenu] = useState<null | { peer: string; rect: DOMRect }>(null)
  const [kick, setKick] = useState<string | null>(null), [lastFull, setLastFull] = useState(false)
  const [addr, setAddr] = useState<DOMRect | null>(null)
  const list = activeMembers(b).sort((a, c) => (a.me ? -1 : c.me ? 1 : a.ts - c.ts))
  const fulls = list.filter((m) => m.rights === 'full')
  const full = b.myRights === 'full'
  const total = b.opsCount || 1
  const syncText = (m: typeof list[0]) => {
    if (m.me) return b.pendingMine ? `${b.pendingMine} ${plural(b.pendingMine, 'твоя правка', 'твои правки', 'твоих правок')} ещё не у всех` : 'Всё у всех'
    if (!m.missing) return 'Всё совпадает'
    return m.missing < 10 ? `Нет ${m.missing} ${plural(m.missing, 'правки', 'правок', 'правок')}` : `Не хватает ~${m.missing} правок`
  }
  const target = kick ? list.find((m) => m.peer === kick) : null
  return <div className="screen">
    <div className="shead"><h1>Участники</h1><span className="grow" /><Button type="Secondary" onClick={(e) => setAddr((e.currentTarget as HTMLElement).getBoundingClientRect())}>Мой адрес</Button>{full && <Button onClick={invite}>Пригласить</Button>}</div>
    <div className="scroll-content"><div className="content" style={{ gap: 24 }}>
      <div className="onb-col" style={{ gap: 0 }}>
        <div className="mtable-head"><span className="lbl">Имя</span><span className="lbl">Права</span><span className="lbl">Контур</span><span className="lbl">Последний раз на связи</span><span className="lbl">Синхронизация</span><span /></div>
        {list.map((m) => <div key={m.peer} className={`mtable-row box ${menu?.peer === m.peer ? 'sel' : ''}`}>
          <span className="onb-row" style={{ gap: 12 }}><Avatar m={m} size={24} /><span className="t-task">{m.name}{m.me ? ' (вы)' : ''}</span></span>
          <span className="t-body">{m.rights === 'full' ? 'Полные' : 'Обычные'}</span>
          <span><span className="contour">Закрытый</span></span>
          <span className="t-body">{m.me ? 'В сети · сейчас' : m.online ? `В сети · сверено ${ago(m.lastSync)}` : m.lastSync ? `Последний раз ${when(m.lastSync)}` : 'Ещё не выходил на связь'}</span>
          <span className="onb-col" style={{ gap: 4 }}><span className="fill"><i style={{ width: `${Math.max(4, ((total - (m.me ? b.pendingMine : m.missing)) / total) * 100)}%`, background: !m.me && !m.missing ? 'var(--accent)' : undefined }} /></span><span className="t-body-s c-secondary">{syncText(m)}</span></span>
          <span>{full && !m.me && <Button type="Secondary" onClick={(e) => setMenu({ peer: m.peer, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })}>•••</Button>}</span>
        </div>)}
      </div>
      <div className="note-box"><span className="t-body-s c-secondary">Закрытый контур — обмен только внутри вашей сети, напрямую между компьютерами. Ни сервера, ни интернета.</span><span className="t-body-s c-secondary">Синхронизация — насколько данные у участника совпадают с вашими по последней сверке.</span></div>
      <span className="t-body-s c-secondary">{fulls.length > 1 ? `Полные права есть у ${fulls.length === 2 ? 'двоих' : fulls.length} — так доска не останется без управления.` : 'Полные права только у одного человека. Дайте их ещё кому-нибудь, чтобы доска не осталась без управления.'}</span>
      <Connection />
    </div></div>
    {menu && <Popover anchor={menu.rect} onClose={() => setMenu(null)} width={280} align="right" pad>
      {(() => { const m = list.find((x) => x.peer === menu.peer)!; return <>
        {m.rights === 'normal' ? <MenuItem label="Дать полные права" onClick={() => { act('member.rights', { peer: m.peer, rights: 'full' }, null, `${m.name}: полные права`); setMenu(null) }} />
          : <MenuItem label="Забрать полные права" onClick={() => { if (fulls.length <= 1) setLastFull(true); else act('member.rights', { peer: m.peer, rights: 'normal' }, null, `${m.name}: обычные права`); setMenu(null) }} />}
        <MenuItem label="Исключить из доски" state="Danger" onClick={() => { if (m.rights === 'full' && fulls.length <= 1) setLastFull(true); else setKick(m.peer); setMenu(null) }} />
      </> })()}
    </Popover>}
    {target && <Dialog title={`Исключить ${target.name}?`} wide onClose={() => setKick(null)} actions={<><Button type="Danger" style={{ flex: 1 }} onClick={() => { act('member.remove', { peer: target.peer }, null, `${target.name} исключён(а) из доски`); setKick(null) }}>Исключить</Button><Button type="Secondary" style={{ flex: 1 }} onClick={() => setKick(null)}>Отмена</Button></>}>
      <div className="onb-col" style={{ gap: 0 }}>
        <span className="t-body">•  Обмен с его компьютером прекратится</span>
        <span className="t-body">•  Новых правок он не увидит: остальные перестанут с ним сверяться</span>
        <span className="t-body">•  Когда его компьютер выйдет на связь, доска у него закроется</span>
      </div>
      <span className="t-body-s c-secondary">{target.online ? `${target.name} сейчас в сети — доска закроется у него сразу.` : 'Если он сейчас в сети, доска закроется у него сразу.'}</span>
    </Dialog>}
    {lastFull && <Dialog title="Так нельзя" onClose={() => setLastFull(false)} text="Без полных прав доской никто не сможет управлять: приглашать и исключать людей, менять колонки и параметры. Сначала дайте полные права кому-то ещё." actions={<Button wide onClick={() => setLastFull(false)}>Понятно</Button>} />}
    {addr && <MyAddress anchor={addr} onClose={() => setAddr(null)} say={say} />}
  </div>
}

// C14 · мой адрес
function MyAddress({ anchor, onClose, say }: { anchor: DOMRect; onClose: () => void; say: (t: string) => void }) {
  const [a, setA] = useState<any>(null); useEffect(() => { k.myAddress().then(setA) }, [])
  const text = a ? a.addresses.map((x: string) => `${x} : ${a.port}`).join('\n') : ''
  return <Popover anchor={anchor} onClose={onClose} width={340} pad align="right">
    <div className="onb-col" style={{ gap: 16, padding: '10px 12px' }}>
      <div className="onb-col" style={{ gap: 4 }}><span className="t-body-s c-secondary">Адрес этого компьютера</span>{a?.addresses.map((x: string) => <b key={x} className="t-title" style={{ userSelect: 'text' }}>{x} : {a.port}</b>)}</div>
      <span className="t-body-s c-secondary">Продиктуйте его коллеге вместе с кодом приглашения. Нужен, только если коллега не находит доску сам.</span>
      <Button type="Secondary" style={{ alignSelf: 'flex-start' }} onClick={() => { copy(text.replace(/ : /g, ':')); say('Адрес скопирован'); onClose() }}>Скопировать</Button>
    </div>
  </Popover>
}

// раздел «Связь»: исправить брандмауэр, профиль сети, подключиться по адресу, отчёт
function Connection() {
  const { board: b, say } = useApp()
  const [d, setD] = useState<any>(null), [nets, setNets] = useState<any[]>([]), [addr, setAddr] = useState(''), [busy, setBusy] = useState(false), [log, setLog] = useState(false)
  const load = () => { k.diagnostics().then(setD); k.netProfile().then(setNets) }
  useEffect(() => { load(); const off = k.onLog(() => k.diagnostics().then(setD)); const t = setInterval(load, 5000); return () => { off(); clearInterval(t) } }, [])
  if (!d) return null
  const pub = nets.filter((n) => n.category === 'Public')
  return <div className="onb-col" style={{ gap: 16 }}>
    <b className="t-title">Связь</b>
    {pub.length > 0 && <div className="conn-warn"><span className="t-body">Сеть «{pub[0].name}» отмечена в Windows как «Общедоступная» — в ней компьютеры не видят друг друга. Сделайте её «Частной».</span><Button type="Secondary" onClick={() => k.openNetworkSettings()}>Открыть настройки сети</Button></div>}
    <div className="conn-grid">
      <div className="box onb-col" style={{ padding: '14px 16px', gap: 8 }}>
        <b className="t-task">Этот компьютер</b>
        <div className="kv"><span>Имя</span><b>{d.host}</b></div>
        {d.interfaces.map((i: any) => <div key={i.address} className="kv"><span className={i.virtual ? 'c-muted' : ''}>{i.iface}{i.virtual ? ' · виртуальный адаптер' : ''}</span><b className={i.virtual ? 'c-muted' : ''}>{i.address} : {d.port}</b></div>)}
        {nets.map((n) => <div key={n.iface + n.name} className="kv"><span>Сеть «{n.name}»</span><b className={n.category === 'Public' ? 'c-danger' : ''}>{n.category === 'Public' ? 'Общедоступная' : n.category === 'Private' ? 'Частная' : 'Доменная'}</b></div>)}
        <div className="onb-row" style={{ gap: 8, marginTop: 6 }}>
          <Button type="Secondary" disabled={busy} onClick={async () => { setBusy(true); const r = await k.fixFirewall(); setBusy(false); say(r.ok ? 'Брандмауэр больше не мешает Крайсу' : r.error) }}>Исправить связь</Button>
          <Button type="Ghost" onClick={async () => { const p = await k.saveReport(); if (p) say('Отчёт сохранён: ' + p) }}>Сохранить отчёт</Button>
        </div>
        <span className="t-body-s c-secondary">«Исправить связь» разрешает Крайсу входящие соединения в брандмауэре Windows. Понадобятся права администратора.</span>
      </div>
      <div className="box onb-col" style={{ padding: '14px 16px', gap: 8 }}>
        <b className="t-task">Видны в сети · {d.discovered.length}</b>
        {d.discovered.length ? d.discovered.map((p: any) => <div key={p.id} className="kv"><span>{p.name}</span><b className={p.connected ? 'c-success' : ''}>{p.connected ? 'на связи' : 'виден'} · {(p.addrs[0] || '').match(/\/ip4\/([\d.]+)/)?.[1] || '—'}</b></div>) : <span className="t-body-s c-secondary">Пока никого. Другой Крайс в этой сети появится здесь через 10–20 секунд.</span>}
        <span className="t-body-s c-secondary" style={{ marginTop: 6 }}>Если коллега не находится сам — подключитесь по его адресу:</span>
        <div className="onb-row" style={{ gap: 8 }}><Input value={addr} onChange={setAddr} placeholder="192.168.1.24:47120" onEnter={() => go()} /><Button type="Secondary" disabled={!addr.trim() || busy} onClick={() => go()}>Подключиться</Button></div>
      </div>
    </div>
    <button className="t-task" style={{ alignSelf: 'flex-start' }} onClick={() => setLog(!log)}>Журнал связи  {log ? '↑' : '↓'}</button>
    {log && <div className="log">{[...d.log].reverse().slice(0, 150).map((l: any, i: number) => <div key={i} className={l.level}>{new Date(l.ts).toLocaleTimeString('ru-RU')} {l.msg}</div>)}</div>}
  </div>
  async function go() { setBusy(true); try { const who = await k.connectManual(b.id, addr); say(`Связались: ${who}`); setAddr('') } catch (e: any) { say('Не удалось: ' + e.message) } setBusy(false) }
}

// C1 · пригласить (C15 — подтверждение копирования)
export function InviteDialog({ onClose }: { onClose: () => void }) {
  const { board: b } = useApp()
  const [rights, setRights] = useState<'normal' | 'full'>('normal'), [code, setCode] = useState(''), [copied, setCopied] = useState(false)
  useEffect(() => { setCode(''); k.createInvite(b.id, rights).then(setCode) }, [rights])
  return <Dialog title="Пригласить в доску" wide onClose={onClose} text="Коллега должен быть в той же сети, что и вы." colActions actions={<>
    <Button wide disabled={!code} onClick={() => { copy(code); setCopied(true) }}>{copied ? 'Код скопирован' : 'Скопировать код'}</Button>
    <Button type="Ghost" wide onClick={onClose}>Готово</Button></>}>
    <div className="onb-col" style={{ gap: 10, padding: '0 32px 0 0' }}>
      <div className="onb-col" style={{ gap: 2 }}><Radio on={rights === 'full'} onChange={() => setRights('full')} label={<span className="t-task">Полные права</span>} /><span className="t-body-s c-secondary" style={{ paddingLeft: 24 }}>Менять параметры доски, приглашать и исключать людей</span></div>
      <div className="onb-col" style={{ gap: 2 }}><Radio on={rights === 'normal'} onChange={() => setRights('normal')} label={<span className="t-task">Обычные права</span>} /><span className="t-body-s c-secondary" style={{ paddingLeft: 24 }}>Работать с задачами</span></div>
    </div>
    <div className="fgroup" style={{ gap: 8, marginTop: 12 }}>
      <span className="lbl">Код приглашения</span>
      <div className="codebox">{code || '…'}</div>
      <span className="t-body-s c-secondary">{copied ? 'Дальше коллега вводит код у себя: «Войти по приглашению». Когда он подключится, вы увидите окно «Впустить».' : 'Действует 24 часа и только для одного человека. Перешлите его в мессенджере или продиктуйте.'}</span>
    </div>
    {copied && <Toast text="Код скопирован · ждём, когда коллега его введёт" />}
  </Dialog>
}

// C3 · кто-то входит
export function JoinRequestDialog({ r }: { r: { id: string; name: string; host: string; code: string; rights: string; boardName: string } }) {
  return <Dialog title={`${r.name} хочет войти на доску`} text={undefined} actions={<><Button style={{ flex: 1 }} onClick={() => k.decideJoin(r.id, true)}>Впустить</Button><Button type="Secondary" style={{ flex: 1 }} onClick={() => k.decideJoin(r.id, false)}>Отклонить</Button></>}>
    <div className="onb-row" style={{ gap: 12, margin: '6px 0' }}><Avatar m={{ peer: r.id, name: r.name, color: 'Blue' }} size={40} />
      <div className="onb-col" style={{ gap: 0 }}><b className="t-task">{r.name} · компьютер {r.host || '—'}</b><span className="t-body-s c-secondary">По коду {r.code.slice(0, 3)}-{r.code.slice(3, 7)} · {r.rights === 'full' ? 'полные' : 'обычные'} права · доска «{r.boardName}»</span></div></div>
    <p className="txt">Если вы никого не приглашали, нажмите «Отклонить». Код сразу перестанет действовать.</p>
  </Dialog>
}
