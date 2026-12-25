import AppKit
import WebKit

// Run the shipping app delegate in a separate application with a private bundle
// identifier. Both passes use the same default website store across processes.
@main
@MainActor
struct Smoke {
    static func main() async throws {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let shell = HerdleApplication()
        shell.applicationDidFinishLaunching(Notification(name: NSApplication.didFinishLaunchingNotification))
        let game = shell.game
        func waitFor(_ condition: String) async throws {
            for _ in 0..<100 {
                if (try? await game.evaluateJavaScript("Boolean(" + condition + ")")) as? Bool == true { return }
                try await Task.sleep(nanoseconds: 50_000_000)
            }
            print("Timed out waiting for \(condition), title \(game.title ?? "none")")
            exit(1)
        }
        func shortcut(_ key: String) {
            let event = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command,
                                         timestamp: 0, windowNumber: 0, context: nil,
                                         characters: key, charactersIgnoringModifiers: key,
                                         isARepeat: false, keyCode: 0)!
            precondition(app.mainMenu!.performKeyEquivalent(with: event), "Shortcut missing: \(key)")
        }
        try await waitFor("document.readyState === 'complete' && document.querySelector('#hud button')")
        if CommandLine.arguments.last == "read" {
            try await waitFor("localStorage.getItem('herdle-smoke') === 'saved'")
            print("WKWebView restored saved data after relaunch")
            return
        }
        _ = try await game.evaluateJavaScript("localStorage.setItem('herdle-smoke','saved')")
        try await waitFor("document.title.includes('The Way Home')")
        _ = try await game.evaluateJavaScript("document.getElementById('story-action')?.click()")
        try await waitFor("!document.querySelector('dialog[open]')")
        try await waitFor("document.title.includes('After the Storm')")
        shortcut("p")
        try await waitFor("document.getElementById('paused').open")
        _ = try await game.evaluateJavaScript("document.getElementById('resume').click()")
        shortcut("z")
        try await waitFor("document.getElementById('zoom').getAttribute('aria-pressed') === 'true'")
        shortcut("l")
        try await waitFor("document.getElementById('level-select').open")
        _ = try await game.evaluateJavaScript("document.getElementById('level-select').close()")
        shortcut(",")
        try await waitFor("document.getElementById('config-modal').open")
        print("WKWebView loaded the game and handled pause, zoom, picker and settings shortcuts")
    }
}
