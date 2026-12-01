"""Export a standalone glTF 2.0 binary from the character rig and sampled poses."""
import json
import os
from pathlib import Path
import struct
import tempfile

import numpy as np

from model import JOINTS, matrix_quaternion, rotation, transforms


_FLOAT, _UBYTE, _USHORT, _UINT = 5126, 5121, 5123, 5125
_ARRAY, _ELEMENTS = 34962, 34963
_DTYPE = {_FLOAT: "<f4", _UBYTE: "u1", _USHORT: "<u2", _UINT: "<u4"}


class _Buffer:
    def __init__(self):
        self.data = bytearray()
        self.views = []
        self.accessors = []

    def add(self, values, component, shape, *, target=None, normalized=False, bounds=False):
        data = np.ascontiguousarray(values, dtype=_DTYPE[component])
        if not data.size or (component == _FLOAT and not np.isfinite(data).all()):
            raise ValueError("Cannot export empty or non-finite geometry/animation data")
        self.data.extend(b"\x00" * (-len(self.data) % 4))
        view = {"buffer": 0, "byteOffset": len(self.data), "byteLength": data.nbytes}
        if target is not None:
            view["target"] = target
        accessor = {"bufferView": len(self.views), "componentType": component,
                    "count": len(data), "type": shape}
        if normalized:
            accessor["normalized"] = True
        if bounds:
            rows = data.reshape(len(data), -1)
            accessor["min"] = rows.min(axis=0).tolist()
            accessor["max"] = rows.max(axis=0).tolist()
        self.views.append(view)
        self.accessors.append(accessor)
        self.data.extend(data.tobytes())
        return len(self.accessors) - 1


def _geometry(model, joints, bind, buffer):
    positions, normals, colors, skin_indices, triangles = [], [], [], [], []
    start = 0
    for joint, vertices, normal, faces, rgb in model.parts:
        world = bind[joint]
        xyz = vertices @ world[:3, :3].T + world[:3, 3]
        n = normal @ np.linalg.inv(world[:3, :3])
        length = np.linalg.norm(n, axis=1)
        n[length < 1e-10] = (0, 1, 0)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        positions.append(xyz)
        normals.append(n)

        # glTF vertex colours multiply the material in linear space. The source
        # palette is display sRGB. Sixteen-bit channels preserve its deep hues.
        display = np.asarray(rgb, dtype=float) / 255
        linear = np.where(display <= .04045, display / 12.92, ((display + .055) / 1.055) ** 2.4)
        rgba = np.rint(np.r_[linear, 1.] * 65535).astype("<u2")
        colors.append(np.broadcast_to(rgba, (len(xyz), 4)))
        skin_indices.append(np.full(len(xyz), joints.index(joint), dtype="<u2"))

        # Pole vertices of a UV sphere coincide. Those zero-area faces need no indices.
        p0, p1, p2 = (xyz[faces[:, i]] for i in range(3))
        valid = np.linalg.norm(np.cross(p1 - p0, p2 - p0), axis=1) > 1e-13
        triangles.append(faces[valid].astype(np.int64) + start)
        start += len(xyz)

    ids = np.zeros((start, 4), dtype="<u2")
    ids[:, 0] = np.concatenate(skin_indices)
    weights = np.zeros((start, 4), dtype="u1")
    weights[:, 0] = 255
    attributes = {
        "POSITION": buffer.add(np.vstack(positions), _FLOAT, "VEC3", target=_ARRAY, bounds=True),
        "NORMAL": buffer.add(np.vstack(normals), _FLOAT, "VEC3", target=_ARRAY),
        "COLOR_0": buffer.add(np.vstack(colors), _USHORT, "VEC4", target=_ARRAY, normalized=True),
        "JOINTS_0": buffer.add(ids, _UBYTE if len(joints) <= 256 else _USHORT, "VEC4", target=_ARRAY),
        "WEIGHTS_0": buffer.add(weights, _UBYTE, "VEC4", target=_ARRAY, normalized=True),
    }
    indices = np.concatenate(triangles).reshape(-1)
    index_type = _USHORT if indices.max() < 65535 else _UINT
    return {"attributes": attributes, "indices": buffer.add(indices, index_type, "SCALAR", target=_ELEMENTS),
            "material": 0, "mode": 4}


def _quaternion(item):
    if "q" not in item:
        return matrix_quaternion(rotation(item.get("r", (0, 0, 0))))
    q = np.asarray(item["q"], dtype=float)
    length = np.linalg.norm(q)
    if q.shape != (4,) or not np.isfinite(length) or length < 1e-10:
        raise ValueError("Animation quaternions must contain four finite xyzw components")
    return q / length


