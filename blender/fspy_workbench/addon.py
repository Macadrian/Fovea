# Fovea Blender importer
# Copyright (C) 2018 - Per Gantelius (original fSpy importer)
# Fovea additions: lens in millimetres from the sensor, guide box and grid planes,
# reference scale, reload from the project file and an N-panel in the 3D view.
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

import os
import uuid

import bpy
import mathutils
from bpy.props import BoolProperty, StringProperty
from bpy.types import Operator, Panel
from bpy_extras.io_utils import ImportHelper

from . import fspy
from . import link

IMPERIAL = ("Inches", "Feet", "Miles")
UNITS = {
    'Millimeters': ('METRIC', 'MILLIMETERS', 0.001),
    'Centimeters': ('METRIC', 'CENTIMETERS', 0.01),
    'Meters': ('METRIC', 'METERS', 1.0),
    'Kilometers': ('METRIC', 'KILOMETERS', 1000.0),
    'Inches': ('IMPERIAL', 'INCHES', 1.0 / 12.0),
    'Feet': ('IMPERIAL', 'FEET', 1.0),
    'Miles': ('IMPERIAL', 'MILES', 5280.0),
}
PLANES = {"XYGridFloor": (0, 1), "YZGridFloor": (1, 2), "ZXGridFloor": (2, 0)}
UNIT_SUFFIX = {'Millimeters': 'mm', 'Centimeters': 'cm', 'Meters': 'm', 'Kilometers': 'km',
               'Inches': 'in', 'Feet': 'ft', 'Miles': 'mi'}


def guide_object(scene, camera_name):
    return next((o for o in scene.objects if o.get("fspy_guide_camera") == camera_name and o.type == 'MESH'), None)


def measure_objects(scene, camera_name):
    return [o for o in scene.objects if o.get("fspy_measure_camera") == camera_name]


