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
        try await waitFor("document.title.includes('Chapters') && document.querySelectorAll('#level-grid button').length === 29")
        try await waitFor("document.activeElement === document.querySelector('#level-grid button[aria-current]')")
        _ = try await game.evaluateJavaScript("document.querySelectorAll('#level-grid button')[4].click()")
        try await waitFor("""
            document.title.includes('By the Brook') &&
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
        // This accessory runs offscreen. The order registers synchronously, but the game
        // deliberately suspends simulation (and its stopwatch) while the page is hidden.
        try await waitFor("""
            document.querySelector('#clicks').textContent === '1' &&
            (!document.hidden || document.querySelector('#stopwatch').textContent === '0:00.0')
            """)
        print("WKWebView reset the stopwatch and counted one keyboard order in By the Brook")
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
        _ = try await game.evaluateJavaScript("document.querySelectorAll('#level-grid button')[24].click()")
        try await waitFor("""
            document.title.includes('Moonlit Brook') &&
            document.getElementById('controls-hint').textContent.includes('wolf')
            """)
        print("WKWebView opened Night Watch and showed the wolf's guarding hint")
        shortcut("l")
        try await waitFor("document.getElementById('level-select').open")
        _ = try await game.evaluateJavaScript("document.querySelectorAll('#level-grid button')[26].click()")
        try await waitFor("""
            document.getElementById('score-label').textContent.includes('black') &&
            document.getElementById('score-label').textContent.includes('white') &&
            document.getElementById('score-icon').getAttribute('href') === '#mixed-flock'
        """)
        print("WKWebView reported separate black and white sheep counts in the first sorting field")
        shortcut("l")
        try await waitFor("document.getElementById('level-select').open")
        _ = try await game.evaluateJavaScript("document.querySelectorAll('#level-grid button')[3].click()")
        try await waitFor("document.title.includes('The Old Orchard')")
        shortcut(",")
        try await waitFor("document.getElementById('config-modal').open")
        print("WKWebView loaded the game and handled pause, zoom, picker and settings shortcuts")
    }
}
