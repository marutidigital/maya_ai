from playwright.sync_api import sync_playwright
import os
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1280,'height':900},accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(os.environ.get('BASE_URL','http://localhost:3000'))
    page.get_by_text('DEMO MODE',exact=True).wait_for()
    page.get_by_role('button',name='Talk to MAYA').click()
    page.get_by_text('Quick commands', exact=True).click()
    page.get_by_role('button',name='Show hot leads',exact=True).click()
    page.get_by_text('Aman S. (92)',exact=False).wait_for()
    page.get_by_role('button',name='Call my pending customers',exact=True).click()
    page.get_by_role('button',name='Simulate approval').click()
    page.get_by_text('Simulated approval — no external action').wait_for()
    page.get_by_role('button',name='Inbox',exact=True).click()
    page.get_by_role('button',name='Mark read').first.click()
    assert page.get_by_role('button',name='Mark read').count()==4
    page.get_by_role('button',name='Leads',exact=True).click()
    page.locator('#leadForm input[name=name]').fill('Test prospect')
    page.locator('#leadForm input[name=requirement]').fill('Test travel')
    page.get_by_role('button',name='Add lead').click()
    page.get_by_text('Test prospect',exact=True).wait_for()
    page.locator('tbody tr').first.locator('select').select_option('Quoted')
    assert page.locator('tbody tr').first.locator('select').input_value()=='Quoted'
    with page.expect_download() as download:
        page.get_by_role('button',name='Export CSV').click()
    assert download.value.suggested_filename=='maya-leads.csv'
    page.get_by_role('button',name='Tasks',exact=True).click()
    page.locator('#taskForm input[name=title]').fill('Follow up tomorrow')
    page.get_by_role('button',name='Create task').click()
    page.locator('.item .grow').filter(has_text='Follow up tomorrow').wait_for()
    page.locator('input[data-task]').first.check()
    assert page.locator('input[data-task]').first.is_checked()
    page.get_by_role('button',name='Ads',exact=True).click()
    page.get_by_text('Canada → India flights',exact=True).wait_for()
    page.get_by_role('button',name='Overview',exact=True).click()
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert not errors,errors
    browser.close()
    print('PASS: dashboard, hot leads, simulated approval, inbox, CRM, stage change, CSV, tasks, ads, mobile width and no JS page errors')