class ImportFspyWithGuide(Operator, ImportHelper):
    """Import the camera, reference image and guide from a Fovea project"""
    bl_idname = "fspy_workbench.import_project"
    bl_label = "Import Fovea project"
    bl_options = {'REGISTER', 'UNDO'}

    filename_ext = ".fspy"
    filter_glob: StringProperty(default="*.fspy", options={'HIDDEN'}, maxlen=255)

    update_existing_camera: BoolProperty(
        name="Update existing import",
        description="If a camera named after the project already exists, update it instead of creating a new one",
        default=True)
    import_background_image: BoolProperty(
        name="Reference image as camera background",
        description="Show the project image behind the camera view",
        default=True)
    import_bounds: BoolProperty(
        name="Import guide",
        description="Create the Fovea guide box or grid plane as a wireframe object (not rendered)",
        default=True)
    use_sensor: BoolProperty(
        name="Lens in millimetres",
        description="Use the project's camera sensor to set a real focal length (same field of view)",
        default=True)
    set_resolution: BoolProperty(
        name="Set render resolution",
        description="Match the render resolution to the reference image",
        default=True)
    set_units: BoolProperty(
        name="Scene units from reference",
        description="Use the unit of the project's reference distance for the scene",
        default=True)
    import_measures: BoolProperty(
        name="Import measurements",
        description="Create the measurements of the Measure tool as labelled edges (not rendered)",
        default=True)

    def draw(self, context):
        layout = self.layout
        for name in ("update_existing_camera", "import_background_image", "import_bounds",
                     "use_sensor", "set_resolution", "set_units", "import_measures"):
            layout.prop(self, name)

    def execute(self, context):
        try:
            project = fspy.Project(self.filepath)
        except (fspy.ParsingError, OSError, ValueError, KeyError) as e:
            self.report({'ERROR'}, 'Fovea import error: ' + str(e))
            return {'CANCELLED'}
        try:
            camera = self.set_up_camera(context, project)
        except Exception as e:
            self.report({'ERROR'}, str(e))
            return {'CANCELLED'}
        if self.set_resolution:
            render = context.scene.render
            render.resolution_x = project.camera_parameters.image_width
            render.resolution_y = project.camera_parameters.image_height
            render.pixel_aspect_x = render.pixel_aspect_y = 1
        self.set_up_3d_area(context, project, camera)
        factor = self.set_reference_distance_unit(context, project, camera)
        if self.import_bounds:
            self.update_guide(context, project, camera, factor)
        if self.import_measures:
            self.update_measures(context, project, camera, factor)
        lens = project.focal_length_mm
        detail = ("%.1f mm" % camera.data.lens) if lens and self.use_sensor else ("%.1f° FOV" % (project.camera_parameters.fov_horiz * 57.29578))
        self.report({'INFO'}, "Fovea camera '%s' ready (%s)" % (project.file_name, detail))
        return {'FINISHED'}

    # --- camera -------------------------------------------------------------------------------
    def set_up_camera(self, context, project):
        camera_name = project.file_name
        # Only a camera of this scene is updated: the same project sent to another scene of the
        # file gets its own camera there (Blender names it with a suffix).
        scene = context.scene
        camera = None
        if scene.camera is not None and scene.camera.get("fspy_project") == project.path:
            camera = scene.camera
        if camera is None:
            camera = next((o for o in scene.objects if o.type == 'CAMERA' and o.get("fspy_project") == project.path), None)
        if camera is None:
            camera = scene.objects.get(camera_name)
        if camera is not None and camera.type != 'CAMERA':
            raise Exception("There is already an object named '%s' that is not a camera. Rename or remove it and try again." % camera_name)
        if not self.update_existing_camera or camera is None:
            data = bpy.data.cameras.new(camera_name)
            camera = bpy.data.objects.new(camera_name, data)
            context.collection.objects.link(camera)
        if camera.name != camera_name and bpy.data.objects.get(camera_name) is None:
            camera.name = camera_name

        params = project.camera_parameters
        cam = camera.data
        cam.type = 'PERSP'
        if self.use_sensor and project.focal_length_mm:
            # fSpy's relative focal length refers to the long side; Blender's AUTO fit maps the
            # sensor width to the long side of the render, so the field of view is the same.
            cam.sensor_fit = 'AUTO'
            cam.sensor_width = max(project.sensor)
            cam.sensor_height = min(project.sensor)
            cam.lens_unit = 'MILLIMETERS'
            cam.lens = project.focal_length_mm
        else:
            cam.sensor_fit = 'AUTO'
            cam.lens_unit = 'FOV'
            cam.angle = params.fov_horiz if params.image_width >= params.image_height else (params.fov_vert or params.fov_horiz)
        camera.matrix_world = mathutils.Matrix(params.camera_transfrom)

        # Principal point -> lens shift.
        x_shift_scale = 1
        y_shift_scale = 1
        if params.image_height > params.image_width:
            x_shift_scale = params.image_width / params.image_height
        else:
            y_shift_scale = params.image_height / params.image_width
        pp = params.principal_point
        image_aspect = params.image_width / params.image_height
        if image_aspect <= 1:
            pp_rel = (0.5 * (pp[0] / image_aspect + 1), 0.5 * (-pp[1] + 1))
        else:
            pp_rel = (0.5 * (pp[0] + 1), 0.5 * (-pp[1] * image_aspect + 1))
        cam.shift_x = x_shift_scale * (0.5 - pp_rel[0])
        cam.shift_y = y_shift_scale * (-0.5 + pp_rel[1])

        # Metadata for the side panel and for Reload.
        camera["fspy_project"] = project.path
        camera["fspy_focal_35mm"] = round(project.focal_35mm_equivalent or 0, 2)
        camera["fspy_sensor"] = project.sensor_name or ("%.2f x %.2f mm" % project.sensor if project.sensor else "")
        camera["fspy_unit"] = project.unit
        context.scene.camera = camera
        return camera

    # --- background image ---------------------------------------------------------------------
    def set_up_3d_area(self, context, project, camera):
        camera.data.show_background_images = self.import_background_image or camera.data.show_background_images
        screen = context.screen
        for area in (screen.areas if screen else []):
            if area.type == 'VIEW_3D':
                space_data = area.spaces.active
                space_data.camera = camera
                space_data.region_3d.view_perspective = 'CAMERA'
                break
        if not self.import_background_image:
            return
        background_images = camera.data.background_images
        for bg_image in background_images:
            bg_image.show_background_image = False
        bg = None
        for bg_image in background_images:
            if bg_image.image and bg_image.image.get("fspy_project") == project.path:
                old = bg_image.image
                bg_image.image = None
                bpy.data.images.remove(old)
                bg = bg_image
                break
        if bg is None:
            bg = background_images.new()
        bg.show_background_image = True
        bg.frame_method = 'FIT'
        tmp_path = os.path.join(bpy.app.tempdir, "fspy-temp-image-" + uuid.uuid4().hex)
        with open(tmp_path, 'wb') as tmp_file:
            tmp_file.write(project.image_data)
        try:
            img = bpy.data.images.load(tmp_path)
            img.name = project.file_name
            img.pack()
            img["fspy_project"] = project.path
        finally:
            os.remove(tmp_path)
        bg.image = img

    # --- units ----------------------------------------------------------------------------------
    def set_reference_distance_unit(self, context, project, camera):
        """Returns the factor from project units to Blender units."""
        unit = project.unit
        if not self.set_units:
            return 1.0
        factor = 1 / 3.2808399 if unit in IMPERIAL else 1.0
        unit_settings = context.scene.unit_settings
        if unit in UNITS:
            system, length_unit, scale = UNITS[unit]
            unit_settings.system = system
            unit_settings.length_unit = length_unit
            unit_settings.scale_length = scale
            if factor != 1.0:
                camera.location = camera.location * factor
        else:
            unit_settings.system = 'NONE'
            unit_settings.scale_length = 1.0
        return factor

    # --- guide ----------------------------------------------------------------------------------
    def update_guide(self, context, project, camera, factor):
        guide = guide_object(context.scene, camera.name)
        kind = project.guide_kind if project.guide else None
        if guide is not None and (kind is None or guide.get("fspy_guide_kind", "Box") != kind):
            mesh = guide.data
            bpy.data.objects.remove(guide)
            if mesh.users == 0:
                bpy.data.meshes.remove(mesh)
            guide = None
        if kind is None:
            return
        center, size = project.guide["center"], project.guide["size"]
        if len(center) != 3 or len(size) != 3:
            return
        if guide is None:
            mesh = bpy.data.meshes.new("Fovea guide")
            if kind == "Box":
                vertices = [tuple(((i >> axis) & 1) - .5 for axis in range(3)) for i in range(8)]
                faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
                mesh.from_pydata(vertices, [], faces)
            else:
                a, b = PLANES[kind]
                vertices, edges = [], []
                n = 8
                for j in range(n + 1):
                    for i in range(n + 1):
                        v = [0.0, 0.0, 0.0]
                        v[a] = i / n - .5
                        v[b] = j / n - .5
                        vertices.append(tuple(v))
                        k = len(vertices) - 1
                        if i:
                            edges.append((k - 1, k))
                        if j:
                            edges.append((k - n - 1, k))
                mesh.from_pydata(vertices, edges, [])
            mesh.update()
            name = camera.name + (" Bounds" if kind == "Box" else " Grid")
            guide = bpy.data.objects.new(name, mesh)
            context.collection.objects.link(guide)
            guide["fspy_guide_camera"] = camera.name
            guide["fspy_guide_kind"] = kind
        scale = [max(s, 1e-6) * factor for s in size]
        if kind in PLANES:
            normal = 3 - sum(PLANES[kind])
            scale[normal] = 1.0
        guide.location = tuple(v * factor for v in center)
        guide.rotation_euler = (0, 0, 0)
        guide.scale = scale
        guide.display_type = 'WIRE'
        guide.show_in_front = True
        guide.hide_render = True
        guide.hide_set(False)

    def update_measures(self, context, project, camera, factor):
        """One edge object per measurement, named with its length so it reads in the viewport."""
        for old in measure_objects(context.scene, camera.name):
            mesh = old.data
            bpy.data.objects.remove(old)
            if mesh is not None and mesh.users == 0:
                bpy.data.meshes.remove(mesh)
        unit = UNIT_SUFFIX.get(project.unit, "u")
        for name, mode, a, b, length in project.measure_segments():
            mesh = bpy.data.meshes.new("Fovea " + name)
            mesh.from_pydata([tuple(v * factor for v in a), tuple(v * factor for v in b)], [(0, 1)], [])
            mesh.update()
            obj = bpy.data.objects.new("%s %s %.3g %s" % (camera.name, name, length, unit), mesh)
            context.collection.objects.link(obj)
            obj["fspy_measure_camera"] = camera.name
            obj["fspy_measure_mode"] = mode
            obj["fspy_measure_length"] = length
            obj.show_name = True
            obj.show_in_front = True
            obj.hide_render = True


