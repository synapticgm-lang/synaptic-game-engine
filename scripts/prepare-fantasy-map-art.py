#!/usr/bin/env python3
"""Cut out and compress the approved Fantasy map art pack for the web client."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SRC = Path("/cursor/stores/bot/synapticgm-map-art-pack/polish")
MOCK_WORLD = Path("/cursor/stores/bot/synapticgm-map-art-pack/approved-mockups/mockup-fantasy-world.jpg")
MOCK_TOWN = Path("/cursor/stores/bot/synapticgm-map-art-pack/approved-mockups/mockup-fantasy-town-v3.jpg")
OUT = Path(__file__).resolve().parents[1] / "public" / "assets" / "maps" / "fantasy"


def polish_path(name: str) -> Path:
    white = SRC / f"{name}-white.png"
    return white if white.exists() else SRC / f"{name}.png"


def save_webp(im: Image.Image, name: str, quality: int = 82) -> dict:
    path = OUT / name
    im.save(path, "WEBP", quality=quality, method=6)
    return {"file": name, "width": im.width, "height": im.height, "bytes": path.stat().st_size}


def trim_alpha(im: Image.Image, pad: int = 2, thresh: int = 28) -> Image.Image:
    im = im.convert("RGBA")
    bbox = im.getchannel("A").point(lambda v: 255 if v > thresh else 0).getbbox()
    if not bbox:
        return im
    x0, y0, x1, y1 = bbox
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))


def fit(im: Image.Image, max_side: int) -> Image.Image:
    im = im.copy()
    im.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    return im


def rgba_from_mask(rgb: np.ndarray, obj: np.ndarray) -> Image.Image:
    alpha = ndimage.gaussian_filter(obj.astype(np.float32), 0.8)
    out = Image.fromarray(np.dstack([rgb, np.clip(alpha * 255, 0, 255)]).astype(np.uint8), "RGBA")
    return trim_alpha(out, 3, 40)


def town_roof_cutout(name: str, im: Image.Image) -> Image.Image:
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    lum = a.mean(axis=2)
    if name == "ft-roof-house-v2":
        obj = (a[..., 0] - a[..., 2]) > 78
        obj = ndimage.binary_closing(obj, iterations=5)
        obj = ndimage.binary_opening(obj, iterations=4)
        wall = Image.new("L", im.size, 0)
        ImageDraw.Draw(wall).polygon(
            [
                (224, 685), (778, 680), (774, 708), (762, 724),
                (550, 730), (535, 726), (525, 730), (480, 728),
                (450, 731), (255, 727), (232, 720),
            ],
            fill=255,
        )
        obj |= np.asarray(wall) > 0
    elif name == "ft-roof-keep-v2":
        mask = Image.new("L", im.size, 0)
        d = ImageDraw.Draw(mask)
        d.polygon([(x * 1024, y * 1024) for x, y in [(.25, .16), (.75, .16), (.735, .85), (.265, .85)]], fill=255)
        for bounds in [(.234, .105, .362, .275), (.65, .105, .775, .30), (.234, .735, .365, .883), (.645, .735, .778, .882)]:
            x0, y0, x1, y1 = [v * 1024 for v in bounds]
            d.ellipse((x0, y0, x1, y1), fill=255)
        obj = np.asarray(mask) > 127
        # Drop the cool grey cast shadow that sits outside the stone walls.
        sat = (a.max(axis=2) - a.min(axis=2)) / np.maximum(a.max(axis=2), 1)
        shadow = (sat < 0.18) & (a[..., 2] + 6 > a[..., 0]) & (lum > 95) & (lum < 185)
        obj &= ~shadow
        bottom = Image.new("L", im.size, 0)
        ImageDraw.Draw(bottom).polygon(
            [(350, 835), (675, 835), (675, 866), (535, 869), (530, 875), (500, 875), (495, 869), (350, 870)],
            fill=255,
        )
        obj |= np.asarray(bottom) > 0
    else:
        barrier = ndimage.binary_closing(lum < 130, iterations=2)
        labels, _ = ndimage.label(~barrier)
        ids = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
        obj = ~np.isin(labels, ids[ids != 0])
    obj = ndimage.binary_fill_holes(obj)
    if name == "ft-roof-shop-v2":
        obj = ndimage.binary_opening(obj, iterations=5)
    labels, n = ndimage.label(obj)
    if n:
        sizes = np.bincount(labels.ravel())
        sizes[0] = 0
        obj = labels == sizes.argmax()
    return rgba_from_mask(a, obj)


def bed_cutout(im: Image.Image) -> Image.Image:
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    right = [
        (850, 0), (850, 150), (835, 190), (820, 195), (797, 195),
        (790, 250), (788, 300), (795, 350), (808, 400), (811, 450),
        (812, 490), (804, 530), (800, 580), (800, 630), (804, 680),
        (799, 730), (800, 780), (807, 830), (807, 880), (795, 915),
        (822, 925), (830, 950), (828, 985), (807, 1010), (790, 1024),
    ]
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).polygon([(0, 0)] + right + [(0, 1024)], fill=255)
    barrier = ndimage.binary_closing(a.mean(axis=2) < 85, iterations=2)
    labels, _ = ndimage.label(~barrier)
    ids = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    obj = ndimage.binary_fill_holes(~np.isin(labels, ids[ids != 0]))
    obj &= np.asarray(mask) > 0
    labels, n = ndimage.label(obj)
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    obj = labels == sizes.argmax()
    return rgba_from_mask(a, obj)


def cutout(name: str) -> Image.Image:
    im = Image.open(polish_path(name)).convert("RGB")
    if name == "in-prop-bed":
        return bed_cutout(im)
    if name.startswith("ft-roof-") and name.endswith("-v2"):
        return town_roof_cutout(name, im)
    if name == "in-prop-hearth":
        # The sheet stacks two hearths; keep the upper L-shaped fireplace.
        im = im.crop((0, 0, im.width, 640))
    if name == "in-prop-table-round":
        im = im.crop((100, 100, im.width - 100, im.height - 100))
    a = np.asarray(im).astype(np.float32)
    b = 16
    border = np.concatenate(
        [a[:b].reshape(-1, 3), a[-b:].reshape(-1, 3), a[:, :b].reshape(-1, 3), a[:, -b:].reshape(-1, 3)]
    )
    bg = np.median(border, axis=0)
    diff = np.abs(a - bg).max(axis=2)
    similar = (diff < 38) | ((a.min(axis=2) > 232) & ((a.max(axis=2) - a.min(axis=2)) < 24))
    interior = name.startswith("in-prop-")
    if interior:
        mx, mn = a.max(axis=2), a.min(axis=2)
        sat = (mx - mn) / np.maximum(mx, 1)
        lum = a.mean(axis=2)
        similar |= (sat < 0.30) & (lum > 85)
        if name == "in-prop-stairs":
            similar |= (lum > 125) & (sat < 0.48)
        if name == "in-prop-hearth":
            similar |= (lum > 190) & (a[..., 2] > 145)
        if name in ("in-prop-table-round", "in-prop-barrels-crates"):
            similar |= (sat < 0.38) & (lum > 65)
    labels, _ = ndimage.label(similar)
    edge_ids = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    outside = np.isin(labels, edge_ids[edge_ids != 0])
    obj = ~outside
    if interior:
        holes = similar & obj
        hl, hn = ndimage.label(holes)
        if hn:
            hs = np.bincount(hl.ravel())
            remove = hs > 180
            remove[0] = False
            if name != "in-prop-bed":
                obj &= ~remove[hl]
        obj = ndimage.binary_opening(obj, iterations=2)
    obj = ndimage.binary_opening(obj, iterations=1)
    labs, n = ndimage.label(obj)
    if n:
        sizes = np.bincount(labs.ravel())
        keep = sizes >= max(120, a.shape[0] * a.shape[1] * (0.002 if interior else 0.0005))
        keep[0] = False
        obj = keep[labs]
    if not interior:
        obj = ndimage.binary_fill_holes(obj)
    else:
        filled = ndimage.binary_fill_holes(obj)
        holes = filled & ~obj
        hl, hn = ndimage.label(holes)
        hs = np.bincount(hl.ravel())
        small = hs <= 180
        small[0] = False
        obj |= small[hl]
    if name in ("in-prop-barrels-crates", "in-prop-stairs", "in-prop-table-round"):
        yy, xx = np.mgrid[0 : a.shape[0], 0 : a.shape[1]]
        if name == "in-prop-stairs":
            obj &= ~((xx > 540) & (yy > 665) & (a.mean(axis=2) > 95))
        if name == "in-prop-barrels-crates":
            mx, mn = a.max(axis=2), a.min(axis=2)
            dull = ((mx - mn) / np.maximum(mx, 1) < 0.55) & (a.mean(axis=2) > 75) & (a.mean(axis=2) < 180)
            lab, _ = ndimage.label(dull | ~obj)
            ids = np.unique(lab[~obj])
            obj &= ~np.isin(lab, ids[ids != 0])
        if name == "in-prop-table-round":
            obj = ndimage.binary_opening(obj, iterations=2)
    return rgba_from_mask(a, obj)


def seamless(name: str, size: int) -> Image.Image:
    im = Image.open(polish_path(name)).convert("RGB")
    if name == "in-floor-boards-v2":
        im = im.crop((84, 0, 943, im.height))
        a = np.asarray(im).astype(np.uint8)
        row = np.concatenate([a, a[:, ::-1]], axis=1)
        both = np.concatenate([row, row[::-1]], axis=0)
        return Image.fromarray(both).resize((size, size), Image.Resampling.LANCZOS)
    m = int(min(im.size) * 0.025)
    im = im.crop((m, m, im.width - m, im.height - m)).resize((size, size), Image.Resampling.LANCZOS)
    a = np.asarray(im).astype(np.float32)
    shifted = np.roll(a, (size // 2, size // 2), axis=(0, 1))
    t = np.arange(size, dtype=np.float32)
    d = np.minimum(t, size - 1 - t) / (size * 0.16)
    w = np.clip(d, 0, 1)
    w = w * w * (3 - 2 * w)
    mask = np.minimum(w[:, None], w[None, :])[..., None]
    return Image.fromarray(np.clip(a * mask + shifted * (1 - mask), 0, 255).astype(np.uint8))


def feather_alpha(im: Image.Image, radius: float = 7.0) -> Image.Image:
    """Fade stamp edges so no rectangular plate survives compositing."""
    a = np.asarray(im.convert("RGBA")).copy()
    alpha = a[..., 3].astype(np.float32) / 255.0
    solid = alpha > 0.18
    if not solid.any():
        return im
    dist = ndimage.distance_transform_edt(solid)
    fade = np.clip(dist / max(1.0, radius), 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    a[..., 3] = np.clip(alpha * fade * 255, 0, 255).astype(np.uint8)
    return trim_alpha(Image.fromarray(a), 2, 18)


def key_against(im: Image.Image, mode: str) -> Image.Image:
    rgb = np.asarray(im.convert("RGB")).astype(np.float32)
    if mode == "parchment":
        parchment = (rgb[..., 0] > 145) & (rgb[..., 1] > 105) & (rgb[..., 2] < 145) & (rgb[..., 0] > rgb[..., 2] + 28)
        obj = ~parchment
    elif mode == "sea":
        lum = rgb.mean(axis=2)
        sat = (rgb.max(axis=2) - rgb.min(axis=2)) / np.maximum(rgb.max(axis=2), 1)
        # Compass and corner ink is dark sepia. Sea is cooler and lighter; land is warm tan.
        ink = (lum < 118) & (sat > 0.08) & (rgb[..., 0] + 8 >= rgb[..., 2])
        obj = ink
    elif mode == "forest":
        lum = rgb.mean(axis=2)
        var = ndimage.uniform_filter(lum ** 2, 5) - ndimage.uniform_filter(lum, 5) ** 2
        border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
        plate = np.median(border, axis=0)
        near_plate = np.abs(rgb - plate).max(axis=2) < 28
        parch = (rgb[..., 0] > 145) & (rgb[..., 1] > 108) & (rgb[..., 2] < 155) & (rgb[..., 0] > rgb[..., 2] + 22)
        canopy = ((rgb[..., 1] + 4 >= rgb[..., 0]) & (rgb[..., 1] > rgb[..., 2] + 8) & (lum < 128)) | (lum < 52) | ((var > 48) & (lum < 110))
        obj = canopy & ~near_plate & ~parch
        river = (rgb[..., 2] > rgb[..., 1] + 8) & (rgb[..., 2] > rgb[..., 0]) & (lum < 120)
        obj &= ~river
        obj = ndimage.binary_opening(obj, iterations=1)
        obj = ndimage.binary_closing(obj, iterations=2)
    elif mode == "mountain":
        lum = rgb.mean(axis=2)
        border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
        plate = np.median(border, axis=0)
        near_plate = np.abs(rgb - plate).max(axis=2) < 26
        tan = (lum > 112) & (rgb[..., 0] > 132) & (rgb[..., 0] > rgb[..., 2] + 22)
        ink = (lum < 108) | ((lum < 128) & (rgb[..., 0] < rgb[..., 1] + 18) & ~tan)
        obj = ink & ~near_plate & ~tan
        dark = lum < 96
        near = ndimage.binary_dilation(dark, iterations=3)
        obj &= near | (lum < 100)
        obj = ndimage.binary_closing(obj, iterations=1)
    elif mode == "tree":
        # Round town canopies are darker green than the olive ground.
        lum = rgb.mean(axis=2)
        obj = (rgb[..., 1] > rgb[..., 0] - 2) & (rgb[..., 1] > rgb[..., 2] + 10) & (lum < 148) & (rgb[..., 2] < 120)
    elif mode == "well":
        # Stone ring and water sit on pale cobbles; drop the cobble field and the red pin.
        lum = rgb.mean(axis=2)
        cobble = (rgb[..., 0] > 158) & (rgb[..., 1] > 138) & (rgb[..., 2] > 100) & (lum > 152)
        pin = (rgb[..., 0] > 150) & (rgb[..., 0] > rgb[..., 1] + 40) & (rgb[..., 0] > rgb[..., 2] + 40)
        obj = ~(cobble | pin) & (lum < 190)
    else:
        obj = rgb.mean(axis=2) < 150
    obj = ndimage.binary_opening(obj, iterations=1)
    obj = ndimage.binary_closing(obj, iterations=1)
    if mode in ("tree", "well"):
        obj = ndimage.binary_fill_holes(obj)
    labels, n = ndimage.label(obj)
    if n:
        sizes = np.bincount(labels.ravel())
        sizes[0] = 0
        # Keep substantial ink, drop specks and stray labels.
        if mode == "sea":
            obj = labels == sizes.argmax()
        else:
            keep = sizes >= max(40, sizes.max() * 0.04)
            keep[0] = False
            obj = keep[labels]
    cut = rgba_from_mask(rgb, obj)
    if mode in ("forest", "mountain", "tree"):
        return feather_alpha(cut, 8.0 if mode != "tree" else 4.0)
    return cut


def extract(mock: Image.Image, box: tuple[int, int, int, int], mode: str) -> Image.Image:
    return key_against(mock.crop(box), mode)


def clean_pine(im: Image.Image) -> Image.Image:
    """Drop the tan ground scribble so the pine cluster sits cleanly on parchment."""
    a = np.asarray(im.convert("RGBA")).copy()
    rgb = a[..., :3].astype(np.float32)
    green = (rgb[..., 1] > rgb[..., 0] + 10) & (rgb[..., 1] > rgb[..., 2] + 6) & (rgb[..., 1] > 40)
    trunk = (rgb[..., 0] > 55) & (rgb[..., 0] < 140) & (rgb[..., 1] < 85) & (rgb[..., 2] < 70) & (rgb[..., 0] > rgb[..., 2] + 12)
    # Keep trunks only when they sit under the canopy, not the ground scribble.
    near_green = ndimage.binary_dilation(green, iterations=6)
    keep = green | (trunk & near_green)
    keep = ndimage.binary_closing(keep, iterations=1)
    keep = ndimage.binary_opening(keep, iterations=1)
    a[..., 3] = np.where(keep, a[..., 3], 0)
    return trim_alpha(Image.fromarray(a), 2, 24)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*"):
        if old.is_file():
            old.unlink()
    manifest = {"skin": "fantasy", "base": "/assets/maps/fantasy", "assets": {}}

    textures = {
        "parchment": "in-bg-aged-paper",
        "cobbles": "ft-tile-cobbles-v2",
        "floor-boards": "in-floor-boards-v2",
        "floor-flagstone": "in-floor-flagstone-v2",
    }
    for key, src in textures.items():
        manifest["assets"][key] = {**save_webp(seamless(src, 512), f"{key}.webp", 80), "kind": "texture"}

    stamps = {
        "stamp-pine-forest": "fp-stamp-pine-forest",
        "stamp-hills": "fp-stamp-hills",
        "stamp-sea-monster": "fp-stamp-sea-monster",
        "prop-bar": "in-prop-bar-counter",
        "prop-barrels": "in-prop-barrels-crates",
        "prop-bed": "in-prop-bed",
        "prop-forge": "in-prop-forge-anvil",
        "prop-hearth": "in-prop-hearth",
        "prop-shop": "in-prop-shop-counter",
        "prop-stairs": "in-prop-stairs",
        "prop-table": "in-prop-table-round",
        "prop-garden": "ft-prop-hedges-garden-v2",
        "roof-tavern": "ft-roof-tavern-v2",
        "roof-blacksmith": "ft-roof-blacksmith-v2",
        "roof-house": "ft-roof-house-v2",
        "roof-house-alt": "ft-roof-house-alt-v2",
        "roof-shop": "ft-roof-shop-v2",
        "roof-temple": "ft-roof-temple-v2",
        "roof-keep": "ft-roof-keep-v2",
    }
    for key, src in stamps.items():
        art = cutout(src)
        if key == "stamp-pine-forest":
            art = feather_alpha(clean_pine(art), 6.0)
        if key == "stamp-hills":
            art = feather_alpha(art, 8.0)
        manifest["assets"][key] = {**save_webp(fit(art, 512), f"{key}.webp", 84), "kind": "stamp"}

    world = Image.open(MOCK_WORLD).convert("RGB")
    extracted = {
        "ornament-compass": ((1048, 588, 1218, 748), "sea"),
        "ornament-corner": ((22, 22, 158, 158), "sea"),
        "stamp-mountain": ((455, 105, 640, 205), "mountain"),
        "stamp-mountain-range": ((700, 85, 900, 225), "mountain"),
        "stamp-forest": ((470, 230, 700, 400), "forest"),
        "stamp-town": ((328, 528, 418, 588), "parchment"),
        "stamp-castle": ((705, 318, 825, 400), "parchment"),
        "stamp-tower": ((278, 276, 334, 334), "parchment"),
    }
    for key, (box, mode) in extracted.items():
        manifest["assets"][key] = {
            **save_webp(fit(extract(world, box, mode), 384), f"{key}.webp", 86),
            "kind": "stamp",
            "source": "approved-mockup-fantasy-world",
        }

    town = Image.open(MOCK_TOWN).convert("RGB")
    # Round canopy trees and the market well are painted in the approved town mockup.
    town_bits = {
        "prop-tree": ((426, 105, 490, 160), "tree"),
        "prop-well": ((628, 338, 722, 432), "well"),
    }
    for key, (box, mode) in town_bits.items():
        manifest["assets"][key] = {
            **save_webp(fit(extract(town, box, mode), 256), f"{key}.webp", 86),
            "kind": "stamp",
            "source": "approved-mockup-fantasy-town",
        }

    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    total = sum(p.stat().st_size for p in OUT.glob("*.webp"))
    print(f"wrote {len(list(OUT.glob('*.webp')))} webp files, {total / 1024:.0f} KiB")


if __name__ == "__main__":
    main()
