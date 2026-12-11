"""Run against the synthetic MAYA MariaDB app. No outbound actions."""
from datetime import datetime, timedelta, timezone
import os

from playwright.sync_api import expect, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(os.environ.get("BASE_URL", "http://127.0.0.1:33320"))
    page.get_by_role("button", name="Sign in", exact=True).click()
    dialog = page.get_by_role("dialog", name="Live workspace")
    dialog.get_by_label("Email").fill("owner-a@example.invalid")
    dialog.get_by_label("Password").fill("Synthetic test password 123")
    dialog.get_by_role("button", name="Sign in").click()
    expect(page.get_by_text("LIVE WORKSPACE", exact=True)).to_be_visible()
    page.get_by_role("button", name="Open navigation").click()
    page.get_by_role("dialog", name="Navigation").get_by_role("button", name="Business", exact=True).click()
    page.get_by_role("button", name="Leads", exact=True).click()
    name = "Automation locality " + datetime.now(timezone.utc).isoformat()
    page.locator("#leadForm input[name=name]").fill(name)
    page.locator("#leadForm input[name=requirement]").fill("Review a synthetic itinerary")
    page.get_by_role("button", name="Add lead").click()
    expect(page.get_by_text(name, exact=True)).to_be_visible()
    page.get_by_role("button", name="Follow-ups", exact=True).click()
    page.get_by_label("Lead", exact=True).select_option(label=name)
    page.get_by_label("Task title", exact=True).fill(name)
    due = (datetime.now(timezone.utc) + timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M")
    page.get_by_label("Scheduled time (UTC)").fill(due)
    page.get_by_role("button", name="Submit for owner approval").click()
    card = page.get_by_role("article", name=name, exact=True)
    expect(card.get_by_text("Awaiting approval")).to_be_visible()
    card.get_by_role("button", name="Approve exact task").click()
    expect(card.get_by_text("Scheduled", exact=True)).to_be_visible()
    page.get_by_role("button", name="Emergency pause").click()
    expect(page.get_by_text("Automation paused", exact=True)).to_be_visible()
    page.get_by_role("button", name="Resume automation").click()
    expect(page.get_by_text("Assisted Mode", exact=True)).to_be_visible()
    card.get_by_role("button", name="Cancel scheduled task").click()
    expect(card.get_by_text("Cancelled", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    browser.close()
    print("PASS: mobile proposal, owner approval, emergency pause, resume, cancellation")
