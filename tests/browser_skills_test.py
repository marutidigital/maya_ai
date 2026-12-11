"""Run against a disposable MAYA MariaDB fixture."""
import os

from playwright.sync_api import expect, sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CHROMIUM"), args=["--no-sandbox"]
    )
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(os.environ.get("BASE_URL", "http://127.0.0.1:33320"))

    def sign_in(email):
        page.get_by_role("button", name="Sign in", exact=True).click()
        form = page.get_by_role("dialog", name="Live workspace")
        form.get_by_label("Email").fill(email)
        form.get_by_label("Password").fill("Synthetic test password 123")
        form.get_by_role("button", name="Sign in").click()
        expect(page.get_by_text("LIVE WORKSPACE", exact=True)).to_be_visible()
        page.get_by_role("button", name="Open navigation").click()
        page.get_by_role("dialog", name="Navigation").get_by_role("button", name="Business", exact=True).click()
        page.get_by_role("button", name="Skills", exact=True).click()

    sign_in("owner-a@example.invalid")
    expect(page.get_by_role("heading", name="Morning briefing")).to_be_visible()
    page.get_by_role("button", name="Run skill", exact=True).click()
    expect(page.get_by_text("Verified database result")).to_be_visible()
    page.get_by_role("button", name="Helpful", exact=True).click()
    expect(page.get_by_role("button", name="Helpful", exact=True)).to_have_attribute("aria-pressed", "true")
    page.get_by_role("button", name="Run skill", exact=True).click()
    expect(page.get_by_text("saved briefing", exact=False)).to_be_visible()
    page.get_by_role("button", name="Disable Morning briefing").click()
    expect(page.get_by_role("button", name="Run skill", exact=True)).to_be_disabled()
    page.get_by_role("button", name="Enable Morning briefing").click()
    expect(page.get_by_role("button", name="Run skill", exact=True)).to_be_enabled()

    page.get_by_label("Category").select_option("industries")
    page.get_by_role("button", name="Travel front desk", exact=False).click()
    expect(page.get_by_role("heading", name="Travel front desk")).to_be_visible()
    expect(page.get_by_text("OpenAI required", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Run skill", exact=True)).to_be_disabled()
    page.get_by_label("Category").select_option("advertising")
    page.get_by_role("button", name="Google Ads expert", exact=False).click()
    if page.get_by_role("button", name="Enable Google Ads expert").count():
        page.get_by_role("button", name="Enable Google Ads expert").click()
    expect(page.get_by_role("button", name="Run skill", exact=True)).to_be_enabled()
    for label, value in {
        "Days in window": "14", "Impressions": "10000", "Clicks": "160", "Ad spend": "500",
        "Leads": "25", "Qualified leads": "20", "Confirmed bookings": "10",
        "Matched revenue": "2200", "Net profit after ad spend": "600",
    }.items():
        page.get_by_label(label, exact=True).fill(value)
    page.get_by_label("Attribution reconciled").check()
    page.get_by_role("button", name="Run skill", exact=True).click()
    expect(page.get_by_text("Exact owner approval is required", exact=False)).to_be_visible()
    expect(page.get_by_text("4.4", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="Sign out", exact=True).click()

    sign_in("staff@example.invalid")
    expect(page.get_by_role("button", name="Run skill", exact=True)).to_be_enabled()
    expect(page.get_by_role("button", name="Disable Morning briefing")).to_have_count(0)
    assert not errors, errors
    browser.close()
    print("PASS: mobile skill catalog, owner controls and feedback, saved briefing, credential gate, and staff permissions")
