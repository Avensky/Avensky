"""Filter only the approved image slots for each driving representation."""
from io import BytesIO

import numpy as np
from PIL import Image

from ninja_drive_maps import DECODE, THRESHOLDS, reduce_map, require


# One lower mip for selected body, interior and engine maps only.
ROAD_MAPS = {
    ("m3", 5): ((2134, 2134), "image/png", "blend"),
    ("spec_c", 0): ((2048, 2048), "image/png", "color"),
    ("spoon", 10): ((2048, 2048), "image/png", "blend"),
    ("rubicon", 14): ((2048, 2048), "image/jpeg", "color"),
    ("rubicon", 25): ((2048, 2048), "image/png", "mask"),
    ("sport_s", 56): ((2048, 2048), "image/png", "mask"),
}


def layout(name, index):
    if (name, index) in ROAD_MAPS:
        return ROAD_MAPS[name, index]
    if name == "zx6r":
        role = ("mask", "normal", "linear", "emissive", "color", "normal",
                "linear", "mask", "normal", "linear", "color", "normal", "linear")[index]
        return (4096, 4096), "image/png", role
    if name == "harlows":
        if index in (12, 13):
            return (4096, 4096), "image/jpeg", "color"
        return {18:(2134,2134), 20:(1600,3200), 22:(2134,2134), 28:(4096,4096)}[index], "image/png", "blend"
    require(name == "ae86" and index == 12, "unknown image")
    return (4268, 4268), "image/png", "blend"


def footprint(source, target):
    """Exact interval overlaps, in units of 1/target of a source pixel."""
    require(0 < target <= source <= 3 * target, "filter size")
    lo = np.arange(target, dtype=np.int64) * source
    hi = lo + source
    pos = lo[:, None] // target + np.arange(4)
    weights = np.maximum(0, np.minimum(hi[:, None], (pos + 1) * target)
                         - np.maximum(lo[:, None], pos * target))
    require(np.all(weights.sum(axis=1) == source), "area")
    return np.minimum(pos, source-1), weights


def area_rgba(pixels, size):
    """Area average odd-sized artwork in linear light, weighted by alpha."""
    height, width, channels = pixels.shape
    w, h = size
    require(channels == 4, "expected RGBA")
    xs, xw = footprint(width, w)
    ys, yw = footprint(height, h)
    out = np.empty((h, w, 4), dtype=np.uint8)
    for start in range(0, h, 48):
        rows = slice(start, start+48)
        first, last = ys[start,0], ys[rows][-1,-1]
        strip = pixels[first:last+1]
        premul = np.empty(strip.shape, dtype=np.float64)
        premul[..., 3] = strip[..., 3]
        premul[..., :3] = DECODE[strip[..., :3]] * strip[..., 3:4]
        across = np.zeros((len(strip), w, 4), dtype=np.float64)
        for k in range(4):
            if xw[:, k].any():
                across += premul[:, xs[:, k]] * xw[None, :, k, None]
        total = np.zeros((len(ys[rows]), w, 4), dtype=np.float64)
        for k in range(4):
            if yw[rows, k].any():
                total += across[ys[rows, k]-first] * yw[rows, k, None, None]
        rgb = total[..., :3] / np.maximum(1, total[..., 3:4])
        out[rows, :, :3] = np.searchsorted(THRESHOLDS, rgb, side="right")
        out[rows, :, 3] = np.floor(total[..., 3] / (height*width) + .5)
    return out


def preserve_mask(alpha, small, threshold):
    """Keep the original visible fraction to the nearest target pixel.

    Move only mixed edge samples across the cutoff. Prefer the nearest alpha
    codes, spacing ties throughout the image rather than biasing one edge.
    """
    require(1 <= threshold <= 255 and alpha.size == 4*small.size, "cutout scale")
    old = int(np.count_nonzero(alpha >= threshold))
    goal = (old + 2) // 4
    diff = goal - int(np.count_nonzero(small >= threshold))
    if diff:
        codes = range(threshold-1, 0, -1) if diff > 0 else range(threshold, 255)
        hist = np.bincount(small.ravel(), minlength=256)
        needed = abs(diff)
        for code in codes:
            count = int(hist[code])
            if not count:
                continue
            selected = np.flatnonzero(small == code)
            if needed < count:
                selected = selected[((2*np.arange(needed)+1)*count)//(2*needed)]
            small.flat[selected] = threshold if diff > 0 else threshold-1
            needed -= len(selected)
            if not needed:
                break
    new = int(np.count_nonzero(small >= threshold))
    require(abs(old - 4*new) <= 2, "coverage mismatch")
    return [threshold, old, new]


def convert(raw, name, index, masks):
    (width, height), mime, kind = layout(name, index)
    target = (1024, 2048) if (width, height) == (1600, 3200) else (2048, 2048)
    if (name, index) in ROAD_MAPS:
        target = (1024, 1024)
    fmt = "JPEG" if mime == "image/jpeg" else "PNG"
    mode = "RGBA" if kind in ("mask", "blend") else "RGB"
    with Image.open(BytesIO(raw), formats=[fmt]) as image:
        require(image.size == (width, height) and image.mode == mode and not getattr(image, "is_animated", False)
                and "transparency" not in image.info and image.getexif().get(274, 1) == 1, "format")
        profile = image.info.get("icc_profile")
        if kind in ("linear", "normal"):
            reduced = reduce_map(np.asarray(image), kind)
            if kind == "normal":
                lengths = np.linalg.norm(reduced.astype(np.float32) / 127.5 - 1, axis=2)
                require(np.max(np.abs(lengths-1)) < .007, "normal precision")
        elif kind in ("mask", "blend"):
            rgba = np.asarray(image)
            if (width, height) == (target[0]*2, target[1]*2):
                reduced = reduce_map(rgba, "blend")
            else:
                reduced = area_rgba(rgba, target)
            if kind == "mask":
                masks[str(index)] = preserve_mask(rgba[..., 3], reduced[..., 3], 128)
            else:
                require(abs(float(rgba[..., 3].mean()) - float(reduced[..., 3].mean())) <= .501,
                        "alpha precision")
        else:
            reduced = reduce_map(np.asarray(image.convert("RGBA")), kind)[..., :3]
    options = dict(quality=95, subsampling=0, optimize=True) if fmt == "JPEG" else dict(compress_level=9)
    stream = BytesIO()
    Image.fromarray(reduced).save(stream, format=fmt, icc_profile=profile, **options)
    data = stream.getvalue()
    with Image.open(BytesIO(data), formats=[fmt]) as decoded:
        require(decoded.size == target and decoded.mode == mode and decoded.info.get("icc_profile") == profile,
                "encoded format")
        if fmt == "JPEG":
            error = np.abs(np.asarray(decoded).astype(np.int16) - reduced)
            require(error.mean() < 2.5 and np.mean(error > 16) < .005, "JPEG precision")
        else:
            require(np.array_equal(np.asarray(decoded), reduced), "PNG round trip")
    return data
