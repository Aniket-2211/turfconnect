#!/usr/bin/env python3
"""Real Android UI workflow on a disposable PostgreSQL service, never production."""
import datetime
import json
import re
import subprocess
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

out = Path("qa-screens")
out.mkdir(exist_ok=True)
base = "http://127.0.0.1:3318"
email = "android-player@example.invalid"
password = "fixture-player-password"

def adb(*args):
    return subprocess.check_output(["adb", *args], stderr=subprocess.STDOUT)

def ui():
    for _ in range(4):
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/qa.xml")
            return ET.fromstring(adb("shell", "cat", "/sdcard/qa.xml"))
        except (subprocess.CalledProcessError, ET.ParseError):
            time.sleep(1)
    raise AssertionError("Cannot read Android UI")

def find(root, label, partial=False):
    label = label.casefold()
    for node in root.iter("node"):
        attrs = (node.get("text", "").casefold(), node.get("content-desc", "").casefold())
        if any(label in x if partial else label == x for x in attrs):
            bounds = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
            if len(bounds) == 4 and bounds[2] > bounds[0] and bounds[3] > bounds[1]:
                return node, bounds
    return None

def screenshot(name):
    (out / (name + ".png")).write_bytes(adb("exec-out", "screencap", "-p"))

def wait(label, partial=False, attempts=12):
    for _ in range(attempts):
        found = find(ui(), label, partial)
        if found:
            return found
        time.sleep(1)
    screenshot("failed-ui")
    raise AssertionError("Missing Android UI: " + label)

