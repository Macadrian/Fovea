# Fovea: "Send to Blender" link.
#
# While the add-on is enabled, Blender listens on 127.0.0.1 (one port of PORTS, the first free one,
# so several Blender windows can be open at once). Fovea connects, sends one JSON line and reads one
# JSON line back. Only two commands exist:
#   {"cmd": "hello"}  -> Blender version, .blend file, scenes and the active scene
#   {"cmd": "import", "path": "...fspy", "scene": "Scene"}       import into an existing scene
#   {"cmd": "import", "path": "...fspy", "new_scene": "Name"}    import into a new scene of the file
# The socket is polled from a bpy timer, so every import runs on Blender's main thread.
#
# This program is free software: you can redistribute it and/or modify it under the terms of the
# GNU General Public License as published by the Free Software Foundation, either version 3 of the
# License, or (at your option) any later version.

import json
import os
import socket
import time

import bpy

PORTS = range(47310, 47320)
_server = None
_port = None
_clients = []


def port():
    return _port


def start():
    global _server, _port
    if _server is not None:
        return _port
    for p in PORTS:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            try:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            except OSError:
                pass
        try:
            s.bind(("127.0.0.1", p))
            s.listen(4)
        except OSError:
            s.close()
            continue
        s.setblocking(False)
        _server, _port = s, p
        break
    if _server is not None and not bpy.app.timers.is_registered(_poll):
        bpy.app.timers.register(_poll, first_interval=0.25, persistent=True)
    return _port


def stop():
    global _server, _port
    if bpy.app.timers.is_registered(_poll):
        bpy.app.timers.unregister(_poll)
    for item in _clients:
        try:
            item[0].close()
        except OSError:
            pass
    del _clients[:]
    if _server is not None:
        try:
            _server.close()
        except OSError:
            pass
    _server = _port = None


def _poll():
    if _server is None:
        return None
    while True:
        try:
            conn, _addr = _server.accept()
        except (BlockingIOError, InterruptedError):
            break
        except OSError:
            break
        conn.setblocking(False)
        _clients.append([conn, b"", time.time()])
    for item in list(_clients):
        conn = item[0]
        closed = False
        try:
            data = conn.recv(65536)
            if data:
                item[1] += data
            else:
                closed = True
        except (BlockingIOError, InterruptedError):
            pass
        except OSError:
            closed = True
        if b"\n" in item[1]:
            line = item[1].split(b"\n", 1)[0]
            try:
                reply = handle(json.loads(line.decode("utf-8")))
            except Exception as e:  # a bad request must never break the timer
                reply = {"ok": False, "error": str(e)}
            try:
                conn.setblocking(True)
                conn.settimeout(2)
                conn.sendall((json.dumps(reply) + "\n").encode("utf-8"))
            except OSError:
                pass
            closed = True
        elif time.time() - item[2] > 5:
            closed = True
        if closed:
            try:
                conn.close()
            except OSError:
                pass
            _clients.remove(item)
    return 0.2


def _window():
    wm = bpy.context.window_manager
    if wm is None or not wm.windows:
        return None
    return bpy.context.window or wm.windows[0]


def hello():
    win = _window()
    scene = win.scene if win else bpy.context.scene
    return {
        "ok": True,
        "app": "blender",
        "version": bpy.app.version_string,
        "pid": os.getpid(),
        "file": bpy.data.filepath,
        "dirty": bool(bpy.data.is_dirty),
        "scenes": [s.name for s in bpy.data.scenes],
        "active": scene.name if scene else "",
        "cameras": [o.name for o in scene.objects if o.type == 'CAMERA' and o.get("fspy_project")] if scene else [],
    }


def is_project(path):
    if not path or not path.lower().endswith(".fspy") or not os.path.isfile(path):
        return False
    with open(path, "rb") as f:
        return f.read(4) == b"fspy"


def import_into(path, scene=None, new_scene=None, options=None):
    """Import a Fovea project into an existing scene or a new scene of the open file."""
    if not is_project(path):
        return {"ok": False, "error": "Not a Fovea project: %s" % path}
    win = _window()
    if new_scene:
        target = bpy.data.scenes.new(str(new_scene))
    else:
        target = bpy.data.scenes.get(scene) if scene else (win.scene if win else bpy.context.scene)
        if target is None:
            return {"ok": False, "error": "There is no scene named '%s' in this file" % scene}
    if win is not None and win.scene != target:
        win.scene = target
    kwargs = {"filepath": path, "update_existing_camera": True}
    kwargs.update(options or {})
    area = region = None
    if win is not None:
        area = next((a for a in win.screen.areas if a.type == 'VIEW_3D'), None)
        if area is not None:
            region = next((r for r in area.regions if r.type == 'WINDOW'), None)
    override = {"window": win, "screen": win.screen if win else None, "area": area, "region": region, "scene": target}
    if win is None:  # background Blender: no window decides the active collection
        override.update({"view_layer": target.view_layers[0], "collection": target.collection})
    override = {k: v for k, v in override.items() if v is not None}
    if hasattr(bpy.context, "temp_override"):
        with bpy.context.temp_override(**override):
            result = bpy.ops.fspy_workbench.import_project(**kwargs)
    else:  # Blender before 3.2
        result = bpy.ops.fspy_workbench.import_project(override, **kwargs)
    if 'FINISHED' not in result:
        return {"ok": False, "error": "The import did not finish (see Blender's info log)", "scene": target.name}
    cam = target.camera
    return {"ok": True, "scene": target.name, "camera": cam.name if cam else "",
            "lens": round(cam.data.lens, 2) if cam and cam.type == 'CAMERA' else None}


def handle(msg):
    cmd = msg.get("cmd")
    if cmd == "hello":
        return hello()
    if cmd == "import":
        options = {k: bool(v) for k, v in (msg.get("options") or {}).items()
                   if k in ("import_background_image", "import_bounds", "use_sensor", "set_resolution",
                            "set_units", "import_measures")}
        return import_into(msg.get("path"), msg.get("scene"), msg.get("new_scene"), options)
    return {"ok": False, "error": "Unknown command"}
