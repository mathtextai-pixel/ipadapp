import UIKit

/// BoardCam for iPad: a thin shell around the BoardCam web app.
///
/// The iPad screen shows the normal app. When an Apple TV (AirPlay) or a cable
/// display is connected, iPadOS asks for a second scene, and we fill it with a
/// widescreen copy of the current page instead of mirroring the iPad.
@main
class AppDelegate: UIResponder, UIApplicationDelegate {

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        application.isIdleTimerDisabled = true   // keep the screen awake while teaching
        return true
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        if connectingSceneSession.role == .windowExternalDisplayNonInteractive {
            let config = UISceneConfiguration(name: "Board", sessionRole: connectingSceneSession.role)
            config.delegateClass = BoardSceneDelegate.self
            return config
        }
        let config = UISceneConfiguration(name: "Main", sessionRole: connectingSceneSession.role)
        config.delegateClass = MainSceneDelegate.self
        return config
    }
}
