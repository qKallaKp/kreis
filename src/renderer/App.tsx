// Оболочка приложения: шапка окна с вкладками, боковое меню, экраны и общие окна
import { tx } from './i18n'
import { useUpdate, UpdateChip, UpdateOffer, UpdateDialog } from './screens/Update'
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { SyncStatus, NavItem, Toast, Dialog, Button, Avatar, Delivery, Popover, IconButton } from './ds/ds'
import { k, type Snap, type Board, type JOp, ago, instr, gen, nameOf, summaryText, activeMembers, member, plural , undoKey } from './lib'
import { Onboarding } from './screens/Onboarding'
import { BoardView } from './screens/Board'
import { TaskTab } from './screens/TaskView'
import { BacklogView } from './screens/Backlog'
import { SearchView, ArchiveView } from './screens/Search'
import { MembersView, InviteDialog, JoinRequestDialog } from './screens/Members'
import { StatsView, ExportApprovals } from './screens/Stats'
import { ParamsView } from './screens/Params'

export type View = 'backlog' | 'board' | 'search' | 'archive' | 'members' | 'stats' | 'params'
export interface Ctx {
  snap: Snap; board: Board; journal: JOp[]; view: View; go: (v: View, opts?: any) => void
  openTask: (id: string, asTab?: boolean, background?: boolean) => void; say: (text: string, undo?: () => void) => void
  act: (type: string, data: any, undo?: { type: string; data: any }[] | null, msg?: string) => Promise<any>
  invite: () => void; searchQuery: string; setSearchQuery: (q: string) => void
}
export const AppCtx = createContext<Ctx>(null as any)
export const useApp = () => useContext(AppCtx)
const NO_OPS: JOp[] = []
// средняя кнопка мыши по карточке/строке задачи — открыть задачу во вкладке окна
export function useMiddleOpen(id: string) {
  const { openTask } = useApp()
  return { onMouseDown: (e: React.MouseEvent) => { if (e.button === 1) e.preventDefault() }, onAuxClick: (e: React.MouseEvent) => { if (e.button === 1) { e.preventDefault(); e.stopPropagation(); openTask(id, true, true) } } }
}

type WinTab = { kind: 'board'; id: string } | { kind: 'task'; board: string; task: string }

