// A · Вход и создание доски: A1–A13, I1–I4, C2, C12, C13
import React, { useEffect, useState } from 'react'
import { Button, Input, Checkbox, ChoiceCard, Toggle, Logo, Toast } from '../ds/ds'
import { k, copy, addDays, today, gen, acc, dat } from '../lib'

type Step = 'hello' | 'recovery' | 'start' | 'new' | 'code' | 'join' | 'manual' | 'other' | 'login' | 'forgot' | 'newpass'

export function Onboarding({ mode, name, onDone, boardName }: { mode: 'none' | 'locked' | 'open'; name: string; onDone: (board?: string) => void; boardName?: string }) {
  const [step, setStep] = useState<Step>(mode === 'locked' ? 'login' : mode === 'open' ? 'start' : 'hello')
  const [toast, setToast] = useState('')
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(''), 4000) }
  const [recovery, setRecovery] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [manual, setManual] = useState('')
  return <div className="onb">
    {step === 'hello' && <Hello onNext={(code) => { setRecovery(code); setStep('recovery') }} />}
    {step === 'recovery' && <Recovery code={recovery} say={say} onNext={() => setStep('start')} />}
    {step === 'start' && <Start onNew={() => setStep('new')} onJoin={() => setStep('code')} />}
    {step === 'new' && <NewBoard onBack={() => setStep('start')} onDone={onDone} />}
    {step === 'code' && <JoinCode onBack={() => setStep('start')} onNext={(c) => { setJoinCode(c); setManual(''); setStep('join') }} />}
    {step === 'join' && <Joining code={joinCode} manual={manual} onDone={onDone} onNewCode={() => setStep('code')} onCancel={() => setStep('start')} onManual={() => setStep('manual')} onOther={(addr) => { setManual(addr); setStep('join') }} />}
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
    if (!name.trim()) return setErr('Напишите, как вас зовут коллеги')
    if (pw.length < 6) return setErr('Пароль — хотя бы 6 символов')
    if (pw !== pw2) return setErr('Пароли не совпадают')
    setBusy(true); try { onNext(await k.setup(name.trim(), pw)) } catch (e: any) { setErr(e.message) } setBusy(false)
  }
  return <div className="onb-col" style={{ width: 400 }}>
    <Logo />
    <div className="onb-col" style={{ gap: 32 }}>
      <Head title="Доска задач, которая живёт на компьютерах команды" text="Без сервера, облака и интернета." />
      <div className="onb-col" style={{ gap: 16 }}>
        <Field label="Как вас зовут коллеги"><Input value={name} onChange={setName} autoFocus style={{ minHeight: 40 }} /></Field>
        <Field label="Пароль"><Input type="password" value={pw} onChange={setPw} state={err && pw.length < 6 ? 'Error' : undefined} /></Field>
        <Field label="Повторите пароль"><Input type="password" value={pw2} onChange={setPw2} onEnter={go} state={err && pw !== pw2 ? 'Error' : undefined} /></Field>
      </div>
      <div className="onb-col" style={{ gap: 10 }}>
        {err ? <span className="err">{err}</span> : <span className="t-body-s c-secondary">Пароль открывает доску на этом компьютере и нигде не хранится.</span>}
        <Button wide disabled={busy} onClick={go}>{busy ? 'Готовим…' : 'Дальше'}</Button>
      </div>
    </div>
  </div>
}

