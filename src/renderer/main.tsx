import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/tektur/500.css'
import './styles.css'

declare global { interface Window { kreis: any } }
const k = window.kreis

type Member = { peer: string; name: string; color: string; rights: string; me: boolean; online: boolean; lastSync: number | null; missing: number }
type Card = { id: string; num: string; title: string; column: string; author: string; ts: number; movedTs: number; comments: { author: string; text: string; ts: number }[]
  delivery: { state: 'ok' | 'own' | 'part' | 'conflict'; missing?: string[]; who?: string[] }; history: { id: string; type: string; author: string; ts: number; data: any }[] }
type Board = { id: string; name: string; prefix: string; columns: { id: string; title: string; final?: boolean }[]; members: Member[]; cards: Card[]; pendingMine: number; myRights: string | null }
type Snap = { me: { peer: string; name: string }; boards: Board[] }

const time = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
const ago = (t: number | null) => {
  if (!t) return 'ещё не связывались'
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 30) return 'только что'; if (s < 3600) return `${Math.round(s / 60) || 1} мин назад`; return time(t)
}
const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?'

function Avatar({ m, size = 24 }: { m?: Member; size?: number }) {
  return <span className={`av av-${(m?.color || 'Blue').toLowerCase()}`} style={{ width: size, height: size, fontSize: size * 0.42 }} title={m?.name}>{initials(m?.name || '?')}</span>
}

function useSnap() {
  const [snap, setSnap] = useState<Snap | null>(null)
  useEffect(() => { k.snapshot().then(setSnap); const off = k.onState(setSnap); const t = setInterval(() => k.snapshot().then(setSnap), 5000); return () => { off(); clearInterval(t) } }, [])
  return snap
}