export function App() {
  const [status, setStatus] = useState<any>(null)
  const [snap, setSnapRaw] = useState<Snap | null>(null)
  // встроенная метка хранится по-русски — показываем на языке интерфейса
  const setSnap = (x: Snap | null) => { for (const b of x?.boards || []) for (const l of b.labels || []) if (l.builtin) l.name = tx('Заблокировано'); setSnapRaw(x) }
  const [boardId, setBoardId] = useState<string | null>(null)
  const [tabs, setTabs] = useState<WinTab[]>([])
  const [activeTab, setActiveTab] = useState(0)
  const upd = useUpdate(), [updOpen, setUpdOpen] = useState(false)
  useEffect(() => { const f = () => setUpdOpen(true); addEventListener('kreis:openUpdate', f); return () => removeEventListener('kreis:openUpdate', f) }, [])
  // ширина меню слева: тянется за край, запоминается на этом компьютере
  const [sideW, setSideW] = useState(() => { try { return Number(localStorage.getItem('kreis.sideW')) || 232 } catch { return 232 } })
  const setSide = (w: number) => { const v = Math.round(Math.min(400, Math.max(64, w))); setSideW(v); try { localStorage.setItem('kreis.sideW', String(v)) } catch {} }
  const [view, setView] = useState<View>('board')
  const [journalOf, setJournalOf] = useState<{ board: string; ops: JOp[] }>({ board: '', ops: [] })
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const [panelTask, setPanelTask] = useState<string | null>(null)
  const [dialog, setDialog] = useState<null | 'invite' | 'close' | 'away' | 'newBoard'>(null)
  const [syncPop, setSyncPop] = useState<DOMRect | null>(null)
  const [maximized, setMaximized] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [away, setAway] = useState<{ board: string; ops: JOp[] } | null>(null)
  const undoStack = useRef<(() => void)[]>([])
  const toastTimer = useRef<any>(null)

  const refreshStatus = useCallback(() => k.status().then(setStatus), [])
  useEffect(() => { refreshStatus(); k.theme().then((t: string) => document.documentElement.dataset.theme = t); const o1 = k.onTheme((t: string) => (document.documentElement.dataset.theme = t)); const o2 = k.onMaximized(setMaximized); return () => { o1(); o2() } }, [])
  useEffect(() => {
    if (status?.vault !== 'open') return
    k.snapshot().then(setSnap)
    const off = k.onState(setSnap); const t = setInterval(() => k.snapshot().then(setSnap), 5000)
    return () => { off(); clearInterval(t) }
  }, [status?.vault])

  // вкладки: доски открываются вкладками окна
  useEffect(() => {
    if (!snap) return
    const ids = snap.boards.map((b) => b.id)
    setTabs((ts) => {
      let n = ts.filter((t) => ids.includes(t.kind === 'board' ? t.id : t.board))
      for (const id of ids) if (!n.some((t) => t.kind === 'board' && t.id === id)) n.push({ kind: 'board', id })
      return n.length === ts.length && n.every((t, i) => t === ts[i]) ? ts : n
    })
    if (!boardId || !ids.includes(boardId)) setBoardId(ids[0] || null)
  }, [snap])
  // подсвечена должна быть вкладка той доски, что на экране (например, только что созданной через «+»)
  useEffect(() => {
    const cur = tabs[activeTab]
    if (cur && (cur.kind === 'board' ? cur.id : cur.board) === boardId) return
    const i = tabs.findIndex((t) => t.kind === 'board' && t.id === boardId)
    if (i >= 0) setActiveTab(i)
  }, [boardId, tabs])
  const board = snap?.boards.find((b) => b.id === boardId) || null

  // журнал текущей доски — для истории, статистики и сводки
  useEffect(() => { if (!board) return; const id = board.id; k.journal(id).then((ops: JOp[]) => setJournalOf({ board: id, ops })) }, [board?.id, board?.opsCount])
  // журнал другой доски не показываем: пока грузится новый — пусто, а не чужие цифры
  const journal = board && journalOf.board === board.id ? journalOf.ops : NO_OPS

  // «Пока вас не было» — после входа
  const awayShown = useRef(false)
  useEffect(() => {
    if (!board || awayShown.current || !journal.length) return
    awayShown.current = true
    const ops = journal.filter((o) => o.author !== snap!.me.peer && o.ts > board.seenAt && board.seenAt > 0 && ['task.create', 'task.set', 'task.comment', 'member.add', 'sprint.start', 'sprint.finish'].includes(o.type) && !(o.type === 'task.set' && o.data.field === 'rank'))
    if (ops.length) { setAway({ board: board.id, ops }); setDialog('away') }
    k.markSeen(board.id)
  }, [journal])
  useEffect(() => { const t = setInterval(() => boardId && k.markSeen(boardId), 60000); return () => clearInterval(t) }, [boardId])
  // что пришло, пока окно на экране, — уже увидено: иначе после перезагрузки окна (смена языка) всплыло бы «Пока вас не было»
  useEffect(() => { if (board && awayShown.current && document.visibilityState === 'visible') k.markSeen(board.id) }, [journal.length])

  const say = useCallback((text: string, undo?: () => void) => {
    clearTimeout(toastTimer.current); setToast({ text, undo }); if (undo) undoStack.current.push(undo)
    toastTimer.current = setTimeout(() => setToast(null), 8000)
  }, [])
  // единственная горячая клавиша — Ctrl+Z (на Mac ⌘Z через меню)
  useEffect(() => {
    let lastUndo = 0 // если и окно, и меню поймали одно нажатие — отменяем один раз
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' || (e.ctrlKey && e.code === 'KeyZ')) {
        const el = document.activeElement as HTMLElement; if (el && /INPUT|TEXTAREA/.test(el.tagName)) return
        const u = undoStack.current.pop(); if (u) { e.preventDefault(); lastUndo = Date.now(); u(); setToast({ text: tx("Отменено") }); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3000) }
      }
    }
    window.addEventListener('keydown', key)
    // Mac: ⌘Z ловит меню «Правка → Отменить» и присылает сюда
    const off = k.onUndo?.(() => {
      if (Date.now() - lastUndo < 400) return
      const el = document.activeElement as HTMLElement
      if (el && /INPUT|TEXTAREA/.test(el.tagName)) { document.execCommand('undo'); return }
      const u = undoStack.current.pop(); if (u) { u(); setToast({ text: tx("Отменено") }); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3000) }
    })
    return () => { window.removeEventListener('keydown', key); off?.() }
  }, [])

  // закрытие окна: если правки не ушли — спросить (C5)
  useEffect(() => k.onCloseRequest(() => {
    const s = snapRef.current; const pending = s?.boards.reduce((n, b) => n + b.pendingMine, 0) || 0
    if (pending > 0) setDialog('close'); else k.win('quit')
  }), [])
  const snapRef = useRef(snap); snapRef.current = snap

  if (!status) return null
  if (status.vault !== 'open' || !snap || !snap.boards.length) {
    return <div className="app"><TitleBar path={tx("Крайс")} maximized={maximized} />
      {snap?.closed?.length ? <Removed c={snap.closed[0]} onOk={() => k.dismissClosed(snap.closed[0].id)} /> :
        <Onboarding mode={status.vault} name={status.name} onDone={(b) => { refreshStatus(); if (b) setBoardId(b); k.snapshot().then(setSnap) }} />}
    </div>
  }
  if (snap.closed?.length) return <div className="app"><TitleBar path={tx("Крайс")} maximized={maximized} /><Removed c={snap.closed[0]} onOk={() => k.dismissClosed(snap.closed[0].id)} /></div>
  if (!board) return null
  ;(window as any).__me = snap.me.peer

  const openTab = tabs[activeTab]
  const taskTab = openTab?.kind === 'task' ? openTab : null

  const ctx: Ctx = {
    snap, board, journal, view, searchQuery, setSearchQuery,
    go: (v) => { setView(v); setPanelTask(null); const i = tabs.findIndex((t) => t.kind === 'board' && t.id === board.id); if (i >= 0) setActiveTab(i) },
    openTask: (id, asTab, background) => {
      if (asTab) {
        const ex = tabs.findIndex((t) => t.kind === 'task' && t.task === id)
        if (background) { if (ex < 0) { setTabs([...tabs, { kind: 'task', board: board.id, task: id }]); const tt = board.tasks.find((x) => x.id === id); say(tx("{0} открыта во вкладке", tt?.num || '')) } return }
        if (ex >= 0) setActiveTab(ex); else { setTabs([...tabs, { kind: 'task', board: board.id, task: id }]); setActiveTab(tabs.length) } setPanelTask(null)
      }
      else setPanelTask(id)
    },
    say,
    act: async (type, data, undo, msg) => {
      const r = await k.act(board.id, type, data)
      if (undo || msg) say(msg || tx("Готово"), undo ? () => { k.actMany(board.id, undo) } : undefined)
      return r
    },
    invite: () => setDialog('invite'),
  }

  const others = activeMembers(board).filter((m) => !m.me)
  const onlineNames = others.filter((m) => m.online).map((m) => m.name)
  const sync = board.pendingMine > 0 ? { s: 'Pending' as const, t: onlineNames.length ? tx("Синхронизация") : tx("{0} {1} ждут коллег", board.pendingMine, plural(board.pendingMine, tx("правка"), tx("правки"), tx("правок"))) }
    : !others.length ? { s: 'Ok' as const, t: tx("Ты один на доске") } : onlineNames.length ? { s: 'Ok' as const, t: tx("Сверено · {0} в сети", onlineNames.join(', ')) } : { s: 'Offline' as const, t: tx("Коллеги не в сети") }

  return <AppCtx.Provider value={ctx}>
    <div className="app">
      <TitleBar path={tx("Крайс")} maximized={maximized} sync={<><UpdateChip u={upd} onClick={() => setUpdOpen(true)} /><SyncStatus state={sync.s} text={sync.t} onClick={() => setSyncPop(syncPop ? null : (document.querySelector('.titlebar .sync') as HTMLElement).getBoundingClientRect())} /></>}>
        {tabs.map((t, i) => {
          const b = snap.boards.find((x) => x.id === (t.kind === 'board' ? t.id : t.board)); if (!b) return null
          const task = t.kind === 'task' ? b.tasks.find((x) => x.id === t.task) : null
          return <div key={i} className={`wtab ${i === activeTab ? 'on' : ''} ${t.kind === 'task' ? 'wide' : ''}`} onMouseDown={() => { setActiveTab(i); setBoardId(b.id) }}>
            <span className="nm">{t.kind === 'board' ? b.name : `${task?.num || ''} · ${task?.title || ''}`}</span>
            {t.kind === 'task' && <button className="cl" onMouseDown={(e) => { e.stopPropagation(); const n = tabs.filter((_, j) => j !== i); setTabs(n); setActiveTab(Math.max(0, Math.min(activeTab >= i ? activeTab - 1 : activeTab, n.length - 1))) }}>✕</button>}
          </div>
        })}
        <button className="wtab-add" title={tx("Новая доска")} onMouseDown={() => setDialog('newBoard')}>+</button>
      </TitleBar>
      {taskTab ? <TaskTab taskId={taskTab.task} onCollapse={() => { const i = tabs.findIndex((t) => t.kind === 'board' && t.id === board.id); setTabs(tabs.filter((_, j) => j !== activeTab)); setActiveTab(i < activeTab ? i : Math.max(0, i - 1)); setPanelTask(taskTab.task) }} /> :
        <div className="body">
          <aside className={`side ${sideW < 140 ? 'narrow' : ''}`} style={{ width: sideW }}>
            <div className="side-grip" title={tx("Потяните, чтобы изменить ширину. Двойной щелчок — как было")} onDoubleClick={() => setSide(232)} onMouseDown={(e) => {
              e.preventDefault(); const x0 = e.clientX, w0 = sideW
              const mv = (ev: MouseEvent) => setSide(w0 + ev.clientX - x0); const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); document.body.classList.remove('resizing') }
              document.body.classList.add('resizing'); addEventListener('mousemove', mv); addEventListener('mouseup', up)
            }} />
            {(['backlog', 'board', 'search', 'archive', 'members', 'stats', 'params'] as View[]).map((v, i) =>
              <NavItem key={v} n={'0' + (i + 1)} on={view === v} label={{ backlog: tx("Бэклог"), board: tx("Доска"), search: tx("Поиск"), archive: tx("Архив"), members: tx("Участники"), stats: tx("Статистика"), params: tx("Параметры") }[v]}
                badge={v === 'members' && snap.joinRequests.some((r) => r.board === board.id) ? '●' : v === 'stats' && board.exports.some((e) => e.state === 'pending' && board.myRights === 'full') ? '●' : undefined} onClick={() => ctx.go(v)} />)}
          </aside>
          <main className="main" key={board.id}>
            <VersionBanner board={board} />
            {view === 'board' && <BoardView panelTask={panelTask} setPanelTask={setPanelTask} />}
            {view === 'backlog' && <BacklogView panelTask={panelTask} setPanelTask={setPanelTask} />}
            {view === 'search' && <SearchView />}
            {view === 'archive' && <ArchiveView />}
            {view === 'members' && <MembersView />}
            {view === 'stats' && <StatsView />}
            {view === 'params' && <ParamsView />}
          </main>
        </div>}
      {board.broken && <Broken board={board} />}
      {syncPop && <SyncPanel anchor={syncPop} onClose={() => setSyncPop(null)} />}
      {snap.joinRequests.filter((r) => snap.boards.some((b) => b.id === r.board)).slice(0, 1).map((r) => <JoinRequestDialog key={r.id} r={r} />)}
      {view !== 'stats' && <ExportApprovals />}
      {dialog === 'invite' && <InviteDialog onClose={() => setDialog(null)} />}
      {!updOpen && <UpdateOffer u={upd} onOpen={() => setUpdOpen(true)} />}
      {updOpen && upd && upd.state !== 'idle' && upd.state !== 'checking' && upd.state !== 'none' && <UpdateDialog u={upd} pending={snap.boards.reduce((n, b) => n + (b.pendingMine || 0), 0)} onClose={() => setUpdOpen(false)} />}
      {dialog === 'newBoard' && <NewBoardDialog onClose={() => setDialog(null)} onDone={(id) => { setDialog(null); setBoardId(id); setView('board') }} />}
      {dialog === 'close' && <CloseDialog onClose={() => setDialog(null)} />}
      {dialog === 'away' && away && <AwayDialog ops={away.ops} onClose={() => setDialog(null)} />}
      {toast && <Toast text={toast.text} action={toast.undo ? tx("Отменить · {0}", undoKey()) : undefined} onAction={() => { const u = undoStack.current.pop(); u?.(); setToast({ text: tx("Отменено") }); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3000) }} />}
    </div>
  </AppCtx.Provider>
}

