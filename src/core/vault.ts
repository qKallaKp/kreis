// Зашифрованное хранилище на этом компьютере.
// Случайный ключ базы шифрует журнал и ключ узла. Сам ключ базы хранится
// дважды: под паролем и под кодом восстановления (scrypt + AES-256-GCM).
import { randomBytes, scryptSync, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'

const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // без похожих O/0, I/1
export function randomCode(groups: number, prefix: string) {
  const b = randomBytes(groups * 4); let s = ''
  for (let i = 0; i < groups * 4; i++) s += B32[b[i] % 32]
  return [prefix, ...s.match(/.{4}/g)!].join('-')
}
export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/I/g, '1')

function kdf(secret: string, salt: Buffer) { return scryptSync(secret, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }) }
export function seal(key: Buffer, data: Buffer | string): string {
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([c.update(typeof data === 'string' ? Buffer.from(data) : data), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64')
}
export function open(key: Buffer, s: string): Buffer {
  const b = Buffer.from(s, 'base64'); const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12))
  d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()])
}

interface VaultFile { v: 1; name: string; host?: string; salt: string; byPassword: string; rsalt: string; byRecovery: string; check: string }

export class Vault {
  key: Buffer | null = null
  constructor(public file: string) {}
  exists() { return existsSync(this.file) }
  info(): { name: string } | null { if (!this.exists()) return null; const j = this.read(); return { name: j.name } }
  private read(): VaultFile { return JSON.parse(readFileSync(this.file, 'utf8')) }
  private write(j: VaultFile) { writeFileSync(this.file + '.tmp', JSON.stringify(j)); renameSync(this.file + '.tmp', this.file) }

  create(name: string, password: string): string {
    const key = randomBytes(32); const salt = randomBytes(16); const rsalt = randomBytes(16)
    const recovery = randomCode(4, 'KRS')
    this.write({ v: 1, name, salt: salt.toString('hex'), byPassword: seal(kdf(password, salt), key), rsalt: rsalt.toString('hex'), byRecovery: seal(kdf(normCode(recovery), rsalt), key), check: seal(key, 'kreis') })
    this.key = key
    return recovery
  }
  unlock(password: string): boolean {
    const j = this.read()
    try { this.key = open(kdf(password, Buffer.from(j.salt, 'hex')), j.byPassword); return true } catch { return false }
  }
  unlockRecovery(code: string): boolean {
    const j = this.read()
    try { this.key = open(kdf(normCode(code), Buffer.from(j.rsalt, 'hex')), j.byRecovery); return true } catch { return false }
  }
  setPassword(password: string) {
    if (!this.key) throw new Error('хранилище закрыто')
    const j = this.read(); const salt = randomBytes(16)
    j.salt = salt.toString('hex'); j.byPassword = seal(kdf(password, salt), this.key); this.write(j)
  }
  newRecovery(): string {
    if (!this.key) throw new Error('хранилище закрыто')
    const j = this.read(); const rsalt = randomBytes(16); const code = randomCode(4, 'KRS')
    j.rsalt = rsalt.toString('hex'); j.byRecovery = seal(kdf(normCode(code), rsalt), this.key); this.write(j); return code
  }
  setName(name: string) { const j = this.read(); j.name = name; this.write(j) }
  lock() { this.key = null }
  sealText(s: string) { return seal(this.key!, s) }
  openText(s: string) { return open(this.key!, s).toString('utf8') }
}
export const sameCode = (a: string, b: string) => { const x = Buffer.from(normCode(a)), y = Buffer.from(normCode(b)); return x.length === y.length && timingSafeEqual(x, y) }
