"""Check n8n dashboard navigation at a phone viewport with synthetic API replies."""
import os
from playwright.sync_api import expect, sync_playwright

workspace = {"id": "00000000-0000-4000-8000-000000000001", "name": "Workflow Test",
             "timezone": "UTC", "modules": ["workflow_data"]}
base_url = os.environ.get("BASE_URL", "http://127.0.0.1:33320")

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 390, "height": 844}, service_workers="block")
    requests = []

    def api(route):
        body = route.request.post_data_json
        action = body["action"]
        if action == "workspaces" and not route.request.headers.get("authorization"):
            return route.fulfill(status=401, json={"error": "Sign in required"})
        if action == "login":
            return route.fulfill(json={"access_token": "test-workflow-owner"})
        if action == "workspaces":
            return route.fulfill(json=[{"workspaces": workspace, "role": "owner"}])
        if action == "snapshot":
            return route.fulfill(json={"workspace": workspace, "role": "owner", "leads": [], "messages": [],
                                       "tasks": [], "connections": {"workflowData": True}})
        if action == "workflow_dashboard":
            assert body["workspace_id"] == workspace["id"]
            requests.append((body["section"], body["page"]))
            if body["section"] == "overview":
                return route.fulfill(json={"rows": [{"total_leads": "127", "hot_leads": "7"}], "hasMore": False})
            if body["section"] == "leads":
                leads = [[{"id": "sample-one", "lead_code": "L101", "name": "Synthetic lead"}],
                         [{"id": "sample-two", "lead_code": "L102", "name": "Next lead"}]]
                return route.fulfill(json={"rows": leads[body["page"]], "hasMore": body["page"] == 0})
            if body["section"] == "ads":
                return route.fulfill(status=502, json={"error": "Workflow data is unavailable."})
        raise AssertionError(action)

    page.route("**/api/jarvis", api)
    page.goto(base_url)
    page.get_by_role("button", name="Business", exact=True).click()
    page.get_by_role("button", name="n8n Data", exact=True).click()
    expect(page.get_by_text("Sample rows using your Supabase table structure.")).to_be_visible()
    expect(page.get_by_role("term").filter(has_text="Confirmed bookings")).to_be_visible()
    sample_navigation = page.get_by_role("navigation", name="n8n data sections")
    for section, sample_value in (
        ("Leads", "L101"),
        ("Follow-ups", "Confirm travel dates"),
        ("Ads", "Meta"),
        ("Tasks", "Review the Delhi quote"),
        ("Chat activity", "assistant"),
    ):
        sample_navigation.get_by_role("button", name=section, exact=True).click()
        expect(page.get_by_role("table", name=section, exact=True).get_by_text(sample_value, exact=True)).to_be_visible()
    assert requests == []

    page.get_by_role("button", name="Sign in", exact=True).click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_label("Email").fill("workflow@example.invalid")
    dialog.get_by_label("Password").fill("synthetic-workflow-password")
    dialog.get_by_role("button", name="Sign in", exact=True).click()
    expect(page.get_by_text("Connected", exact=True)).to_be_visible()
    page.get_by_role("button", name="Business", exact=True).click()
    page.get_by_role("button", name="n8n Data", exact=True).click()
    expect(page.get_by_text("Read-only data from Supabase.")).to_be_visible()
    expect(page.get_by_text("127", exact=True)).to_be_visible()
    navigation = page.get_by_role("navigation", name="n8n data sections")
    navigation.get_by_role("button", name="Leads", exact=True).click()
    expect(page.get_by_text("Synthetic lead", exact=True)).to_be_visible()
    page.get_by_role("button", name="Next", exact=True).click()
    expect(page.get_by_text("Next lead", exact=True)).to_be_visible()
    page.get_by_role("button", name="Refresh data", exact=True).click()
    expect(page.get_by_text("Next lead", exact=True)).to_be_visible()
    navigation.get_by_role("button", name="Ads", exact=True).click()
    expect(page.get_by_role("alert")).to_have_text("Workflow data is unavailable.")
    assert requests == [("overview", 0), ("leads", 0), ("leads", 1), ("leads", 1), ("ads", 0)]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    browser.close()
    print("PASS: six sample data sections, signed-in KPIs, lead pages, refresh and provider error on mobile")