class FSPY_OT_reload(Operator):
    """Import the camera's Fovea project again, keeping the same objects"""
    bl_idname = "fspy_workbench.reload"
    bl_label = "Reload from Fovea"
    bl_options = {'REGISTER', 'UNDO'}

    @classmethod
    def poll(cls, context):
        cam = context.scene.camera
        return cam is not None and bool(cam.get("fspy_project"))

    def execute(self, context):
        path = context.scene.camera["fspy_project"]
        if not os.path.isfile(path):
            self.report({'ERROR'}, "Project not found: " + path)
            return {'CANCELLED'}
        return bpy.ops.fspy_workbench.import_project(filepath=path, update_existing_camera=True)


class FSPY_OT_toggle_guide(Operator):
    """Show or hide the Fovea guide and measurements of the active camera"""
    bl_idname = "fspy_workbench.toggle_guide"
    bl_label = "Toggle guide"

    @staticmethod
    def helpers(context):
        cam = context.scene.camera
        if cam is None:
            return []
        guide = guide_object(context.scene, cam.name)
        return ([guide] if guide else []) + measure_objects(context.scene, cam.name)

    @classmethod
    def poll(cls, context):
        return bool(cls.helpers(context))

    def execute(self, context):
        objects = self.helpers(context)
        hide = not objects[0].hide_get()
        for obj in objects:
            obj.hide_set(hide)
        return {'FINISHED'}