function Recovery({ code, onNext, say }: { code: string; onNext: () => void; say: (t: string) => void }) {
  const [saved, setSaved] = useState(false)
  return <div className="onb-col" style={{ width: 400 }}>
    <Head title="Сохраните код восстановления" text="Если забудете пароль, а коллег рядом не будет, открыть доску сможет только этот код." />
    <div className="onb-col" style={{ gap: 6 }}>
      <div className="codebox" style={{ minHeight: 80 }}>{code}</div>
      <div className="onb-row"><Button type="Secondary" style={{ flex: 1 }} onClick={() => { copy(code); say('Код скопирован. Сохраните его вне этого компьютера.') }}>Скопировать</Button>
        <Button type="Secondary" style={{ flex: 1 }} onClick={async () => { const p = await k.saveText('Крайс — код восстановления.txt', `Код восстановления Крайса\n${code}\n\nОткрывает доску, если забыт пароль. Не храните его на этом компьютере.\n`); if (p) say('Сохранено: ' + p) }}>Сохранить в файл</Button></div>
    </div>
    <div className="onb-col" style={{ gap: 32 }}>
      <div className="onb-col" style={{ gap: 4 }}>
        <Checkbox on={saved} onChange={setSaved} label="Я сохранил код в надёжном месте" />
        <span className="t-body-s c-secondary">Не храните код на этом же компьютере: если его украдут, код откроет доску.</span>
      </div>
      <Button wide disabled={!saved} onClick={onNext}>Дальше</Button>
    </div>
  </div>
}

function Start({ onNew, onJoin }: { onNew: () => void; onJoin: () => void }) {
  return <div className="onb-col" style={{ width: 800, gap: 32, alignItems: 'center' }}>
    <h2 className="t-h">С чего начнём?</h2>
    <div className="onb-row" style={{ gap: 12, width: '100%' }}>
      {[{ t: 'Создать доску', d: 'Начать одному. Коллег позвать, когда удобно.', f: onNew, g: '+' }, { t: 'Войти по приглашению', d: 'Коллега прислал код. Подключиться к его доске.', f: onJoin, g: '→' }].map((c) =>
        <button key={c.t} className="pick box" onClick={c.f}><span className="pick-ico">{c.g}</span><span className="onb-col" style={{ gap: 4 }}><b className="t-title">{c.t}</b><span className="t-body c-secondary">{c.d}</span></span><span className="t-task pick-go">Выбрать →</span></button>)}
    </div>
  </div>
}

function NewBoard({ onBack, onDone }: { onBack: () => void; onDone: (b: string) => void }) {
  const [name, setName] = useState(''), [cols, setCols] = useState(['К работе', 'В работе', 'Готово']), [sprints, setSprints] = useState(false), [unit, setUnit] = useState<'sp' | 'h'>('sp'), [err, setErr] = useState('')
  const [drag, setDrag] = useState<number | null>(null)
  const go = async () => {
    if (!name.trim()) return setErr('Назовите доску')
    const c = cols.map((x) => x.trim()).filter(Boolean); if (c.length < 2) return setErr('Нужно хотя бы две колонки')
    try { onDone(await k.createBoard({ name: name.trim(), columns: c, sprints, unit, sprintStart: today(), sprintEnd: addDays(today(), 13) })) } catch (e: any) { setErr(e.message) }
  }
  const move = (from: number, to: number) => { const n = [...cols]; const [x] = n.splice(from, 1); n.splice(to, 0, x); setCols(n) }
  return <div className="onb-col" style={{ width: 400 }}>
    <div className="onb-col">
      <h2 className="t-h">Новая доска</h2>
      <div className="onb-col" style={{ gap: 16 }}>
        <Field label="Название"><Input value={name} onChange={setName} autoFocus placeholder="Например, Проект «Ладога»" style={{ minHeight: 40 }} /></Field>
        <Field label="Колонки">
          <div className="onb-col" style={{ gap: 8 }}>
            {cols.map((c, i) => <div key={i} className={`colrow box ${drag === i ? 'dragging' : ''}`} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => { e.preventDefault(); if (drag !== null && drag !== i) { move(drag, i); setDrag(i) } }} onDragEnd={() => setDrag(null)}>
              <span className="grip"><i /><i /><i /></span>
              <input value={c} onChange={(e) => setCols(cols.map((x, j) => (j === i ? e.target.value : x)))} />
              {cols.length > 2 && <button className="c-muted" onClick={() => setCols(cols.filter((_, j) => j !== i))}>×</button>}
            </div>)}
            <button className="t-body c-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setCols([...cols.slice(0, -1), 'Новая колонка', cols.at(-1)!])}>+ Добавить колонку</button>
          </div>
        </Field>
      </div>
    </div>
    <div className="onb-col">
      <div className="box toggle-row"><div className="onb-col" style={{ gap: 2 }}><b className="t-task">Спринты</b><span className="t-body-s c-secondary">Включите, если работаете отрезками по 1–2 недели</span></div><Toggle on={sprints} onChange={setSprints} /></div>
      <div className="onb-col" style={{ gap: 8 }}>
        <div className="onb-col" style={{ gap: 4 }}><span className="t-body-s c-secondary">Как оцениваете задачи</span>
          <div className="onb-row" style={{ gap: 8 }}><ChoiceCard title="Сторипоинты" note="условная сложность" on={unit === 'sp'} onClick={() => setUnit('sp')} /><ChoiceCard title="Часы" note="сколько уйдёт времени" on={unit === 'h'} onClick={() => setUnit('h')} /></div></div>
        <span className="t-body-s c-secondary">Поменять можно в параметрах доски.</span>
      </div>
    </div>
    {err && <span className="err">{err}</span>}
    <div className="onb-col" style={{ gap: 8 }}><Button wide onClick={go}>Создать доску</Button><Button type="Ghost" wide onClick={onBack}>Назад</Button></div>
  </div>
}

