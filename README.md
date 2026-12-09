# flashing-random-colors-on-screen
## Attention! It flashes.

> **Photosensitivity warning:** this page shows rapidly changing colors, which can trigger seizures in people with photosensitive epilepsy.
> The page starts with a warning and **safe mode is on by default**: the color changes at most 3 times per second (the WCAG 2.3.1 threshold).

Flashing random colors from the specified color range on the screen.

![Settings dialog with RGB range sliders, duration, rate, safe mode and auto mode](docs/screenshots/settings.png)

Plain JavaScript, HTML and CSS, no libraries and no build step. Open `index.html` in a browser; it works straight from disk.

## How it works
- Move the mouse (or your finger on a touch screen) and the background changes into random colors.
- Click anywhere to open the settings.
- Colors are drawn in RGB, by default from the full range (`red: 0-255`, `green: 0-255`, `blue: 0-255`). Drag the **From** and **To** sliders of each channel to narrow it down. When From equals To, the page tells you that channel will not change.
- **Auto background change** changes the color on its own. Its options sit right under the switch: the duration in seconds (or **Infinite**, which runs until you stop it) and the rate of changes in milliseconds, shown next to it as changes per second. You can change the rate and the duration while it runs (a new duration, or unticking Infinite, restarts the countdown from that moment). For example, with safe mode off, duration 1 and rate 200 give a change every 200 ms, so 5 colors in 1 s (5 x 200 ms = 1000 ms), as long as you keep the mouse still: mouse changes come on top of the automatic ones. Changes to the color ranges apply immediately, also while it runs. Untick the switch to stop it.
- **Default values** resets all ranges to 0-255.
- Every drawn color is logged to the browser console as RGB and HEX.

## Safety
![Warning shown before anything flashes](docs/screenshots/warning.png)

- Nothing flashes until you accept the warning.
- **Safe mode** (on by default) limits all color changes, from the mouse and from the automatic mode together, to one every 334 ms, so at most 3 per second. A rate below that is accepted, and the page notes that safe mode slows it down. Turning safe mode off asks for confirmation.
- If your system asks for reduced motion (`prefers-reduced-motion`), colors fade smoothly instead of switching instantly.

### Keyboard shortcuts and touch gestures
| Keyboard | Touch screen | Action |
| --- | --- | --- |
| <kbd>Esc</kbd> | Hold a finger still for a moment | Stop all flashing: stops the automatic mode and pauses all color changes until you resume. This also works with the settings open: press Esc, or hold a finger on the dimmed area around them. |
| <kbd>Space</kbd> | Hold a finger still again (when paused) | Pause or resume color changes (when no dialog is open). |

On touch screens the page shows touch hints instead of keyboard ones. "Holding still" means at least 0.6 s with the finger moving no more than 10 px, so dragging to change colors never triggers it, and lifting the finger after a hold does not open the settings.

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