class FSPY_PT_panel(Panel):
    bl_label = "Fovea"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = "Fovea"

    def draw(self, context):
        layout = self.layout
        cam = context.scene.camera
        layout.operator(ImportFspyWithGuide.bl_idname, text="Import project…", icon='IMPORT')
        if cam is None or not cam.get("fspy_project"):
            layout.label(text="No Fovea camera in this scene")
            return
        box = layout.box()
        box.label(text=cam.name, icon='CAMERA_DATA')
        col = box.column(align=True)
        if cam.data.lens_unit == 'MILLIMETERS':
            col.label(text="Lens %.1f mm · sensor %.1f mm" % (cam.data.lens, cam.data.sensor_width))
        col.label(text="35 mm equivalent %.1f mm" % cam.get("fspy_focal_35mm", 0))
        if cam.get("fspy_sensor"):
            col.label(text="Camera: " + cam["fspy_sensor"])
        if cam.get("fspy_unit") and cam.get("fspy_unit") != "No unit":
            col.label(text="Units: " + cam["fspy_unit"])
        count = len(measure_objects(context.scene, cam.name))
        if count:
            col.label(text="%d measurement%s" % (count, "" if count == 1 else "s"))
        bg = next((b for b in cam.data.background_images if b.image and b.image.get("fspy_project") == cam["fspy_project"]), None)
        if bg is not None:
            ref = layout.box()
            ref.label(text="Reference", icon='IMAGE_DATA')
            ref.prop(bg, "show_background_image", text="Show")
            ref.prop(bg, "alpha", text="Opacity", slider=True)
            ref.prop(bg, "display_depth", expand=True)
        row = layout.row(align=True)
        row.operator(FSPY_OT_reload.bl_idname, icon='FILE_REFRESH')
        row.operator(FSPY_OT_toggle_guide.bl_idname, text="", icon='HIDE_OFF')
        layout.label(text=os.path.basename(cam["fspy_project"]), icon='FILE')
        port = link.port()
        layout.label(text=("Fovea link on port %d" % port) if port else "Fovea link off", icon='LINKED' if port else 'UNLINKED')


classes = (ImportFspyWithGuide, FSPY_OT_reload, FSPY_OT_toggle_guide, FSPY_PT_panel)
