"""Browser smoke test for the local-only synthetic MariaDB app (npm run dev:mysql)."""
import os
import time
from playwright.sync_api import expect, sync_playwright

base_url = os.environ.get("BASE_URL", "http://127.0.0.1:33320")
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base_url)
    expect(page.get_by_text("Sample workspace", exact=True)).to_be_visible()

    def sign_in(email):
        page.get_by_role("button", name="Sign in", exact=True).click()
        form = page.get_by_role("dialog", name="Live workspace")
        form.get_by_label("Email").fill(email)
        form.get_by_label("Password").fill("Synthetic test password 123")
        form.get_by_role("button", name="Sign in").click()

    sign_in("owner-a@example.invalid")
    expect(page.get_by_text("Connected", exact=True)).to_be_visible()
    page.get_by_role("button", name="Business", exact=True).click()
    page.get_by_role("button", name="Leads", exact=True).click()
    label = "Synthetic MariaDB browser lead " + str(time.time_ns())
    page.locator("#leadForm input[name=name]").fill(label)
    page.locator("#leadForm input[name=requirement]").fill("Local persistence check")
    page.get_by_role("button", name="Add lead", exact=True).click()
    expect(page.get_by_text(label, exact=True)).to_be_visible()

    cdp = page.context.new_cdp_session(page)
    cdp.send("Page.reload", {"ignoreCache": True})
    expect(page.get_by_text("Connected", exact=True)).to_be_visible()
    expect(page.get_by_text(label, exact=True)).to_be_visible()
    assert page.evaluate("Object.keys(localStorage).every(key => key === 'maya.workspace')")
    assert any(cookie["name"] == "maya_session" and cookie["httpOnly"] for cookie in page.context.cookies())
    footer = page.get_by_role("navigation", name="Mobile navigation")
    footer.get_by_role("button", name="Follow-ups", exact=True).click()
    expect(page.get_by_role("heading", name="Follow-ups", exact=True)).to_be_visible()
    expect(footer.get_by_role("button", name="Follow-ups")).to_have_attribute("aria-current", "page")

    footer.get_by_role("button", name="Business").click()
    page.get_by_role("button", name="Data", exact=True).click()
    expect(page.get_by_text("No CSV uploaded.", exact=True)).to_be_visible()
    page.get_by_label("CSV file").set_input_files({
        "name": "catalog.csv", "mimeType": "text/csv", "buffer": b"Route,Price\nToronto,842 CAD"
    })
    page.get_by_role("button", name="Upload CSV").click()
    expect(page.get_by_text("catalog.csv", exact=True)).to_be_visible()
    page.get_by_label("Saved notes").fill("Review the Toronto fare on Tuesday.")
    page.get_by_role("button", name="Save memory").click()
    expect(page.get_by_text("Memory saved.", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    footer.get_by_role("button", name="MAYA", exact=True).click()

    def ask(question, answer):
        page.get_by_role("textbox", name="Ask MAYA").fill(question)
        page.get_by_role("button", name="Send", exact=True).click()
        expect(page.get_by_role("log").get_by_text(answer, exact=False)).to_be_visible()

    ask("What is the price for Toronto in the CSV?", "842 CAD")
    page.reload()
    expect(page.get_by_text("Connected", exact=True)).to_be_visible()
    ask("Show my memory", "Review the Toronto fare on Tuesday.")
    footer.get_by_role("button", name="Business").click()
    page.get_by_role("button", name="Data", exact=True).click()
    page.get_by_role("button", name="Remove CSV", exact=True).click()
    page.get_by_role("button", name="Confirm removal", exact=True).click()
    expect(page.get_by_text("No CSV uploaded.", exact=True)).to_be_visible()
    footer.get_by_role("button", name="MAYA", exact=True).click()
    ask("Find Toronto in the CSV", "Upload a CSV in Business")

    page.get_by_role("button", name="Sign out", exact=True).click()
    expect(page.get_by_text("Sample workspace", exact=True)).to_be_visible()
    page.reload()
    expect(page.get_by_text("Sample workspace", exact=True)).to_be_visible()
    sign_in("owner-a@example.invalid")
    expect(page.get_by_text("Connected", exact=True)).to_be_visible()
    page.get_by_role("button", name="Business", exact=True).click()
    page.get_by_role("button", name="Leads", exact=True).click()
    expect(page.get_by_text(label, exact=True)).to_be_visible()

    page.get_by_role("button", name="Sign out", exact=True).click()
    sign_in("owner-b@example.invalid")
    expect(page.get_by_text("Connected", exact=True)).to_be_visible()
    page.get_by_role("button", name="Business", exact=True).click()
    page.get_by_role("button", name="Leads", exact=True).click()
    expect(page.get_by_text(label, exact=True)).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    browser.close()
    print("PASS: refresh-proof sign-in, mobile Follow-ups, live CSV and memory updates, and tenant isolation")
