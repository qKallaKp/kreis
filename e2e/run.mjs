import { execSync } from 'node:child_process'
// Сквозные тесты: два (и три) настоящих Крайса на одной машине, через интерфейс.
// Локально: xvfb-run -a node e2e/run.mjs   ·   в GitHub Actions — на Windows после сборки.
import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync, readFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const exe = require('electron')
const base = mkdtempSync(join(tmpdir(), 'kreis-e2e-'))
const shots = join(root, 'e2e-shots'); rmSync(shots, { recursive: true, force: true })
let failed = 0, n = 0
const ok = (c, m) => { n++; if (c) console.log('ok  ', m); else { failed++; console.error('FAIL', m) } }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function launch(name, extra = {}) {
  mkdirSync(join(base, name + '-saves'), { recursive: true })
  const app = await electron.launch({
    executablePath: exe,
    args: [root, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, KREIS_USERDATA: join(base, name), KREIS_LANG: 'ru', KREIS_E2E: '1', KREIS_SAVE_DIR: join(base, name + '-saves'), ...extra },
    timeout: 60000,
  })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  page.on('pageerror', (e) => { failed++; console.error('PAGEERR', name, e.message) })
  const who = { app, page, name }; live.push(who); return who
}
const shot = async (who, tag) => { try { await who.page.screenshot({ path: join(shots, `${who.name}-${tag}.png`) }) } catch {} }
const btn = (p, name) => p.getByRole('button', { name, exact: true }).first()
const text = (p, t) => p.getByText(t, { exact: false }).first()
const live = []
// закрыть окно; если Electron не отвечает — завершить процесс, чтобы прогон не висел
async function closeApp(x) { if (!x) return; const r = await Promise.race([x.app.close().then(() => 'ok', () => 'ok'), wait(15000).then(() => 'hang')]); if (r === 'hang') console.log('note', x.name, 'не закрылся за 15 с — завершаю процесс'); killTree(x) }
function killTree(x) { try { const pid = x.app.process().pid; if (process.platform === 'win32') execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }); else x.app.process().kill() } catch {} }
setTimeout(() => { console.error('FAIL', 'прогон дольше 15 минут — что-то зависло'); for (const x of live) killTree(x); process.exit(1) }, 15 * 60_000).unref()
async function step(who, title, fn) {
  try { await fn() } catch (e) { failed++; console.error('FAIL', `${who.name}: ${title}:`, e.message.split('\n')[0]); for (const x of live) await shot(x, 'fail-' + title.replace(/[^\wА-Яа-я]+/g, '_')); throw e }
}

// вход по коду: если соседи сами не нашлись (на машинах GitHub с macOS мультикаст закрыт), — вручную по адресу Алексея
const visible = (loc) => loc.isVisible().catch(() => false)
async function connect(who, c, done, ms = 60000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (await done()) return
    if (await visible(btn(who.page, 'Ввести адрес вручную'))) {
      const port = await A.page.evaluate(() => (window).kreis.myAddress().then((a) => a.port))
      await btn(who.page, 'Ввести адрес вручную').click()
      const inputs = who.page.locator('input'); await inputs.nth(0).fill('127.0.0.1'); await inputs.nth(1).fill(String(port)); await inputs.nth(2).fill(c).catch(() => {})
      await btn(who.page, 'Подключиться').click()
    }
    await wait(500)
  }
  throw new Error(`не дождались за ${ms / 1000} с`)
}

// первый запуск: имя, пароль, код восстановления
async function onboard(who, name, pw) {
  const p = who.page
  await step(who, 'приветствие', async () => {
    await text(p, 'Доска задач, которая живёт').waitFor({ timeout: 30000 })
    const inputs = p.locator('input'); await inputs.nth(0).fill(name); await inputs.nth(1).fill(pw); await inputs.nth(2).fill(pw)
    await btn(p, 'Дальше').click()
  })
  let code = ''
  await step(who, 'код восстановления', async () => {
    await text(p, 'Сохраните код восстановления').waitFor({ timeout: 30000 })
    code = (await p.locator('.codebox').first().innerText()).trim()
    await text(p, 'Я сохранил код в надёжном месте').click()
    await btn(p, 'Дальше').click()
    await text(p, 'С чего начнём?').waitFor({ timeout: 15000 })
  })
  return code
}