function JoinCode({ onBack, onNext, initialError }: { onBack: () => void; onNext: (c: string) => void; initialError?: string }) {
  const [code, setCode] = useState(''), [err, setErr] = useState(initialError || '')
  const go = () => { const c = code.trim(); if (c.replace(/[^A-Za-z0-9]/g, '').length < 11) return setErr('Код выглядит так: MSH-7K2P-QX4L'); onNext(c) }
  return <div className="onb-col" style={{ width: 400, gap: 32 }}>
    <div className="onb-col">
      <div className="onb-col" style={{ gap: 10 }}><h2 className="t-h">Войти по приглашению</h2><span className="t-body c-secondary">Код пришлёт тот, кто вас пригласил. Компьютеры должны быть в одной сети.</span></div>
      <div className="onb-col" style={{ gap: 12 }}>
        <div className="fgroup" style={{ gap: 8 }}><span className="lbl">Код приглашения</span><Input value={code} onChange={(v) => setCode(v.toUpperCase())} autoFocus onEnter={go} placeholder="MSH-7K2P-QX4L" state={err ? 'Error' : undefined} style={{ minHeight: 40 }} /></div>
        {err ? <span className="t-body c-danger">{err}</span> : <span className="t-body-s c-secondary">Код с ошибкой или устарел? Попросите новый.</span>}
      </div>
    </div>
    <div className="onb-col"><Button wide onClick={go}>Подключиться</Button><Button type="Ghost" wide onClick={onBack}>Назад</Button></div>
  </div>
}

