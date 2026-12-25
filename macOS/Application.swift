import AppKit
import WebKit

@MainActor
final class HerdleApplication: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1120, height: 760),
                                  styleMask: [.titled, .resizable, .closable, .miniaturizable],
                                  backing: .buffered, defer: true)
    private let gameURL = Bundle.main.url(forResource: "Herdle", withExtension: "html")!
    private var titleObserver: NSKeyValueObservation?
    let game = WKWebView()

    func applicationDidFinishLaunching(_ notification: Notification) {
        configureMenus()
        window.title = "Herdle"
        window.contentMinSize = NSSize(width: 640, height: 480)
        window.isReleasedWhenClosed = false
        window.contentView = game
        window.center()
        window.setFrameAutosaveName("Herdle")
        game.navigationDelegate = self
        titleObserver = game.observe(\.title, options: [.new]) { [weak self] view, _ in
            self?.window.title = view.title ?? "Herdle"
        }
        game.loadFileURL(gameURL, allowingReadAccessTo: gameURL)
        showGame()
        guard NSApp.activationPolicy() == .regular else { return }
        if #available(macOS 14, *) {
            NSApp.activate()
        } else {
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let request = navigationAction.request.url
        decisionHandler(request == gameURL && navigationAction.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.loadFileURL(gameURL, allowingReadAccessTo: gameURL)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showGame()
        return true
    }

    @objc private func showGame() {
        guard NSApp.activationPolicy() == .regular else { return }
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(game)
    }

    private func press(_ button: String) {
        showGame()
        game.evaluateJavaScript("if (!document.querySelector('dialog[open]')) document.getElementById('\(button)')?.click()")
    }

    @objc func chapters() { press("levels") }
    @objc func settings() { press("config-btn") }
    @objc func zoom() { press("zoom") }
    @objc func pause() { press("pause") }

    private func configureMenus() {
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let submenu = NSMenu(title: title)
            bar.addItem(withTitle: title, action: nil, keyEquivalent: "").submenu = submenu
            return submenu
        }
        let app = menu("Herdle")
        app.addItem(withTitle: "About Herdle", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Settings…", action: #selector(settings), keyEquivalent: ",").target = self
        app.addItem(.separator())
        app.addItem(withTitle: "Hide Herdle", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit Herdle", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let play = menu("Game")
        play.addItem(withTitle: "Chapters and Levels…", action: #selector(chapters), keyEquivalent: "l").target = self
        play.addItem(withTitle: "Toggle Zoom", action: #selector(zoom), keyEquivalent: "z").target = self
        play.addItem(withTitle: "Pause or Restart…", action: #selector(pause), keyEquivalent: "p").target = self
        let windows = menu("Window")
        windows.addItem(withTitle: "Show Herdle", action: #selector(showGame), keyEquivalent: "1").target = self
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let fullScreen = windows.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullScreen.keyEquivalentModifierMask = [.control, .command]
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
    }
}
