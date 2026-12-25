// A · Вход и создание доски: A1–A13, I1–I4, C2, C12, C13
import { tx } from '../i18n'
import React, { useEffect, useState } from 'react'
import { Button, Input, Checkbox, ChoiceCard, Toggle, Logo, Toast } from '../ds/ds'
import { k, copy, addDays, today, gen, acc, dat } from '../lib'
import { useUpdate } from './Update'

type Step = 'hello' | 'recovery' | 'start' | 'new' | 'code' | 'join' | 'manual' | 'other' | 'login' | 'forgot' | 'newpass'

export function Onboarding({ mode, name, onDone, boardName }: { mode: 'none' | 'locked' | 'open'; name: string; onDone: (board?: string) => void; boardName?: string }) {
  const [step, setStep] = useState<Step>(mode === 'locked' ? 'login' : mode === 'open' ? 'start' : 'hello')
  const [toast, setToast] = useState('')
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(''), 4000) }
  const [recovery, setRecovery] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [joinTry, setJoinTry] = useState(0)
  const [manual, setManual] = useState('')
  return <div className="onb">
    {step === 'hello' && <Hello onNext={(code) => { setRecovery(code); setStep('recovery') }} />}
    {step === 'recovery' && <Recovery code={recovery} say={say} onNext={() => setStep('start')} />}
    {step === 'start' && <Start onNew={() => setStep('new')} onJoin={() => setStep('code')} />}
    {step === 'new' && <NewBoard onBack={() => setStep('start')} onDone={onDone} />}
    {step === 'code' && <JoinCode onBack={() => setStep('start')} onNext={(c) => { setJoinCode(c); setManual(''); setStep('join') }} />}
    {step === 'join' && <Joining key={joinCode + '|' + joinTry} code={joinCode} manual={manual} onDone={onDone} onNewCode={(c?: string) => { if (c) { setJoinCode(c); setManual(''); setJoinTry((n) => n + 1) } else setStep('code') }} onCancel={() => setStep('start')} onManual={() => setStep('manual')} onOther={(addr) => { setManual(addr); setStep('join') }} />}
    {step === 'manual' && <Manual code={joinCode} onBack={() => setStep('join')} onGo={(addr, code) => { setManual(addr); setJoinCode(code); setStep('join') }} />}
    {step === 'login' && <Login name={name} boardName={boardName} onDone={() => onDone()} onForgot={() => setStep('forgot')} />}
    {step === 'forgot' && <Forgot onBack={() => setStep('login')} onRecovered={() => setStep('newpass')} onInvite={async () => { await k.resetLocal(); setStep('hello') }} />}
    {step === 'newpass' && <NewPassword onDone={() => onDone()} />}
    {toast && <Toast text={toast} />}
  </div>
}

const Head = ({ title, text }: { title: string; text?: React.ReactNode }) => <div className="onb-head"><h2 className="t-h">{title}</h2>{text && <p className="t-body c-secondary">{text}</p>}</div>
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="fgroup"><span className="lbl">{label}</span>{children}</div>

function Hello({ onNext }: { onNext: (code: string) => void }) {
  const [name, setName] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const go = async () => {
    if (!name.trim()) return setErr(tx("Напишите, как вас зовут коллеги"))
    if (pw.length < 6) return setErr(tx("Пароль — хотя бы 6 символов"))
    if (pw !== pw2) return setErr(tx("Пароли не совпадают"))
    setBusy(true); try { onNext(await k.setup(name.trim(), pw)) } catch (e: any) { setErr(e.message) } setBusy(false)
  }
  return <div className="onb-col" style={{ width: 400 }}>
    <Logo />
    <div className="onb-col" style={{ gap: 32 }}>
      <Head title={tx("Доска задач, которая живёт на компьютерах команды")} text={tx("Без сервера, облака и интернета.")} />
      <div className="onb-col" style={{ gap: 16 }}>
        <Field label={tx("Как вас зовут коллеги")}><Input value={name} onChange={setName} autoFocus style={{ minHeight: 40 }} /></Field>
        <Field label={tx("Пароль")}><Input type="password" value={pw} onChange={setPw} state={err && pw.length < 6 ? 'Error' : undefined} /></Field>
        <Field label={tx("Повторите пароль")}><Input type="password" value={pw2} onChange={setPw2} onEnter={go} state={err && pw !== pw2 ? 'Error' : undefined} /></Field>
      </div>
      <div className="onb-col" style={{ gap: 10 }}>
        {err ? <span className="err">{err}</span> : <span className="t-body-s c-secondary">{tx("Пароль открывает доску на этом компьютере и нигде не хранится.")}</span>}
        <Button wide disabled={busy} onClick={go}>{busy ? tx("Готовим…") : tx("Дальше")}</Button>
      </div>
    </div>
  </div>
}

