// Дымовая проверка: собранный главный процесс загружается без ошибок (Electron подменён заглушкой).
// Ловит падения при старте вроде «Cannot destructure property 'autoUpdater'».
const { cpSync, mkdtempSync } = require('fs'), { join } = require('path'), { tmpdir } = require('os'), { spawn } = require('child_process')
const dir = mkdtempSync(join(tmpdir(), 'kreis-smoke-'))
cpSync(join(__dirname, '../test/smoke'), dir, { recursive: true })
cpSync(join(__dirname, '../dist/main.mjs'), join(dir, 'main.mjs'))
const p = spawn(process.execPath, ['main.mjs'], { cwd: dir })
let err = ''
p.stderr.on('data', (d) => (err += d)); p.stdout.on('data', (d) => (err += d))
const check = (how) => {
  const bad = err.split('\n').filter((l) => /Error|Uncaught|Cannot /.test(l))
  if (bad.length) { console.error('ОШИБКА ПРИ ЗАПУСКЕ main.mjs:\n' + bad.join('\n')); process.exit(1) }
  console.log('main.mjs загружается без ошибок (' + how + ')'); process.exit(0)
}
p.on('exit', (code) => { if (code && code !== 0 && code !== null) { console.error('main.mjs упал, код', code, '\n' + err); process.exit(1) } check('завершился сам') })
setTimeout(() => { p.kill(); check('работал 5 с') }, 5000)
