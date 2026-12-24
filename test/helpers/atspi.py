# What a Linux screen reader (Orca) reads from the app, over AT-SPI.
#
#   atspi.py   print, as JSON, every focusable or named control in the app's
#              windows: its role, name, and value as spoken (aria-valuetext,
#              or the number)
import json
import sys

import gi
gi.require_version('Atspi', '2.0')
from gi.repository import Atspi  # noqa: E402

CONTROLS = {'push button', 'slider', 'check box', 'combo box', 'link', 'toggle button', 'radio button', 'entry', 'menu item'}


def walk(node, out, depth=0):
    if depth > 60:
        return
    try:
        role = node.get_role_name()
        name = node.get_name() or ''
        states = node.get_state_set()
    except Exception:
        return
    if role in CONTROLS and states.contains(Atspi.StateType.SHOWING):
        item = {'role': role, 'name': name,
                'focusable': states.contains(Atspi.StateType.FOCUSABLE)}
        value = node.get_value_iface()
        if value is not None:
            item['value'] = Atspi.Value.get_current_value(value)
            # Orca speaks aria-valuetext from the "valuetext" attribute.
            attrs = node.get_attributes() or {}
            item['valueText'] = attrs.get('valuetext', '') or Atspi.Value.get_text(value) or ''
        try:
            item['pressed'] = states.contains(Atspi.StateType.PRESSED)
            item['checked'] = states.contains(Atspi.StateType.CHECKED)
        except Exception:
            pass
        out.append(item)
    for i in range(node.get_child_count()):
        child = node.get_child_at_index(i)
        if child is not None:
            walk(child, out, depth + 1)


desktop = Atspi.get_desktop(0)
out = []
for i in range(desktop.get_child_count()):
    app = desktop.get_child_at_index(i)
    if app is not None and (app.get_name() or '').lower() in {'nook café', 'nook-cafe', 'electron'}:
        walk(app, out)
print(json.dumps(out, ensure_ascii=False))
sys.exit(0)