function Recovery({ code, onNext, say }: { code: string; onNext: () => void; say: (t: string) => void }) {
  const [saved, setSaved] = useState(false)
  return <div className="onb-col" style={{ width: 400 }}>
    <Head title={tx("Сохраните код восстановления")} text={tx("Если забудете пароль, а коллег рядом не будет, открыть доску сможет только этот код.")} />
    <div className="onb-col" style={{ gap: 6 }}>
      <div className="codebox" style={{ minHeight: 80 }}>{code}</div>
      <div className="onb-row"><Button type="Secondary" style={{ flex: 1 }} onClick={() => { copy(code); say(tx("Код скопирован. Сохраните его вне этого компьютера.")) }}>{tx("Скопировать")}</Button>
        <Button type="Secondary" style={{ flex: 1 }} onClick={async () => { const p = await k.saveText(tx("Крайс — код восстановления.txt"), tx("Код восстановления Крайса\n{0}\n\nОткрывает доску, если забыт пароль. Не храните его на этом компьютере.\n", code)); if (p) say(tx("Сохранено: ") + p) }}>{tx("Сохранить в файл")}</Button></div>
    </div>
    <div className="onb-col" style={{ gap: 32 }}>
      <div className="onb-col" style={{ gap: 4 }}>
        <Checkbox on={saved} onChange={setSaved} label={tx("Я сохранил код в надёжном месте")} />
        <span className="t-body-s c-secondary">{tx("Не храните код на этом же компьютере: если его украдут, код откроет доску.")}</span>
      </div>
      <Button wide disabled={!saved} onClick={onNext}>{tx("Дальше")}</Button>
    </div>
  </div>
}

function Start({ onNew, onJoin }: { onNew: () => void; onJoin: () => void }) {
  return <div className="onb-col" style={{ width: 800, gap: 32, alignItems: 'center' }}>
    <h2 className="t-h">{tx("С чего начнём?")}</h2>
    <div className="onb-row" style={{ gap: 12, width: '100%' }}>
      {[{ t: tx("Создать доску"), d: tx("Начать одному. Коллег позвать, когда удобно."), f: onNew, g: '+' }, { t: tx("Войти по приглашению"), d: tx("Коллега прислал код. Подключиться к его доске."), f: onJoin, g: '→' }].map((c) =>
        <button key={c.t} className="pick box" onClick={c.f}><span className="pick-ico">{c.g}</span><span className="onb-col" style={{ gap: 4 }}><b className="t-title">{c.t}</b><span className="t-body c-secondary">{c.d}</span></span><span className="t-task pick-go">{tx("Выбрать →")}</span></button>)}
    </div>
  </div>
}

