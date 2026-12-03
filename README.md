# Color Converter

Convert any CSS color into every other CSS format at once, with gamut mapping, OKLCH shade scales and a quick contrast check. Vanilla HTML, CSS and JavaScript: no dependencies, no build step, works offline as an installable PWA.

**Live → [afonsobranco.github.io/color-converter](https://afonsobranco.github.io/color-converter/)**

## Features

- **One input for everything**: HEX (3, 4, 6 or 8 digits, `#` optional), `rgb()`/`rgba()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color(display-p3 …)`, CSS named colors and Tailwind v4 names (`blue-500`, `bg-slate-900`, `red-500/50`)
- **Every output at once**, each with a copy button: HEX, RGB, HSL, HWB, LAB, LCH, OKLAB, OKLCH, Display P3, the nearest Tailwind color with its ΔE, and a CSS custom property line
- **Real CSS Color 4 math**: conversions go through CIE XYZ with the spec's matrices and transfer functions; nothing is read back from computed styles
- **Gamut warnings**: colors outside sRGB are flagged, shown side by side with their CSS gamut-mapped version (OKLCH chroma reduction), with a one-click "use mapped"
- **Sliders** for OKLCH and HSL with live gradient tracks, plus alpha everywhere and the native color picker
- **Shade scale**: 50–950 built in OKLCH around your color, exportable as CSS variables, a Tailwind `@theme` block or JSON, in OKLCH or HEX
- **Contrast**: WCAG 2 ratios for white and black text, with a link to the full [Contrast Checker](https://afonsobranco.github.io/contrast-checker/)
- **History and sharing**: recent colors are kept in `localStorage`, and the URL hash always holds the current color (`#3b82f6`, `#oklch(0.7_0.4_150)`)
- Light and dark themes (follows the system, with a remembered manual toggle), works at phone width, keyboard and screen-reader friendly

## Run locally

Any static server works, for example:

```bash
npx serve .
```

## Files

| File | What it does |
|---|---|
| `color.js` | Parsing, conversions, gamut mapping, contrast, nearest Tailwind and the shade scale |
| `tailwind.js` | Tailwind CSS v4.1 default palette in OKLCH |
| `named.js` | The 148 CSS named colors |
| `app.js` | UI |
| `sw.js` | Offline cache, scoped to the app's folder |

## License

MIT