function App() {
  const snap = useSnap()
  const [boardId, setBoardId] = useState<string | null>(null)
  const [view, setView] = useState<'board' | 'welcome' | 'diag'>('board')
  const [dialog, setDialog] = useState<null | 'create' | 'join' | 'invite'>(null)
  const [openCard, setOpenCard] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 3500) }

  if (!snap) return <div className="loading">Запускаю узел…</div>
  const board = snap.boards.find((b) => b.id === boardId) || snap.boards[0]
  const showWelcome = !snap.boards.length || view === 'welcome'

  return (
    <div className="app">
      <aside className="side">
        <div className="logo">Крайс</div>
        <div className="side-label">Доски</div>
        {snap.boards.map((b) => (
          <button key={b.id} className={`nav ${b.id === board?.id && view === 'board' ? 'on' : ''}`} onClick={() => { setBoardId(b.id); setView('board'); setOpenCard(null) }}>
            <span className="nav-pre">{b.prefix}</span>{b.name}
          </button>
        ))}
        <button className="nav add" onClick={() => setDialog('create')}>+ Новая доска</button>
        <button className="nav add" onClick={() => setDialog('join')}>Войти по ключу</button>
        {board && view === 'board' && <>
          <div className="side-label">Команда</div>
          {board.members.map((m) => (
            <div key={m.peer} className="member">
              <Avatar m={m} /><span className="m-name">{m.name}{m.me ? ' (вы)' : ''}</span>
              <span className={`dot ${m.online ? 'on' : ''}`} title={m.online ? 'на связи' : 'не на связи · ' + ago(m.lastSync)} />
            </div>
          ))}
        </>}
        <div className="grow" />
        <button className={`nav ${view === 'diag' ? 'on' : ''}`} onClick={() => setView('diag')}>Связь и диагностика</button>
        <div className="me">{snap.me.name || 'Без имени'} · <span className="mono">…{snap.me.peer.slice(-6)}</span></div>
      </aside>

      <main className="main">
        {view === 'diag' ? <Diagnostics say={say} /> : showWelcome ? <Welcome onCreate={() => setDialog('create')} onJoin={() => setDialog('join')} /> :
          board && <BoardView board={board} snap={snap} onInvite={() => setDialog('invite')} onOpen={setOpenCard} say={say} />}
      </main>

      {board && openCard && view === 'board' && <CardPanel board={board} cardId={openCard} onClose={() => setOpenCard(null)} />}
      {dialog === 'create' && <CreateDialog snap={snap} onClose={() => setDialog(null)} onDone={(id) => { setBoardId(id); setView('board'); setDialog(null) }} />}
      {dialog === 'join' && <JoinDialog snap={snap} onClose={() => setDialog(null)} onDone={(id) => { setBoardId(id); setView('board'); setDialog(null); say('Вы на доске') }} />}
      {dialog === 'invite' && board && <InviteDialog board={board} onClose={() => setDialog(null)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function Welcome({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  return (
    <div className="welcome">
      <h1>Доска задач без сервера</h1>
      <p>Крайс хранит доску на компьютерах команды и синхронизирует её напрямую по локальной сети. Интернет и сервер не нужны.</p>
      <div className="row">
        <button className="btn primary" onClick={onCreate}>Создать доску</button>
        <button className="btn" onClick={onJoin}>Войти по ключу приглашения</button>
      </div>
    </div>
  )
}

function SyncStatus({ board }: { board: Board }) {
  const others = board.members.filter((m) => !m.me)
  const online = others.filter((m) => m.online).length
  if (!others.length) return <span className="sync muted">Вы одни на доске</span>
  if (board.pendingMine > 0) return <span className="sync"><span className="spin" />Синхронизация · {board.pendingMine} правок ждут доставки</span>
  return <span className="sync ok">Все правки доставлены · на связи {online} из {others.length}</span>
}

function Delivery({ card, board }: { card: Card; board: Board }) {
  const d = card.delivery
  if (d.state === 'ok') return null
  const who = (ids?: string[]) => (ids || []).map((p) => board.members.find((m) => m.peer === p)).filter(Boolean) as Member[]
  if (d.state === 'own') return <span className="dlv own">Только у вас</span>
  if (d.state === 'conflict') return <span className="dlv conflict">Конфликт</span>
  const list = who(d.missing)
  return <span className="dlv part" title={'Не дошло до: ' + list.map((m) => m.name).join(', ')}>Не дошло до {list.slice(0, 3).map((m) => <Avatar key={m.peer} m={m} size={16} />)}{list.length > 3 && `+${list.length - 3}`}</span>
}

function BoardView({ board, snap, onInvite, onOpen, say }: { board: Board; snap: Snap; onInvite: () => void; onOpen: (id: string) => void; say: (t: string) => void }) {
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const member = (p: string) => board.members.find((m) => m.peer === p)
  const add = async (col: string) => { if (!title.trim()) return setAdding(null); await k.createCard(board.id, title.trim(), col); setTitle(''); setAdding(null) }
  const drop = async (col: string) => {
    const c = board.cards.find((x) => x.id === drag); setDrag(null); setOver(null)
    if (c && c.column !== col) await k.moveCard(board.id, c.id, col)
  }
  return (
    <div className="board">
      <header className="bhead">
        <div><h2>{board.name}</h2><SyncStatus board={board} /></div>
        <div className="row">
          <button className="btn" onClick={() => k.syncNow().then(() => say('Синхронизация запущена'))}>Синхронизировать</button>
          {board.myRights === 'full' && <button className="btn primary" onClick={onInvite}>Пригласить</button>}
        </div>
      </header>
      <div className="cols">
        {board.columns.map((col) => {
          const cards = board.cards.filter((c) => c.column === col.id).sort((a, b) => b.movedTs - a.movedTs)
          return (
            <section key={col.id} className={`col ${over === col.id ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(col.id) }} onDragLeave={() => setOver(null)} onDrop={() => drop(col.id)}>
              <div className="col-head"><span>{col.title}</span><span className="count">{cards.length}</span></div>
              {cards.map((c) => (
                <article key={c.id} className={`card ${drag === c.id ? 'dragging' : ''} ${c.delivery.state === 'conflict' ? 'is-conflict' : ''}`} draggable
                  onDragStart={() => setDrag(c.id)} onDragEnd={() => { setDrag(null); setOver(null) }} onClick={() => onOpen(c.id)}>
                  <div className="card-top"><span className="mono num">{c.num}</span><Delivery card={c} board={board} /></div>
                  <div className="card-title">{c.title}</div>
                  <div className="card-foot"><Avatar m={member(c.author)} size={20} />{c.comments.length > 0 && <span className="muted">💬 {c.comments.length}</span>}</div>
                </article>
              ))}
              {adding === col.id ? (
                <div className="add-card">
                  <textarea autoFocus value={title} placeholder="Название задачи" onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(col.id) } if (e.key === 'Escape') setAdding(null) }} />
                  <div className="row"><button className="btn primary sm" onClick={() => add(col.id)}>Добавить</button><button className="btn sm" onClick={() => setAdding(null)}>Отмена</button></div>
                </div>
              ) : <button className="add-btn" onClick={() => { setAdding(col.id); setTitle('') }}>+ Задача</button>}
            </section>
          )
        })}
      </div>
    </div>
  )
}

function CardPanel({ board, cardId, onClose }: { board: Board; cardId: string; onClose: () => void }) {
  const c = board.cards.find((x) => x.id === cardId)
  const [text, setText] = useState('')
  if (!c) return null
  const member = (p: string) => board.members.find((m) => m.peer === p)
  const colName = (id: string) => board.columns.find((x) => x.id === id)?.title || id
  const label = (h: Card['history'][0]) => h.type === 'card.create' ? 'создал(а) задачу' : h.type === 'card.move' ? `перенёс(ла) в «${colName(h.data.column)}»` : 'оставил(а) комментарий'
  const conflictMoves = c.delivery.state === 'conflict' ? c.history.filter((h) => h.type === 'card.move').slice(-2) : []
  const send = async () => { if (!text.trim()) return; await k.comment(board.id, c.id, text.trim()); setText('') }
  return (
    <div className="panel">
      <div className="panel-head"><span className="mono num">{c.num}</span><button className="x" onClick={onClose}>×</button></div>
      <h3>{c.title}</h3>
      <div className="meta">
        <div><span className="muted">Статус</span>
          <select value={c.column} onChange={(e) => k.moveCard(board.id, c.id, e.target.value)}>{board.columns.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></div>
        <div><span className="muted">Автор</span><span className="who"><Avatar m={member(c.author)} size={20} />{member(c.author)?.name}</span></div>
        <div><span className="muted">Доставка</span>{c.delivery.state === 'ok' ? <span>Доставлено всем</span> : <Delivery card={c} board={board} />}</div>
      </div>
      {c.delivery.state === 'part' && <div className="note">Не дошло до: {(c.delivery.missing || []).map((p) => member(p)?.name).join(', ')}. Дойдёт, когда они появятся в сети вместе с кем-то из команды.</div>}
      {conflictMoves.length === 2 && (
        <div className="note conflict">
          Задачу перенесли одновременно, не видя правок друг друга. Выберите, где она должна быть:
          <div className="row">{conflictMoves.map((h) => <button key={h.id} className="btn sm" onClick={() => k.moveCard(board.id, c.id, h.data.column)}>{colName(h.data.column)} · {member(h.author)?.name}</button>)}</div>
        </div>
      )}
      <div className="section">История</div>
      <div className="history">
        {[...c.history].reverse().map((h) => (
          <div key={h.id} className="hist"><Avatar m={member(h.author)} size={20} /><div><b>{member(h.author)?.name}</b> {label(h)}{h.type === 'card.comment' && <div className="cmt">{h.data.text}</div>}</div><span className="muted mono">{time(h.ts)}</span></div>
        ))}
      </div>
      <div className="comment-box">
        <textarea value={text} placeholder="Комментарий" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send() }} />
        <button className="btn primary sm" onClick={send}>Отправить</button>
      </div>
    </div>
  )
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><div className="modal"><div className="modal-head"><h3>{title}</h3><button className="x" onClick={onClose}>×</button></div>{children}</div></div>
}

function CreateDialog({ snap, onClose, onDone }: { snap: Snap; onClose: () => void; onDone: (id: string) => void }) {
  const [name, setName] = useState(''), [me, setMe] = useState(snap.me.name), [err, setErr] = useState('')
  const go = async () => { if (!name.trim() || !me.trim()) return setErr('Заполните оба поля'); try { onDone(await k.createBoard(name.trim(), me.trim())) } catch (e: any) { setErr(e.message) } }
  return <Modal title="Новая доска" onClose={onClose}>
    <label>Название доски<input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Например, Ремонт склада" /></label>
    <label>Ваше имя для команды<input value={me} onChange={(e) => setMe(e.target.value)} placeholder="Как вас подписывать" /></label>
    {err && <div className="err">{err}</div>}
    <div className="row end"><button className="btn" onClick={onClose}>Отмена</button><button className="btn primary" onClick={go}>Создать</button></div>
  </Modal>
}

function JoinDialog({ snap, onClose, onDone }: { snap: Snap; onClose: () => void; onDone: (id: string) => void }) {
  const [key, setKey] = useState(''), [me, setMe] = useState(snap.me.name), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const [tried, setTried] = useState<{ addr: string; result: string }[]>([])
  const go = async () => {
    if (!key.trim() || !me.trim()) return setErr('Вставьте ключ и укажите имя')
    setBusy(true); setErr(''); setTried([])
    try { const r = await k.join(key, me.trim()); if (r.ok) onDone(r.boardId); else { setErr(r.error); setTried(r.tried) } } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }
  return <Modal title="Войти по ключу" onClose={onClose}>
    <label>Ключ приглашения<textarea className="mono key" autoFocus value={key} onChange={(e) => setKey(e.target.value)} placeholder="KREIS1.…" /></label>
    <label>Ваше имя для команды<input value={me} onChange={(e) => setMe(e.target.value)} /></label>
    {err && <div className="err">{err}</div>}
    {tried.length > 0 && <div className="tried">{tried.map((t, i) => <div key={i}><span className="mono">{t.addr.replace(/\/p2p\/.*/, '')}</span> — {t.result}</div>)}
      <div className="muted">Проверьте, что у пригласившего открыт Крайс, вы в одной сети и сеть в Windows отмечена как «Частная». Отчёт — в разделе «Связь и диагностика».</div></div>}
    <div className="row end"><button className="btn" onClick={onClose}>Отмена</button><button className="btn primary" disabled={busy} onClick={go}>{busy ? 'Подключаюсь…' : 'Войти'}</button></div>
  </Modal>
}

function InviteDialog({ board, onClose }: { board: Board; onClose: () => void }) {
  const [key, setKey] = useState(''), [rights, setRights] = useState<'normal' | 'full'>('normal'), [copied, setCopied] = useState(false)
  const make = async () => { setKey(await k.createInvite(board.id, rights)); setCopied(false) }
  return <Modal title={`Пригласить в «${board.name}»`} onClose={onClose}>
    <p className="muted">Ключ одноразовый, действует 24 часа. Отправьте его коллеге любым способом — в мессенджере или почтой.</p>
    <div className="seg">
      <button className={rights === 'normal' ? 'on' : ''} onClick={() => setRights('normal')}>Участник</button>
      <button className={rights === 'full' ? 'on' : ''} onClick={() => setRights('full')}>Полные права</button>
    </div>
    {key ? <>
      <textarea className="mono key" readOnly value={key} onFocus={(e) => e.target.select()} />
      <div className="row end"><button className="btn" onClick={make}>Новый ключ</button><button className="btn primary" onClick={() => { k.copy(key); setCopied(true) }}>{copied ? 'Скопировано' : 'Скопировать'}</button></div>
    </> : <div className="row end"><button className="btn primary" onClick={make}>Создать ключ</button></div>}
  </Modal>
}

function Diagnostics({ say }: { say: (t: string) => void }) {
  const [d, setD] = useState<any>(null), [nets, setNets] = useState<any[]>([])
  const load = () => { k.diagnostics().then(setD); k.netProfile().then(setNets) }
  useEffect(() => { load(); const off = k.onLog(() => k.diagnostics().then(setD)); const t = setInterval(load, 4000); return () => { off(); clearInterval(t) } }, [])
  const logRef = useRef<HTMLDivElement>(null)
  if (!d) return null
  const publicNet = nets.some((n) => n.category === 'Public')
  return (
    <div className="diag">
      <header className="bhead"><div><h2>Связь и диагностика</h2><span className="muted">Если доска не синхронизируется — сохраните отчёт и пришлите его.</span></div>
        <div className="row"><button className="btn" onClick={() => k.fixFirewall().then((r: any) => say(r.ok ? 'Правило брандмауэра добавлено' : r.error))}>Исправить брандмауэр</button>
          <button className="btn primary" onClick={() => k.saveReport().then((p: string | null) => p && say('Отчёт сохранён'))}>Сохранить отчёт</button></div></header>
      {publicNet && <div className="note conflict">Сеть отмечена в Windows как «Общедоступная» — в ней компьютеры не видят друг друга. Сделайте её «Частной». <button className="btn sm" onClick={() => k.openNetworkSettings()}>Открыть настройки сети</button></div>}
      <div className="grid">
        <div className="box"><div className="section">Этот компьютер</div>
          <div className="kv"><span>Имя</span><b>{d.host}</b></div>
          <div className="kv"><span>Версия</span><b>{d.app}</b></div>
          <div className="kv"><span>Порт</span><b className="mono">{d.port}</b></div>
          <div className="kv"><span>ID узла</span><b className="mono">…{d.peerId.slice(-12)}</b></div>
          {d.interfaces.map((i: any) => <div key={i.address} className="kv"><span>{i.iface}</span><b className="mono">{i.address}</b></div>)}
          {nets.map((n) => <div key={n.iface} className="kv"><span>Сеть «{n.name}»</span><b className={n.category === 'Public' ? 'bad' : ''}>{n.category === 'Public' ? 'Общедоступная' : n.category === 'Private' ? 'Частная' : 'Доменная'}</b></div>)}
        </div>
        <div className="box"><div className="section">Найдены в сети ({d.discovered.length})</div>
          {d.discovered.length ? d.discovered.map((p: any) => <div key={p.id} className="kv"><span>{p.name}</span><b className={p.connected ? 'good' : ''}>{p.connected ? 'на связи' : 'виден'} · <span className="mono">{(p.addrs[0] || '').replace(/\/p2p\/.*/, '')}</span></b></div>)
            : <div className="muted">Пока никого. Другой Крайс в этой сети появится здесь через 10–20 секунд.</div>}
          <div className="section">Соединения ({d.connections.length})</div>
          {d.connections.map((c: any, i: number) => <div key={i} className="kv"><span>{c.name}</span><b className="mono">{c.addr.replace(/\/p2p\/.*/, '')} {c.direction === 'inbound' ? '←' : '→'}</b></div>)}
        </div>
      </div>
      <div className="section">Журнал</div>
      <div className="log mono" ref={logRef}>{[...d.log].reverse().map((l: any, i: number) => <div key={i} className={l.level}>{time(l.ts)} {l.msg}</div>)}</div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