function NewBoard({ onBack, onDone }: { onBack: () => void; onDone: (b: string) => void }) {
  const [name, setName] = useState(''), [cols, setCols] = useState([tx("К работе"), tx("В работе"), tx("Готово")]), [sprints, setSprints] = useState(false), [unit, setUnit] = useState<'sp' | 'h'>('sp'), [err, setErr] = useState('')
  const [drag, setDrag] = useState<number | null>(null)
  const go = async () => {
    if (!name.trim()) return setErr(tx("Назовите доску"))
    const c = cols.map((x) => x.trim()).filter(Boolean); if (c.length < 2) return setErr(tx("Нужно хотя бы две колонки"))
    try { onDone(await k.createBoard({ name: name.trim(), columns: c, sprints, unit, sprintStart: today(), sprintEnd: addDays(today(), 13) })) } catch (e: any) { setErr(e.message) }
  }
  const move = (from: number, to: number) => { const n = [...cols]; const [x] = n.splice(from, 1); n.splice(to, 0, x); setCols(n) }
  return <div className="onb-col" style={{ width: 400 }}>
    <div className="onb-col">
      <h2 className="t-h">{tx("Новая доска")}</h2>
      <div className="onb-col" style={{ gap: 16 }}>
        <Field label={tx("Название")}><Input value={name} onChange={setName} autoFocus placeholder={tx("Например, Проект «Ладога»")} style={{ minHeight: 40 }} /></Field>
        <Field label={tx("Колонки")}>
          <div className="onb-col" style={{ gap: 8 }}>
            {cols.map((c, i) => <div key={i} className={`colrow box ${drag === i ? 'dragging' : ''}`} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => { e.preventDefault(); if (drag !== null && drag !== i) { move(drag, i); setDrag(i) } }} onDragEnd={() => setDrag(null)}>
              <span className="grip"><i /><i /><i /></span>
              <input value={c} onChange={(e) => setCols(cols.map((x, j) => (j === i ? e.target.value : x)))} />
              {cols.length > 2 && <button className="c-muted" onClick={() => setCols(cols.filter((_, j) => j !== i))}>×</button>}
            </div>)}
            <button className="t-body c-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setCols([...cols.slice(0, -1), tx("Новая колонка"), cols.at(-1)!])}>{tx("+ Добавить колонку")}</button>
          </div>
        </Field>
      </div>
    </div>
    <div className="onb-col">
      <div className="box toggle-row"><div className="onb-col" style={{ gap: 2 }}><b className="t-task">{tx("Спринты")}</b><span className="t-body-s c-secondary">{tx("Включите, если работаете отрезками по 1–2 недели")}</span></div><Toggle on={sprints} onChange={setSprints} /></div>
      <div className="onb-col" style={{ gap: 8 }}>
        <div className="onb-col" style={{ gap: 4 }}><span className="t-body-s c-secondary">{tx("Как оцениваете задачи")}</span>
          <div className="onb-row" style={{ gap: 8 }}><ChoiceCard title={tx("Сторипоинты")} note={tx("условная сложность")} on={unit === 'sp'} onClick={() => setUnit('sp')} /><ChoiceCard title={tx("Часы")} note={tx("сколько уйдёт времени")} on={unit === 'h'} onClick={() => setUnit('h')} /></div></div>
        <span className="t-body-s c-secondary">{tx("Поменять можно в параметрах доски.")}</span>
      </div>
    </div>
    {err && <span className="err">{err}</span>}
    <div className="onb-col" style={{ gap: 8 }}><Button wide onClick={go}>{tx("Создать доску")}</Button><Button type="Ghost" wide onClick={onBack}>{tx("Назад")}</Button></div>
  </div>
}

