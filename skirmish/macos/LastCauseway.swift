import AppKit
import WebKit

@MainActor
final class LastCausewayApp: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    private let verifyOnly = CommandLine.arguments.contains("--verify")
    private var window: NSWindow!
    private var webView: WKWebView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard Bundle.main.url(forResource: "Last-Causeway", withExtension: "html") != nil else {
            NSLog("Last Causeway could not find its bundled game.")
            exit(1)
        }
        webView = WKWebView(frame: .zero)
        webView.navigationDelegate = self
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 940),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Last Causeway"
        window.minSize = NSSize(width: 390, height: 520)
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("LastCausewayWindow")
        installMenus()
        openGame()
        if verifyOnly {
            DispatchQueue.main.asyncAfter(deadline: .now() + 15) { exit(2) }
        } else {
            NSApplication.shared.activate(ignoringOtherApps: true)
            window.makeKeyAndOrderFront(nil)
        }
    }

    @objc private func openGame() {
        guard let game = Bundle.main.url(forResource: "Last-Causeway", withExtension: "html") else { return }
        webView.loadFileURL(game, allowingReadAccessTo: game.deletingLastPathComponent())
    }

    private func installMenus() {
        let main = NSMenu()
        let appMenu = NSMenu(title: "Last Causeway")
        let appMenuItem = NSMenuItem()
        appMenuItem.submenu = appMenu
        main.addItem(appMenuItem)
        appMenu.addItem(withTitle: "About Last Causeway", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Last Causeway", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")

        let gameMenu = NSMenu(title: "Game")
        let gameMenuItem = NSMenuItem()
        gameMenuItem.submenu = gameMenu
        main.addItem(gameMenuItem)
        let newMatch = NSMenuItem(title: "New Match", action: #selector(openGame), keyEquivalent: "r")
        newMatch.target = self
        gameMenu.addItem(newMatch)
        NSApplication.shared.mainMenu = main
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard verifyOnly else { return }
        verifyGame(webView, until: .now() + 12)
    }

    private func verifyGame(_ webView: WKWebView, until deadline: DispatchTime) {
        webView.evaluateJavaScript("""
        document.title === 'The Last Causeway' &&
        document.querySelectorAll('.class-choice').length === 3 &&
        document.querySelectorAll('.party-card').length === 3 &&
        document.querySelectorAll('.shop-row').length === 5 &&
        document.querySelector('canvas').width === 2240
        """) { result, error in
            if error == nil && (result as? Bool) == true {
                print("Verified the bundled game in WKWebView.")
                exit(0)
            }
            if DispatchTime.now() >= deadline {
                NSLog("Bundled game verification failed: %@", String(describing: error))
                exit(1)
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(200)) {
                self.verifyGame(webView, until: deadline)
            }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        NSLog("Could not open bundled game: %@", error.localizedDescription)
        if verifyOnly { exit(1) }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

@main
struct Main {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = LastCausewayApp()
        app.delegate = delegate
        app.setActivationPolicy(CommandLine.arguments.contains("--verify") ? .prohibited : .regular)
        app.run()
    }
}
