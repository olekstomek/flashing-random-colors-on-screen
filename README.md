# flashing-random-colors-on-screen
## Attention! It flashes.

> **Photosensitivity warning:** this page shows rapidly changing colors, which can trigger seizures in people with photosensitive epilepsy.
> The page starts with a warning and **safe mode is on by default**: the color changes at most 3 times per second (the WCAG 2.3.1 threshold).

Flashing random colors from the specified color range on the screen.

![Settings dialog with RGB range sliders, safe mode and auto mode with Infinite duration and a rate of 400 ms](docs/screenshots/settings.png)

Plain JavaScript, HTML and CSS, no libraries and no build step. Open `index.html` in a browser; it works straight from disk.

## How it works
- Move the mouse (or your finger on a touch screen) and the background changes into random colors.
- Click anywhere (or press <kbd>Enter</kbd>) to open the settings. Changes there take effect when you press **Save** (or Enter). **Close** (or Esc) discards them, and the page shows when there are unsaved changes. The one exception is turning safe mode *on*: that applies at once and stays on.
- Colors are drawn in RGB, by default from the full range (`red: 0-255`, `green: 0-255`, `blue: 0-255`). Drag the **From** and **To** sliders of each channel to narrow it down (dragging From past To pushes To along, and the other way round). When From equals To, the page tells you that channel will not change.
- While you hold a slider's thumb (mouse or finger), it grows, pulses gently and shows its value inside, so your finger does not hide the number; the value on the right comes back when you let go.

  <img src="docs/screenshots/slider-drag.png" alt="Green From slider being dragged: the thumb is bigger and shows the value 157" width="490">

- **Auto background change** changes the color on its own. Its options sit right under the switch: the duration in seconds (or **Infinite**, which runs until you stop it) and the rate of changes in milliseconds, shown next to it as changes per second. Ticking or unticking the switch starts or stops it after Save. You can change the rate and the duration while it runs and save them (a new duration, or unticking Infinite, restarts the countdown from that moment). For example, with safe mode off, duration 1 and rate 200 give a change every 200 ms, so 5 colors in 1 s (5 x 200 ms = 1000 ms), as long as you keep the mouse still: mouse changes come on top of the automatic ones. New color ranges apply after Save, also while it runs.
- The fields are checked as you type, also while auto mode runs, and Save stays disabled until they are valid. They take digits only (no minus sign, decimal point or `e`). Limits:
  - duration: 1 to 3600 s (1 hour); for longer, tick **Infinite**, and then the duration is not checked at all;
  - rate: 10 to 60000 ms, or at least 334 ms with safe mode on;
  - the rate must be shorter than the duration, otherwise the color would change only once.

  <img src="docs/screenshots/validation.png" alt="Rate of 100 ms with safe mode on: the field is red, the message says safe mode needs at least 334 ms, Save is disabled" width="400">

- **Default values** puts the defaults into the form (ranges 0-255, duration 9 s, rate 500 ms, safe mode on), to apply with Save. If safe mode was off, it turns on at once, like ticking it by hand.
- Every drawn color is logged to the browser console as RGB and HEX.

## Safety
![Warning shown before anything flashes](docs/screenshots/warning.png)

- Nothing flashes until you accept the warning.
- **Safe mode** (on by default) limits all color changes, from the mouse and from the automatic mode together, to one every 334 ms, so at most 3 per second. With safe mode on, the rate field does not accept less than 334 ms. Turning safe mode off asks for confirmation and applies after Save. Turning it back on applies at once and raises a faster rate to 334 ms.
- If your system asks for reduced motion (`prefers-reduced-motion`), colors fade smoothly instead of switching instantly, and a held slider thumb grows but does not pulse.
- In Windows High Contrast (`forced-colors`) the sliders are drawn with the system colors, so the track, the thumb and the value stay visible.

### Keyboard shortcuts and touch gestures
| Keyboard | Touch screen | Action |
| --- | --- | --- |
| <kbd>Esc</kbd> | Hold a finger still for a moment | Stop all flashing: stops the automatic mode and pauses all color changes until you resume. This also works with the settings open: press Esc, or hold a finger on the dimmed area around them. |
| <kbd>Enter</kbd> | Tap | Open the settings (when no dialog is open). |
| <kbd>Space</kbd> | Hold a finger still again (when paused) | Pause or resume color changes (when no dialog is open). A paused auto mode keeps counting down; starting auto mode with Save resumes. |

On touch screens the page shows touch hints instead of keyboard ones. "Holding still" means at least 0.6 s with the finger moving no more than 10 px, so dragging to change colors never triggers it, and lifting the finger after a hold does not open the settings.

### On a phone
| Warning | Running | Settings |
| --- | --- | --- |
| <img src="docs/screenshots/mobile-warning.png" alt="Warning on a phone, with touch instructions instead of keys" width="240"> | <img src="docs/screenshots/mobile-running.png" alt="Colored background on a phone with the touch hint at the bottom" width="240"> | <img src="docs/screenshots/mobile-settings.png" alt="Settings dialog on a phone, with the duration and rate fields stacked" width="240"> |

## Project structure
| File | What it does |
| --- | --- |
| `index.html` | Page, warning, settings and safe mode confirmation dialogs |
| `style.css` | Styles |
| `script.js` | UI: events, dialogs, the auto mode loop |
| `color-logic.js` | Pure logic without the DOM: random colors, input validation, rate limit, long press rules |
| `test/` | Unit tests for `color-logic.js` |

## Tests
The unit tests use the built-in Node.js test runner (Node.js 20 or newer), so there is nothing to install:

```
npm test
```

They also run on GitHub Actions for every push and pull request.

## History
The 2019 versions used jQuery and Bootstrap, and later jQuery UI for the sliders. Going back to commit `4a75887` you can choose the color value from a color picker (Spectrum.js); there you can only draw from 0 to the chosen border for each RGB channel.

> **Note:** the old versions have none of the safeguards above: no warning, no safe mode and no Esc stop. Every mouse move changes the color.
