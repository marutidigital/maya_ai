from playwright.sync_api import expect, sync_playwright
import os
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1280,'height':900},accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('console', lambda message: errors.append(message.text) if 'Content Security Policy' in message.text else None)
    page.goto(os.environ.get('BASE_URL','http://localhost:3000'))
    page.get_by_text('DEMO MODE',exact=True).wait_for()
    page.get_by_role("heading", name="Workspace overview").wait_for()
    expect(page.get_by_role('button', name='Total leads 6')).to_be_visible()
    metrics = page.locator('.home-metric')
    assert metrics.first.bounding_box()['y'] == metrics.last.bounding_box()['y']
    page.get_by_role('button', name='Briefing', exact=True).click()
    expect(page.get_by_role('log')).to_contain_text('6 leads')
    page.get_by_role('button', name='Talk to MAYA', exact=True).click()
    expect(page.get_by_role('heading', name='Talk to MAYA')).to_be_visible()
    page.get_by_text('Quick commands', exact=True).click()
    page.get_by_role('button',name='Show hot leads',exact=True).click()
    page.get_by_text('Aman S. (92)',exact=False).wait_for()
    page.get_by_role('button',name='Call my pending customers',exact=True).click()
    page.get_by_role('button',name='Simulate approval').click()
    page.get_by_text('Simulated approval — no external action').wait_for()
    page.get_by_role('button',name='Inbox',exact=True).click()
    page.get_by_role('button',name='Mark read').first.click()
    assert page.get_by_role('button',name='Mark read').count()==4
    page.get_by_role('button',name='Business',exact=True).click()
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
    page.get_by_role('button',name='Home',exact=True).click()
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert metrics.first.bounding_box()['y'] < metrics.last.bounding_box()['y']
    assert metrics.first.bounding_box()['width'] == metrics.last.bounding_box()['width']
    mobile_controls = [
        'button[aria-label="Open navigation"]', '.top-session', '.home-voice',
        '.home-prompts button', '.home-chat-form button'
    ]
    for target in page.locator(','.join(mobile_controls)).all():
        size = target.bounding_box()
        assert size['width'] >= 44 and size['height'] >= 44
    menu = page.get_by_role('button', name='Open navigation')
    drawer = page.get_by_role('dialog', name='Navigation')
    expect(drawer).not_to_be_visible()
    menu.click()
    expect(drawer.get_by_role('navigation').get_by_role('button')).to_have_count(5)
    expect(drawer.get_by_role('button', name='Home')).to_have_attribute('aria-current', 'page')
    page.keyboard.press('Escape')
    expect(drawer).not_to_be_visible()
    expect(menu).to_be_focused()
    menu.click()
    drawer.get_by_role('button', name='Inbox').click()
    expect(drawer).not_to_be_visible()
    expect(page.get_by_role('heading', name='Inbox', exact=True)).to_be_visible()
    menu.click()
    page.set_viewport_size({'width':1280,'height':900})
    expect(drawer).not_to_be_visible()
    page.get_by_role('button', name='Home', exact=True).click()
    page.set_viewport_size({'width':320,'height':667})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    expect(page.get_by_role('textbox', name='Ask MAYA')).to_be_editable()
    page.evaluate('navigator.serviceWorker.ready')
    page.wait_for_function('!!navigator.serviceWorker.controller')
    page.context.set_offline(True)
    page.reload()
    page.get_by_role('heading', name='Workspace overview').wait_for()
    page.get_by_role('textbox', name='Ask MAYA').fill('Show hot leads')
    page.get_by_role('button', name='Send', exact=True).click()
    page.get_by_text('Aman S. (92)', exact=False).wait_for()
    assert not errors,errors
    browser.close()
    print('PASS: dashboard, hot leads, simulated approval, inbox, CRM, stage change, CSV, tasks, ads, mobile width and no JS page errors')
