"""Sample the restricted EEVEE node graphs used by the Summer Sweetheart grooms."""

from colorsys import hsv_to_rgb, rgb_to_hsv

import numpy as np


def sample_group(surface_link, length, variation):
    group = surface_link.from_node
    output = next(
        n
        for n in group.node_tree.nodes
        if n.type == "GROUP_OUTPUT" and n.is_active_output
    )
    shader = (
        next(
            s
            for s in output.inputs
            if s.identifier == surface_link.from_socket.identifier
        )
        .links[0]
        .from_node
    )

    def value(socket):
        if not socket.is_linked:
            return np.asarray(socket.default_value, dtype=float)
        link = socket.links[0]
        node = link.from_node
        if node.type == "GROUP_INPUT":
            return value(
                next(
                    s
                    for s in group.inputs
                    if s.identifier == link.from_socket.identifier
                )
            )
        if node.type == "HAIR_INFO":
            return {"Intercept": length, "Random": variation}[link.from_socket.name]
        if node.type == "VALTORGB":
            return np.asarray(node.color_ramp.evaluate(value(node.inputs["Fac"])))
        if node.type == "HUE_SAT":
            base = value(node.inputs["Color"])[:3]
            h, s, v = rgb_to_hsv(*base)
            tint = hsv_to_rgb(
                (h + value(node.inputs["Hue"]) - 0.5) % 1.0,
                np.clip(s * value(node.inputs["Saturation"]), 0, 1),
                v * value(node.inputs["Value"]),
            )
            return np.r_[
                base + value(node.inputs["Fac"]) * (np.asarray(tint) - base), 1.0
            ]
        if node.type == "MIX" and node.data_type == "RGBA":
            inputs = {
                s.name: s for s in node.inputs if s.enabled and not s.is_unavailable
            }
            a, b = value(inputs["A"])[:3], value(inputs["B"])[:3]
            f = value(inputs["Factor"])
            if node.blend_type == "MULTIPLY":
                mixed = a * b
            elif node.blend_type == "COLOR":
                hue, sat, _ = rgb_to_hsv(*b)
                mixed = np.asarray(hsv_to_rgb(hue, sat, max(a))) if sat else a
            else:
                raise ValueError(f"Unsupported color blend {node.blend_type}")
            result = a + f * (mixed - a)
            return np.r_[np.clip(result, 0, 1) if node.clamp_result else result, 1.0]
        raise ValueError(f"Unsupported strand color input {node.type}")

    return np.clip(value(shader.inputs["Base Color"])[:3], 0, 1)


def bake_strand_table(surface_link):
    return np.array(
        [
            [sample_group(surface_link, t, v) for t in np.linspace(0, 1, 33)]
            for v in np.linspace(0, 1, 9)
        ]
    )


def vertex_colors(color, t, variation):
    if color.ndim == 1:
        return np.tile(np.r_[color, 1.0], (len(t), 1))
    pos = t * (color.shape[1] - 1)
    lo = np.floor(pos).astype(int)
    hi = np.minimum(lo + 1, color.shape[1] - 1)
    row = variation * (color.shape[0] - 1)
    low = int(row)
    samples = color[low] + (row - low) * (
        color[min(low + 1, len(color) - 1)] - color[low]
    )
    return np.column_stack(
        (
            samples[lo] + (pos - lo)[:, None] * (samples[hi] - samples[lo]),
            np.ones(len(t)),
        )
    )
