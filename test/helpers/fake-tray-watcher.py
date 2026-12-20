# Owns org.kde.StatusNotifierWatcher on the session bus, which is how the app
# decides that a tray (StatusNotifierItem host) is available. Name only: the
# tests check the app's behaviour, not that an icon is drawn.
from gi.repository import Gio, GLib

Gio.bus_own_name(Gio.BusType.SESSION, 'org.kde.StatusNotifierWatcher',
                 Gio.BusNameOwnerFlags.NONE, None,
                 lambda *args: print('watcher owned', flush=True), None)
GLib.MainLoop().run()