function TitleBar({ path, children, sync, maximized }: { path: string; children?: React.ReactNode; sync?: React.ReactNode; maximized?: boolean }) {
  return <div className="titlebar">
    <span className="path">{path}</span>
    {children && <div className="tabs">{children}</div>}
    <span className="grow" />
    {sync}
    <div className="win"><button title={tx("Свернуть")} onClick={() => k.win('min')}>—</button><button title={maximized ? tx("Вернуть") : tx("Развернуть")} onClick={() => k.win('max')}>{maximized ? '❐' : '□'}</button><button title={tx("Закрыть")} onClick={() => k.win('close')}>✕</button></div>
  </div>
}

// C4 · Кто что получил — по нажатию на статус сети
function SyncPanel({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }) {
  const { board, openTask } = useApp()
  const others = activeMembers(board).filter((m) => !m.me)
  const online = others.filter((m) => m.online), off = others.filter((m) => !m.online)
  const mine = board.tasks.filter((t) => t.delivery.state === 'own')
  const kind = (o: any) => o.type === 'task.comment' ? tx("комментарий") : o.type === 'task.create' ? tx("создана") : tx("правка")
  const pending = board.pendingOps.filter((o) => o.data?.id).slice(-6).reverse()
  return <Popover anchor={anchor} onClose={onClose} width={420} align="right">
    <div className="syncpanel">
      <div className="sp-head"><b className="t-task">{tx("Связь с командой")}</b><IconButton glyph="✕" sm onClick={onClose} /></div>
      {online.length > 0 && <><span className="lbl">{tx("В сети")}</span>{online.map((m) => <div key={m.peer} className="sp-row"><Avatar m={m} size={24} /><span className="t-task">{m.name}</span><span className="t-body-s c-secondary">{tx("сверено")} {ago(m.lastSync)}</span></div>)}</>}
      {off.length > 0 && <><span className="lbl">{tx("Давно не в сети")}</span>{off.map((m) => <div key={m.peer} className="sp-row"><Avatar m={m} size={24} /><span className="t-task">{m.name}</span><span className="t-body-s c-secondary">{m.lastSync ? ago(m.lastSync) : tx("ещё не сверялись")}</span></div>)}</>}
      {!others.length && <span className="t-body c-secondary">{tx("Вы одни на доске. Пригласите коллег — правки будут сверяться автоматически.")}</span>}
      <div className="sp-line" />
      {board.pendingMine > 0 ? <>
        <span className="lbl">{mine.length ? tx("Только у тебя · {0}", mine.length) : tx("Ещё не у всех · {0}", board.pendingMine)}</span>
        {pending.map((o) => { const t = board.tasks.find((x) => x.id === o.data.id); return t && <button key={o.id} className="sp-row" onClick={() => { openTask(t.id); onClose() }}><Delivery state={t.delivery.state === 'own' ? 'own' : 'part'} mark people={(t.delivery.missing || []).map((p) => member(board, p)!).filter(Boolean)} /><span className="t-body">{t.num} · {kind(o)}</span></button> })}
        <span className="t-body-s c-secondary">{tx("Уйдут сами, как только коллеги их заберут.")}</span>
      </> : <span className="t-body-s c-secondary">{tx("Все ваши правки уже у коллег.")}</span>}
      <div className="onb-row" style={{ gap: 8 }}><Button type="Secondary" onClick={() => k.syncNow()}>{tx("Сверить сейчас")}</Button></div>
    </div>
  </Popover>
}