function JoinCode({ onBack, onNext, initialError }: { onBack: () => void; onNext: (c: string) => void; initialError?: string }) {
  const [code, setCode] = useState(''), [err, setErr] = useState(initialError || '')
  const go = () => { const c = code.trim(); if (c.replace(/[^A-Za-z0-9]/g, '').length < 11) return setErr(tx("Код выглядит так: MSH-7K2P-QX4L")); onNext(c) }
  return <div className="onb-col" style={{ width: 400, gap: 32 }}>
    <div className="onb-col">
      <div className="onb-col" style={{ gap: 10 }}><h2 className="t-h">{tx("Войти по приглашению")}</h2><span className="t-body c-secondary">{tx("Код пришлёт тот, кто вас пригласил. Компьютеры должны быть в одной сети.")}</span></div>
      <div className="onb-col" style={{ gap: 12 }}>
        <div className="fgroup" style={{ gap: 8 }}><span className="lbl">{tx("Код приглашения")}</span><Input value={code} onChange={(v) => setCode(v.toUpperCase())} autoFocus onEnter={go} placeholder="MSH-7K2P-QX4L" state={err ? 'Error' : undefined} style={{ minHeight: 40 }} /></div>
        {err ? <span className="t-body c-danger">{err}</span> : <span className="t-body-s c-secondary">{tx("Код с ошибкой или устарел? Попросите новый.")}</span>}
      </div>
    </div>
    <div className="onb-col"><Button wide onClick={go}>{tx("Подключиться")}</Button><Button type="Ghost" wide onClick={onBack}>{tx("Назад")}</Button></div>
  </div>
}

// A14 · на доске Крайс новее — со старой версией доска показалась бы иначе, чем у остальных
function OldVersion({ who, need, onBack, onRetry }: { who: string; need?: string; onBack: () => void; onRetry: () => void }) {
  const u = useUpdate()
  const [asked, setAsked] = useState(false)
  const st = u?.state
  return <div className="onb-col" style={{ width: 400, gap: 32 }}>
    <div className="onb-col" style={{ gap: 12 }}>
      <h2 className="t-h">{tx("Нужна новая версия Крайса")}</h2>
      <p className="t-body c-secondary">{who ? tx("У {0} Крайс {1}, у вас — {2}.", gen(who), need || tx("новее"), u?.current || '—') : tx("На этой доске Крайс {0}, у вас — {1}.", need || tx("новее"), u?.current || '—')} {tx("Старая версия показала бы доску не так, как у остальных, поэтому вход закрыт до обновления.")}</p>
      <p className="t-body c-secondary">{tx("Код приглашения не сгорел — после обновления введите его снова.")}</p>
    </div>
    {st === 'downloading' ? <div className="note-box"><b className="t-task">{tx("Скачиваем обновление · {0}%", u!.percent ?? 0)}</b></div>
      : st === 'ready' ? <Button wide onClick={() => k.installUpdate('now')}>{tx("Перезапустить и обновить")}</Button>
      : st === 'available' ? <Button wide onClick={() => k.downloadUpdate()}>{tx("Скачать версию {0}", u!.version)}</Button>
      : <div className="onb-col" style={{ gap: 8 }}>
        <Button wide disabled={st === 'checking'} onClick={() => { setAsked(true); k.checkUpdate() }}>{st === 'checking' ? tx("Проверяем…") : tx("Проверить обновления")}</Button>
        {asked && (st === 'none' || st === 'error') && <span className="t-body-s c-secondary">{st === 'none' ? tx("GitHub не нашёл версию новее. Попросите {0} прислать установщик или ссылку на него.", who ? acc(who) : tx("коллегу")) : tx("Не удалось проверить: {0}", u!.error || '')}</span>}
      </div>}
    <div className="onb-row" style={{ gap: 8 }}><Button type="Secondary" onClick={onRetry}>{tx("Попробовать снова")}</Button><Button type="Ghost" onClick={onBack}>{tx("Назад")}</Button></div>
  </div>
}

