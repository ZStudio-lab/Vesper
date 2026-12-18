# Vesper Brand Assets

Official logo asset pack based on the cleaned **Vesper mark** (wing / sail / V with cutout slats).

## Brand colors

| Token | Hex | Use |
|---|---|---|
| Ink | `#141413` | Mark on light surfaces |
| Cream | `#FAF9F5` | Mark on coral / dark surfaces |
| Coral | `#D97757` | Brand accent, mark on dark surfaces |
| Icon gradient | `#E48463` → `#C86342` | App icons, social preview |
| OSS green | `#3FB950` | License/source badges |

## Logo rules

- **Primary mark:** detailed slats. Use at **≥ 32 px** on screen or **≥ 12 mm** in print.
- **Compact mark:** 3-slat version for **16–32 px** favicons, small UI, and notification icons.
- **Clear space:** leave at least the height of the outer wing stroke (about 12% of the mark height) on all sides.
- **Safe area:** for adaptive/maskable icons, keep the mark inside the central 66/108 dp area (about 61% of the canvas).
- **Do not:** distort, recolor gradients onto the mark, add drop shadows to the mark itself, or place the detailed ink mark on a dark background.

## Folder guide

```
branding/
├─ svg/                  Vector masters (currentColor, ink, cream, coral, compact, icons, lockups, social)
├─ png/                  Transparent master PNGs (1024 / 2048, app icons, lockups)
├─ windows/              icon.ico (16–256 px) + individual icon-*.png sizes
├─ android/
│  ├─ mipmap-*/          Legacy launcher icons: 48, 72, 96, 144, 192 px
│  ├─ adaptive/          Foreground, background, monochrome: 108, 162, 216, 324, 432 px
│  ├─ notification/      Status/notification silhouette: 24, 36, 48, 72, 96 px
│  └─ play-icon-512.png  512×512 store icon
└─ web/                  favicon.ico, 16/32/48 PNGs, apple-touch-icon 180, PWA 192/512,
                         maskable 512, site.webmanifest, OG 1200×630, GitHub 1280×640
```

## Recommended mapping

| Target | Source file |
|---|---|
| Windows installer / app / tray | `windows/icon.ico`, `windows/icon-256.png` |
| Electron-builder | `png/vesper-app-icon-1024.png` |
| Android legacy launcher | `android/mipmap-*/ic_launcher*.png` |
| Android adaptive icon | `android/adaptive/{foreground,background,monochrome}-*.png` |
| Android notification | `android/notification/ic_stat_vesper-*.png` |
| Website favicon | `web/favicon.ico`, `web/favicon-*.png` |
| Website PWA / touch | `web/apple-touch-icon-180x180.png`, `web/icon-*.png`, `web/site.webmanifest` |
| Social preview | `web/og-image-1200x630.png`, `web/github-social-1280x640.png` |
| In-app / docs | `svg/vesper-mark*.svg`, `svg/vesper-lockup-*.svg`, `png/vesper-app-icon-*.png` |

## Technical notes

- All vector masters use real cutouts (mask-based), not white overlay rectangles, so they work on any background.
- Master mark is optically centered in a square 1000×1000 viewBox; app icons use the coral-to-terracotta gradient from Vesper's existing icon system.
- Generated PNGs are transparent except full-bleed app/PWA/social images.