const A = await launch('alexey'), B = await launch('masha')
try {
  // ---------- A: вход и доска ----------
  const rec = await onboard(A, 'Алексей', 'пароль-111')
  ok(/^KRS(-[A-Z0-9]{4}){4}$/.test(rec), 'A1–A2: код восстановления вида KRS-XXXX-XXXX-XXXX-XXXX')
  await step(A, 'новая доска', async () => {
    await text(A.page, 'Создать доску').click()
    await A.page.getByPlaceholder('Например, Проект «Ладога»').fill('E2E «Ладога»')
    await btn(A.page, 'Создать доску').click()
    await text(A.page, 'К работе').waitFor({ timeout: 20000 })
  })
  ok(true, 'A3–A4: доска создана через интерфейс')
  await shot(A, '01-board')

  // ---------- B1, B3: задачи быстрым созданием ----------
  await step(A, 'быстрое создание', async () => {
    await btn(A.page, '+ Задача').click()
    const field = A.page.getByPlaceholder('Название задачи')
    for (const t of ['Согласовать смету', 'Собрать замечания', 'Проверить ссылки']) { await field.fill(t); await field.press('Enter'); await wait(300) }
    await field.press('Escape')
  })
  ok(await A.page.locator('.card').count() >= 3, 'B3: три задачи на доске')
  ok((await A.page.locator('.card').first().innerText()).includes('ЛД-1'), 'B3: номер ЛД-1 по слову в кавычках')

  // ---------- C1: приглашение ----------
  let code = ''
  await step(A, 'приглашение', async () => {
    await btn(A.page, 'Пригласить').click()
    await A.page.waitForFunction(() => /^[A-Z]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(document.querySelector('.codebox')?.textContent?.trim() || ''), null, { timeout: 15000 })
    code = (await A.page.locator('.codebox').first().innerText()).trim()
    await btn(A.page, 'Готово').click().catch(() => A.page.keyboard.press('Escape'))
  })
  ok(/^[A-Z]{3}-/.test(code), `C1: код приглашения ${code}`)

  // ---------- B: вход по коду (C2/A5/A6/C3) ----------
  await onboard(B, 'Маша', 'пароль-222')
  await step(B, 'вход по коду', async () => {
    await text(B.page, 'Войти по приглашению').click()
    await B.page.locator('input').first().fill(code)
    await btn(B.page, 'Подключиться').click()
  })
  // компьютеры на одной машине находят друг друга через mDNS; если нет — вручную по адресу
  let asked = false, usedManual = false
  await step(A, 'запрос на вход', async () => {
    const t0 = Date.now()
    while (Date.now() - t0 < 45000) {
      if (await btn(A.page, 'Впустить').isVisible().catch(() => false)) { asked = true; break }
      if (await btn(B.page, 'Ввести адрес вручную').isVisible().catch(() => false)) {
        const port = await A.page.evaluate(() => (window).kreis.myAddress().then((a) => a.port))
        usedManual = true; await btn(B.page, 'Ввести адрес вручную').click()
        const inputs = B.page.locator('input'); await inputs.nth(0).fill('127.0.0.1'); await inputs.nth(1).fill(String(port)); await inputs.nth(2).fill(code).catch(() => {})
        await btn(B.page, 'Подключиться').click()
      }
      await wait(500)
    }
    if (!asked) throw new Error('окно «Впустить» не появилось за 45 с')
  })
  ok(asked, 'C3: у Алексея окно «Маша хочет войти»' + (usedManual ? ' (через ручной адрес — соседи сами не нашлись)' : ' (Маша нашла Алексея сама, через mDNS)'))
  await shot(A, '02-join-request')
  await btn(A.page, 'Впустить').click()
  await step(B, 'доска у Маши', async () => { await text(B.page, 'Согласовать смету').waitFor({ timeout: 30000 }) })
  ok(true, 'C2→A6: доска скопировалась Маше')
  await shot(B, '03-joined')

  // ---------- S1: правка онлайн доходит ----------
  await step(B, 'Маша создаёт задачу', async () => {
    await btn(B.page, '+ Задача').click()
    const f = B.page.getByPlaceholder('Название задачи'); await f.fill('Задача от Маши'); await f.press('Enter'); await f.press('Escape')
  })
  await step(A, 'правка дошла', async () => { await text(A.page, 'Задача от Маши').waitFor({ timeout: 30000 }) })
  ok(true, 'S1: правка Маши дошла до Алексея')

  // ---------- S2–S3: офлайн → «Только у тебя» → доставка ----------
  await closeApp(B); await wait(1500)
  await step(A, 'офлайн-правка', async () => {
    await btn(A.page, '+ Задача').click()
    const f = A.page.getByPlaceholder('Название задачи'); await f.fill('Пока Маши нет'); await f.press('Enter'); await f.press('Escape')
    await A.page.locator('.card', { hasText: 'Пока Маши нет' }).getByText('Только у тебя').waitFor({ timeout: 15000 })
  })
  ok(true, 'S2: «Только у тебя» на карточке, пока Маша не в сети')
  await shot(A, '04-only-mine')
  const B2 = await launch('masha')
  await step(B2, 'вход после перезапуска', async () => {
    await text(B2.page, 'С возвращением').waitFor({ timeout: 30000 })
    await B2.page.locator('input[type=password]').fill('пароль-222'); await B2.page.keyboard.press('Enter')
    await text(B2.page, 'Пока Маши нет').waitFor({ timeout: 45000 })
  })
  ok(true, 'A7 + S3: Маша вошла паролем и получила офлайн-правку')
  await step(A, 'метка пропала', async () => { await A.page.locator('.card', { hasText: 'Пока Маши нет' }).getByText('Только у тебя').waitFor({ state: 'detached', timeout: 30000 }) })
  ok(true, 'S3: у Алексея метка «Только у тебя» пропала')

  // ---------- A12: база на диске зашифрована ----------
  {
    const dir = join(base, 'alexey', 'kreis', 'boards')
    const files = existsSync(dir) ? readdirSync(dir) : []
    const raw = files.map((f) => readFileSync(join(dir, f), 'utf8')).join('')
    ok(files.length > 0 && !raw.includes('Согласовать смету') && !raw.includes('Задача от Маши'), 'A12: в файлах доски нет текста задач — всё зашифровано')
  }

  // ---------- третий участник: Коля ----------
  const C = await launch('kolya')
  const recC = await onboard(C, 'Коля', 'пароль-333')
  // C-03 / I2: код Маши уже использован
  await step(C, 'старый код', async () => {
    await text(C.page, 'Войти по приглашению').click()
    await C.page.locator('input').first().fill(code)
    await btn(C.page, 'Подключиться').click()
    await connect(C, code, () => visible(text(C.page, 'Код устарел')))
  })
  ok(true, 'C-03 / I2: второй раз тем же кодом войти нельзя')
  const newCode = async () => {
    await text(A.page, 'Доска').first().click().catch(() => {})
    await btn(A.page, 'Пригласить').click()
    await A.page.waitForFunction((old) => { const t = document.querySelector('.codebox')?.textContent?.trim() || ''; return /^[A-Z]{3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(t) && t !== old }, code, { timeout: 15000 })
    const c = (await A.page.locator('.codebox').first().innerText()).trim()
    await btn(A.page, 'Готово').click().catch(() => A.page.keyboard.press('Escape'))
    return c
  }
  const tryJoin = async (c2) => { const inp = C.page.locator('input').first(); await inp.fill(c2); await btn(C.page, 'Подключиться').click() }
  // C-02 / I3: отказ
  const code2 = await newCode()
  await step(C, 'вход с отказом', async () => { await tryJoin(code2); await connect(C, code2, () => visible(btn(A.page, 'Отклонить'))); await btn(A.page, 'Отклонить').click(); await text(C.page, 'Вход отклонён').waitFor({ timeout: 30000 }); await text(C.page, 'не впустил').waitFor({ timeout: 5000 }) })
  ok(true, 'C-02 / I3: Алексей отклонил — Коля видит «не впустил»')
  await shot(C, '06-declined')
  // впускаем по новому коду
  const code3 = await newCode()
  await step(C, 'вход Коли', async () => {
    if (await btn(C.page, 'Ввести новый код').isVisible().catch(() => false)) await btn(C.page, 'Ввести новый код').click()
    await tryJoin(code3); await connect(C, code3, () => visible(btn(A.page, 'Впустить'))); await btn(A.page, 'Впустить').click()
    await text(C.page, 'Согласовать смету').waitFor({ timeout: 30000 })
  })
  ok(true, 'C-01: Коля вошёл по новому коду')

  // ---------- резервная копия: полные права — сразу ----------
  const saved = (name) => { const d = join(base, name + '-saves'); return existsSync(d) ? readdirSync(d) : [] }
  await step(A, 'копия доски', async () => {
    await text(A.page, 'Параметры').first().click()
    await btn(A.page, 'Сохранить копию доски').click()
    await text(A.page, 'Копия сохранена').waitFor({ timeout: 20000 })
  })
  {
    const f = saved('alexey'), j = f.find((x) => x.endsWith('.kreis.json')), c = f.find((x) => x.endsWith('.csv'))
    const back = j ? JSON.parse(readFileSync(join(base, 'alexey-saves', j), 'utf8')) : null
    const csv = c ? readFileSync(join(base, 'alexey-saves', c), 'utf8') : ''
    ok(back?.format === 'kreis-board-backup' && back.ops.length > 5 && csv.includes('Согласовать смету') && csv.includes('Задача от Маши'), 'B1: копия доски — история правок и таблица задач с задачами всех участников')
  }
  await shot(A, '11-backup')
  // ---------- резервная копия: обычные права — после одобрения ----------
  await step(B2, 'запрос копии', async () => {
    await text(B2.page, 'Параметры').first().click()
    await btn(B2.page, 'Запросить копию').click()
    await text(B2.page, 'ждёт одобрения').waitFor({ timeout: 15000 })
  })
  await step(A, 'одобрить копию', async () => { await text(A.page, 'хочет сохранить копию доски').waitFor({ timeout: 30000 }); await shot(A, '12-backup-approve'); await btn(A.page, 'Разрешить').click() })
  await step(B2, 'сохранить после одобрения', async () => {
    await btn(B2.page, 'Сохранить копию').waitFor({ timeout: 30000 }); await shot(B2, '13-backup-approved')
    await btn(B2.page, 'Сохранить копию').click(); await text(B2.page, 'Копия сохранена').waitFor({ timeout: 20000 })
  })
  ok(saved('masha').some((x) => x.endsWith('.kreis.json')), 'B2: обычные права — копия после одобрения Алексея')

  // ---------- версии: у Коли старая ----------
  await closeApp(C); await wait(1500)
  const Cold = await launch('kolya', { KREIS_MODEL: '2' })
  await step(Cold, 'старый Коля', async () => {
    await text(Cold.page, 'С возвращением').waitFor({ timeout: 30000 })
    await Cold.page.locator('input[type=password]').fill('пароль-333'); await Cold.page.keyboard.press('Enter')
    await text(Cold.page, 'Крайс новее').waitFor({ timeout: 60000 })
  })
  ok(true, 'V1: у Коли со старой версией — «у Алексея Крайс новее, обновитесь»')
  await shot(Cold, '14-ver-newer')
  await step(A, 'видит старую версию', async () => { await text(A.page, 'Доска').first().click().catch(() => {}); await text(A.page, 'старая версия Крайса').waitFor({ timeout: 30000 }) })
  ok(true, 'V2: у Алексея — «у Коли старая версия Крайса»')
  await shot(A, '15-ver-older')
  await step(A, 'версия в участниках', async () => { await text(A.page, 'Участники').click(); await A.page.locator('.mtable-row', { hasText: 'Коля' }).getByText('· старая').waitFor({ timeout: 10000 }) })
  ok(true, 'V3: в списке участников у Коли отмечена старая версия')
  await shot(A, '16-ver-members')
  await closeApp(Cold); await wait(1500)
  // ---------- версии: старый Крайс не входит ----------
  {
    const O = await launch('old', { KREIS_MODEL: '2' })
    await onboard(O, 'Старый', 'пароль-444')
    const oc = await newCode()
    await step(O, 'вход старой версией', async () => {
      await text(O.page, 'Войти по приглашению').click()
      await O.page.locator('input').first().fill(oc); await btn(O.page, 'Подключиться').click()
      await connect(O, oc, () => visible(text(O.page, 'Нужна новая версия Крайса')))
    })
    ok(true, 'V4: старая версия не входит на доску — «Нужна новая версия Крайса»')
    await shot(O, '17-ver-join')
    await closeApp(O)
  }

  // ---------- S4: частичная доставка ----------
  await step(A, 'частичная доставка', async () => {
    await text(A.page, 'Доска').first().click().catch(() => {})
    await btn(A.page, '+ Задача').click()
    const f = A.page.getByPlaceholder('Название задачи'); await f.fill('Для Маши и Коли'); await f.press('Enter'); await f.press('Escape')
    await A.page.locator('.card', { hasText: 'Для Маши и Коли' }).getByText('Не дошло до').waitFor({ timeout: 30000 })
  })
  ok(true, 'S4: Маша получила, Коля нет — на карточке «Не дошло до»')
  await shot(A, '07-partial')

  // ---------- I1, A8: неверный пароль и вход по коду восстановления ----------
  const C2 = await launch('kolya')
  await step(C2, 'неверный пароль', async () => {
    await text(C2.page, 'С возвращением').waitFor({ timeout: 30000 })
    await C2.page.locator('input[type=password]').fill('неверный-1'); await C2.page.keyboard.press('Enter')
    await text(C2.page, 'Пароль не подошёл').waitFor({ timeout: 20000 })
  })
  ok(true, 'I1: неверный пароль не подходит')
  await step(C2, 'код восстановления', async () => {
    await text(C2.page, 'Забыли пароль?').click()
    await text(C2.page, 'Как открыть доску').waitFor({ timeout: 15000 })
    await C2.page.locator('input').first().fill(recC)
    await btn(C2.page, 'Открыть доску и сменить пароль').click()
    await text(C2.page, 'Доска открыта кодом восстановления').waitFor({ timeout: 30000 })
    const pw = C2.page.locator('input[type=password]'); await pw.nth(0).fill('новый-пароль-3'); await pw.nth(1).fill('новый-пароль-3')
    await btn(C2.page, 'Сохранить и открыть доску').click()
    await text(C2.page, 'Для Маши и Коли').waitFor({ timeout: 45000 })
  })
  ok(true, 'A8: Коля открыл базу кодом восстановления, задал новый пароль и получил пропущенную задачу (S4 → доставка)')
  await shot(C2, '08-recovered')
  await closeApp(C2)

  await step(A, 'исключить Машу', async () => {
    await text(A.page, 'Участники').click()
    await A.page.locator('.mtable-row', { hasText: 'Маша' }).getByRole('button', { name: '•••' }).first().click()
    await text(A.page, 'Исключить из доски').click()
    await btn(A.page, 'Исключить').click()
  })
  await step(B2, 'доска закрылась', async () => { await text(B2.page, 'вам больше недоступна').waitFor({ timeout: 30000 }) })
  ok(true, 'C8→C11: у исключённой Маши доска закрылась')
  await shot(B2, '05-removed')
  await closeApp(B2)

  // ---------- язык интерфейса ----------
  await step(A, 'английский', async () => {
    await text(A.page, 'Параметры').first().click()
    await btn(A.page, 'English').click()
    await A.page.waitForLoadState('domcontentloaded')
    await text(A.page, 'Board_settings').waitFor({ timeout: 20000 }).catch(async () => { await text(A.page, 'Settings').waitFor({ timeout: 10000 }) })
  })
  ok(await A.page.getByText('Backlog', { exact: true }).first().isVisible(), 'Язык: интерфейс переключился на английский')
  await shot(A, '09-english')

  // ---------- C5: закрыть окно, когда правки не ушли ----------
  await step(A, 'правка без получателей', async () => {
    await A.page.getByText('Board', { exact: true }).first().click()
    await btn(A.page, '+ Task').click()
    const f = A.page.getByPlaceholder('Task name'); await f.fill('Last one'); await f.press('Enter'); await f.press('Escape')
    // кнопка «закрыть» на Windows — своя в шапке, на Mac — системная: закрываем окно так же, как она
    if (process.platform === 'darwin') await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    else await A.page.locator('.titlebar .win button').last().click()
    await text(A.page, 'not seen by anyone yet').waitFor({ timeout: 15000 })
  })
  ok(true, 'C5: при закрытии с неотправленными правками — предупреждение')
  await shot(A, '10-close-pending')
} catch (e) {
  // шаг уже записан как FAIL
} finally {
  for (const x of [A, B]) await closeApp(x)
  // Windows может ещё держать файлы только что закрытого окна — временную папку не удалить, это не ошибка
  try { rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }) } catch {}
}
console.log(failed ? `ЕСТЬ ОШИБКИ: ${failed} из ${n + failed}` : `ВСЁ ПРОШЛО: ${n}`)
process.exit(failed ? 1 : 0)
