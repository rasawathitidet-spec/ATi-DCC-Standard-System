"""Browser walk-through of the demo (headless Chrome). Run: python3 test/ui_check.py"""
import sys, os
from playwright.sync_api import sync_playwright

URL = 'file://' + os.path.abspath('dist/demo/index.html')  # run: node build.js first
OUT = 'shots'
os.makedirs(OUT, exist_ok=True)
errors = []

def login(page, who):
    page.evaluate("localStorage.clear()")
    page.goto(URL + '#/')
    page.reload()
    page.wait_for_selector('[data-u="%s"]' % who)
    page.click('[data-u="%s"]' % who)
    page.wait_for_selector('#main')
    page.wait_for_timeout(300)

def go(page, h):
    page.evaluate("location.hash = %r" % h)
    page.wait_for_timeout(450)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1366, 'height': 900})
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('pageerror: %s' % e))
    page.on('console', lambda m: m.type == 'error' and errors.append('console: %s' % m.text))
    page.goto(URL)
    page.evaluate("localStorage.clear()")

    # 1 dashboard as production section head (has training task)
    login(page, 'pr01')
    assert 'อบรมก่อนประกาศใช้' in page.inner_text('#main'), 'training card missing'
    page.screenshot(path=OUT + '/1-dashboard-pr01.png', full_page=True)

    # 2 complete training on DAR r3 → auto release
    go(page, '#/dar/r3')
    page.screenshot(path=OUT + '/2-dar-training.png', full_page=True)
    page.click('[data-task]')
    page.fill('#tf input[name=ref]', 'TR-69-130')
    page.click('.modal [data-ok]')
    page.wait_for_timeout(600)
    txt = page.inner_text('#main')
    assert 'ประกาศใช้แล้ว' in txt, 'DAR not released after training'
    print('training → released: ok')

    # 3 documents list as op01 (locked files)
    login(page, 'op01')
    go(page, '#/documents')
    page.screenshot(path=OUT + '/3-documents-op01.png', full_page=True)
    go(page, '#/doc/d8')  # EX-QA-01 class A
    assert 'ไม่มีสิทธิ์เปิดไฟล์' in page.inner_text('#main'), 'A doc should be locked for op01'
    go(page, '#/doc/d5')  # WI-PR-01 class B own dept
    page.click('[data-file]')
    page.wait_for_selector('.modal')
    assert 'ผ่านการตรวจสิทธิ์' in page.inner_text('.modal'), 'file permission modal missing'
    page.click('.modal [data-c]')
    print('open file (demo modal): ok')

    # 4 new DAR form as op01
    go(page, '#/dar-new?type=REVISE&doc=d6')
    page.wait_for_timeout(300)
    page.screenshot(path=OUT + '/4-dar-new.png', full_page=True)

    # 5 WI approval by manager with training choice
    login(page, 'enmgr')
    go(page, '#/dar/r2')
    page.screenshot(path=OUT + '/5-dar-approve-enmgr.png', full_page=True)
    page.select_option('#trq', 'N')
    page.click('[data-d=approve]')
    page.wait_for_timeout(600)
    assert 'WI-EN-01' in page.inner_text('#main'), 'WI-EN-01 not issued'
    print('manager approve (no training) → WI-EN-01: ok')

    # 6 admin: doc types authority table, doc detail with reviews + copies
    login(page, 'dcc')
    go(page, '#/admin')
    page.click('[data-t=types]')
    page.wait_for_timeout(300)
    page.screenshot(path=OUT + '/6-admin-types.png', full_page=True)
    go(page, '#/doc/d1')
    page.screenshot(path=OUT + '/7-doc-qm-dcc.png', full_page=True)
    go(page, '#/reviews')
    page.screenshot(path=OUT + '/8-reviews.png', full_page=True)
    go(page, '#/distribution')
    page.screenshot(path=OUT + '/9-distribution.png', full_page=True)

    # 7 mobile
    m = b.new_context(viewport={'width': 390, 'height': 844}).new_page()
    m.goto(URL); m.evaluate("localStorage.clear()")
    login(m, 'pr01'); go(m, '#/dar/r1')
    m.screenshot(path=OUT + '/10-mobile-dar.png', full_page=True)
    b.close()

if errors:
    print('\n'.join(errors)); sys.exit(1)
print('UI walk-through passed, screenshots in', OUT)
