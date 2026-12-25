// Переводы интерфейса. Ключ — русская фраза как в коде, {0}, {1}… — подстановки.
// Язык выбирается до загрузки экранов (main.tsx), смена языка перезагружает окно.
import EN from './en.json'

export type Lang = 'ru' | 'en'
let lang: Lang = 'ru'
const dict: Record<Lang, Record<string, string>> = { ru: {}, en: EN as Record<string, string> }

export function setLang(l: Lang) { lang = l; document.documentElement.lang = l }
export const getLang = () => lang

export function tx(s: string, ...args: any[]): string {
  const src = dict[lang][s] ?? s
  return args.length ? src.replace(/\{(\d+)\}/g, (_, i) => String(args[+i] ?? '')) : src
}
