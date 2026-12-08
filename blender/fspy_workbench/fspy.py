# Fovea project reader for the Blender importer
# Copyright (C) 2018 - Per Gantelius (original fSpy importer)
# Fovea additions: guide, camera data, lens, validation and metadata.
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
import json
import math
from struct import unpack


class ParsingError(Exception):
    pass


# Measure tool planes: the world axis that is zero on the plane (Z: a height from the ground).
MEASURE_AXIS = {"XY": 2, "XZ": 1, "YZ": 0, "Z": 2}

GUIDE_KINDS = ("Box", "XYGridFloor", "YZGridFloor", "ZXGridFloor")
DEFAULT_GUIDE = {"center": [0.0, 0.0, 0.0], "size": [2.0, 2.0, 2.0]}


class CameraParameters:
    def __init__(self, json_dict):
        if json_dict is None:
            raise ParsingError("The project has no solved camera. Align the guides in Fovea and save again.")
        principal_point_dict = json_dict["principalPoint"]
        self.principal_point = (principal_point_dict["x"], principal_point_dict["y"])
        self.fov_horiz = json_dict["horizontalFieldOfView"]
        self.fov_vert = json_dict.get("verticalFieldOfView")
        self.relative_focal_length = json_dict.get("relativeFocalLength")
        self.camera_transfrom = json_dict["cameraTransform"]["rows"]
        self.image_width = json_dict["imageWidth"]
        self.image_height = json_dict["imageHeight"]


class Project:
    def __init__(self, project_path):
        with open(project_path, "rb") as project_file:
            header = project_file.read(16)
            if len(header) < 16:
                raise ParsingError("Trying to import a file that is not an fSpy project")
            file_id, self.project_version, state_string_size, image_buffer_size = unpack('<IIII', header)
            if file_id != 2037412710:
                raise ParsingError("Trying to import a file that is not an fSpy project")
            if self.project_version != 1:
                raise ParsingError("Unsupported fSpy project file version " + str(self.project_version))
            if image_buffer_size == 0:
                raise ParsingError("Trying to import an fSpy project with no image data")
            state = json.loads(project_file.read(state_string_size).decode('utf-8'))
            self.image_data = project_file.read(image_buffer_size)

        self.path = os.path.abspath(project_path)
        self.file_name = os.path.basename(project_path)
        self.camera_parameters = CameraParameters(state.get("cameraParameters"))

        global_settings = state.get("globalSettings", {}) or {}
        workbench = global_settings.get("workbench", {}) or {}
        self.guide_kind = global_settings.get("overlay3DGuide", "None")
        guide = workbench.get("guide") or DEFAULT_GUIDE
        self.guide = guide if self.guide_kind in GUIDE_KINDS else None
        # Kept for older callers: the box, when the guide is a box.
        self.box = self.guide if self.guide_kind == "Box" else None
        self.validation_marks = global_settings.get("studioMarks", []) or []
        self.measures = [m for m in (workbench.get("measures") or []) if isinstance(m, dict) and m.get("mode") in MEASURE_AXIS]

        calibration_settings = state["calibrationSettingsBase"]
        self.reference_distance_unit = calibration_settings.get("referenceDistanceUnit", "No unit")
        self.reference_distance_axis = calibration_settings.get("referenceDistanceAxis")
        self.reference_distance = calibration_settings.get("referenceDistance")

        # Sensor: a preset (its data is stored in the project) or a custom size.
        camera_data = calibration_settings.get("cameraData", {}) or {}
        preset = camera_data.get("presetData") if camera_data.get("presetId") else None
        if preset:
            self.sensor = (preset.get("sensorWidth"), preset.get("sensorHeight"))
            self.sensor_name = preset.get("displayName")
        else:
            self.sensor = (camera_data.get("customSensorWidth"), camera_data.get("customSensorHeight"))
            self.sensor_name = None
        if not (self.sensor[0] and self.sensor[1]):
            self.sensor = None

    # --- measurements (same geometry as the Measure tool in Fovea) -------------------------------
    def ray(self, point):
        """Camera ray (origin, direction) in world units through an image point (x, y in 0..1)."""
        cp = self.camera_parameters
        w, h = cp.image_width, cp.image_height
        s = max(w, h)
        f = 1 / math.tan(cp.fov_horiz / 2)
        px, py = cp.principal_point
        a = (px - (point["x"] - .5) * 2 * w / s) / f
        b = (py - (.5 - point["y"]) * 2 * h / s) / f
        rows = cp.camera_transfrom
        d = (-a, -b, -1.0)
        origin = tuple(rows[i][3] for i in range(3))
        direction = tuple(rows[i][0] * d[0] + rows[i][1] * d[1] + rows[i][2] * d[2] for i in range(3))
        return origin, direction

    def on_plane(self, point, axis):
        o, d = self.ray(point)
        if abs(d[axis]) < 1e-9:
            return None
        t = -o[axis] / d[axis]
        return tuple(o[i] + t * d[i] for i in range(3)) if t > 0 else None

    def on_vertical(self, base, point):
        o, d = self.ray(point)
        w = [base[i] - o[i] for i in range(3)]
        b, c = d[2], d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
        e = d[0] * w[0] + d[1] * w[1] + d[2] * w[2]
        den = c - b * b
        if den < 1e-12:
            return None
        u = (b * e - c * w[2]) / den
        return (base[0], base[1], base[2] + u)

    def measure_segments(self):
        """[(name, mode, a, b, length)] in project units, for the measurements that resolve."""
        out = []
        for i, m in enumerate(self.measures):
            try:
                if m["mode"] == "Z":
                    a = self.on_plane(m["a"], 2)
                    b = self.on_vertical(a, m["b"]) if a else None
                else:
                    axis = MEASURE_AXIS[m["mode"]]
                    a, b = self.on_plane(m["a"], axis), self.on_plane(m["b"], axis)
            except (KeyError, TypeError, ValueError, ZeroDivisionError):
                continue
            if a and b:
                out.append(("M%d" % (i + 1), m["mode"], a, b, math.dist(a, b)))
        return out

    @property
    def unit(self):
        """The length unit in use: as in Fovea, only when a reference axis gives the scene a scale."""
        return self.reference_distance_unit if self.reference_distance_axis else "No unit"

    @property
    def focal_length_mm(self):
        """Focal length for the sensor (fSpy's relative focal length is 2f / sensor long side)."""
        rel = self.camera_parameters.relative_focal_length
        if not rel or not self.sensor:
            return None
        return rel * max(self.sensor) / 2.0

    @property
    def focal_35mm_equivalent(self):
        """35 mm equivalent focal length over the image diagonal; independent of the sensor."""
        rel = self.camera_parameters.relative_focal_length
        w, h = self.camera_parameters.image_width, self.camera_parameters.image_height
        if not rel or not w or not h:
            return None
        r = min(w, h) / max(w, h)
        return rel * 21.635 / math.sqrt(1 + r * r)
