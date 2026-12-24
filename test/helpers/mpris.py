# Read and control the app's MPRIS player, as a desktop's media widget does.
#
#   mpris.py               print, as JSON, each MPRIS player on the session
#                          bus: its name, PlaybackStatus and Metadata
#   mpris.py METHOD        call Play, Pause, PlayPause, Next or Previous on
#                          each of them
import json
import sys

from gi.repository import Gio, GLib

PATH = '/org/mpris/MediaPlayer2'
PLAYER = 'org.mpris.MediaPlayer2.Player'

bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)


def call(dest, path, iface, method, args, reply):
    return bus.call_sync(dest, path, iface, method, args,
                         GLib.VariantType(reply) if reply else None,
                         Gio.DBusCallFlags.NONE, 5000, None)


names = call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
             'ListNames', None, '(as)').unpack()[0]
players = sorted(n for n in names if n.startswith('org.mpris.MediaPlayer2.'))

if len(sys.argv) > 1:
    for name in players:
        call(name, PATH, PLAYER, sys.argv[1], None, None)
else:
    out = []
    for name in players:
        props = call(name, PATH, 'org.freedesktop.DBus.Properties', 'GetAll',
                     GLib.Variant('(s)', (PLAYER,)), '(a{sv})').unpack()[0]
        meta = props.get('Metadata', {})
        out.append({
            'name': name,
            'status': props.get('PlaybackStatus', ''),
            'title': meta.get('xesam:title', ''),
            'artist': meta.get('xesam:artist', []),
            'album': meta.get('xesam:album', ''),
            'artUrl': meta.get('mpris:artUrl', ''),
            # A timeline: the length, in microseconds (absent: none shown).
            'length': meta.get('mpris:length'),
            'canGoNext': props.get('CanGoNext', False),
            'canGoPrevious': props.get('CanGoPrevious', False),
        })
    print(json.dumps(out))