function Joining({ code, manual, onDone, onNewCode, onCancel, onManual, onOther }: { code: string; manual: string; onDone: (b: string) => void; onNewCode: () => void; onCancel: () => void; onManual: () => void; onOther: (addr: string) => void }) {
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
  const who = st.who && !/^компьютер|^\d/.test(st.who) ? st.who : 'коллеги'
  const named = who !== 'коллеги'
  if (res && !res.ok && res.reason === 'badCode') return <JoinCode onBack={onCancel} onNext={() => onNewCode()} initialError="Код устарел, уже использован или набран с ошибкой: он действует 24 часа и только для одного человека. Попросите новый." />
  const stages = ['found', 'connected', 'waiting', 'done']
  const reached = (s: string) => stages.indexOf(st.stage) >= stages.indexOf(s) || res?.ok
  const failedConnect = res && !res.ok && res.reason !== 'declined'
  const declined = res?.reason === 'declined'
  const publicNet = nets.some((n) => n.category === 'Public')
  const Step = ({ ok, bad, wait, text }: { ok?: boolean; bad?: boolean; wait?: boolean; text: string }) => <div className={`jstep box ${bad ? 'bad' : ''} ${wait ? 'cur' : ''}`}><span className={bad ? 'c-danger' : ''}>{bad ? '✕' : ok ? '✓' : '…'}</span><span className={wait || bad ? 't-task' : 't-body'} style={bad ? { color: 'var(--danger)' } : undefined}>{text}</span></div>
  return <div className="onb-col" style={{ width: 400, gap: 32 }}>
    <div className="onb-col">
      <div className="onb-col" style={{ gap: 12 }}>
        <h2 className="t-h">{failedConnect ? 'Не получается подключиться' : named ? `Подключаемся к доске ${gen(who)}` : 'Подключаемся к доске'}</h2>
        <div className="onb-col" style={{ gap: 8 }}>
          {st.stage === 'search' && !res ? <Step wait text="Ищем компьютеры с Крайсом в этой сети" /> : <Step ok={reached('found') || !!st.who} bad={res?.reason === 'notFound'} text={res?.reason === 'notFound' ? 'Компьютер с доской не найден' : `Компьютер ${named ? gen(who) : 'коллеги'} найден`} />}
          {(reached('found') || failedConnect) && res?.reason !== 'notFound' && <Step ok={reached('connected')} bad={failedConnect && !reached('connected')} wait={st.stage === 'found' && !res} text={failedConnect && !reached('connected') ? 'Соединение не открылось' : 'Соединение открыто'} />}
          {(reached('connected') && !failedConnect) && <Step ok={reached('done')} bad={declined} wait={st.stage === 'waiting'} text={declined ? `${res.who || 'Коллега'} не впустил(а) вас` : `${named ? who : 'Коллега'} подтверждает вход`} />}
        </div>
      </div>
      {!res && st.stage === 'waiting' && <span className="t-body c-secondary">Попросите {named ? acc(who) : 'коллегу'} нажать «Впустить» у себя. После этого доска скопируется на ваш компьютер.</span>}
      {res?.ok && <span className="t-body c-secondary">Доска копируется на этот компьютер…</span>}
      {declined && <span className="t-body c-secondary">Если это ошибка, напишите {named ? dat(who) : 'коллеге'} и попросите новый код приглашения.</span>}
      {failedConnect && <div className="note-box" style={{ padding: '16px 20px' }}>
        <b className="t-task">{res.reason === 'notFound' ? 'В этой сети не видно других компьютеров с Крайсом' : publicNet ? 'Сеть отмечена в Windows как «Общедоступная»' : 'Скорее всего, мешает брандмауэр на компьютере коллеги'}</b>
        <span className="t-body c-secondary">{res.reason === 'notFound' ? 'Проверьте, что Крайс открыт у коллеги и вы подключены к одной сети (не гостевой Wi‑Fi и без VPN).' : publicNet ? 'В общедоступной сети компьютеры не видят друг друга. Откройте настройки сети и выберите «Частная».' : 'Попросите коллегу открыть Крайс и нажать «Исправить связь» в разделе «Участники → Связь». Понадобятся права администратора.'}</span>
        {publicNet && <Button type="Secondary" onClick={() => k.openNetworkSettings()}>Открыть настройки сети</Button>}
      </div>}
    </div>
    {!res && <Button type="Ghost" wide onClick={onCancel}>Отмена</Button>}
    {declined && <div className="onb-col"><Button wide onClick={onNewCode}>Ввести новый код</Button><Button type="Ghost" wide onClick={onCancel}>Отмена</Button></div>}
    {failedConnect && <div className="onb-col" style={{ gap: 24 }}>
      <div className="onb-col" style={{ gap: 8 }}>
        <Button wide onClick={() => setRun(run + 1)}>Попробовать снова</Button>
        {(diag?.discovered?.length || 0) > 1 && <OtherComputers diag={diag} onPick={onOther} />}
        <Button type="Secondary" wide onClick={onManual}>Ввести адрес вручную</Button>
        <Button type="Ghost" wide onClick={onCancel}>Отмена</Button>
      </div>
      <div className="onb-col" style={{ gap: 8 }}>
        <button className="t-task" style={{ alignSelf: 'flex-start' }} onClick={() => setDetails(!details)}>Подробности для специалиста  {details ? '↑' : '↓'}</button>
        {details ? <div className="note-box t-body-s c-secondary" style={{ userSelect: 'text' }}>
          {(res.tried || []).map((t: any, i: number) => <span key={i}>{t.addr} — {t.result}</span>)}
          <span>Мой порт {diag?.port}, адреса: {diag?.interfaces.map((x: any) => x.address).join(', ')}. Профиль сети: {nets.map((n) => n.category === 'Public' ? 'общедоступная' : n.category === 'Private' ? 'частная' : 'доменная').join(', ') || 'неизвестен'}.</span>
          <Button type="Secondary" onClick={() => copy(JSON.stringify({ tried: res.tried, diag, nets }, null, 2))}>Скопировать подробности</Button>
        </div> : <span className="t-body-s c-secondary">{(res.tried || [])[0] ? `${res.tried[0].addr}: ${res.tried[0].result}.` : 'Ответа нет.'} Профиль сети: {nets[0] ? (nets[0].category === 'Public' ? 'общедоступная' : 'частная') : 'неизвестен'}.</span>}
      </div>
    </div>}
  </div>
}

