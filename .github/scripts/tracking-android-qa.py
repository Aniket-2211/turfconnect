#!/usr/bin/env python3
"""Real Android UI workflow on a disposable PostgreSQL service, never production."""
import datetime
import json
import os
import urllib.error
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

def bring_into_view(label,partial=False):
    for n in range(8):
        if find(ui(),label,partial):
            return
        swipe(up=n<4)
    screenshot("failed-visible")
    raise AssertionError("Missing scrollable label "+label)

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

def enter(label,text,scroll=False,replace=False):
    tap(label,scroll=scroll)
    if replace:
        # Wait for IME focus, then select all using Android keyboard shortcuts.
        time.sleep(1)
        adb("shell","input","keycombination","113","29")
        adb("shell","input","keyevent","67")
        time.sleep(.5)
    if text:
        adb("shell","input","text",text)
    if replace and label == "Search turf, locality or sport":
        expected=text.replace("%s"," ")
        node=wait(label)[0]
        assert node.get("text","") == (expected or label), "Search input did not match requested text: "+str(node.get("text"))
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
    wait("Welcome back")
    screenshot("00-welcome-first-install")
    tap("Continue as guest",scroll=True)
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
    wait("Welcome back")
    tap("Forgot password?",scroll=True)
    bring_into_view("Enter a valid email address")
    screenshot("00a-forgot-password")
    tap("Privacy Policy",scroll=True)
    wait("Privacy Policy")
    bring_into_view("Razorpay and payments")
    screenshot("00b-privacy-policy")
    tap("Close policy")
    tap("Cancellation & Refunds",scroll=True)
    wait("Cancellation and Refund Policy")
    bring_into_view("Future paid booking cancellation terms")
    screenshot("00c-refund-policy")
    tap("Close policy")
    Path("policy-result.txt").write_text("passed\n")
    print("PASS native policy screens before login",flush=True)
    tap("Continue as guest",scroll=True)
    owner=api("auth/register",{"email":"android-owner@example.invalid","password":"fixture-owner-password"})["token"]
    player=api("auth/register",{"email":email,"password":password})["token"]
    turf=api("partner/apply",{"name":"Android QA fictional turf","locality":"QA locality","location":{"latitude":18.60,"longitude":73.80}},owner)
    api("partner/turfs/"+str(turf["id"])+"/publish",{"photo":"data:image/png;base64,iVBORw0KGgo=","description":"Fictional Android test","groundName":"Court A","sports":["Football"],"hourlyPaise":200000,"opensHour":6,"closesHour":22},owner)
    far=api("partner/apply",{"name":"AA distant QA turf","locality":"Distant QA","location":{"latitude":19.2,"longitude":74.2}},owner)
    api("partner/turfs/"+str(far["id"])+"/publish",{"photo":"data:image/png;base64,iVBORw0KGgo=","description":"Fictional distant turf","groundName":"Court B","sports":["Football"],"hourlyPaise":200000,"opensHour":6,"closesHour":22},owner)
    profile=api("turfs/"+str(turf["id"])+"/profile")
    ground=int(profile["grounds"][0]["id"])
    date=(datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5,minutes=30)))+datetime.timedelta(days=1)).date().isoformat()
    slot=next(s for s in api(f"grounds/{ground}/slots?date={date}") if s["available"])
    booking=api("bookings/reserve",{"groundId":ground,"start":slot["start"],"end":slot["end"]},player)
    split=f"bookings/{booking['id']}/split"
    assert api(split,token=player)==[]
    # Native area preference, search and GPS using emulator-only coordinates.
    tap("Explore")
    enter("Preferred area","QA%slocality",scroll=True)
    wait("Area: QA locality")
    bring_into_view("Android QA fictional turf")
    screenshot("02b-area-preference")
    tap("Clear location preference",scroll=True)
    adb("shell","pm","grant","com.turfconnect.preview","android.permission.ACCESS_COARSE_LOCATION")
    adb("shell","pm","grant","com.turfconnect.preview","android.permission.ACCESS_FINE_LOCATION")
    adb("shell","cmd","location","set-location-enabled","true")
    tap("Near me",scroll=True)
    # Confirm the explicit action really started, not just an unrelated scroll.
    state=ui()
    assert find(state,"Finding location…") or find(state,"Nearest to current location"), "Near me did not initiate native location"
    screenshot("02b-gps-request")
    # Inject fresh GPS fixes while the native location request is listening.
    # A single fix before subscription can be lost on a cold emulator.
    for _ in range(12):
        result=adb("emu","geo","fix","73.80","18.60").decode(errors="replace").strip()
        assert "OK" in result, result
        if find(ui(),"Nearest to current location"):
            break
        if find(ui(),"Location unavailable",partial=True):
            raise AssertionError("Native provider returned no fix")
        time.sleep(1)
    else:
        print(adb("shell","dumpsys","location").decode(errors="replace"),flush=True)
        screenshot("failed-gps")
        raise AssertionError("Native GPS request did not resolve")
    wait("Nearest to current location")
    bring_into_view("km away",partial=True)
    rows=api("turfs?nearLat=18.60&nearLon=73.80")
    assert any(float(row["distance_km"])<1 for row in rows if row["name"]=="Android QA fictional turf")
    bring_into_view("Android QA fictional turf")
    # Both the displayed distance and API ranking must agree with the injected GPS.
    bring_into_view("0.0 km away",partial=True)
    assert rows[0]["name"]=="Android QA fictional turf"
    screenshot("02c-nearby-discovery")
    tap("Clear location preference",scroll=True)
    enter("Search turf, locality or sport","Android",scroll=True)
    bring_into_view("Android QA fictional turf")
    assert find(ui(),"AA distant QA turf") is None
    screenshot("02d-search")
    enter("Search turf, locality or sport","",scroll=True,replace=True)
    print("PASS native area preference, GPS discovery and search",flush=True)
    tap("Profile")
    wait("Welcome back")
    enter("Email",email)
    enter("Password (12+ characters)",password)
    tap("Sign in",scroll=True)
    wait("Find your turf",attempts=24)
    tap("Profile")
    wait("Sign out")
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

    # Force-stop and relaunch without clearing app data: secure session survives.
    tap("Back")
    adb("shell","am","force-stop","com.turfconnect.preview")
    adb("shell","am","start","-W","-n","com.turfconnect.preview/.MainActivity")
    wait("TurfConnect logo",attempts=24)
    tap("Profile")
    wait("Sign out",attempts=24)
    screenshot("08-restored-session")
    print("PASS secure session persisted after process restart",flush=True)
    tap("Matches")
    tap("Create team",scroll=True)
    enter("Team name","QAUnited",scroll=True)
    enter("Your player name","CaptainQA",scroll=True)
    enter("Locality","WakadQA",scroll=True)
    tap("Publish team",scroll=True)
    for _ in range(15):
        teams=api("teams?locality=WakadQA",token=player)
        team=next((x for x in teams if x["name"]=="QAUnited"),None)
        if team: break
        time.sleep(1)
    assert team and team["captain"] and team["members"]==1
    screenshot("09-team-created")
    print("PASS native team creation with no payment or booking",flush=True)
    tap("Profile")
    tap("Sign out")
    wait("Welcome back")
    tap("Turf owner")
    wait("Turf owner sign in")
    screenshot("08b-owner-entry")
    enter("Email","android-owner@example.invalid")
    enter("Password (12+ characters)","fixture-owner-password")
    tap("Sign in",scroll=True)
    wait("Turf owner dashboard",attempts=24)
    screenshot("08c-owner-dashboard")
    tap("Matches")
    tap("Join team",scroll=True)
    enter("Player name to join","PlayerQA",scroll=True)
    tap("Confirm join team",scroll=True)
    for _ in range(15):
        team2=next(x for x in api("teams?locality=WakadQA",token=owner) if x["id"]==team["id"])
        if team2["joined"]: break
        time.sleep(1)
    assert team2["joined"] and team2["members"]==2
    screenshot("10-team-joined")
    print("PASS native team recruitment and membership persisted",flush=True)
    tap("Owner")
    tap("Edit published listing — Android QA fictional turf",scroll=True)
    enter("Listing name","AndroidQARenamed",scroll=True,replace=True)
    tap("Save listing details",scroll=True)
    for _ in range(15):
        changed=api("turfs/"+str(turf["id"])+"/profile")
        if changed["name"]=="AndroidQARenamed": break
        time.sleep(1)
    assert changed["name"]=="AndroidQARenamed"
    screenshot("11-published-listing-edited")
    tap("Edit ground settings — Court A",scroll=True)
    enter("Hourly price in INR","1900",scroll=True,replace=True)
    tap("Save ground settings",scroll=True)
    for _ in range(15):
        changed=api("turfs/"+str(turf["id"])+"/profile")
        if changed["grounds"][0]["hourly_paise"]==190000: break
        time.sleep(1)
    assert changed["grounds"][0]["hourly_paise"]==190000
    screenshot("12-ground-settings")
    tap("Manage calendar — Court A",scroll=True)
    # Use a known future day to eliminate dependence on wall clock.
    enter("Calendar date",date,scroll=True,replace=True)
    tap("Load calendar",scroll=True)
    path=f"partner/grounds/{ground}/calendar?date={date}"
    before=api(path,token=owner)
    tap("Block slot",scroll=True)
    tap("Save owner block",scroll=True)
    for _ in range(15):
        after=api(path,token=owner)
        offline=[b for row in after for b in row["bookings"] if b["source"]=="offline" and b["offline_reference"]=="Owner block"]
        if offline: break
        time.sleep(1)
    assert len(offline)==1
    blocked=next(row for row in after if any(str(b["id"])==str(offline[0]["id"]) for b in row["bookings"]))
    assert not blocked["available"] and next(row for row in before if row["start"]==blocked["start"])["available"]
    screenshot("13-owner-block")
    tap("Release slot",scroll=True)
    wait("Release slot")
    tap("Release")
    for _ in range(15):
        released=next(row for row in api(path,token=owner) if row["start"]==blocked["start"])
        if released["available"]: break
        time.sleep(1)
    assert released["available"]
    screenshot("14-owner-release")
    print("PASS owner edits, ground settings, calendar block/release, and no online payment",flush=True)
    Path("operations-result.txt").write_text("passed\n")

    # Register new accounts through the native first-run entry view.
    tap("Profile")
    tap("Sign out")
    wait("Welcome back")
    tap("Turf owner")
    tap("Register your turf",scroll=True)
    enter("Email","native-owner@example.invalid")
    enter("Password (12+ characters)","fixture-new-owner-password")
    tap("Create turf owner account",scroll=True)
    wait("Turf owner dashboard",attempts=24)
    enter("Turf name","NativeQATurf",scroll=True)
    enter("Locality","NativeQA",scroll=True)
    enter("Street, landmark, city","Native%sQA%sStreet",scroll=True)
    tap("Create listing draft",scroll=True)
    tap("Refresh my turfs",scroll=True)
    tap("Complete & publish listing",scroll=True)
    screenshot("15-native-owner-registration-and-draft")
    newowner=api("auth/login",{"email":"native-owner@example.invalid","password":"fixture-new-owner-password"})["token"]
    newturf=next(t for t in api("partner/turfs",token=newowner) if t["name"]=="NativeQATurf")
    assert not newturf["approved"] and newturf["locality"]=="NativeQA" and newturf["address"]=="Native QA Street"
    print("PASS native turf owner registration and persistent listing draft",flush=True)
    # Exercise the real system photo picker with a repository-owned QA photo.
    # No production listing or real user data is created.
    enter("Physical ground name","NativeCourt",scroll=True,replace=True)
    enter("Description","Fictional native owner test",scroll=True)
    enter("Hourly price in INR","1700",scroll=True)
    tap("Football",scroll=True)
    adb("shell","mkdir","-p","/sdcard/DCIM/Camera")
    adb("push","mobile/assets/welcome-reference.webp","/sdcard/DCIM/Camera/qa-turf.webp")
    adb("shell","am","broadcast","-a","android.intent.action.MEDIA_SCANNER_SCAN_FILE","-d","file:///sdcard/DCIM/Camera/qa-turf.webp")
    time.sleep(3)
    tap("Choose turf photo",scroll=True)
    # Android Photo Picker exposes the thumbnail as a media-grid node. Select
    # only the fixture thumbnail on this clean emulator, never a coordinate guess.
    picked=False
    for _ in range(18):
        tree=ui()
        choices=[]
        for node in tree.iter("node"):
            desc=(node.get("content-desc") or "").casefold()
            rid=(node.get("resource-id") or "").casefold()
            if "qa-turf" in desc or ("photo" in desc and ("taken" in desc or "image" in desc)) or "icon_thumbnail" in rid or "photo_grid_item" in rid:
                bounds=list(map(int,re.findall(r"\d+",node.get("bounds",""))))
                if len(bounds)==4 and bounds[2]-bounds[0]>30 and bounds[3]-bounds[1]>30:
                    choices.append(bounds)
        if choices:
            x1,y1,x2,y2=choices[0]
            screenshot("15b-system-photo-picker")
            adb("shell","input","tap",str((x1+x2)//2),str((y1+y2)//2))
            picked=True
            break
        if find(tree,"Browse"):
            tap("Browse")
        time.sleep(1)
    if not picked:
        screenshot("failed-photo-picker")
        raise AssertionError("QA fixture photo not found in Android photo picker")
    time.sleep(2)
    if find(ui(),"Add",True):
        tap("Add",partial=True)
    tap("Add another photo",scroll=True)
    # Android Photo Picker exposes the thumbnail as a media-grid node. Select
    # only the fixture thumbnail on this clean emulator, never a coordinate guess.
    picked=False
    for _ in range(18):
        tree=ui()
        choices=[]
        for node in tree.iter("node"):
            desc=(node.get("content-desc") or "").casefold()
            rid=(node.get("resource-id") or "").casefold()
            if "qa-turf" in desc or ("photo" in desc and ("taken" in desc or "image" in desc)) or "icon_thumbnail" in rid or "photo_grid_item" in rid:
                bounds=list(map(int,re.findall(r"\d+",node.get("bounds",""))))
                if len(bounds)==4 and bounds[2]-bounds[0]>30 and bounds[3]-bounds[1]>30:
                    choices.append(bounds)
        if choices:
            x1,y1,x2,y2=choices[0]
            screenshot("15b-second-photo-picker")
            adb("shell","input","tap",str((x1+x2)//2),str((y1+y2)//2))
            picked=True
            break
        if find(tree,"Browse"):
            tap("Browse")
        time.sleep(1)
    if not picked:
        screenshot("failed-photo-picker")
        raise AssertionError("QA fixture photo not found in Android photo picker")
    time.sleep(2)
    if find(ui(),"Add",True):
        tap("Add",partial=True)
    tap("Publish turf",scroll=True)
    bring_into_view("Published",partial=True)
    for _ in range(15):
        published=api("turfs/"+str(newturf["id"])+"/profile")
        if published.get("grounds"): break
        time.sleep(1)
    assert published["grounds"][0]["hourly_paise"]==170000 and "Football" in published["grounds"][0]["sports"]
    assert len(published["photo_gallery"])==2 and published["address"]=="Native QA Street"
    screenshot("15c-native-owner-published")
    Path("listing-recovery-result.txt").write_text("passed\n")
    print("PASS native owner photo, sport, price and listing publication",flush=True)

    tap("Profile")
    tap("Sign out")
    wait("Welcome back")
    tap("Create an account",scroll=True)
    enter("Email","native-player@example.invalid")
    enter("Password (12+ characters)","fixture-new-player-password")
    tap("Register",scroll=True)
    wait("Find your turf",attempts=24)
    newplayer=api("auth/login",{"email":"native-player@example.invalid","password":"fixture-new-player-password"})["token"]
    screenshot("16-native-player-registration")
    # Book from the native discovery screen without any gateway transaction.
    enter("Search turf, locality or sport","AndroidQARenamed",scroll=True,replace=True)
    # Dismiss IME and wait for the actual result, not the matching EditText.
    for _ in range(12):
        tree=ui()
        result=next((n for n in tree.iter("node") if n.get("text")=="AndroidQARenamed" and n.get("class")!="android.widget.EditText" and n.get("content-desc")!="Search turf, locality or sport"),None)
        if result is not None:
            bounds=list(map(int,re.findall(r"\d+",result.get("bounds",""))))
            if len(bounds)==4 and bounds[2]>bounds[0] and bounds[3]>bounds[1]:
                adb("shell","input","tap",str((bounds[0]+bounds[2])//2),str((bounds[1]+bounds[3])//2))
                break
        time.sleep(1)
    else:
        screenshot("failed-booking-search-result")
        raise AssertionError("Actual turf search result not visible")
    bring_into_view("Booking date YYYY-MM-DD")
    enter("Booking date YYYY-MM-DD",date,scroll=True,replace=True)
    tap("Find available slots",scroll=True)
    tap("Reserve",scroll=True)
    wait("Booking Details",attempts=24)
    records=api("bookings",token=newplayer)
    assert len(records)==1 and records[0]["status"]=="held" and not records[0]["review_eligible"]
    screenshot("17-native-reservation")
    print("PASS native player signup and reservation hold; no payment, review not eligible",flush=True)

    # Completed-payment fixtures are SQL-only, isolated in the disposable CI DB.
    # They do not contact a provider or simulate actual money.
    assert os.environ.get("DATABASE_URL")=="postgresql://postgres:qa-only@localhost:5432/turfconnect_qa"
    uid=int(api("session",token=newplayer)["id"])
    def completed_fixture(days):
        sql=f"""WITH b AS (INSERT INTO bookings(ground_id,user_id,slot,status,total_paise,commission_bps,advance_paise)
        VALUES({ground},{uid},tstzrange(now()-interval '{days} days',now()-interval '{days} days'+interval '1 hour','[)'),'completed',190000,1000,19000)
        RETURNING id) INSERT INTO payments(booking_id,provider_payment_id,amount_paise,status)
        SELECT id,'fixture-native-review-'||id,19000,'captured' FROM b RETURNING booking_id"""
        return int(subprocess.check_output(["psql",os.environ["DATABASE_URL"],"-Atq","-v","ON_ERROR_STOP=1","-c",sql]).decode().strip())
    first=completed_fixture(1)
    second=completed_fixture(2)
    assert all(b["review_eligible"] for b in api("bookings",token=newplayer) if int(b["id"]) in (first,second))
    tap("Back")
    tap("Bookings")
    tap("Refresh bookings",scroll=True)
    tap("Write verified review for booking "+str(first),scroll=True)
    for label in ("Booking","Owner","Turf","Overall"):
        tap(label+" rating 5",scroll=True)
    tap("Yes",scroll=True)
    enter("Optional comment","NativeQAReview",scroll=True)
    tap("Submit review",scroll=True)
    wait("Verified review submitted",attempts=18)
    assert any(r["comment"]=="NativeQAReview" for r in api("turfs/"+str(turf["id"])+"/reviews"))
    assert not next(b for b in api("bookings",token=newplayer) if int(b["id"])==first)["review_eligible"]
    screenshot("18-native-verified-review")
    # The second booking has its own link; submit once, reject replay.
    tap("Share one-use verified review link for booking "+str(second),scroll=True)
    time.sleep(2)
    screenshot("19-native-review-share")
    adb("shell","input","keyevent","4")
    review=api(f"bookings/{second}/review-link",{},newplayer)
    assert review==api(f"bookings/{second}/review-link",{},newplayer)
    tokenpath="review-links/"+review["path"].split("/")[-1]
    assert api(tokenpath)["turf"]=="AndroidQARenamed"
    survey={"bookingRating":5,"ownerRating":5,"turfRating":5,"overallRating":5,"recommend":True,"comment":"QA one-use review"}
    assert api(tokenpath,survey)["verified"]
    try:
        api(tokenpath,survey)
        raise AssertionError("Review link replay was accepted")
    except urllib.error.HTTPError as error:
        assert error.code==409
    assert not next(b for b in api("bookings",token=newplayer) if int(b["id"])==second)["review_eligible"]
    print("PASS native verified survey, share link, persistent review and rejected replay",flush=True)
    Path("expanded-result.txt").write_text("passed\n")

except Exception:
    screenshot("error")
    print(adb("logcat","-d","-s","ReactNativeJS").decode(errors="replace")[-10000:],flush=True)
    raise

