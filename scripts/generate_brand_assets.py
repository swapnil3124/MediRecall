"""Generate original emerald-green MediRecall PNG app icons and splash artwork."""

from pathlib import Path
from PIL import Image, ImageDraw

ASSETS_DIR = Path(__file__).resolve().parent.parent / "mobile-app" / "assets"
PRIMARY = (8, 127, 91, 255)       # #087F5B
PRIMARY_DARK = (6, 95, 70, 255)   # #065F46
EMERALD_ACCENT = (16, 185, 129, 255)
WHITE = (255, 255, 255, 255)
SOFT_WHITE = (255, 255, 255, 42)


def draw_shield_mark(img: Image.Image, padding_ratio: float = 0.22, with_bg: bool = True) -> Image.Image:
    w, h = img.size
    draw = ImageDraw.Draw(img, "RGBA")
    if with_bg:
        draw.rounded_rectangle([0, 0, w - 1, h - 1], radius=int(w * 0.22), fill=PRIMARY)

    cx, cy = w / 2, h / 2
    s = min(w, h) * (1 - 2 * padding_ratio)
    # Shield polygon
    shield = [
        (cx, cy - 0.50 * s),
        (cx + 0.44 * s, cy - 0.32 * s),
        (cx + 0.44 * s, cy + 0.04 * s),
        (cx + 0.24 * s, cy + 0.36 * s),
        (cx, cy + 0.52 * s),
        (cx - 0.24 * s, cy + 0.36 * s),
        (cx - 0.44 * s, cy + 0.04 * s),
        (cx - 0.44 * s, cy - 0.32 * s),
    ]
    draw.polygon(shield, fill=SOFT_WHITE, outline=WHITE, width=max(4, int(s * 0.055)))

    # Verification checkmark inside shield
    check = [
        (cx - 0.19 * s, cy + 0.02 * s),
        (cx - 0.04 * s, cy + 0.18 * s),
        (cx + 0.22 * s, cy - 0.14 * s),
    ]
    draw.line(check, fill=WHITE, width=max(6, int(s * 0.085)), joint="curve")

    # Small batch scan badge dot
    r = max(4, int(s * 0.09))
    bx, by = cx + 0.36 * s, cy - 0.36 * s
    draw.ellipse([bx - r, by - r, bx + r, by + r], fill=EMERALD_ACCENT, outline=WHITE, width=max(2, int(s * 0.03)))
    return img


def main() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    icon = draw_shield_mark(Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)), 0.18, with_bg=True)
    icon.save(ASSETS_DIR / "icon.png")

    fg = draw_shield_mark(Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)), 0.26, with_bg=False)
    fg.save(ASSETS_DIR / "android-icon-foreground.png")

    bg = Image.new("RGBA", (1024, 1024), PRIMARY)
    bg.save(ASSETS_DIR / "android-icon-background.png")

    splash = draw_shield_mark(Image.new("RGBA", (512, 512), (0, 0, 0, 0)), 0.18, with_bg=False)
    splash.save(ASSETS_DIR / "splash-icon.png")

    fav = icon.resize((48, 48), Image.Resampling.LANCZOS)
    fav.save(ASSETS_DIR / "favicon.png")
    print("Generated MediRecall brand icons in", ASSETS_DIR)


if __name__ == "__main__":
    main()