// C5 · Закрыть, когда правки не ушли
function CloseDialog({ onClose }: { onClose: () => void }) {
  const { board } = useApp()
  const items = board.pendingOps.filter((o) => o.data?.id).slice(-5).reverse()
  const n = board.pendingMine
  return <Dialog title={tx("{0} {1} пока никто не видел", n, plural(n, tx("правку"), tx("правки"), tx("правок")))} wide onClose={onClose} colActions
    actions={<><Button wide onClick={() => { onClose(); k.win('tray') }}>{tx("Свернуть в трей и отправить, когда смогу")}</Button><Button type="Secondary" wide onClick={() => k.win('quit')}>{tx("Закрыть всё равно")}</Button></>}>
    <div className="onb-col" style={{ gap: 8 }}>
      {items.map((o) => { const t = board.tasks.find((x) => x.id === o.data.id); return t && <div key={o.id} className="onb-row" style={{ gap: 10 }}><Delivery state="own" mark /><span className="t-body">{t.num} · {o.type === 'task.comment' ? tx("комментарий") : o.type === 'task.create' ? tx("создана «{0}»", t.title) : tx("правка")}</span></div> })}
    </div>
    <p className="txt">{tx("Они сохранены на этом компьютере. Коллеги увидят их, когда вы с ними сверитесь: оставьте Крайс в трее или откройте его, когда будете в одной сети.")}</p>
  </Dialog>
}

