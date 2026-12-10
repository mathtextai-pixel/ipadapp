# BoardCam

Snap student work on the iPad, put it on the board, and mark it up.

**Live app:** https://mathtextai-pixel.github.io/ipadapp/

## Privacy

Photos stay on the iPad and are never uploaded anywhere. This repository holds only
the app's code. BoardCam keeps a backup of your photos and markings in the iPad's own
browser storage, so they are still there after the iPad locks, you switch apps, or
you close BoardCam. **New class** erases them from the iPad. **Save** sends the
current photo (with your markings) to Photos or Files.

## Install on the iPad

1. Open the link above in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open BoardCam from the home screen. Allow the camera when asked.

## Using it

| Do this | To |
| --- | --- |
| **Camera** → big white button | Snap as many photos as you like, then tap **Done** to show the last one |
| Apple Pencil | Write, circle, check |
| One finger, swipe left/right | Next / previous photo (when the photo is at normal size) |
| One finger, when zoomed in | Drag to move |
| Two fingers | Pinch to zoom |
| Double-tap | Zoom in / back to fit |
| **Side by side** | Show two photos; tap a side, then tap a photo in the tray to put it there |
| **Highlight / Eraser / Size** | Highlighter, stroke eraser, pen thickness |
| **Laser** | Point with a glowing red dot and fading trail; leaves no marks (follows Pencil hover on iPads that support it) |
| Scribble over ink | Erases what the scribble covers (Undo brings it back). Turn off with **Scribble: on/off** |
| **Undo / Clear ink** | Remove markings (Clear ink can be undone) |
| **Rotate** | Turn a sideways photo |
| **Finger: move / draw** | Let a finger draw if no Pencil is handy (two fingers still zoom) |
| **Hide bars** | Show only the student work; the small button in the corner brings bars back |
| **Save** | Save to Photos or Files (in side-by-side, save one side or both together) |
| **New class** | Clear everything |

## Files

Plain HTML, CSS and JavaScript, with no build step. GitHub Pages serves the repository
root. `sw.js` caches the app (not photos) so it still opens if the Wi-Fi drops.
