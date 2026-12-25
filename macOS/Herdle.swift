import AppKit

@main
struct Herdle {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = HerdleApplication()
        app.setActivationPolicy(.regular)
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}
