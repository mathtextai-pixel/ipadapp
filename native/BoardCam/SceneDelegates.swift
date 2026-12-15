import UIKit

/// The iPad's own screen.
class MainSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.backgroundColor = .black
        window.rootViewController = WebViewController(role: .main)
        window.makeKeyAndVisible()
        self.window = window
    }
}

/// The Apple TV / board. Created by iPadOS when an external display connects,
/// and torn down when it disconnects.
class BoardSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        windowScene.screen.overscanCompensation = .none   // use every pixel of the board
        let window = UIWindow(windowScene: windowScene)
        window.backgroundColor = .black
        window.rootViewController = WebViewController(role: .board)
        window.isHidden = false
        self.window = window
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        window?.isHidden = true
        window = nil
    }
}
