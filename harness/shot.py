# снять экран: python3 shot.py <имя> <инстанс> [действия js через ;;]
import asyncio, sys
from playwright.async_api import async_playwright
name, inst = sys.argv[1], sys.argv[2]; steps = sys.argv[3].split(';;') if len(sys.argv) > 3 else []
theme = sys.argv[4] if len(sys.argv) > 4 else 'light'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':int(__import__('os').environ.get('W','1280')),'height':int(__import__('os').environ.get('H','800'))})
        pg.on('pageerror', lambda e: print('PAGEERR', e))
        await pg.goto(f'http://localhost:5199/?i={inst}'); await pg.wait_for_timeout(1500)
        if theme == 'dark': await pg.evaluate("document.documentElement.dataset.theme='dark'")
        for s in steps:
            s = s.strip()
            if not s: continue
            if s.startswith('click:'): await pg.get_by_text(s[6:], exact=False).first.click()
            elif s.startswith('css:'): await pg.locator(s[4:]).first.click()
            elif s.startswith('rclick:'): await pg.locator(s[7:]).first.click(button='right')
            elif s.startswith('type:'): await pg.keyboard.type(s[5:])
            elif s.startswith('key:'): await pg.keyboard.press(s[4:])
            elif s.startswith('wait:'): await pg.wait_for_timeout(int(s[5:]))
            elif s.startswith('hover:'): await pg.locator(s[6:]).first.hover()
            else: await pg.evaluate(s)
            await pg.wait_for_timeout(350)
        await pg.screenshot(path=f'/home/claude/shots/{name}.png')
        await b.close()
asyncio.run(main())
