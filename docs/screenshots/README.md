# Screenshots

Place Pixel 9 Pro XL screenshots here with the naming convention:

```
docs/screenshots/
├── home-demo.png
├── camera-permission.png
├── camera-viewfinder.png
├── camera-barcode-detected.png
├── camera-volume-hint.png
├── camera-flash.png
├── scan-overlay.png
├── request-photo.png
├── result-hero.png
├── nutrition-tab.png
├── ingredients-tab.png
├── ingredient-sheet.png
├── radar-tab.png
├── radar-sheet.png
├── radiography-tab.png
├── profile-sheet.png
├── history-sheet.png
├── lang-toggle.png
├── offline-banner.png
└── pwa-install.png
```

## Capture Instructions (Pixel 9 Pro XL)

```bash
# On PC (PowerShell 7 / cmd.exe — NOT PowerShell 5.1):
adb shell screencap -p /sdcard/shot.png
adb pull /sdcard/shot.png ./docs/screenshots/<name>.png

# Or via chrome://inspect/#devices → inspect tab → ⋮ → Capture screenshot
```

## Naming Convention

- Lowercase, kebab-case
- Format: `<feature>-<state>.png`
- Max width: 1440px (Pixel 9 Pro XL portrait)
- Preferred: 1080×2340 (native resolution)

## Screenshot Checklist

See `README.md` → "Screenshot Checklist" section for the complete 19-shot list optimized for Pixel 9 Pro XL.