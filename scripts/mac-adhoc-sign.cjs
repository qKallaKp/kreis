// Mac без сертификата Apple: подписываем приложение «ad-hoc». Без этого на Mac с процессором M
// система считает приложение повреждённым и не запускает (сборка меняет файлы внутри Electron).
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return
  const app = join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
}