// C6 · Пока тебя не было
function AwayDialog({ ops, onClose }: { ops: JOp[]; onClose: () => void }) {
  const { board, openTask } = useApp()
  const others = activeMembers(board).filter((m) => !m.me)
  const fresh = others.filter((m) => m.online).map((m) => tx("Сверено с {0} {1}", instr(m.name), ago(m.lastSync)))
  const stale = others.filter((m) => !m.online).map((m) => (m.lastSync ? tx("{0} не в сети · на связи {1}", m.name, ago(m.lastSync)) : tx("{0} не в сети", m.name)))
  const shown = ops.slice(-4).reverse()
  return <Dialog title={tx("Пока вас не было · {0} {1}", ops.length, plural(ops.length, tx("изменение"), tx("изменения"), tx("изменений")))} wide="x" onClose={onClose} actions={<Button wide onClick={onClose}>{tx("К доске")}</Button>}>
    <div className="note-box"><span className="t-body">{[...fresh, ...stale].join(' · ') || tx("Коллеги пока не в сети")}</span></div>
    <div className="onb-col" style={{ gap: 4 }}>
      {shown.map((o) => { const t = board.tasks.find((x) => x.id === o.data?.id); return <button key={o.id} className="away-row" onClick={() => { if (t) { openTask(t.id); onClose() } }}><span className="t-body-s c-secondary">{t?.num || ''}</span><span className="t-body">{summaryText(board, o)}</span></button> })}
      {ops.length > shown.length && <span className="t-body c-secondary">{tx("ещё")} {ops.length - shown.length} {plural(ops.length - shown.length, tx("изменение"), tx("изменения"), tx("изменений"))}</span>}
    </div>
    {stale.length > 0 && <span className="t-body-s c-secondary">{tx("Если у")} {others.filter((m) => !m.online).map((m) => m.name).join(', ')} {tx("есть правки, которых нет у остальных, они придут, когда")} {others.filter((m) => !m.online).length > 1 ? tx("они выйдут") : tx("он(а) выйдет")} {tx("на связь.")}</span>}
  </Dialog>
}

