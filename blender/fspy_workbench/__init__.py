# Fovea Blender importer
# Copyright (C) 2018 - Per Gantelius (original fSpy importer); Fovea additions.
#
# This program is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with this program.  If not, see <http://www.gnu.org/licenses/>.

bl_info = {
    "name": "Fovea importer",
    "author": "Per Gantelius, Fovea",
    "description": "Imports the camera (with lens in mm), reference image, guide box or grid and scene units from a Fovea project.",
    "version": (1, 0, 1),
    "blender": (2, 93, 0),
    "location": "File > Import > Fovea project (.fspy) · 3D View > Sidebar > Fovea · Fovea: File > Send to Blender",
    "category": "Import-Export",
}

# Importing bpy fails outside Blender; fspy.py can still be imported for tests.
try:
    import bpy
    if "addon" in locals():
        import importlib
        importlib.reload(fspy)
        importlib.reload(addon)
        importlib.reload(link)
    else:
        from . import fspy
        from . import addon
        from . import link

    def menu_func_import(self, context):
        self.layout.operator(addon.ImportFspyWithGuide.bl_idname, text="Fovea project (.fspy)")

    def register():
        for cls in addon.classes:
            bpy.utils.register_class(cls)
        bpy.types.TOPBAR_MT_file_import.append(menu_func_import)
        # Fovea > File > Send to Blender finds this Blender through a local (127.0.0.1) link.
        try:
            link.start()
        except Exception as e:
            print("Fovea link not started:", e)

    def unregister():
        link.stop()
        bpy.types.TOPBAR_MT_file_import.remove(menu_func_import)
        for cls in reversed(addon.classes):
            bpy.utils.unregister_class(cls)

except ImportError:
    pass