function Joining({ code, manual, onDone, onNewCode, onCancel, onManual, onOther }: { code: string; manual: string; onDone: (b: string) => void; onNewCode: (c?: string) => void; onCancel: () => void; onManual: () => void; onOther: (addr: string) => void }) {
  const [st, setSt] = useState<any>({ stage: 'search' }), [res, setRes] = useState<any>(null), [details, setDetails] = useState(false), [diag, setDiag] = useState<any>(null), [run, setRun] = useState(0), [nets, setNets] = useState<any[]>([])
  useEffect(() => {
    setSt({ stage: 'search' }); setRes(null)
    const off = k.onJoinStep((s: any) => setSt((p: any) => ({ ...p, ...s, who: s.who || p.who })))
    let alive = true
    k.join(code, manual || undefined).then((r: any) => { if (!alive) return; setRes(r); if (r.ok) setTimeout(() => onDone(r.board), 600) }).catch((e: any) => setRes({ ok: false, reason: 'error', error: e.message }))
    k.netProfile().then(setNets)
    return () => { alive = false; off() }
  }, [run])
  useEffect(() => { if (res && !res.ok) k.diagnostics().then(setDiag) }, [res])
  const who = st.who && !/^компьютер|^\d/.test(st.who) ? st.who : tx("коллеги")
  const named = who !== tx("коллеги")
  if (res && !res.ok && res.reason === 'oldVersion') return <OldVersion who={named ? who : ''} need={res.need} onBack={onCancel} onRetry={() => onNewCode(code)} />
  if (res && !res.ok && res.reason === 'slow') return <JoinCode onBack={onCancel} onNext={(c) => onNewCode(c)} initialError={tx("Слишком много попыток входа подряд. Подождите минуту и попробуйте снова.")} />
  if (res && !res.ok && res.reason === 'badCode') return <JoinCode onBack={onCancel} onNext={(c) => onNewCode(c)} initialError={tx("Код устарел, уже использован или набран с ошибкой: он действует 24 часа и только для одного человека. Попросите новый.")} />
  const stages = ['found', 'connected', 'waiting', 'done']
  // отказ приходит после «ждём подтверждения»: соединение было, шаги до ожидания пройдены
  const reached = (s: string) => stages.indexOf(st.stage) >= stages.indexOf(s) || res?.ok || (st.stage === 'declined' && stages.indexOf(s) <= stages.indexOf('waiting'))
  const failedConnect = res && !res.ok && res.reason !== 'declined'
  const declined = res?.reason === 'declined'
  const publicNet = nets.some((n) => n.category === 'Public')
  const Step = ({ ok, bad, wait, text }: { ok?: boolean; bad?: boolean; wait?: boolean; text: string }) => <div className={`jstep box ${bad ? 'bad' : ''} ${wait ? 'cur' : ''}`}><span className={bad ? 'c-danger' : ''}>{bad ? '✕' : ok ? '✓' : '…'}</span><span className={wait || bad ? 't-task' : 't-body'} style={bad ? { color: 'var(--danger)' } : undefined}>{text}</span></div>
  return <div className="onb-col" style={{ width: 400, gap: 32 }}>
    <div className="onb-col">
      <div className="onb-col" style={{ gap: 12 }}>
        <h2 className="t-h">{declined ? tx("Вход отклонён") : failedConnect ? tx("Не получается подключиться") : named ? tx("Подключаемся к доске {0}", gen(who)) : tx("Подключаемся к доске")}</h2>
        <div className="onb-col" style={{ gap: 8 }}>
          {st.stage === 'search' && !res ? <Step wait text={tx("Ищем компьютеры с Крайсом в этой сети")} /> : <Step ok={reached('found') || !!st.who} bad={res?.reason === 'notFound'} text={res?.reason === 'notFound' ? tx("Компьютер с доской не найден") : tx("Компьютер {0} найден", named ? gen(who) : tx("коллеги"))} />}
          {(reached('found') || failedConnect) && res?.reason !== 'notFound' && <Step ok={reached('connected')} bad={failedConnect && !reached('connected')} wait={st.stage === 'found' && !res} text={failedConnect && !reached('connected') ? tx("Соединение не открылось") : tx("Соединение открыто")} />}
          {(reached('connected') && !failedConnect) && <Step ok={reached('done')} bad={declined} wait={st.stage === 'waiting'} text={declined ? tx("{0} не впустил(а) вас", res.who || tx("Коллега")) : tx("{0} подтверждает вход", named ? who : tx("Коллега"))} />}
        </div>
      </div>
      {!res && st.stage === 'waiting' && <span className="t-body c-secondary">{tx("Попросите")} {named ? acc(who) : tx("коллегу")} {tx("нажать «Впустить» у себя. После этого доска скопируется на ваш компьютер.")}</span>}
      {res?.ok && <span className="t-body c-secondary">{tx("Доска копируется на этот компьютер…")}</span>}
      {declined && <span className="t-body c-secondary">{tx("Если это ошибка, напишите")} {named ? dat(who) : tx("коллеге")} {tx("и попросите новый код приглашения.")}</span>}
      {failedConnect && <div className="note-box" style={{ padding: '16px 20px' }}>
        <b className="t-task">{res.reason === 'notFound' ? tx("В этой сети не видно других компьютеров с Крайсом") : publicNet ? tx("Сеть отмечена в Windows как «Общедоступная»") : tx("Скорее всего, мешает брандмауэр на компьютере коллеги")}</b>
        <span className="t-body c-secondary">{res.reason === 'notFound' ? tx("Проверьте, что Крайс открыт у коллеги и вы подключены к одной сети (не гостевой Wi‑Fi и без VPN).") + (k.platform === 'darwin' ? ' ' + tx("На Mac проверьте ещё: Системные настройки → Конфиденциальность и безопасность → Локальная сеть — Kreis включён.") : '') : publicNet ? tx("В общедоступной сети компьютеры не видят друг друга. Откройте настройки сети и выберите «Частная».") : tx("Попросите коллегу открыть Крайс и нажать «Исправить связь» в разделе «Участники → Связь». Понадобятся права администратора.")}</span>
        {publicNet && <Button type="Secondary" onClick={() => k.openNetworkSettings()}>{tx("Открыть настройки сети")}</Button>}
      </div>}
    </div>
    {!res && <Button type="Ghost" wide onClick={onCancel}>{tx("Отмена")}</Button>}
    {declined && <div className="onb-col"><Button wide onClick={() => onNewCode()}>{tx("Ввести новый код")}</Button><Button type="Ghost" wide onClick={onCancel}>{tx("Отмена")}</Button></div>}
    {failedConnect && <div className="onb-col" style={{ gap: 24 }}>
      <div className="onb-col" style={{ gap: 8 }}>
        <Button wide onClick={() => setRun(run + 1)}>{tx("Попробовать снова")}</Button>
        {(diag?.discovered?.length || 0) > 1 && <OtherComputers diag={diag} onPick={onOther} />}
        <Button type="Secondary" wide onClick={onManual}>{tx("Ввести адрес вручную")}</Button>
        <Button type="Ghost" wide onClick={onCancel}>{tx("Отмена")}</Button>
      </div>
      <div className="onb-col" style={{ gap: 8 }}>
        <button className="t-task" style={{ alignSelf: 'flex-start' }} onClick={() => setDetails(!details)}>{tx("Подробности для специалиста")}  {details ? '↑' : '↓'}</button>
        {details ? <div className="note-box t-body-s c-secondary" style={{ userSelect: 'text' }}>
          {(res.tried || []).map((t: any, i: number) => <span key={i}>{t.addr} — {t.result}</span>)}
          <span>{tx("Мой порт")} {diag?.port}{tx(", адреса:")} {diag?.interfaces.map((x: any) => x.address).join(', ')}{tx(". Профиль сети:")} {nets.map((n) => n.category === 'Public' ? tx("общедоступная") : n.category === 'Private' ? tx("частная") : tx("доменная")).join(', ') || tx("неизвестен")}.</span>
          <Button type="Secondary" onClick={() => copy(JSON.stringify({ tried: res.tried, diag, nets }, null, 2))}>{tx("Скопировать подробности")}</Button>
        </div> : <span className="t-body-s c-secondary">{(res.tried || [])[0] ? `${res.tried[0].addr}: ${res.tried[0].result}.` : tx("Ответа нет.")} {tx("Профиль сети:")} {nets[0] ? (nets[0].category === 'Public' ? tx("общедоступная") : tx("частная")) : tx("неизвестен")}.</span>}
      </div>
    </div>}
  </div>
}