function OtherComputers({ diag, onPick }: { diag: any; onPick: (addr: string) => void }) {
  const [open, setOpen] = useState(false)
  if (!open) return <Button type="Secondary" wide onClick={() => setOpen(true)}>Подключиться через другой компьютер</Button>
  return <div className="onb-col" style={{ gap: 8 }}>
    <span className="t-body c-secondary">Нашли в сети компьютеры с Крайсом. Код приглашения подойдёт у любого участника доски: доска у всех одна.</span>
    {diag.discovered.map((p: any) => { const a = p.addrs[0]?.match(/\/ip4\/([\d.]+)\/tcp\/(\d+)/); return a && <button key={p.id} className="box pcrow" onClick={() => onPick(`${a[1]}:${a[2]}`)}><span className="av" style={{ width: 32, height: 32, '--c': 'var(--tag-green)' } as any}>{(p.name || '?')[0].toUpperCase()}</span><span className="onb-col" style={{ gap: 0 }}><b className="t-task">{p.name}</b><span className="t-body-s c-success">{a[1]} · {p.connected ? 'отвечает' : 'найден'}</span></span></button> })}
  </div>
}

function Manual({ code, onBack, onGo }: { code: string; onBack: () => void; onGo: (addr: string, code: string) => void }) {
  const [ip, setIp] = useState(''), [port, setPort] = useState('47120'), [c, setC] = useState(code), [err, setErr] = useState('')
  const go = () => { if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip.trim())) return setErr('Адрес выглядит так: 192.168.1.24'); onGo(`${ip.trim()}:${port.trim() || '47120'}`, c) }
  return <div className="onb-col" style={{ width: 480, gap: 32 }}>
    <div className="onb-col">
      <Head title="Подключиться по адресу" text="Попросите коллегу открыть «Участники» и нажать «Мой адрес». Там будет строка вида 192.168.1.24 : 47120." />
      <div className="onb-col" style={{ gap: 16 }}>
        <div className="onb-row" style={{ gap: 12, alignItems: 'flex-end' }}>
          <div className="fgroup" style={{ flex: 1 }}><span className="t-body-s c-secondary">Адрес компьютера</span><Input value={ip} onChange={setIp} autoFocus placeholder="192.168.1.24" state={err ? 'Error' : undefined} style={{ minHeight: 40 }} /></div>
          <div className="fgroup" style={{ width: 128 }}><span className="t-body-s c-secondary">Порт</span><Input value={port} onChange={setPort} style={{ minHeight: 40 }} /></div>
        </div>
        <div className="fgroup"><span className="t-body-s c-secondary">Код приглашения</span><Input value={c} onChange={(v) => setC(v.toUpperCase())} onEnter={go} style={{ minHeight: 40 }} /></div>
        {err && <span className="err">{err}</span>}
      </div>
    </div>
    <div className="onb-col" style={{ gap: 24, alignItems: 'center' }}><Button wide onClick={go}>Подключиться</Button><button className="t-task" onClick={onBack}>Назад</button></div>
  </div>
}

