import GameController
import SwiftUI
import UIKit

// tvOS can synthesize remote arrow presses from a physical stick. Prefer the
// original analog sample whenever either stick or the pack button is in use.
// The thresholds match stickVector and GamepadSticks in the shared simulation.
@MainActor
struct TVSteering {
    var directions = Set<UIPress.PressType>()

    mutating func sample(_ controller: GCExtendedGamepad?, engine: Simulation, seconds: Double) throws {
        if let controller {
            let left = controller.leftThumbstick, right = controller.rightThumbstick
            if hypot(left.xAxis.value, left.yAxis.value) > 0.16 ||
                hypot(right.xAxis.value, right.yAxis.value) >= 0.23 ||
                controller.buttonY.isPressed || controller.rightThumbstickButton?.isPressed == true {
                directions.removeAll()
            }
            if directions.isEmpty {
                try engine.gamepad(controller, seconds: seconds)
                return
            }
        }
        func axis(_ positive: UIPress.PressType, _ negative: UIPress.PressType) -> Float {
            (directions.contains(positive) ? 1 : 0) - (directions.contains(negative) ? 1 : 0)
        }
        try engine.steerRemote(x: axis(.rightArrow, .leftArrow), y: axis(.downArrow, .upArrow), seconds: seconds)
    }
}

@MainActor @Observable
final class TVGame: NSObject {
    enum Screen { case opening, playing, paused, chapters, result, failure }

    let pasture = Pasture()
    private(set) var screen = Screen.opening
    private(set) var failure = ""
    private(set) var chapters: [Chapter] = []
    private(set) var pages: [Range<Int>] = []
    private(set) var chapter = 0
    private(set) var weather = Weather.clear
    private(set) var dogs: [String] = []
    private(set) var selected = Set<String>()
    private(set) var posted = Set<String>()
    private(set) var hint = ""
    private(set) var count = ""
    private(set) var clock = ChapterTime(ticks: 0, complete: false)
    private(set) var completed = Set<Int>()
    private(set) var result: Scorecard?
    private(set) var gamepad = false
    private(set) var showPaw = true
    var page = 0
    var optionalPaw: Bool { chapter >= 20 || (chapter >= 5 && !chapter.isMultiple(of: 2) && chapter != 9) }

    @ObservationIgnored var reduceMotion = false
    @ObservationIgnored private let sounds = FarmSounds()
    @ObservationIgnored private var engine: Simulation?
    @ObservationIgnored private var displayLink: CADisplayLink?
    @ObservationIgnored private var lastTick: CFTimeInterval?
    @ObservationIgnored private var previous = Screen.opening
    @ObservationIgnored private var controller: GCExtendedGamepad?
    @ObservationIgnored private var menuHeld = false
    @ObservationIgnored private var steering = TVSteering()

    func start() {
        guard engine == nil else { return }
        do {
            let simulation = try Simulation()
            engine = simulation
            chapters = simulation.chapters
            pages = Chapter.pages(for: chapters)
            let restored = CampaignProgress.restore(in: .standard, chapters: chapters.indices)
            completed = restored.completed
            pasture.onPlop = sounds.plop
            load(restored.chapter, opening: restored.chapter == 0)
        } catch { fail(error) }
    }

    func load(_ index: Int, opening: Bool = false) {
        guard let engine, chapters.indices.contains(index) else { return }
        do {
            let field = try engine.load(index)
            try suspend()
            chapter = index
            weather = field.weather
            result = nil
            showPaw = !optionalPaw
            pasture.load(field)
            screen = opening ? .opening : .playing
            render(try engine.step(0))
            UserDefaults.standard.set(index, forKey: CampaignProgress.location)
        } catch { fail(error) }
    }