// C11 · Доска недоступна
function Removed({ c, onOk }: { c: { name: string; reason: string }; onOk: () => void }) {
  return <div className="center-msg"><div className="onb-col" style={{ width: 480, gap: 32 }}>
    <div className="removed-ico" />
    <div className="onb-col" style={{ gap: 12 }}>
      <h2 className="t-h" style={{ fontSize: 22, lineHeight: '26px' }}>{tx("Доска «")}{c.name}{tx("» вам больше недоступна")}</h2>
      <span className="t-body c-secondary">{tx("Вас исключили из доски. Задачи, комментарии и история на этом компьютере удалены.")}</span>
      <span className="t-body c-secondary">{tx("Если это ошибка, попросите")} {c.reason || tx("коллегу с полными правами")} {tx("пригласить вас снова.")}</span>
    </div>
    <div className="onb-row" style={{ gap: 12 }}><Button onClick={onOk}>{tx("Понятно")}</Button></div>
  </div></div>
}

// I9 / I21 · Доска не открылась
function Broken({ board }: { board: Board }) {
  const [details, setDetails] = useState(false), [diag, setDiag] = useState<any>(null)
  useEffect(() => { k.diagnostics().then(setDiag) }, [])
  const online = activeMembers(board).filter((m) => !m.me && m.online).map((m) => m.name)
  const info = diag?.boards.find((b: any) => b.id === board.id)
  return <div className="overlay" style={{ inset: '40px 0 0 0' }}><div className="dialog" style={{ width: 480 }}>
    <div className="broken-ico">!</div>
    <h3>{tx("Не удалось открыть доску «")}{board.name}»</h3>
    <p className="txt">{tx("Файл доски на этом компьютере повреждён.")} {online.length ? tx("{0} сейчас в сети: доску можно забрать у них заново.", online.join(tx(" и "))) : tx("Когда коллеги будут в сети, доску можно будет забрать у них заново.")}</p>
    {board.pendingMine > 0 && <span className="t-body c-warning">{board.pendingMine} {plural(board.pendingMine, tx("правка"), tx("правки"), tx("правок"))}{tx(", которые не успели уйти коллегам, восстановить не получится.")}</span>}
    {details && info && <div className="note-box t-body-s c-secondary" style={{ userSelect: 'text' }}><span>{tx("Файл:")} {info.file}</span><span>{tx("Ошибка: часть записей не прошла проверку целостности")}</span><span>{tx("Последняя сверка:")} {Object.entries(board.members).length ? ago(Math.max(0, ...board.members.map((m) => m.lastSync || 0))) : '—'}</span>
      <Button type="Secondary" onClick={() => copy(JSON.stringify(info, null, 2))}>{tx("Скопировать подробности")}</Button></div>}
    <div className="acts"><Button type="Secondary" onClick={() => setDetails(!details)}>{details ? tx("Скрыть подробности") : tx("Подробности для специалиста")}</Button><Button disabled={!online.length} onClick={() => k.refetchBoard(board.id)}>{tx("Восстановить у коллег")}</Button></div>
  </div></div>
}
const copy = (t: string) => k.copy(t)