function Login({ name, boardName, onDone, onForgot }: { name: string; boardName?: string; onDone: () => void; onForgot: () => void }) {
  const [pw, setPw] = useState(''), [err, setErr] = useState(false), [busy, setBusy] = useState(false)
  const go = async () => { if (!pw) return; setBusy(true); const ok = await k.unlock(pw); setBusy(false); if (ok) onDone(); else setErr(true) }
  return <div className="onb-col" style={{ width: 400, gap: 4 }}>
    <div className="onb-col" style={{ gap: 24, alignItems: 'center' }}>
      <Logo />
      <div className="onb-col" style={{ gap: 8, alignItems: 'center', textAlign: 'center' }}><h2 className="t-h">С возвращением, {name}</h2>{boardName && <span className="t-body c-secondary">{boardName}</span>}</div>
    </div>
    <div className="onb-col" style={{ gap: 24, marginTop: 24 }}>
      <div className="fgroup" style={{ gap: 8 }}><span className="lbl">Пароль</span><Input type="password" value={pw} onChange={(v) => { setPw(v); setErr(false) }} autoFocus onEnter={go} state={err ? 'Error' : undefined} style={{ minHeight: 40 }} />
        {err && <span className="t-body c-danger">Пароль не подошёл. Проверьте раскладку и Caps Lock.</span>}</div>
      <div className="onb-col" style={{ gap: 24, alignItems: 'center' }}><Button wide disabled={busy} onClick={go}>{busy ? 'Открываем…' : 'Открыть'}</Button><button className="t-task" onClick={onForgot}>Забыли пароль?</button></div>
    </div>
  </div>
}

function Forgot({ onBack, onRecovered, onInvite }: { onBack: () => void; onRecovered: () => void; onInvite: () => void }) {
  const [code, setCode] = useState(''), [err, setErr] = useState(false), [confirm, setConfirm] = useState(false)
  const go = async () => { if (await k.unlockRecovery(code)) onRecovered(); else setErr(true) }
  return <div className="onb-col" style={{ width: 400, gap: 24 }}>
    <h2 className="t-h">Как открыть доску</h2>
    {err && <span className="t-body c-danger">Код не подошёл. Он состоит из пяти групп и начинается с KRS.</span>}
    <div className="onb-col" style={{ gap: 10 }}>
      <div className="box onb-col" style={{ padding: '18px 20px', gap: 8 }}>
        <div className="onb-col" style={{ gap: 4 }}><b className="t-task">Код восстановления</b><Input value={code} onChange={(v) => { setCode(v.toUpperCase()); setErr(false) }} placeholder="KRS-____-____-____-____" onEnter={go} state={err ? 'Error' : undefined} style={{ minHeight: 40 }} /></div>
        <Button wide onClick={go}>Открыть доску и сменить пароль</Button>
      </div>
      <div className="box onb-col" style={{ padding: '18px 20px', gap: 12 }}>
        <b className="t-task">Новое приглашение</b>
        <span className="t-body c-secondary">Коллега с полными правами пришлёт код. Ваши правки, которые не успели уйти, пропадут.</span>
        {confirm ? <div className="onb-row" style={{ gap: 8 }}><Button type="Danger" onClick={onInvite}>Стереть данные и ввести код</Button><Button type="Ghost" onClick={() => setConfirm(false)}>Отмена</Button></div> : <Button type="Secondary" wide onClick={() => setConfirm(true)}>Ввести код приглашения</Button>}
      </div>
    </div>
    <Button type="Ghost" wide onClick={onBack}>Назад</Button>
  </div>
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [err, setErr] = useState('')
  const go = async () => { if (pw.length < 6) return setErr('Пароль — хотя бы 6 символов'); if (pw !== pw2) return setErr('Пароли не совпадают'); await k.changePassword(pw); onDone() }
  return <div className="onb-col" style={{ width: 400, gap: 32 }}>
    <Head title="Новый пароль" text="Доска открыта кодом восстановления. Задайте новый пароль для этого компьютера." />
    <div className="onb-col" style={{ gap: 16 }}><Field label="Пароль"><Input type="password" value={pw} onChange={setPw} autoFocus /></Field><Field label="Повторите пароль"><Input type="password" value={pw2} onChange={setPw2} onEnter={go} /></Field></div>
    {err && <span className="err">{err}</span>}
    <Button wide onClick={go}>Сохранить и открыть доску</Button>
  </div>
}