def _animation(name, times, poses, joints, buffer):
    times = np.asarray(times, dtype="<f4")
    if (times.ndim != 1 or not len(times) or len(times) != len(poses)
            or not np.isfinite(times).all() or times[0] < 0 or np.any(np.diff(times) <= 0)):
        raise ValueError("Animation times must be increasing, non-negative seconds with one pose per sample")
    input_accessor = buffer.add(times, _FLOAT, "SCALAR", bounds=True)
    samplers, channels = [], []

    def channel(node_index, prop, values):
        output = buffer.add(values, _FLOAT, "VEC4" if prop == "rotation" else "VEC3")
        channels.append({"sampler": len(samplers), "target": {"node": node_index, "path": prop}})
        samplers.append({"input": input_accessor, "output": output, "interpolation": "LINEAR"})

    for idx, joint in enumerate(joints):
        frames = [pose.get(joint, {}) for pose in poses]
        offset = np.asarray(JOINTS[joint][1])
        translations = offset + np.asarray([key.get("t", (0, 0, 0)) for key in frames])
        scales = np.asarray([key.get("s", (1, 1, 1)) for key in frames])
        rotations = np.asarray([_quaternion(key) for key in frames])
        # q and -q describe the same rotation. Choose a continuous representation
        # so a player interpolating between samples always takes the short arc.
        for k in range(1, len(rotations)):
            if np.dot(rotations[k-1], rotations[k]) < 0:
                rotations[k] *= -1
        if not np.allclose(translations, offset, rtol=0, atol=1e-8):
            channel(idx, "translation", translations)
        if not np.allclose(np.abs(rotations[:, 3]), 1, rtol=0, atol=1e-12):
            channel(idx, "rotation", rotations)
        if not np.allclose(scales, 1, rtol=0, atol=1e-8):
            channel(idx, "scale", scales)

    if not channels:
        channel(0, "translation", np.repeat([JOINTS[joints[0]][1]], len(times), axis=0))
    return {"name": name, "samplers": samplers, "channels": channels}


def save_glb(path, model, animation_name, times, poses):
    """Save rigidly skinned solids, their joint hierarchy and one playable animation."""
    path = Path(path)
    joints = list(JOINTS)
    bind = transforms({})
    buffer = _Buffer()
    primitive = _geometry(model, joints, bind, buffer)
    # glTF stores matrices column-major. Each takes a rest/world vertex back
    # into its own joint-local coordinates before applying the animated joint.
    inverse_bind = np.stack([np.linalg.inv(bind[j]) for j in joints]).transpose(0, 2, 1).reshape(-1, 16)
    matrix_accessor = buffer.add(inverse_bind, _FLOAT, "MAT4")
    animation = _animation(animation_name, times, poses, joints, buffer)

    nodes = [{"name": joint, "translation": list(JOINTS[joint][1])} for joint in joints]
    roots = []
    for index, joint in enumerate(joints):
        parent = JOINTS[joint][0]
        if parent is None:
            roots.append(index)
        else:
            nodes[joints.index(parent)].setdefault("children", []).append(index)
    mesh_index = len(nodes)
    nodes.append({"name": path.stem, "mesh": 0, "skin": 0})
    doc = {"asset": {"version": "2.0", "generator": "后会狼人杀角色工坊"},
           "scene": 0, "scenes": [{"nodes": roots + [mesh_index]}], "nodes": nodes,
           "skins": [{"name": "角色骨架", "joints": list(range(len(joints))),
                      "skeleton": joints.index("root"), "inverseBindMatrices": matrix_accessor}],
           "meshes": [{"name": path.stem, "primitives": [primitive]}],
           "materials": [{"name": "哑光软胶", "pbrMetallicRoughness": {
               "baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": .76}}],
           "animations": [animation], "accessors": buffer.accessors,
           "bufferViews": buffer.views, "buffers": [{"byteLength": len(buffer.data)}]}

    encoded = json.dumps(doc, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
    encoded += b" " * (-len(encoded) % 4)
    buffer.data.extend(b"\0" * (-len(buffer.data) % 4))
    length = 12 + 8 + len(encoded) + 8 + len(buffer.data)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, suffix=".part", delete=False) as stream:
        temp = Path(stream.name)
        try:
            stream.write(struct.pack("<4sII", b"glTF", 2, length))
            stream.write(struct.pack("<I4s", len(encoded), b"JSON"))
            stream.write(encoded)
            stream.write(struct.pack("<I4s", len(buffer.data), b"BIN\0"))
            stream.write(buffer.data)
        except BaseException:
            stream.close()
            temp.unlink(missing_ok=True)
            raise
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)

