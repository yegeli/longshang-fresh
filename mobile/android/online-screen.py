"""Classify the visible UI of our fresh Android emulator. Never submit a form."""
import re
import sys
import xml.etree.ElementTree as ET

APP = "cn.longshang.fresh.online"
CHROME = "com.android.chrome"
products = ("精选好物", "时令鲜果", "特产馆", "景泰红富士苹果", "云端商城")


def screen(root, attempted):
    nodes = list(root.iter("node"))
    visible = " ".join(n.get("text", "") + " " + n.get("content-desc", "") for n in nodes)
    if any(label in visible for label in products) and any(n.get("package") == CHROME for n in nodes):
        return "catalog"
    if any(label in visible.lower() for label in ("you have been blocked", "access denied", "err_name_not_resolved")):
        return "network"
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
        print(screen(ET.parse(sys.stdin).getroot(), set(sys.argv[1:])))
    except ET.ParseError:
        print("wait")
