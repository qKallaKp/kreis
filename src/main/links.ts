// Что делать со ссылкой из задачи. Ссылки пишут другие участники доски, поэтому:
// веб — только http(s); папки и документы открываем; программы, скрипты и неизвестные файлы — только показываем в Проводнике;
// прочие схемы (ms-msdt:, search-ms:, file: на программу…) не открываем.
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SAFE_DOC = new Set(['.pdf', '.txt', '.md', '.rtf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx', '.odt', '.ods', '.odp',
  '.dwg', '.dxf', '.dwf', '.ifc', '.rvt', '.skp', '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.tif', '.tiff', '.webp', '.svg', '.mp4', '.mov', '.mp3', '.wav'])

export type LinkAction = { action: 'web' | 'open' | 'reveal' | 'share' | 'refuse'; target?: string; error?: 'bad' | 'missing' | 'scheme' }

// platform: где открываем. Ссылку мог вписать коллега на другой системе, поэтому сетевую папку переводим:
// \\nas\папка на Mac → smb://nas/папка (Finder подключит), smb://nas/папка на Windows → \\nas\папка.
export function classifyTarget(raw: string, kind: (path: string) => 'dir' | 'file' | null, platform: string = process.platform, home = ''): LinkAction {
  let u = String(raw || '').trim()
  if (!u) return { action: 'refuse', error: 'bad' }
  const win = platform === 'win32'
  if (/^file:/i.test(u)) { try { u = fileURLToPath(u, { windows: win } as any) } catch { return { action: 'refuse', error: 'bad' } } }
  if (/^(smb|afp):\/\//i.test(u)) {
    let x: URL; try { x = new URL(u) } catch { return { action: 'refuse', error: 'bad' } }
    if (!x.hostname) return { action: 'refuse', error: 'bad' }
    if (platform === 'darwin') return { action: 'share', target: x.href }
    if (win && x.protocol === 'smb:') u = '\\\\' + x.hostname + decodeURIComponent(x.pathname).replace(/\//g, '\\')
    else return { action: 'refuse', error: 'scheme' }
  }
  if (platform === 'darwin' && /^\\\\[^\\]+\\/.test(u)) return { action: 'share', target: 'smb://' + u.slice(2).split('\\').map(encodeURIComponent).join('/') }
  if (!win && home && /^~(\/|$)/.test(u)) u = home + u.slice(1)
  if (!win && u.startsWith('/')) {
    const k = kind(u)
    if (!k) return { action: 'refuse', error: 'missing' }
    if (k === 'dir' || SAFE_DOC.has(extname(u).toLowerCase())) return { action: 'open', target: u }
    return { action: 'reveal', target: u }
  }
  if (/^(\\\\|[a-zA-Z]:[\\/])/.test(u)) {
    const k = kind(u)
    if (!k) return { action: 'refuse', error: 'missing' }
    if (k === 'dir' || SAFE_DOC.has(extname(u).toLowerCase())) return { action: 'open', target: u }
    return { action: 'reveal', target: u }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^https?:\/\//i.test(u)) return { action: 'refuse', error: 'scheme' }
  const web = /^https?:\/\//i.test(u) ? u : 'https://' + u
  try { const x = new URL(web); if (x.protocol !== 'http:' && x.protocol !== 'https:') return { action: 'refuse', error: 'scheme' } } catch { return { action: 'refuse', error: 'bad' } }
  return { action: 'web', target: web }
}
