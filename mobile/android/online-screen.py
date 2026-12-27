"""Classify the visible UI of our fresh Android emulator. Never submit a form."""
import json
import re
import sys
import xml.etree.ElementTree as ET

APP = "cn.longshang.fresh.online"
BROWSERS = {
    "com.android.webview.shell", "org.chromium.webview_shell",
    "com.android.chrome", "org.chromium.chrome",
}


def screen(root, attempted, products):
    nodes = list(root.iter("node"))
    # The visible price and name must belong to the browser itself. A tab
    # title, launcher label or product mentioned by a different app is insufficient.
    visible = " ".join(n.get("text", "") + " " + n.get("content-desc", "")
                       for n in nodes if n.get("package") in BROWSERS)
    if any(label in visible.lower() for label in (
        "you have been blocked", "access denied", "err_name_not_resolved",
        "webpage not available", "err_connection_refused", "err_connection_reset",
    )):
        return "network"
    if "模拟价" in visible and any(name in visible for name in products if name):
        return "catalog"
    # Only retry the UI of our own launcher. The browser may return to it when
    # first starting up after the OS installation on this disposable device.
    for action in ("retry", "browser"):
        if action in attempted:
            continue
        for node in nodes:
            if node.get("package") == APP and node.get("resource-id") == APP + ":id/" + action:
                if node.get("enabled") != "true" or node.get("clickable") != "true":
                    continue
                bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
                if bounds:
                    left, top, right, bottom = map(int, bounds.groups())
                    if right > left and bottom > top:
                        return f"{action} {(left + right) // 2} {(top + bottom) // 2}"
    # No interaction with account setup, browser agreements, or system dialogs.
    return "wait"


if __name__ == "__main__":
    try:
        with open("qa/online/published/products.json", encoding="utf-8") as public_names:
            print(screen(ET.parse(sys.stdin).getroot(), set(sys.argv[1:]), json.load(public_names)))
    except ET.ParseError:
        print("wait")
