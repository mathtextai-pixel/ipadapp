# BoardCam

Snap student work on the iPad, put it on the board, and mark it up.

**Live app:** https://mathtextai-pixel.github.io/ipadapp/

## Privacy

Photos stay on the iPad. They are kept only in the page's memory while it is open
and are never uploaded anywhere. This repository holds only the app's code.
Closing the app or tapping **New class** clears them. **Save** sends the current
photo (with your markings) to Photos or Files on the iPad.

## Install on the iPad

1. Open the link above in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open BoardCam from the home screen. Allow the camera when asked.

## Using it

| Do this | To |
| --- | --- |
| **Camera** → big white button | Snap a photo; it fills the screen right away |
| **Snap several** (in the camera) | Take a few in a row, then tap **Done** |
| Apple Pencil | Write, circle, check |
| One finger | Drag to move |
| Two fingers | Pinch to zoom |
| Double-tap | Zoom in / back to fit |
| **Side by side** | Show two photos; tap a side, then tap a photo in the tray to put it there |
| **Highlight / Eraser / Size** | Highlighter, stroke eraser, pen thickness |
| **Undo / Clear ink** | Remove markings (Clear ink can be undone) |
| **Rotate** | Turn a sideways photo |
| **Finger: move / draw** | Let a finger draw if no Pencil is handy (two fingers still zoom) |
| **Hide bars** | Show only the student work; the small button in the corner brings bars back |
| **Save** | Save to Photos or Files (in side-by-side, save one side or both together) |
| **New class** | Clear everything |

## Files

Plain HTML, CSS and JavaScript, with no build step. GitHub Pages serves the repository
root. `sw.js` caches the app (not photos) so it still opens if the Wi-Fi drops.