function OtherComputers({ diag, onPick }: { diag: any; onPick: (addr: string) => void }) {
  const [open, setOpen] = useState(false)
  if (!open) return <Button type="Secondary" wide onClick={() => setOpen(true)}>{tx("Подключиться через другой компьютер")}</Button>
  return <div className="onb-col" style={{ gap: 8 }}>
    <span className="t-body c-secondary">{tx("Нашли в сети компьютеры с Крайсом. Код приглашения подойдёт у любого участника доски: доска у всех одна.")}</span>
    {diag.discovered.map((p: any) => { const a = p.addrs[0]?.match(/\/ip4\/([\d.]+)\/tcp\/(\d+)/); return a && <button key={p.id} className="box pcrow" onClick={() => onPick(`${a[1]}:${a[2]}`)}><span className="av" style={{ width: 32, height: 32, '--c': 'var(--tag-green)' } as any}>{(p.name || '?')[0].toUpperCase()}</span><span className="onb-col" style={{ gap: 0 }}><b className="t-task">{p.name}</b><span className="t-body-s c-success">{a[1]} · {p.connected ? tx("отвечает") : tx("найден")}</span></span></button> })}
  </div>
}

function Manual({ code, onBack, onGo }: { code: string; onBack: () => void; onGo: (addr: string, code: string) => void }) {
  const [ip, setIp] = useState(''), [port, setPort] = useState('47120'), [c, setC] = useState(code), [err, setErr] = useState('')
  const go = () => { if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip.trim())) return setErr(tx("Адрес выглядит так: 192.168.1.24")); onGo(`${ip.trim()}:${port.trim() || '47120'}`, c) }
  return <div className="onb-col" style={{ width: 480, gap: 32 }}>
    <div className="onb-col">
      <Head title={tx("Подключиться по адресу")} text={tx("Попросите коллегу открыть «Участники» и нажать «Мой адрес». Там будет строка вида 192.168.1.24 : 47120.")} />
      <div className="onb-col" style={{ gap: 16 }}>
        <div className="onb-row" style={{ gap: 12, alignItems: 'flex-end' }}>
          <div className="fgroup" style={{ flex: 1 }}><span className="t-body-s c-secondary">{tx("Адрес компьютера")}</span><Input value={ip} onChange={setIp} autoFocus placeholder="192.168.1.24" state={err ? 'Error' : undefined} style={{ minHeight: 40 }} /></div>
          <div className="fgroup" style={{ width: 128 }}><span className="t-body-s c-secondary">{tx("Порт")}</span><Input value={port} onChange={setPort} style={{ minHeight: 40 }} /></div>
        </div>
        <div className="fgroup"><span className="t-body-s c-secondary">{tx("Код приглашения")}</span><Input value={c} onChange={(v) => setC(v.toUpperCase())} onEnter={go} style={{ minHeight: 40 }} /></div>
        {err && <span className="err">{err}</span>}
      </div>
    </div>
    <div className="onb-col" style={{ gap: 24, alignItems: 'center' }}><Button wide onClick={go}>{tx("Подключиться")}</Button><button className="t-task" onClick={onBack}>{tx("Назад")}</button></div>
  </div>
}