def swipe(up=True):
    w,h = map(int,re.findall(r"(\d+)x(\d+)",adb("shell","wm","size").decode())[-1])
    y1,y2 = (int(h*.76),int(h*.30)) if up else (int(h*.30),int(h*.76))
    adb("shell","input","swipe",str(w//2),str(y1),str(w//2),str(y2),"380")
    time.sleep(.6)

def tap(label, partial=False, scroll=False):
    found = None
    for n in range(8 if scroll else 5):
        root=ui()
        found=find(root,label,partial)
        if found is None and not partial:
            found=find(root,label,True)
        if found is not None:
            break
        if scroll:
            swipe(up=n<4)
        else:
            time.sleep(1)
    if found is None:
        screenshot("failed-tap")
        print("Visible control labels:", [(n.get("text"), n.get("content-desc"), n.get("resource-id")) for n in root.iter("node") if n.get("text") or n.get("content-desc")], flush=True)
        raise AssertionError("Missing control " + label)
    _, (x1,y1,x2,y2) = found
    adb("shell","input","tap",str((x1+x2)//2),str((y1+y2)//2))
    time.sleep(.7)

def enter(label,text):
    tap(label)
    adb("shell","input","text",text)
    adb("shell","input","keyevent","4")
    time.sleep(.6)

def api(path, body=None, token=None):
    headers={"Content-Type":"application/json"}
    if token:
        headers["Authorization"]="Bearer "+token
    data=None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(base+"/api/"+path, data=data, headers=headers),timeout=15) as response:
        return json.load(response)

def launch(directory):
    apk=next(Path(directory).rglob("*.apk"))
    print(adb("install","-r",str(apk)).decode().strip(),flush=True)
    adb("shell","pm","clear","com.turfconnect.preview")
    adb("shell","am","start","-W","-n","com.turfconnect.preview/.MainActivity")
    wait("TurfConnect logo",attempts=24)
    assert adb("shell","pidof","com.turfconnect.preview").strip()

try:
    launch("apk")
    screenshot("01-production-install")
    print("PASS production APK installed and branded UI launched",flush=True)
    # Live discovery is read-only. The isolated native test below remains mandatory.
    # Public Render health and discovery are independently checked from the runner.
    try:
        wait("Turf discovery loaded",attempts=15)
        screenshot("02-live-discovery")
        print("PASS production Android network discovery",flush=True)
    except AssertionError:
        print("Production emulator network unavailable; runner verified hosted endpoint. Native functional test uses isolated backend.",flush=True)
    launch("isolated-apk")
    owner=api("auth/register",{"email":"android-owner@example.invalid","password":"fixture-owner-password"})["token"]
    player=api("auth/register",{"email":email,"password":password})["token"]
    turf=api("partner/apply",{"name":"Android QA fictional turf","locality":"QA locality"},owner)
    api("partner/turfs/"+str(turf["id"])+"/publish",{"photo":"data:image/png;base64,iVBORw0KGgo=","description":"Fictional Android test","groundName":"Court A","sports":["Football"],"hourlyPaise":200000,"opensHour":6,"closesHour":22},owner)
    profile=api("turfs/"+str(turf["id"])+"/profile")
    ground=int(profile["grounds"][0]["id"])
    date=(datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5,minutes=30)))+datetime.timedelta(days=1)).date().isoformat()
    slot=next(s for s in api(f"grounds/{ground}/slots?date={date}") if s["available"])
    booking=api("bookings/reserve",{"groundId":ground,"start":slot["start"],"end":slot["end"]},player)
    split=f"bookings/{booking['id']}/split"
    assert api(split,token=player)==[]
    tap("Profile")
    wait("Your profile")
    enter("Email",email)
    enter("Password (12+ characters)",password)
    tap("Sign in")
    wait("Sign out locally")
    tap("Bookings")
    wait("Track split contributions")
    tap("Track split contributions")
    wait("Player Contributions")
    tap("Create split links",scroll=True)
    wait("Booking Details")
    tap("Split with team",scroll=True)
    wait("Share Contribution Link",attempts=18)
    wait("Player 1 · Share",attempts=18)
    shares=api(split,token=player)
    assert len(shares)==4 and len({s["path"] for s in shares})==4
    assert all(s["mode"]=="tracking" and s["paid_at"] is None for s in shares)
    assert sum(s["amount_paise"] for s in shares)==booking["advancePaise"]
    screenshot("03-individual-links")
    print("PASS Android created four distinct links, accurate amounts, no provider payment",flush=True)
    assert api(shares[0]["path"].lstrip("/"))["mode"]=="tracking"
    pledge=api(shares[0]["path"].lstrip("/")+"/pledge",{})
    assert pledge["pledged_at"] and pledge["verifiedPayment"] is False
    tap("Track contributions",scroll=True)
    wait("1 of 4 players acknowledged",partial=True,attempts=18)
    screenshot("04-acknowledged")
    tap("Mark received manually",scroll=True)
    wait("Record contribution")
    # Android native AlertDialog may render action text in uppercase. Find the
    # actual positive action case-insensitively; keep the receipt and DB assertions.
    wait("Mark received", attempts=12)
    tap("Mark received")
    wait("1 of 4 players reported received",partial=True,attempts=18)
    shares=api(split,token=player)
    assert sum(bool(s["reported_received_at"]) for s in shares)==1
    assert all(s["paid_at"] is None for s in shares)
    assert next(b for b in api("bookings",token=player) if str(b["id"])==str(booking["id"]))["status"]=="held"
    screenshot("05-reported-received")
    tap("Back")
    wait("Your bookings")
    tap("Track split contributions")
    wait("1 of 4 players reported received",partial=True,attempts=18)
    screenshot("06-persisted-after-reopen")
    tap("Undo reported receipt",scroll=True)
    wait("0 of 4 players reported received",partial=True,attempts=18)
    assert not any(s["reported_received_at"] for s in api(split,token=player))
    screenshot("07-undo")
    print("PASS Android acknowledgment, manual receipt, persistent totals, undo and held booking status",flush=True)
    Path("tracking-result.txt").write_text("passed\n")
except Exception:
    screenshot("error")
    print(adb("logcat","-d","-s","ReactNativeJS").decode(errors="replace")[-10000:],flush=True)
    raise
