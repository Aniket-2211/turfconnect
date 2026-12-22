#!/usr/bin/env python3
"""Read-only Android UI smoke: no login, bookings, publishing, or payments."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

out = Path("qa-screens")
out.mkdir(exist_ok=True)

def adb(*args):
    return subprocess.check_output(["adb", *args], stderr=subprocess.STDOUT)

def ui():
    for _ in range(4):
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/compact-ui.xml")
            return ET.fromstring(adb("shell", "cat", "/sdcard/compact-ui.xml"))
        except (subprocess.CalledProcessError, ET.ParseError):
            time.sleep(1)
    raise AssertionError("Could not read Android UI hierarchy")

def find(root, label, partial=False):
    for node in root.iter("node"):
        values = (node.get("text",""), node.get("content-desc",""))
        if any((label in v if partial else label == v) for v in values):
            return node
    return None

def tap(label, partial=False):
    root = ui()
    node = find(root, label, partial)
    if node is None and not partial:
        node = find(root, label, True)
    if node is None:
        raise AssertionError(f"Could not find visible control: {label}")
    coords = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
    assert len(coords) == 4 and coords[2] > coords[0] and coords[3] > coords[1], (label, coords)
    adb("shell", "input", "tap", str((coords[0]+coords[2])//2), str((coords[1]+coords[3])//2))
    time.sleep(0.7)

def assert_compact(label, max_dp=52):
    root = ui()
    node = find(root, label)
    if node is None:
        node = find(root, label, True)
    assert node is not None, label
    parents = {child: parent for parent in root.iter() for child in parent}
    while node.get("clickable") != "true" and node in parents:
        node = parents[node]
    assert node.get("clickable") == "true", f"{label}: missing tappable ancestor"
    coords = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
    assert len(coords) == 4, (label, coords)
    density = adb("shell", "wm", "density").decode()
    dpi = int(re.findall(r"\d+", density)[-1])
    height_dp = (coords[3] - coords[1]) * 160 / dpi
    assert 20 <= height_dp <= max_dp, f"{label}: unexpected {height_dp:.1f}dp height"
    print(f"PASS {label}: {height_dp:.1f}dp tappable height", flush=True)

def capture(name, title):
    for _ in range(6):
        root = ui()
        if find(root, title, partial=True) is not None:
            (out / (name + ".png")).write_bytes(adb("exec-out", "screencap", "-p"))
            print("PASS", name, "-", title, flush=True)
            return
        time.sleep(1)
    raise AssertionError(f"{name}: expected visible text {title!r}")

capture("01-explore", "Turf discovery loaded")
assert_compact("All", max_dp=48)
# The existing service has demo listings. Inspect one existing profile without any writes.
root = ui()
demo = find(root, "Demo Arena", partial=True)
if demo is not None:
    tap("Demo Arena", partial=True)
    capture("02-turf-details", "Booking estimate")
else:
    print("No Demo Arena listing visible; continuing read-only tab checks", flush=True)

for tab, name, title in [
    ("Matches", "03-matches", "Find your next match"),
    ("Bookings", "04-bookings", "Your bookings"),
    ("Owner", "05-owner", "Turf owner dashboard"),
    ("Profile", "06-profile", "Your profile"),
]:
    tap(tab)
    capture(name, title)
assert_compact("Sign in", max_dp=52)
tap("Explore")
capture("07-explore-return", "Turf discovery loaded")
assert_compact("All", max_dp=48)
