# BoardCam for iPad (native app)

A small iPad app that wraps the BoardCam web app. Its one job is to give the board a
full-width picture: when the iPad is connected to an Apple TV, the board shows only the
current page with your ink, filling the screen, while the iPad keeps the toolbar and
page strip.

The app loads BoardCam from https://mathtextai-pixel.github.io/ipadapp/, so updates to the
web app show up the next time the app starts. You only need Xcode again to renew the
install, not to get new features.

## What you need

- A Mac with Xcode
- The iPad and a cable to connect it to the Mac
- An Apple ID (the free kind is fine)

## Install

1. Download this repository: on GitHub choose **Code → Download ZIP**, then unzip it.
2. In Xcode choose **File → Open…** and pick `BoardCam.xcodeproj` inside the `native` folder. Opening the whole downloaded
   folder instead shows only plain files, with no ▶ button.
3. In the left sidebar click the blue **BoardCam** project icon, pick the **BoardCam**
   target, and open the **Signing & Capabilities** tab.
4. Under **Team**, choose your Apple ID (use **Add an Account…** if it is not listed).
   If Xcode says the bundle identifier is not available, change **Bundle Identifier** to
   anything unique, such as `com.yourname.boardcam`.
5. Plug in the iPad. On the iPad, tap **Trust** if asked.
6. On the iPad, turn on **Settings → Privacy & Security → Developer Mode** and restart
   when asked. (This option appears after the iPad has been connected to Xcode.)
7. In Xcode's top bar, choose your iPad as the run destination, then press **Run** (▶).
8. The first time, the iPad will refuse to open the app. Go to **Settings → General →
   VPN & Device Management**, tap your Apple ID under Developer App, and tap **Trust**.
   Then press **Run** again.

## Use

1. Open BoardCam on the iPad.
2. Connect to the Apple TV as usual: **Control Center → Screen Mirroring → your Apple TV**.
3. The board switches from a mirror of the iPad to the full-width page.

Leave BoardCam and the board goes back to ordinary mirroring.

## Renewing (free Apple ID)

Apps installed with a free Apple ID stop opening after 7 days. To renew, plug in the
iPad, open the project in Xcode, and press **Run**. Your slides, photos and ink stay on
the iPad as long as you do not delete the app.

If the project is no longer on the Mac, download it again (Install, steps 1 to 4), and before pressing **Run** make sure the
**Bundle Identifier** is the one already on the iPad. The same identifier renews the app you have and keeps its pages; a
different one installs a second, empty BoardCam. To see the identifier on the iPad: plug it in, then in Xcode choose
**Window → Devices and Simulators**, click the iPad, and find BoardCam under **Installed Apps**. This project's own is
`io.github.mathtextai-pixel.boardcam`.

## Good to know

- This app keeps its own pages, separate from the Home Screen web app. Pages in one do
  not appear in the other.
- The web app at the address above keeps working in Safari as before, as a backup.
