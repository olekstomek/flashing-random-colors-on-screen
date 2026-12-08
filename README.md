# flashing-random-colors-on-screen
## Attention! It flashes.

> **Photosensitivity warning:** this page shows rapidly changing colors, which can trigger seizures in people with photosensitive epilepsy.
> The page starts with a warning and **safe mode is on by default**: the color changes at most 3 times per second (the WCAG 2.3.1 threshold).

Flashing random colors from the specified color range on the screen

![flashing-colors](https://user-images.githubusercontent.com/26818304/51944315-f84ca400-241b-11e9-872c-2eddd407275f.PNG)

Plain JavaScript, HTML and CSS, no libraries. Open `index.html` in a browser (works straight from disk).

When you move the mouse (or your finger on a touch screen) in the browser window, the background of the page changes into random colors.

Click anywhere to open the settings. The color values are drawn by default in RGB (`red: 0-255`, `green: 0-255`, `blue: 0-255`).
You can change the range of colors by dragging the "From" and "To" sliders for each RGB channel.

In addition, you can make an automatic background change by specifying the duration of the flashing in seconds and the frequency of the background change in milliseconds, for example by giving duration 1 and frequency 200, the color change will occur every 200 milliseconds and 5 random colors will appear (5 x 200ms = 1000ms = 1s). You can change the range of colors during the execution - the change will be immediately accepted.

### Safety
- **Safe mode** (on by default) limits all color changes, from the mouse and from the automatic mode together, to one every 334 ms. Turning it off asks for confirmation in an in-page dialog.
- **Esc** stops all flashing at any time (stops the automatic mode and pauses mouse changes), **Space** pauses and resumes.
- If your system asks for reduced motion (`prefers-reduced-motion`), colors fade smoothly instead of switching instantly.

You can view all values of the colors you have drawn (RGB and HEX) in the console in your browser.

### Tests
The color logic (random ranges, input validation, rate limit) lives in `color-logic.js` and is covered by unit tests:

```
npm test
```

Going back to commit `4a75887` you can choose the color value from the color picker (I used Spectrum.js). However, in this case, you can only draw from 0 to the chosen border for each color in RGB.
