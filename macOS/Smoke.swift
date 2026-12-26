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
        func waitFor(_ condition: String, attempts: Int = 100) async throws {
            for _ in 0..<attempts {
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
            try await waitFor("document.title.includes('The Old Orchard')")
            print("WKWebView restored The Old Orchard after relaunch")
            return
        }
        try await waitFor("document.title.includes('The Way Home')")
        _ = try await game.evaluateJavaScript("document.getElementById('story-action')?.click()")
        try await waitFor("!document.querySelector('dialog[open]')")
        try await waitFor("document.title.includes('Caught in the Storm')")
        shortcut("p")
        try await waitFor("document.getElementById('paused').open")
        _ = try await game.evaluateJavaScript("document.getElementById('resume').click()")
        shortcut("z")
        try await waitFor("document.getElementById('zoom').getAttribute('aria-pressed') === 'true'")
        shortcut("l")
        try await waitFor("document.getElementById('level-select').open")
        try await waitFor("document.title.includes('Chapters') && document.querySelectorAll('#level-grid button').length === 23")
        try await waitFor("document.activeElement === document.querySelector('#level-grid button[aria-current]')")
        // The accessory app normally stays hidden. WebKit needs a visible field to run the clock.
        game.window?.orderFrontRegardless()
        _ = try await game.evaluateJavaScript("document.querySelectorAll('#level-grid button')[4].click()")
        try await waitFor("""
            document.title.includes('By the Brook') && !document.hidden &&
            document.querySelector('#clicks').textContent === '0' &&
            document.querySelector('#stopwatch').textContent === '0:00.0'
            """)
        _ = try await game.evaluateJavaScript("""
            (() => {
                const field = document.querySelector('#game-canvas');
                const press = key => field.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true}));
                for (let step = 0; step < 28; step++) press('ArrowRight');
                press('Enter');
            })()
            """)
        try await waitFor("""
            document.activeElement === document.querySelector('#story-action') &&
            document.querySelector('#clicks').textContent === '1' &&
            !document.querySelector('#story-result').hidden &&
            parseFloat(document.querySelector('#stopwatch').textContent.split(':')[1]) > 0 &&
            document.querySelector('#story-result').textContent === '1 click · ' + document.querySelector('#stopwatch').textContent
            """, attempts: 240)
        game.window?.orderOut(nil)
        print("WKWebView completed By the Brook in one keyboard order and matched the final stopwatch")
        shortcut("l")
        try await waitFor("document.getElementById('level-select').open")
        _ = try await game.evaluateJavaScript("document.querySelectorAll('#level-grid button')[22].click()")
        try await waitFor("document.title.includes('The Last Pasture')")
        shortcut("p")
        try await waitFor("document.getElementById('paused').open && !document.getElementById('show-hint').hidden")
        _ = try await game.evaluateJavaScript("document.getElementById('show-hint').click()")
        try await waitFor("!document.getElementById('paused').open")
        shortcut("l")
        try await waitFor("document.getElementById('level-select').open")
        _ = try await game.evaluateJavaScript("document.querySelectorAll('#level-grid button')[3].click()")
        try await waitFor("document.title.includes('The Old Orchard')")
        shortcut(",")
        try await waitFor("document.getElementById('config-modal').open")
        print("WKWebView loaded the game and handled pause, zoom, picker and settings shortcuts")
    }
}
