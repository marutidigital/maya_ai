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
             "modules": ["voice", "web_search", "inbox", "customer_voice"]}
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
            route.fulfill(json=[{"role": role, "workspaces": WORKSPACE}])
        else:
            assert route.request.headers["authorization"] == "Bearer synthetic-token"
            assert payload["workspace_id"] == WORKSPACE["id"]
            if action == "snapshot":
                result = {"workspace": WORKSPACE, "role": role,
                          "connections": {"search": role == "owner", "transcription": True, "voice": True, "openai": True}}
                if role == "owner":
                    result.update(leads=[], messages=[], tasks=[])
                route.fulfill(json=result)
            elif action == "web_search":
                assert payload["question"] == "Find public information"
                text = "Synthetic public result."
                route.fulfill(json={"answer": text, "citations": [
                    {"end": len(text), "url": "https://example.com/source", "title": "Synthetic source"},
                    {"end": len(text), "url": "javascript:alert(1)", "title": "Unsafe citation"}
                ]})
            elif action == "transcribe":
                assert base64.b64decode(payload["audio"])[:4] == bytes.fromhex("1a45dfa3")
                assert payload["audio_type"].startswith("audio/webm")
                route.fulfill(json={"transcript": "What are your hours?"})
            elif action == "assistant":
                if payload["question"] == "Add a meeting tomorrow at 5 pm":
                    route.fulfill(json={"answer": "Review the meeting details.", "calendarProposal": {
                        "requestId": "00000000-0000-4000-8000-000000000002", "title": "Meeting",
                        "date": "2030-12-16", "time": "17:00", "duration": 30, "timeZone": "UTC", "guestEmail": ""
                    }})
                elif payload["question"] == "Call Test Guest 4165550101 and ask for a meeting tomorrow 5:00 PM":
                    route.fulfill(json={"answer": "Add the country code to the phone number.",
                                        "callProposal": {"to": "4165550101", "purpose": "Would you be available for a meeting tomorrow 5:00 PM?"}})
                elif payload["question"] == "Call Their number is +14165550101":
                    route.fulfill(json={"answer": "Review the call details.",
                                        "callProposal": {"to": "+14165550101", "purpose": ""}})
                else:
                    assert payload["question"] == "What are your hours?"
                    route.fulfill(json={"answer": "Synthetic spoken answer."})
            elif action == "plivo_call":
                assert payload["consent"] is True and payload["to"] == "+14165550101"
                assert payload["purpose"] == "Would you be available for a meeting tomorrow 5:00 PM?"
                route.fulfill(json={"ok": True, "to": payload["to"], "purpose": payload["purpose"],
                                    "requestId": "00000000-0000-4000-8000-000000000003"})
            elif action == "calendar_create":
                assert payload["approved"] is True and payload["guestEmail"] == "guest@example.invalid"
                assert payload["requestId"] == "00000000-0000-4000-8000-000000000002"
                assert payload["time"] == "17:00"
                route.fulfill(json={"title": payload["title"], "date": payload["date"], "time": payload["time"],
                                    "timeZone": "UTC", "guestInvited": True})
            elif action == "speak":
                assert payload["text"] == "Synthetic spoken answer."
                route.fulfill(content_type="audio/wav", body=sample.getvalue())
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
    expect(page.get_by_text("LIVE WORKSPACE", exact=True)).to_be_visible()
    page.get_by_role("button", name="Talk to MAYA", exact=True).click()
    page.get_by_role("button", name="Search the public web").click()
    page.get_by_role("textbox", name="Ask MAYA").fill("Find public information")
    page.get_by_role("button", name="Send", exact=True).click()
    expect(page.get_by_role("link", name="Source: Synthetic source")).to_have_attribute("href", "https://example.com/source")
    expect(page.get_by_role("link", name="Source: Unsafe citation")).to_have_count(0)
    page.get_by_role("textbox", name="Ask MAYA").fill("Add a meeting tomorrow at 5 pm")
    page.get_by_role("button", name="Send", exact=True).click()
    review = page.get_by_role("form", name="Review calendar meeting")
    expect(review.get_by_label("Time", exact=True)).to_have_value("17:00")
    assert requests[-1] == "assistant" and "calendar_create" not in requests
    review.get_by_label("Guest email (optional)").fill("guest@example.invalid")
    review.get_by_role("button", name="Create event and send invitation").click()
    expect(page.locator("#chatLog")).to_contain_text("Google Calendar accepted the invitation request.")

    def send(question):
        page.get_by_role("textbox", name="Ask MAYA").fill(question)
        page.get_by_role("button", name="Send", exact=True).click()

    send("Call Test Guest 4165550101 and ask for a meeting tomorrow 5:00 PM")
    expect(page.get_by_label("Phone number", exact=True)).to_have_value("4165550101")
    send("Their number is +14165550101")
    expect(page.get_by_label("Phone number", exact=True)).to_have_value("+14165550101")
    expect(page.get_by_label("Call message")).to_have_value("Would you be available for a meeting tomorrow 5:00 PM?")
    send("call status")
    latest_reply = page.locator("#chatLog .bubble:not(.me)").last
    expect(latest_reply).to_contain_text("still waiting for your confirmation")
    page.get_by_label("Recipient consented to receive this call").check()
    page.get_by_role("button", name="Confirm & Place Call").click()
    expect(latest_reply).to_contain_text("Plivo accepted the call to the number ending in 0101.")
    request_count = len(requests)
    send("what happended")
    expect(latest_reply).to_contain_text("Your approved message was")
    expect(latest_reply).to_contain_text("I don’t have confirmation that anyone answered.")
    assert len(requests) == request_count
    send("Find public information")
    expect(latest_reply).to_contain_text("Synthetic public result.")
    request_count = len(requests)
    send("im taking about the call")
    expect(latest_reply).to_contain_text("Plivo request ID: 00000000-0000-4000-8000-000000000003")
    assert len(requests) == request_count
    assert requests.count("plivo_call") == 1
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.set_viewport_size({"width": 320, "height": 667})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="Sign out", exact=True).click()

    role = "customer"
    sign_in()
    expect(page.get_by_text("CUSTOMER ASSISTANT", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.set_viewport_size({"width": 390, "height": 844})
    page.get_by_role("button", name="Open navigation").click()
    drawer = page.get_by_role("dialog", name="Navigation")
    expect(drawer.get_by_role("navigation").get_by_role("button")).to_have_count(2)
    expect(drawer.get_by_role("button", name="Inbox", exact=True)).to_have_count(0)
    drawer.get_by_role("button", name="Close navigation").click()
    expect(page.get_by_role("button", name="Search the public web")).to_have_count(0)
    expect(page.get_by_text("Synthetic public result.")).to_have_count(0)
    expect(page.get_by_text("Plivo accepted the call", exact=False)).to_have_count(0)
    page.get_by_role("button", name="Start microphone").click()
    expect(page.locator("#voiceStatus")).to_have_text("Listening")
    # Let Chromium emit a real sample before completing the clip.
    page.wait_for_timeout(450)
    page.get_by_role("button", name="Finish recording").click()
    expect(page.locator("#chatLog .me")).to_contain_text("What are your hours?")
    expect(page.locator("#chatLog .bubble:not(.me)").last).to_contain_text("Synthetic spoken answer.")
    expect(page.locator("#voiceStatus")).to_have_text("Speaking")
    page.wait_for_function("() => Number(document.querySelector('.assistant-scene').style.getPropertyValue('--voice-level')) > 0.05")
    page.get_by_role("button", name="Stop audio").click()
    expect(page.locator("#voiceStatus")).to_have_text("Ready")
    page.get_by_role("button", name="Listen to answer").click()
    expect(page.locator("#voiceStatus")).to_have_text("Speaking")
    assert requests.count("speak") == 1
    assert requests[-3:] == ["transcribe", "assistant", "speak"]
    assert not errors, errors
    browser.close()
    print("PASS: mobile sign-in, cited search, customer isolation, microphone, speech playback and stop")
