import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/cyrillic-400.css'
import '@fontsource/inter/cyrillic-500.css'
import '@fontsource/inter/cyrillic-600.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/jetbrains-mono/cyrillic-400.css'
import '@fontsource/jetbrains-mono/cyrillic-500.css'
import '@fontsource/jetbrains-mono/cyrillic-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import '@fontsource/jetbrains-mono/latin-700.css'
import '@fontsource/tektur/cyrillic-700.css'
import '@fontsource/tektur/latin-700.css'
import './ds/tokens.css'
import './ds/ds.css'
import './app.css'
import { setLang, type Lang } from './i18n'

// язык читаем до загрузки экранов: подписи в них считаются при импорте
const kreis = (window as any).kreis
;(async () => {
  let lang: Lang = 'ru'
  try { const s = await kreis.settings(); if (s?.lang === 'en') lang = 'en' } catch {}
  setLang(lang)
  if ((window as any).kreis?.platform === 'darwin') document.documentElement.classList.add('mac')
  const { App } = await import('./App')
  createRoot(document.getElementById('root')!).render(<App />)
})()
