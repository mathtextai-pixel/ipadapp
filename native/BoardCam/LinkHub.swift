import Foundation

/// Passes messages between the two web views: the main one on the iPad and the
/// board copy on the external display. The web app does the real work; this
/// only carries its messages across.
final class LinkHub {
    static let shared = LinkHub()
    private init() {}

    private weak var main: WebViewController?
    private weak var board: WebViewController?

    func register(_ controller: WebViewController) {
        switch controller.role {
        case .main: main = controller
        case .board: board = controller
        }
    }

    func relay(_ json: String, from sender: WebViewController) {
        let target = sender.role == .main ? board : main
        target?.deliver(json)
    }
}
