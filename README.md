# BoardCam

Run class from one iPad screen: open your slides, snap student work, and write on both.

**Live app:** https://mathtextai-pixel.github.io/ipadapp/

## Privacy

Slides and photos stay on the iPad and are never uploaded anywhere. The optional **This week**
button only downloads your own deck PDFs from a link you paste in once; it sends nothing but that request. This repository
holds only the app's code. BoardCam keeps a copy of your pages and markings in the
iPad's own browser storage, so they are still there after the iPad locks, you switch
apps, or you close BoardCam. **More → New class** erases them from the iPad. **Save**
sends the current page (with your markings) to Photos or Files.

**Mission Control** (off until you turn it on) reads the plan and lesson links from that same
courier link and keeps the last copy on the iPad. Its **Who needs help** list shows a made-up
class for now. Names pasted in from a teacher's own sheet are saved on that iPad only, in
BoardCam's own storage (in a browser tab, in memory only), until **Erase names** or a new list. They are
never sent, logged or drawn on the board, and stay hidden until a tap. **New class** does not erase
them. Review and Jeopardy pages opened inside BoardCam run in a sandbox, so they can't read its storage. No student
name or code belongs in this repository.

## Install on the iPad

1. Open the link above in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open BoardCam from the home screen. Allow the camera when asked.

## Using it

| Do this | To |
| --- | --- |
| **Slides** | Open a PDF of your deck from the Files picker (Google Drive, iCloud, On My iPad). Each page becomes a slide |
| **This week** | Pick a deck from your *This Week* Google Drive folder, with no Files picker. The first time, paste the link from your courier script (set-up is in the `math-classroom` repository, `courier/README.md`). A deck you have opened once stays on the iPad and opens without Wi-Fi. **More → This week link…** changes or removes the link |
| **More → Mission Control: off / on** | A first screen for the day, with both classes side by side: open the slides at any part, open a student link or show the board "Open your Today bookmark", see what is on the board now, and who needs help. It never goes to the board. Off, BoardCam is as it was. Code in `mission.js` and `mission.css` |
| **Teacher** | A column on the right for running the lesson: jump to **Launch / Boards / Notes / Check**, pick a slide by number, **Back / Next**, and **Show answers** (puts the answers on the slide for the class). Below that are the notes only you see: answers, hints, extensions, talking points. Appears for decks opened with **This week** that have a matching `…_Deck_Teacher.pdf` in the same folder. Tap the notes to make the column wider. The native app never sends the column to the board; plain screen mirroring shows the whole iPad, so turn it off there |
| **Camera** → big white button | Snap as many photos as you like, then tap **Done**. Photos go in right after the page you were on |
| Apple Pencil | Write, circle, check |
| One finger, swipe left/right | Next / previous page, at normal size or zoomed out. Arrow keys and presentation clickers work too |
| One finger, when zoomed in | Drag to move. Once you are at the side edge of the page, swiping further turns the page |
| Two fingers | Pinch to zoom |
| Double-tap | Zoom in / back to fit |
| **Side by side** | Show two photos; tap a side, then tap a photo in the tray to put it there |
| **Highlight / Eraser / Size** | Highlighter, stroke eraser, pen thickness |
| **Laser** | Point with a glowing red dot and fading trail; leaves no marks (follows Pencil hover on iPads that support it) |
| Scribble over ink | Erases what the scribble covers (Undo brings it back). Turn off with **More → Scribble: on/off** |
| **Undo / Clear ink** | Remove markings (Clear ink can be undone) |
| **More → Add a blank page** | A white page to work a problem from scratch |
| **More → Rotate this page** | Turn a sideways photo |
| **More → Finger: move / draw** | Let a finger draw if no Pencil is handy (two fingers still zoom) |
| Page strip | Hides itself after a few seconds or when you touch the page. Tap the **5 / 32** tab in the bottom-left corner to bring it back. **More → Page strip** keeps it always shown |
| **Hide bars** | Show only the student work; the small button in the corner brings bars back |
| **Save** | Save to Photos or Files (in side-by-side, save one side or both together) |
| **Timer** | Countdown on the iPad and the board. Tap a number, or type the minutes and tap **Start**. The Teacher column has its own row: ½, 1, 2, 8, −1, +1, Stop |
| **More → New class** | Keep the slides and clear photos and ink (next period, same deck), or clear everything |

## Filling the whole board

Mirroring an iPad to a widescreen board leaves black bars at the sides. The optional
native app in [`native/`](native/README.md) fixes that: it sends the board a separate
full-width picture of the current page.

## Files

Plain HTML, CSS and JavaScript, with no build step. GitHub Pages serves the repository
root. `sw.js` caches the app (not your pages) so it still opens if the Wi-Fi drops.
`vendor/pdfjs` is Mozilla's PDF.js (Apache 2.0), used to draw PDF pages.