    func setActive(_ active: Bool) {
        if active {
            start()
            guard displayLink == nil else { return }
            let link = CADisplayLink(target: self, selector: #selector(tick))
            link.add(to: .main, forMode: .common)
            displayLink = link
        } else {
            displayLink?.invalidate()
            displayLink = nil
            lastTick = nil
            if screen == .playing { pause() }
            sounds.stop()
            controller = nil
            gamepad = false
            menuHeld = false
        }
    }

    func begin() { screen = .playing }
    func advance() { load((chapter + 1) % chapters.count, opening: chapter == chapters.count - 1) }

    func pause() {
        guard screen == .playing else { return }
        do {
            try suspend()
            screen = .paused
        } catch { fail(error) }
    }

    private func suspend() throws {
        steering.directions.removeAll()
        sounds.stop()
        try engine?.resetGamepad()
    }

    func toggleHint() {
        showPaw.toggle()
        begin()
    }

    func choose() {
        previous = screen
        page = pages.firstIndex { $0.contains(chapter) } ?? 0
        screen = .chapters
    }

    func closePicker() { screen = previous }

    func cycleDog() {
        guard screen == .playing, let engine, dogs.count > 1 else { return }
        let next: Set<String>
        if selected.count == 1, let index = dogs.firstIndex(where: selected.contains) {
            next = index == dogs.count - 1 ? Set(dogs) : [dogs[index + 1]]
        } else {
            next = [dogs[0]]
        }
        do {
            for dog in selected.symmetricDifference(next) { try engine.toggle(dog) }
            render(try engine.step(0))
        } catch { fail(error) }
    }

    func direction(_ button: UIPress.PressType, down: Bool) {
        guard screen == .playing else { return }
        if down { steering.directions.insert(button) }
        else { steering.directions.remove(button) }
    }

    private func fail(_ error: Error) {
        engine = nil
        sounds.stop()
        failure = error.localizedDescription
        screen = .failure
    }

    private func refreshController(_ engine: Simulation) throws {
        let pad = GCController.current?.extendedGamepad
            ?? GCController.controllers().first { $0.extendedGamepad != nil }?.extendedGamepad
        if controller !== pad {
            // Dropping the controller mustn't leave a dog running into water.
            if controller != nil && screen == .playing { pause() }
            try engine.resetGamepad()
            controller = pad
            gamepad = pad != nil
            menuHeld = pad?.buttonMenu.isPressed == true
        }
        let held = pad?.buttonMenu.isPressed == true
        if held && !menuHeld { pause() }
        menuHeld = held
    }

    @objc private func tick(_ link: CADisplayLink) {
        guard let engine else { return }
        let delta = min(0.05, max(0, link.timestamp - (lastTick ?? link.timestamp)))
        lastTick = link.timestamp
        do {
            try refreshController(engine)
            guard screen == .playing || screen == .opening || screen == .result else { return }
            pasture.advance(delta, complete: screen == .result, reduceMotion: reduceMotion)
            guard screen == .playing else { return }
            try steering.sample(controller, engine: engine, seconds: delta)
            try render(engine.step(delta))
        } catch { fail(error) }
    }

    private func render(_ frame: Frame) {
        pasture.update(frame, showPaw: showPaw, reduceMotion: reduceMotion)
        if let voice = frame.voice { sounds.play(voice) }
        let names = frame.dogs.filter { $0.state != "lost" }.map(\.id)
        let current = Set(frame.dogs.filter(\.selected).map(\.id))
        let guards = Set(frame.gaps.compactMap(\.guard) + frame.dogs.compactMap(\.matchedBy))
        if dogs != names { dogs = names }
        if selected != current { selected = current }
        if posted != guards { posted = guards }
        let tally: String
        if frame.sheep.isEmpty {
            let goal = frame.complete ? frame.penned : frame.dogs.count - names.count
            tally = "\(frame.penned) / \(goal) found"
        } else if frame.sheep.contains(where: { $0.black == true }) {
            let black = frame.sheep.filter { $0.black == true }
            let home = black.filter { $0.state == "penned" }.count
            tally = "\(frame.penned - home)/\(frame.sheep.count - black.count) white  ·  \(home)/\(black.count) black"
        } else {
            tally = "\(frame.penned) / \(frame.sheep.count) penned"
        }
        if count != tally { count = tally }
        let time = ChapterTime(ticks: frame.elapsedTicks, complete: frame.complete)
        if clock != time { clock = time }
        let tip = frame.feedback.isEmpty ? chapters[chapter].hint : frame.feedback
        if hint != tip { hint = tip }
        guard frame.complete, let card = frame.scorecard, result == nil else { return }
        result = card
        screen = .result
        steering.directions.removeAll()
        completed.insert(chapter)
        _ = CampaignProgress.record(card, for: chapter, in: .standard)
        UserDefaults.standard.set(Array(completed), forKey: CampaignProgress.completions)
        UserDefaults.standard.set((chapter + 1) % chapters.count, forKey: CampaignProgress.location)
    }
}

// While playing, use actual down/up events for the remote. The focus engine
// takes over again on all menus. A thumbstick should never move menu focus
// underneath the board or generate a second set of steering events.
struct PastureControls: UIViewControllerRepresentable {
    let game: TVGame
    func makeUIViewController(context: Context) -> Receiver {
        let receiver = Receiver()
        receiver.game = game
        return receiver
    }

    func updateUIViewController(_ receiver: Receiver, context: Context) {
        // A paired pad can be idle while the player uses the remote.
        receiver.controllerUserInteractionEnabled = true
    }

    final class Receiver: GCEventViewController {
        private class Surface: UIView {
            override var canBecomeFocused: Bool { true }
        }
        override func loadView() { view = Surface() }
        weak var game: TVGame?
        override var preferredFocusEnvironments: [UIFocusEnvironment] { [view] }
        override var canBecomeFirstResponder: Bool { true }
        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            becomeFirstResponder()
            // tvOS sometimes removes the menu's focus after viewDidAppear.
            // Acquire focus on the next run loop so the first clickpad press
            // steers the dog instead of finding a focus target.
            DispatchQueue.main.async { [weak self] in
                guard let self, self.game?.screen == .playing, self.view.window != nil,
                      let system = UIFocusSystem.focusSystem(for: self.view) else { return }
                system.requestFocusUpdate(to: self.view)
                system.updateFocusIfNeeded()
            }
        }

        override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            for press in presses {
                switch press.type {
                case .leftArrow, .rightArrow, .upArrow, .downArrow:
                    game?.direction(press.type, down: true)
                case .select: game?.cycleDog()
                case .menu, .playPause: game?.pause()
                default: super.pressesBegan([press], with: event)
                }
            }
        }

        override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            for press in presses { game?.direction(press.type, down: false) }
        }

        override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            for press in presses { game?.direction(press.type, down: false) }
        }
    }
}