function Login({ name, boardName, onDone, onForgot }: { name: string; boardName?: string; onDone: () => void; onForgot: () => void }) {
  const [pw, setPw] = useState(''), [err, setErr] = useState(false), [busy, setBusy] = useState(false)
  const go = async () => { if (!pw) return; setBusy(true); const ok = await k.unlock(pw); setBusy(false); if (ok) onDone(); else setErr(true) }
  return <div className="onb-col" style={{ width: 400, gap: 4 }}>
    <div className="onb-col" style={{ gap: 24, alignItems: 'center' }}>
      <Logo />
      <div className="onb-col" style={{ gap: 8, alignItems: 'center', textAlign: 'center' }}><h2 className="t-h">{tx("С возвращением,")} {name}</h2>{boardName && <span className="t-body c-secondary">{boardName}</span>}</div>
    </div>
    <div className="onb-col" style={{ gap: 24, marginTop: 24 }}>
      <div className="fgroup" style={{ gap: 8 }}><span className="lbl">{tx("Пароль")}</span><Input type="password" value={pw} onChange={(v) => { setPw(v); setErr(false) }} autoFocus onEnter={go} state={err ? 'Error' : undefined} style={{ minHeight: 40 }} />
        {err && <span className="t-body c-danger">{tx("Пароль не подошёл. Проверьте раскладку и Caps Lock.")}</span>}</div>
      <div className="onb-col" style={{ gap: 24, alignItems: 'center' }}><Button wide disabled={busy} onClick={go}>{busy ? tx("Открываем…") : tx("Открыть")}</Button><button className="t-task" onClick={onForgot}>{tx("Забыли пароль?")}</button></div>
    </div>
  </div>
}

