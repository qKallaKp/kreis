// Обновления с GitHub. Проверка — сама (если не выключена в параметрах); скачать и установить — только по кнопке пользователя.
import React, { useEffect, useState } from 'react'
import { tx } from '../i18n'
import { Button, Dialog, Toggle } from '../ds/ds'
import { k } from '../lib'

export type Upd = { state: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'; current: string; manual?: boolean; opened?: boolean; version?: string; percent?: number; error?: string; onQuit?: boolean; checkedAt?: number }

export function useUpdate() {
  const [u, setU] = useState<Upd | null>(null)
  useEffect(() => { k.updateState?.().then(setU).catch(() => {}); const off = k.onUpdate?.(setU); return () => off?.() }, [])
  return u
}

// значок в шапке окна, пока есть что предложить
export function UpdateChip({ u, onClick }: { u: Upd | null; onClick: () => void }) {
  if (!u || !['available', 'downloading', 'ready'].includes(u.state)) return null
  const text = u.state === 'downloading' ? tx("Скачиваем обновление · {0}%", u.percent ?? 0) : u.state === 'ready' ? tx("Обновление готово") : tx("Есть обновление {0}", u.version)
  return <button className={`upd-chip ${u.state}`} onClick={onClick}>{text}</button>
}

// панель внизу справа: один раз на версию за запуск — предлагаем, но ничего не делаем без согласия
export function UpdateOffer({ u, onOpen }: { u: Upd | null; onOpen: () => void }) {
  const [hidden, setHidden] = useState<string | null>(null)
  if (!u || u.state !== 'available' || hidden === u.version) return null
  return <div className="upd-offer box">
    <div className="onb-col" style={{ gap: 6 }}><b className="t-task">{tx("Вышла новая версия Крайса — {0}", u.version)}</b>
      <span className="t-body c-secondary">{tx("Сейчас у вас {0}. Скачать и установить? Доски и настройки сохранятся.", u.current)}</span></div>
    <div className="onb-row" style={{ gap: 8 }}><Button onClick={() => { if (!u.manual) k.downloadUpdate(); onOpen() }}>{tx("Скачать")}</Button><Button type="Ghost" onClick={() => setHidden(u.version!)}>{tx("Позже")}</Button></div>
  </div>
}

export function UpdateDialog({ u, pending, onClose }: { u: Upd; pending: number; onClose: () => void }) {
  if (u.state === 'available' && u.manual) return <Dialog title={u.opened ? tx("Скачиваем версию {0} в браузере", u.version) : tx("Доступна версия {0}", u.version)} onClose={onClose}
    text={u.opened ? tx("Когда файл скачается: выйдите из Крайса, откройте Kreis-Mac.dmg и перетащите Крайс в «Программы» → «Заменить». Доски, задачи и пароль останутся на месте.")
      : tx("У вас {0}. На Mac Крайс обновляется вручную: скачается файл .dmg — откройте его и перетащите Крайс в «Программы» с заменой. Доски, задачи и пароль останутся на месте.", u.current)}
    actions={u.opened ? <><Button type="Secondary" onClick={() => k.downloadUpdate()}>{tx("Скачать ещё раз")}</Button><Button onClick={onClose}>{tx("Хорошо")}</Button></>
      : <><Button onClick={() => k.downloadUpdate()}>{tx("Скачать для Mac")}</Button><Button type="Secondary" onClick={onClose}>{tx("Позже")}</Button></>} />
  if (u.state === 'available') return <Dialog title={tx("Доступна версия {0}", u.version)} onClose={onClose} text={tx("У вас {0}. Обновление скачается с GitHub — около 90 МБ. Доски, задачи и настройки останутся на месте.", u.current)}
    actions={<><Button onClick={() => k.downloadUpdate()}>{tx("Скачать")}</Button><Button type="Secondary" onClick={onClose}>{tx("Позже")}</Button></>} />
  if (u.state === 'downloading') return <Dialog title={tx("Скачиваем версию {0}", u.version)} onClose={onClose} text={tx("Можно продолжать работать. Когда скачается, Крайс спросит, когда установить.")}
    actions={<Button type="Secondary" onClick={onClose}>{tx("Скрыть")}</Button>}>
    <div className="upd-bar"><i style={{ width: `${u.percent ?? 0}%` }} /></div><span className="t-body-s c-secondary">{u.percent ?? 0}%</span>
  </Dialog>
  if (u.state === 'ready') return <Dialog title={tx("Версия {0} скачана", u.version)} onClose={onClose}
    text={<>{tx("Для установки Крайс закроется и откроется снова, Windows спросит права администратора.")}{pending ? ' ' + tx("Правки, которые ещё не у коллег ({0}), сохранятся и уйдут после перезапуска.", pending) : ''}</>}
    actions={u.onQuit ? <Button type="Secondary" onClick={onClose}>{tx("Хорошо")}</Button> : <><Button onClick={() => k.installUpdate('now')}>{tx("Перезапустить и установить")}</Button><Button type="Secondary" onClick={() => { k.installUpdate('quit'); onClose() }}>{tx("Установить при выходе")}</Button></>}>
    {u.onQuit && <span className="t-body-s c-secondary">{tx("Установится, когда вы выйдете из Крайса (в трее — «Выйти»).")}</span>}
  </Dialog>
  return <Dialog title={tx("Не получилось обновиться")} onClose={onClose} text={u.error || tx("Нет связи с GitHub. Проверьте интернет и попробуйте ещё раз.")}
    actions={<><Button onClick={() => (u.version ? k.downloadUpdate() : k.checkUpdate())}>{tx("Повторить")}</Button><Button type="Secondary" onClick={onClose}>{tx("Закрыть")}</Button></>} />
}

// строка в «Параметрах → Этот компьютер»
export function UpdateSettings({ autoCheck, onAutoCheck, onOpen }: { autoCheck: boolean; onAutoCheck: (v: boolean) => void; onOpen: () => void }) {
  const u = useUpdate()
  if (!u) return null
  const status = u.state === 'checking' ? tx("Проверяем…") : u.state === 'none' ? tx("Установлена последняя версия") : u.state === 'available' ? tx("Доступна версия {0}", u.version)
    : u.state === 'downloading' ? tx("Скачиваем · {0}%", u.percent ?? 0) : u.state === 'ready' ? tx("Версия {0} скачана — ждёт установки", u.version) : u.state === 'error' ? (u.error || tx("Не удалось проверить")) : ''
  return <div className="upd-set">
    <div className="onb-col" style={{ gap: 2 }}><span className="t-body-s c-secondary">{tx("Версия")}</span><b className="t-task">{u.current}</b>{status && <span className={`t-body-s ${u.state === 'error' ? 'c-danger' : 'c-secondary'}`}>{status}</span>}</div>
    {['available', 'downloading', 'ready'].includes(u.state) ? <Button onClick={onOpen}>{u.state === 'ready' ? tx("Установить") : tx("Обновить")}</Button>
      : <Button type="Secondary" disabled={u.state === 'checking'} onClick={() => k.checkUpdate()}>{tx("Проверить обновления")}</Button>}
    <Toggle on={autoCheck} onChange={onAutoCheck} label={tx("Проверять при запуске")} />
  </div>
}
