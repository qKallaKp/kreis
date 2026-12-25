import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1280,'height':800})
        pg.on('pageerror', lambda e: print('PAGEERR', e))
        pg.on('console', lambda m: print('CONSOLE', m.type, m.text) if m.type in ('error',) else None)
        await pg.goto('http://localhost:5199/?i=a'); await pg.wait_for_timeout(1200)
        await pg.screenshot(path='/home/claude/shots/A1.png')
        ins = pg.locator('input')
        await ins.nth(0).fill('Алексей'); await ins.nth(1).fill('пароль123'); await ins.nth(2).fill('пароль123')
        await pg.get_by_text('Дальше').click(); await pg.wait_for_timeout(2500)
        await pg.screenshot(path='/home/claude/shots/A2.png')
        await pg.locator('.check').click(); await pg.get_by_text('Дальше').click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path='/home/claude/shots/A3.png')
        await pg.get_by_text('Создать доску').first.click(); await pg.wait_for_timeout(300)
        await pg.locator('input').first.fill('Проект «Ладога»')
        await pg.screenshot(path='/home/claude/shots/A4.png')
        await pg.locator('.btn-primary', has_text='Создать доску').click(); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/home/claude/shots/B1.png')
        await b.close()
asyncio.run(main())
