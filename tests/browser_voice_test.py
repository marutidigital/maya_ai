"""Run against the local UI with synthetic route responses and Chromium fake media input."""
import base64
import io
import os
import struct
import wave
from playwright.sync_api import expect, sync_playwright

BASE_URL = os.environ.get("BASE_URL", "http://localhost:3000")
WORKSPACE = {"id": "00000000-0000-4000-8000-000000000001", "name": "Synthetic workspace",
             "assistant_name": "MAYA", "timezone": "UTC", "industry": "general",
             "modules": ["voice", "web_search", "inbox", "customer_voice", "email"]}
# Valid two-second audio makes it possible to check browser playback state and interruption.
sample = io.BytesIO()
with wave.open(sample, "wb") as sound:
    sound.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
    sound.writeframes(struct.pack("<" + "h" * 16000, *([8000] * 20 + [-8000] * 20) * 400))

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"), args=[
        "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        "--no-sandbox"])
    context = browser.new_context(viewport={"width": 390, "height": 844},
                                  permissions=["microphone"], service_workers="block")
    page = context.new_page()
    page.set_default_timeout(7000)
    errors = []
    requests = []
    pending_search = []
    role = "owner"
    page.on("pageerror", lambda error: errors.append(str(error)))

    def api(route):
        payload = route.request.post_data_json
        action = payload["action"]
        requests.append(action)
        if action == "login":
            route.fulfill(json={"access_token": "synthetic-token"})
        elif action == "logout":
            route.fulfill(json={"ok": True})
        elif action == "workspaces":
            if route.request.headers.get("authorization"):
                route.fulfill(json=[{"role": role, "workspaces": WORKSPACE}])
            else:
                route.fulfill(status=401, json={"error": "Sign in required"})
        else:
            assert route.request.headers["authorization"] == "Bearer synthetic-token"
            assert payload["workspace_id"] == WORKSPACE["id"]
            if action == "snapshot":
                result = {"workspace": WORKSPACE, "role": role,
                          "connections": {"search": role == "owner", "transcription": True, "voice": True, "openai": True,
                                          "gmailAvailable": role == "owner",
                                          "gmailAccount": "synthetic@example.invalid" if role == "owner" else None}}
                if role == "owner":
                    result.update(leads=[], messages=[], tasks=[])
                route.fulfill(json=result)
            elif action == "web_search":
                assert payload["question"] == "Find public information"
                pending_search.append(route)
            elif action == "transcribe":
                assert base64.b64decode(payload["audio"])[:4] == bytes.fromhex("1a45dfa3")
                assert payload["audio_type"].startswith("audio/webm")
                route.fulfill(json={"transcript": "What are your hours?"})
            elif action == "assistant":
                assert payload["question"] == "What are your hours?"
                route.fulfill(json={"answer": "Synthetic spoken answer."})
            elif action == "speak":
                assert payload["text"] == "Synthetic spoken answer."
                route.fulfill(content_type="audio/wav", body=sample.getvalue())
            elif action == "gmail_list":
                route.fulfill(json={"messages": [{"id": "m1", "subject": "Test itinerary", "from": "sender@example.invalid"}]})
            elif action == "gmail_read":
                assert payload["id"] == "m1"
                route.fulfill(json={"id": "m1", "subject": "Test itinerary", "from": "sender@example.invalid",
                                    "date": "Saturday", "text": "An itinerary to review.",
                                    "confirmation": "synthetic-proof", "account": "synthetic@example.invalid"})
            elif action == "gmail_trash":
                assert payload["id"] == "m1" and payload["confirmation"] == "synthetic-proof"
                route.fulfill(json={"ok": True})
            else:
                raise AssertionError(action)

    page.route("**/api/jarvis", api)
    page.goto(BASE_URL)

    def sign_in():
        page.get_by_role("button", name="Sign in", exact=True).click()
        dialog = page.get_by_role("dialog", name="Live workspace")
        dialog.get_by_label("Email").fill("synthetic@example.invalid")
        dialog.get_by_label("Password").fill("synthetic-password")
        dialog.get_by_role("button", name="Sign in").click()

    sign_in()
    expect(page.get_by_text("Connected", exact=True)).to_be_visible()
    page.get_by_role("button", name="MAYA", exact=True).click()
    orb = page.locator(".orb-stage")
    footer = page.get_by_role("navigation", name="Mobile navigation")
    expect(orb).to_have_attribute("data-state", "idle")
    assert orb.locator(".orb-image").evaluate(
        "(image) => getComputedStyle(image).animationPlayState.startsWith('paused')")
    page.get_by_role("button", name="Search the public web").click()
    page.get_by_role("textbox", name="Ask MAYA").fill("Find public information")
    page.get_by_role("button", name="Send", exact=True).click()
    expect(orb).to_have_attribute("data-state", "executing")
    expect(footer).to_have_attribute("data-voice", "executing")
    assert orb.locator(".orb-image").evaluate(
        "(image) => getComputedStyle(image).animationPlayState.startsWith('running')")
    assert footer.locator(".nav-waves").evaluate(
        "(waves) => getComputedStyle(waves, '::before').animationName === 'footer-wave'")
    page.emulate_media(reduced_motion="reduce")
    assert orb.locator(".orb-image").evaluate("(image) => getComputedStyle(image).animationName === 'none'")
    assert footer.locator(".nav-waves").evaluate(
        "(waves) => getComputedStyle(waves, '::before').animationName === 'none'")
    page.emulate_media(reduced_motion="no-preference")
    text = "Synthetic public result."
    pending_search.pop().fulfill(json={"answer": text, "citations": [
        {"end": len(text), "url": "https://example.com/source", "title": "Synthetic source"},
        {"end": len(text), "url": "javascript:alert(1)", "title": "Unsafe citation"}
    ]})
    expect(page.get_by_role("link", name="Source: Synthetic source")).to_have_attribute("href", "https://example.com/source")
    expect(orb).to_have_attribute("data-state", "completed")
    expect(footer).to_have_attribute("data-voice", "completed")
    expect(orb).to_have_attribute("data-state", "idle")
    expect(page.get_by_role("link", name="Source: Unsafe citation")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="Profile", exact=True).click()
    page.get_by_role("button", name="Search Gmail", exact=True).click()
    page.get_by_role("button", name="Read Test itinerary").click()
    expect(page.get_by_text("An itinerary to review.")).to_be_visible()
    page.get_by_role("button", name="Move to Trash", exact=True).click()
    assert "gmail_trash" not in requests
    page.get_by_role("button", name="Confirm move to Trash", exact=True).click()
    expect(page.get_by_text("Message moved to Gmail Trash.")).to_be_visible()
    assert requests.count("gmail_trash") == 1
    page.get_by_role("button", name="Sign out", exact=True).click()

    role = "customer"
    sign_in()
    expect(page.get_by_text("Customer assistant", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Inbox", exact=True)).to_have_count(0)
    expect(page.get_by_role("button", name="Search the public web")).to_have_count(0)
    expect(page.get_by_text("Synthetic public result.")).to_have_count(0)
    page.get_by_role("button", name="Start microphone").click()
    expect(page.locator("#voiceStatus")).to_have_text("Listening")
    expect(footer).to_have_attribute("data-voice", "listening")
    # Let Chromium emit a real sample before completing the clip.
    page.wait_for_timeout(450)
    page.get_by_role("button", name="Finish recording").click()
    expect(page.locator("#chatLog .me")).to_contain_text("What are your hours?")
    expect(page.locator("#chatLog .bubble:not(.me)").last).to_contain_text("Synthetic spoken answer.")
    expect(page.locator("#voiceStatus")).to_have_text("Speaking")
    expect(orb).to_have_attribute("data-state", "speaking")
    expect(footer).to_have_attribute("data-voice", "speaking")
    page.wait_for_function("""() => ['.assistant-scene', '.bottom-nav'].every(selector =>
        Number(document.querySelector(selector).style.getPropertyValue('--voice-level')) > 0.05)""")
    page.get_by_role("button", name="Stop audio").click()
    expect(page.locator("#voiceStatus")).to_have_text("Ready")
    expect(orb).to_have_attribute("data-state", "idle")
    expect(footer).to_have_attribute("data-voice", "idle")
    page.get_by_role("button", name="Listen to answer").click()
    expect(page.locator("#voiceStatus")).to_have_text("Speaking")
    assert requests.count("speak") == 1
    assert requests[-3:] == ["transcribe", "assistant", "speak"]
    assert not errors, errors
    browser.close()
    print("PASS: orb and footer activity, reduced motion, cited search, Gmail confirmation, and voice playback")