function NewBoardDialog({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const [name, setName] = useState('')
  return <Dialog title={tx("Новая доска")} onClose={onClose} text={tx("Колонки «К работе», «В работе», «Готово». Спринты и оценку можно настроить в параметрах.")} actions={<><Button type="Secondary" onClick={onClose}>{tx("Отмена")}</Button><Button disabled={!name.trim()} onClick={async () => onDone(await k.createBoard({ name: name.trim(), columns: [tx("К работе"), tx("В работе"), tx("Готово")], sprints: false, unit: 'sp' }))}>{tx("Создать")}</Button></>}>
    <div className="fgroup"><span className="lbl">{tx("Название")}</span><input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={async (e) => { if (e.key === 'Enter' && name.trim()) onDone(await k.createBoard({ name: name.trim(), columns: [tx("К работе"), tx("В работе"), tx("Готово")], sprints: false, unit: 'sp' })) }} /></div>
  </Dialog>
}

// у кого-то из участников другая версия правил доски: молча расходиться нельзя — говорим и предлагаем обновиться
function VersionBanner({ board }: { board: Board }) {
  const [hidden, setHidden] = useState<string>('')
  const me = board.members.find((m) => m.me)
  const mine = me?.ver?.model
  const odd = activeMembers(board).filter((m) => !m.me && m.ver && mine && m.ver.model !== mine)
  const key = odd.map((m) => m.peer + m.ver!.model).join()
  if (!odd.length || hidden === key) return null
  const newer = odd.filter((m) => m.ver!.model > mine!), older = odd.filter((m) => m.ver!.model < mine!)
  const names = (l: typeof odd) => l.map((m) => gen(m.name)).join(tx(" и "))
  const v = (l: typeof odd) => l[0].ver!.app && l[0].ver!.app !== me?.ver?.app ? ` (${l[0].ver!.app})` : ''
  return <div className="ver-banner">
    <span className="t-body">{newer.length ? tx("У {0} Крайс новее{1}. Обновитесь — пока версии разные, доска у вас может выглядеть не так, как у них.", names(newer), v(newer))
      : tx("У {0} старая версия Крайса{1}. Пока не обновятся, доска у вас может выглядеть по-разному. Попросите открыть Параметры → Проверить обновления.", names(older), v(older))}</span>
    <span className="grow" />
    {newer.length > 0 && <Button onClick={() => { k.checkUpdate(); dispatchEvent(new Event('kreis:openUpdate')) }}>{tx("Проверить обновления")}</Button>}
    <Button type="Ghost" onClick={() => setHidden(key)}>{tx("Скрыть")}</Button>
  </div>
}