function Forgot({ onBack, onRecovered, onInvite }: { onBack: () => void; onRecovered: () => void; onInvite: () => void }) {
  const [code, setCode] = useState(''), [err, setErr] = useState(false), [confirm, setConfirm] = useState(false)
  const go = async () => { if (await k.unlockRecovery(code)) onRecovered(); else setErr(true) }
  return <div className="onb-col" style={{ width: 400, gap: 24 }}>
    <h2 className="t-h">{tx("Как открыть доску")}</h2>
    {err && <span className="t-body c-danger">{tx("Код не подошёл. Он состоит из пяти групп и начинается с KRS.")}</span>}
    <div className="onb-col" style={{ gap: 10 }}>
      <div className="box onb-col" style={{ padding: '18px 20px', gap: 8 }}>
        <div className="onb-col" style={{ gap: 4 }}><b className="t-task">{tx("Код восстановления")}</b><Input value={code} onChange={(v) => { setCode(v.toUpperCase()); setErr(false) }} placeholder="KRS-____-____-____-____" onEnter={go} state={err ? 'Error' : undefined} style={{ minHeight: 40 }} /></div>
        <Button wide onClick={go}>{tx("Открыть доску и сменить пароль")}</Button>
      </div>
      <div className="box onb-col" style={{ padding: '18px 20px', gap: 12 }}>
        <b className="t-task">{tx("Новое приглашение")}</b>
        <span className="t-body c-secondary">{tx("Коллега с полными правами пришлёт код. Ваши правки, которые не успели уйти, пропадут.")}</span>
        {confirm ? <div className="onb-row" style={{ gap: 8 }}><Button type="Danger" onClick={onInvite}>{tx("Стереть данные и ввести код")}</Button><Button type="Ghost" onClick={() => setConfirm(false)}>{tx("Отмена")}</Button></div> : <Button type="Secondary" wide onClick={() => setConfirm(true)}>{tx("Ввести код приглашения")}</Button>}
      </div>
    </div>
    <Button type="Ghost" wide onClick={onBack}>{tx("Назад")}</Button>
  </div>
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [err, setErr] = useState('')
  const go = async () => { if (pw.length < 6) return setErr(tx("Пароль — хотя бы 6 символов")); if (pw !== pw2) return setErr(tx("Пароли не совпадают")); await k.changePassword(pw); onDone() }
  return <div className="onb-col" style={{ width: 400, gap: 32 }}>
    <Head title={tx("Новый пароль")} text={tx("Доска открыта кодом восстановления. Задайте новый пароль для этого компьютера.")} />
    <div className="onb-col" style={{ gap: 16 }}><Field label={tx("Пароль")}><Input type="password" value={pw} onChange={setPw} autoFocus /></Field><Field label={tx("Повторите пароль")}><Input type="password" value={pw2} onChange={setPw2} onEnter={go} /></Field></div>
    {err && <span className="err">{err}</span>}
    <Button wide onClick={go}>{tx("Сохранить и открыть доску")}</Button>
  </div>
}
