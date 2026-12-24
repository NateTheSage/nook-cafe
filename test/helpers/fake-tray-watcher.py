# A minimal tray host for the tests.
#
#   fake-tray-watcher.py          own org.kde.StatusNotifierWatcher on the
#                                 session bus and accept item registrations,
#                                 which is how the app decides that a tray
#                                 (StatusNotifierItem host) is available.
#   fake-tray-watcher.py --query  print, as JSON, what a real host would read
#                                 from each registered item: its icon
#                                 properties (and a hash of the
#                                 picture) and its menu's items.
#   fake-tray-watcher.py --click LABEL [PARENT]
#                                 click a menu item (in submenu PARENT), as
#                                 a host does when it's chosen. The menu is
#                                 read again first: its item ids change
#                                 whenever the app rebuilds it.
import hashlib
import json
import os
import sys

from gi.repository import Gio, GLib

WATCHER = 'org.kde.StatusNotifierWatcher'
ITEM = 'org.kde.StatusNotifierItem'
XML = '''<node><interface name="org.kde.StatusNotifierWatcher">
<method name="RegisterStatusNotifierItem"><arg type="s" direction="in"/></method>
<method name="RegisterStatusNotifierHost"><arg type="s" direction="in"/></method>
<property name="RegisteredStatusNotifierItems" type="as" access="read"/>
<property name="IsStatusNotifierHostRegistered" type="b" access="read"/>
<property name="ProtocolVersion" type="i" access="read"/>
<signal name="StatusNotifierItemRegistered"><arg type="s"/></signal>
</interface></node>'''


def serve():
    items = []

    def call(conn, sender, path, iface, method, params, invocation):
        if method == 'RegisterStatusNotifierItem':
            service = params.unpack()[0]
            # Items register either a bus name or an object path on their own
            # connection; keep "bus path" so a host can find them.
            if service.startswith('/'):
                items.append(sender + service)
            else:
                items.append(service + '/StatusNotifierItem')
        invocation.return_value(None)

    def get_property(conn, sender, path, iface, prop):
        return {
            'RegisteredStatusNotifierItems': GLib.Variant('as', items),
            'IsStatusNotifierHostRegistered': GLib.Variant('b', True),
            'ProtocolVersion': GLib.Variant('i', 0),
        }[prop]

    def acquired(conn, name):
        node = Gio.DBusNodeInfo.new_for_xml(XML)
        conn.register_object('/StatusNotifierWatcher', node.interfaces[0], call, get_property, None)
        print('watcher owned', flush=True)

    Gio.bus_own_name(Gio.BusType.SESSION, WATCHER, Gio.BusNameOwnerFlags.NONE,
                     acquired, None, None)
    GLib.MainLoop().run()


def labels(layout, parent=None):
    # Every item, submenus' too, in order; parent is the submenu's label.
    item_id, props, children = layout
    out = []
    shown = props.get('visible', True) and props.get('type') != 'separator' and 'label' in props
    if shown:
        out.append({'id': item_id, 'label': props['label'], 'enabled': props.get('enabled', True),
                    'checked': props.get('toggle-state', 0) == 1, 'parent': parent})
    for child in children:
        out.extend(labels(child, props['label'] if shown else parent))
    return out


def icon_hash(props):
    # A fingerprint of the picture itself, whichever way the item sends it:
    # pixel data, or a named PNG in its icon theme path.
    pixmaps = props.get('IconPixmap', [])
    if pixmaps:
        return hashlib.sha256(bytes(max(pixmaps)[2])).hexdigest()
    name, where = props.get('IconName', ''), props.get('IconThemePath', '')
    for candidate in (os.path.join(where, name + '.png'), name):
        if candidate and os.path.isfile(candidate):
            with open(candidate, 'rb') as f:
                return hashlib.sha256(f.read()).hexdigest()
    return ''


def query(click=None):
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)

    def call(dest, path, iface, method, args, reply):
        return bus.call_sync(dest, path, iface, method, args, GLib.VariantType(reply),
                             Gio.DBusCallFlags.NONE, 5000, None).unpack()

    registered = call(WATCHER, '/StatusNotifierWatcher', 'org.freedesktop.DBus.Properties',
                      'Get', GLib.Variant('(ss)', (WATCHER, 'RegisteredStatusNotifierItems')), '(v)')[0]
    result = []
    for entry in registered:
        dest, _, path = entry.partition('/')
        path = '/' + path
        props = call(dest, path, 'org.freedesktop.DBus.Properties', 'GetAll',
                     GLib.Variant('(s)', (ITEM,)), '(a{sv})')[0]
        menu = call(dest, props['Menu'], 'com.canonical.dbusmenu', 'GetLayout',
                    GLib.Variant('(iias)', (0, -1, [])), '(u(ia{sv}av))')[1]
        if click is not None:
            label, parent = click
            found = [i for i in labels(menu) if i['label'] == label and i['parent'] == parent]
            if not found:
                sys.exit('no item %r in %r' % (label, parent))
            call(dest, props['Menu'], 'com.canonical.dbusmenu', 'Event',
                 GLib.Variant('(isvu)', (found[0]['id'], 'clicked', GLib.Variant('s', ''), 0)), '()')
            continue
        result.append({
            'iconName': props.get('IconName', ''),
            'iconThemePath': props.get('IconThemePath', ''),
            'iconPixmapSizes': [[w, h] for w, h, _ in props.get('IconPixmap', [])],
            'tooltip': props.get('ToolTip', ('', [], '', ''))[2],
            'menu': labels(menu),
            'iconHash': icon_hash(props),
        })
    if click is None:
        print(json.dumps(result))


if __name__ == '__main__':
    if '--query' in sys.argv:
        query()
    elif '--click' in sys.argv:
        args = sys.argv[sys.argv.index('--click') + 1:]
        query(click=(args[0], args[1] if len(args) > 1 else None))
    else:
        serve()
