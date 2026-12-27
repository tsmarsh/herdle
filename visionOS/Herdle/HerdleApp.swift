import GameController
import RealityKit
import SwiftUI

@main
struct HerdleApp: App {
    var body: some SwiftUI.Scene {
        WindowGroup {
            Tabletop()
        }
        .windowStyle(.volumetric)
        .defaultSize(width: 0.72, height: 0.42, depth: 0.64, in: .meters)
    }
}

@MainActor
private struct Tabletop: View {
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var game = GameSession()

    var body: some View {
        GeometryReader3D { geometry in
            RealityView { content, attachments in
                content.add(game.table)
                if let panel = attachments.entity(for: "controls") {
                    panel.position = [0, -0.126, 0.268]
                    panel.scale = SIMD3(repeating: 0.92)
                    game.table.addChild(panel)
                }
                game.start()
                let session = game
                game.subscription = content.subscribe(to: SceneEvents.Update.self) { [weak session] event in
                    let delta = event.deltaTime
                    Task { @MainActor in session?.tick(delta) }
                }
            } update: { content, _ in
                let bounds = content.convert(geometry.frame(in: .local), from: .local, to: .scene)
                let size = bounds.extents
                let fit = min(size.x / 0.72, size.y / 0.42, size.z / 0.64)
                game.table.scale = SIMD3(repeating: fit)
                // A volumetric RealityView places its scene origin at the center.
                // Only use the converted frame for size, not its SwiftUI depth offset.
                game.table.position = .zero
            } attachments: {
                Attachment(id: "controls") {
                    ControlPanel(game: game)
                }
            }
            // Keep controller buttons from also triggering gaze-based pinches.
            .handlesGameControllerEvents(matching: .gamepad)
            .simultaneousGesture(
                SpatialTapGesture().targetedToAnyEntity().onEnded { value in
                    let local = value.convert(value.location3D, from: .local, to: game.pasture.root)
                    if let point = game.pasture.destination(for: value.entity, at: local) {
                        game.sendDogs(to: point)
                    }
                }
            )
            .onChange(of: reduceMotion, initial: true) { _, reduce in
                game.reduceMotion = reduce
            }
            .onChange(of: phase, initial: true) { _, phase in
                game.active = phase == .active
            }
        }
    }
}

@Observable @MainActor
private final class GameSession {
    let table = Entity()
    let pasture = Pasture()
    @ObservationIgnored var subscription: EventSubscription?
    @ObservationIgnored var active = false {
        didSet { if !active { suspendInput(); controller = nil } }
    }
    @ObservationIgnored private let sounds = FarmSounds()
    @ObservationIgnored var reduceMotion = false
    @ObservationIgnored private var engine: Simulation?
    private(set) var chapters: [Chapter] = []
    var page = 0
    private(set) var pages: [Range<Int>] = []
    var pageCount: Int { pages.count }
    private(set) var chapter = 0
    private(set) var opening = false
    private(set) var completedChapters = Set<Int>()
    private(set) var bestRuns = [Int: Scorecard]()
    private(set) var silverRuns = [Int: Scorecard]()
    private(set) var silver = false
    private(set) var controller: GCExtendedGamepad?
    @ObservationIgnored private var menuHeld = false
    @ObservationIgnored private var advanceHeld = false
    private(set) var result: Scorecard?
    private(set) var posted = Set<String>()
    private(set) var showPaw = true
    // Offer optional help on the second herding challenge of each pair
    // and from The Quiet Fold onwards. Early navigation keeps its trail.
    var optionalPaw: Bool {
        return chapter >= 20 || (chapter >= 5 && chapter % 2 == 1 && chapter != 9)
    }
    private(set) var dogs: [String] = []
    private(set) var selected: Set<String> = []
    private(set) var score = ""
    private(set) var penGuide: String?
    private(set) var clicks = 0
    private(set) var clock = ChapterTime(ticks: 0, complete: false)
    private(set) var hint = ""
    private(set) var complete = false
    private(set) var failure: String?
    var paused = false {
        didSet { if paused { suspendInput() } }
    }
    var choosing = false {
        didSet { if choosing { suspendInput() } }
    }

    private func suspendInput() {
        sounds.stop()
        do { try engine?.resetGamepad() }
        catch { failure = error.localizedDescription }
    }

    func choose() {
        page = pages.firstIndex { $0.contains(chapter) } ?? 0
        choosing = true
    }

    func begin() { opening = false }

    init() {
        pasture.onPlop = sounds.plop
        // Lift the back edge so the player can see over the front fence.
        pasture.root.orientation = simd_quatf(angle: 0.31, axis: [1, 0, 0])
        pasture.root.position = [0, 0.044, -0.016]
        table.addChild(pasture.root)
    }

    func start() {
        do {
            let simulation = try Simulation()
            engine = simulation
            chapters = simulation.chapters
            pages = Chapter.pages(for: chapters)
            let progress = CampaignProgress.restore(in: .standard, chapters: chapters.indices)
            completedChapters = progress.completed
            bestRuns = [:]
            silverRuns = [:]
            for index in progress.completed {
                bestRuns[index] = CampaignProgress.best(for: index, in: .standard)
                silverRuns[index] = CampaignProgress.best(for: index, in: .standard, silver: true)
            }
            load(progress.chapter)
        } catch {
            failure = error.localizedDescription
        }
    }

    func load(_ index: Int) {
        guard let engine, chapters.indices.contains(index) else { return }
        do {
            sounds.stop()
            let field = try engine.load(index)
            chapter = field.chapter
            penGuide = field.penGuide
            opening = chapter == 0
            showPaw = !optionalPaw
            pasture.load(field)
            paused = false
            choosing = false
            complete = false
            result = nil
            failure = nil
            try render(engine.step(0))
            UserDefaults.standard.set(chapter, forKey: CampaignProgress.location)
        } catch {
            failure = error.localizedDescription
        }
    }

    private var running: Bool { active && !paused && !choosing && failure == nil }

    // Read buttons before the pause guard so Menu can resume the game.
    // A new profile needs a neutral sample before it can move any dogs.
    private func pollButtons(_ engine: Simulation) throws {
        let pad = GCController.current?.extendedGamepad
            ?? GCController.controllers().first { $0.extendedGamepad != nil }?.extendedGamepad
        if controller !== pad {
            try engine.resetGamepad()
            controller = pad
            menuHeld = pad?.buttonMenu.isPressed == true
            advanceHeld = pad?.buttonA.isPressed == true
        }
        guard let pad else { return }
        let menu = pad.buttonMenu.isPressed, advance = pad.buttonA.isPressed
        defer { menuHeld = menu; advanceHeld = advance }
        if menu && !menuHeld {
            if choosing { choosing = false }
            else if !opening && !complete { paused.toggle() }
        } else if advance && !advanceHeld && !choosing {
            if opening { begin() }
            else if complete { load((chapter + 1) % chapters.count) }
            else if paused { paused = false }
        }
    }

    func tick(_ delta: Double) {
        guard active, failure == nil, let engine else { return }
        do { try pollButtons(engine) }
        catch { failure = error.localizedDescription; return }
        guard running else { return }
        let seconds = min(delta, 0.05)
        // Story cards keep the pasture alive without stepping the game,
        // replaying the last call or recording the same score again.
        pasture.advance(seconds, complete: complete, reduceMotion: reduceMotion)
        guard !complete else { return }
        do {
            if let controller, !opening { try engine.gamepad(controller, seconds: seconds) }
            try render(engine.step(seconds))
        } catch {
            failure = error.localizedDescription
        }
    }

    func sendDogs(to point: SIMD3<Float>) {
        guard running, !complete, let engine, !selected.isEmpty else { return }
        opening = false
        // Invert the pasture's local metre scale after removing all parent transforms.
        do {
            try engine.move(x: point.x * 2000 + 600, y: point.z * 2000 + 450)
            try render(engine.step(0))
        } catch {
            failure = error.localizedDescription
        }
    }

    func togglePaw() {
        guard let engine else { return }
        showPaw.toggle()
        do {
            try render(engine.step(0))
        } catch {
            failure = error.localizedDescription
        }
    }

    func toggle(_ id: String) {
        guard let engine else { return }
        do {
            try engine.toggle(id)
            try render(engine.step(0))
        } catch {
            failure = error.localizedDescription
        }
    }

    private func render(_ frame: Frame) {
        if running, let voice = frame.voice { sounds.play(voice) }
        pasture.update(frame, showPaw: showPaw, reduceMotion: reduceMotion)
        // Avoid invalidating SwiftUI for animal motion alone.
        let names = frame.dogs.filter { $0.state != "lost" }.map(\.id)
        let selection = Set(frame.dogs.filter(\.selected).map(\.id))
        let stationed = Set(frame.gaps.compactMap(\.guard) + frame.dogs.compactMap(\.matchedBy))
        if posted != stationed { posted = stationed }
        let count: String
        if frame.sheep.isEmpty {
            let total = frame.complete ? frame.penned : frame.dogs.count - names.count
            count = "\(frame.penned) / \(total) found"
        } else if penGuide != nil {
            let black = frame.sheep.filter { $0.black == true }
            let home = black.filter { $0.state == "penned" }.count
            count = "\(frame.penned - home)/\(frame.sheep.count - black.count) white · \(home)/\(black.count) black"
        } else {
            count = "\(frame.penned) / \(frame.sheep.count) penned"
        }
        if dogs != names { dogs = names }
        if selected != selection { selected = selection }
        if score != count { score = count }
        if clicks != frame.clicks { clicks = frame.clicks }
        if silver != (frame.silver == true) { silver = frame.silver == true }
        let time = ChapterTime(ticks: frame.elapsedTicks, complete: frame.complete)
        if clock != time { clock = time }
        let tip = instructions(frame)
        if hint != tip { hint = tip }
        if frame.complete && !complete {
            complete = true
            result = frame.scorecard
            if let result {
                let best = CampaignProgress.record(result, for: chapter, in: .standard)
                if best.isSilver { silverRuns[chapter] = best }
                else { bestRuns[chapter] = best }
            }
            completedChapters.insert(chapter)
            UserDefaults.standard.set(Array(completedChapters), forKey: CampaignProgress.completions)
            UserDefaults.standard.set((chapter + 1) % chapters.count, forKey: CampaignProgress.location)
        }
    }

    private func instructions(_ frame: Frame) -> String {
        if !frame.feedback.isEmpty { return frame.feedback }
        let free = dogs.filter { !posted.contains($0) }
        if let waiting = dogs.first(where: { posted.contains($0) && selected.contains($0) }) {
            if controller != nil, let dog = free.first {
                return "Choose " + dog.capitalized + " with the right stick to leave " + waiting.capitalized + " here."
            }
            let next = selected.count == 1 && free.count == 1 ? " Then select \(free[0].capitalized)." : ""
            return "Deselect \(waiting.capitalized) to leave him here." + next
        }
        if selected.isEmpty {
            return free.count == 1 ? "Select \(free[0].capitalized) to move him." : "Select a free dog to move."
        }
        if penGuide != nil { return chapters[chapter].hint }
        if controller != nil && frame.elapsedTicks == 0 { return stickHelp }
        if selected.count > 1 && controller == nil { return "Deselect a dog to leave it behind." }
        if !posted.isEmpty, let dog = selected.first {
            if frame.sheep.isEmpty { return "Send \(dog.capitalized) to the remaining heart." }
            if frame.gaps.contains(where: { $0.guard == nil }) {
                return "Send \(dog.capitalized) to an open shield. Leave the other guards in place."
            }
            if showPaw { return "Leave the guards in place. Keep moving \(dog.capitalized) behind the flock." }
        }
        if chapter == 0 && controller != nil { return "Guide Ace to the heart by the haystack." }
        if chapter == 0 { return "Pinch the grass under the heart to send Ace to Shep." }
        if frame.regrouping && chapter == 12 {
            return "Look for the orange mark. Send Ace behind the stray to bring the pair together."
        }
        if chapter > 1 && frame.dogs.filter({ $0.state == "lost" }).count == 1 && frame.guidePoint == nil {
            return controller != nil ? "Steer to the heart to reach Shep." : "Pinch the grass under the heart to reach Shep."
        }
        return chapters[chapter].hint
    }

    var stickHelp: String {
        if dogs.count == 1 {
            return silver ? "Steer with the left stick. Earn silver sheep for finishing, time and dogs."
                : "Steer with the left stick for silver sheep, or pinch a destination for gold."
        }
        let pair = dogs.count > 2 ? " or between two" : ""
        let trio = dogs.count == 4 ? " Tilt gently for three." : ""
        return "Left stick steers. Aim the right stick at a dog" + pair + "." + trio + " R3 or the top face button selects all."
    }
}

@MainActor
private struct ControlPanel: View {
    private let pastureGreen = Color(red: 0.035, green: 0.32, blue: 0.22)
    private let charcoal = Color(red: 0.16, green: 0.17, blue: 0.18)
    let game: GameSession

    var body: some View {
        VStack(spacing: game.complete && !game.choosing ? 6 : 10) {
            if let failure = game.failure {
                Text("Herdle couldn’t open the pasture").font(.headline)
                Text(failure).lineLimit(2)
                Button("Try again") { game.start() }
            } else if game.choosing {
                chapterPicker
            } else if game.chapters.indices.contains(game.chapter) {
                if game.opening {
                    storyCard(title: "The Way Home", symbol: "cloud.bolt.rain.fill",
                              passage: "Thunder rattles the barn. The storm has scattered the four sheepdogs across the farm. Through the rain, Ace hears a woof from the haystack.",
                              action: "Find Shep") { game.begin() }
                } else if game.complete {
                    let chapter = game.chapter
                    let beat = game.chapters[chapter]
                    storyCard(title: beat.title,
                              symbol: chapter == game.chapters.count - 1 ? "house.fill" : "pawprint.fill",
                              passage: beat.passage, action: beat.action) {
                        game.load((chapter + 1) % game.chapters.count)
                    }
                } else {
                    controls
                }
            } else {
                ProgressView("Opening the pasture")
            }
        }
        .fontDesign(.rounded)
        .frame(width: 750, height: 200)
        .padding(.horizontal, 18)
        .glassBackgroundEffect(in: RoundedRectangle(cornerRadius: 40, style: .continuous))
    }

    @ViewBuilder private func storyCard(title: String, symbol: String, passage: String,
                                        action: String, advance: @escaping () -> Void) -> some View {
        Label(title, systemImage: symbol).font(.title.bold()).accessibilityAddTraits(.isHeader)
        Text(passage)
            .font(.title3)
            .lineLimit(2).minimumScaleFactor(0.75).multilineTextAlignment(.center)
        if let card = game.result { ChapterResult(card: card) }
        HStack {
            Button { game.choose() } label: { Label("Chapters", systemImage: "book") }
            Button(action: advance) {
                if let pad = game.controller { Label(action, systemImage: pad.buttonA.sfSymbolsName ?? "a.circle") }
                else { Text(action) }
            }
            .tint(pastureGreen).foregroundStyle(.white)
        }
    }

    @ViewBuilder private var controls: some View {
        HStack(spacing: 12) {
            Button { game.choose() } label: {
                Label("\(game.chapter + 1) · \(game.chapters[game.chapter].name)", systemImage: "square.grid.2x2")
                    .lineLimit(1).minimumScaleFactor(0.7)
            }
            .accessibilityHint("Choose a chapter")
            Spacer()
            VStack(spacing: 2) {
                Text(game.score).monospacedDigit().lineLimit(1).minimumScaleFactor(0.75)
                    .accessibilityHint(game.penGuide ?? "")
                RunReadout(game: game).font(.subheadline)
            }
            .layoutPriority(1)
            if game.optionalPaw {
                Button { game.togglePaw() } label: {
                    Label(game.showPaw ? "Hide hint" : "Hint", systemImage: "lightbulb")
                }
                .accessibilityHint("Show or hide the paw that marks a useful position.")
            }
            Button { game.paused.toggle() } label: {
                Label(game.paused ? "Resume" : "Pause", systemImage: game.paused ? "play.fill" : "pause.fill")
                    .labelStyle(.iconOnly)
            }
            Button { game.load(game.chapter) } label: {
                Label("Restart chapter", systemImage: "arrow.counterclockwise").labelStyle(.iconOnly)
            }
        }
        HStack(spacing: 12) {
            ForEach(game.dogs, id: \.self) { id in
                let selected = game.selected.contains(id)
                Button { game.toggle(id) } label: {
                    if game.controller != nil, let direction = selectorDirection(id) {
                        Image(systemName: direction).font(.caption)
                    }
                    Label(id.capitalized, systemImage: game.posted.contains(id) ? "shield.fill" :
                          (selected ? "checkmark.circle.fill" : "pawprint.fill"))
                }
                .tint(selected ? pastureGreen : charcoal)
                .foregroundStyle(.white)
                .accessibilityValue(game.posted.contains(id) ? "In position" : "")
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        Text(game.paused ? pauseHelp : game.hint).font(.body)
            .lineLimit(2).minimumScaleFactor(0.85).multilineTextAlignment(.center)
    }

    private var pauseHelp: String {
        game.controller == nil ? "Paused" : "Paused · Menu resumes. " + game.stickHelp
    }

    private func selectorDirection(_ id: String) -> String? {
        guard let index = game.dogs.firstIndex(of: id) else { return nil }
        switch game.dogs.count {
        case 2: return ["arrow.left", "arrow.right"][index]
        case 3: return ["arrow.up", "arrow.down.right", "arrow.down.left"][index]
        case 4: return ["arrow.up", "arrow.right", "arrow.down", "arrow.left"][index]
        default: return nil
        }
    }

    @ViewBuilder private var chapterPicker: some View {
        HStack {
            Text("The Way Home").font(.title2.bold()).accessibilityAddTraits(.isHeader)
            Text("\(game.completedChapters.count) / \(game.chapters.count) complete")
                .monospacedDigit().foregroundStyle(.secondary)
            Spacer()
            Button { game.page -= 1 } label: {
                Label("Previous chapters", systemImage: "chevron.left")
            }.labelStyle(.iconOnly).disabled(game.page == 0)
            Text("\(game.page + 1) / \(game.pageCount)").monospacedDigit()
                .accessibilityLabel("Page \(game.page + 1) of \(game.pageCount)")
            Button { game.page += 1 } label: {
                Label("Next chapters", systemImage: "chevron.right")
            }.labelStyle(.iconOnly).disabled(game.page + 1 >= game.pageCount)
            Button("Back") { game.choosing = false }
        }
        let start = game.pages[game.page].lowerBound
        let end = game.pages[game.page].upperBound
        if end - start == 3 {
            Text(game.chapters[start].lesson).font(.headline).accessibilityAddTraits(.isHeader)
            HStack {
                ForEach(start..<end, id: \.self) { chapterButton($0) }
            }
        } else {
            ForEach(Array(stride(from: start, to: end, by: 2)), id: \.self) { i in
                HStack {
                    Text(game.chapters[i].lesson)
                        .font(.headline).lineLimit(2).minimumScaleFactor(0.75)
                        .frame(width: 188, alignment: .leading)
                        .accessibilityAddTraits(.isHeader)
                    chapterButton(i)
                    if i + 1 < end { chapterButton(i + 1) }
                }
            }
        }
    }

    private func chapterButton(_ chapter: Int) -> some View {
        let item = game.chapters[chapter]
        let done = game.completedChapters.contains(chapter)
        let current = chapter == game.chapter
        let records = [game.bestRuns[chapter], game.silverRuns[chapter]].compactMap { $0 }
        let description = records.map { "Best run. " + $0.spoken }.joined(separator: " ")
        return Button { game.load(chapter) } label: {
            VStack(spacing: 2) {
                HStack(spacing: 6) {
                    Text("\(chapter + 1)").monospacedDigit().foregroundStyle(.secondary)
                    Text(item.name).lineLimit(1).minimumScaleFactor(0.7)
                    if done && records.isEmpty { Image(systemName: "checkmark").font(.caption) }
                }
                ForEach(records.indices, id: \.self) { i in
                    let best = records[i]
                    HStack(spacing: 8) {
                        SheepGrade(count: best.sheep, size: 16, silver: best.isSilver)
                        Label(best.time.display, systemImage: "stopwatch")
                        if !best.isSilver { Label("\(best.clicks)", systemImage: "hand.tap.fill") }
                        Label("\(best.dogsUsed)", systemImage: "dog.fill")
                    }
                    .font(.caption).monospacedDigit().lineLimit(1).minimumScaleFactor(0.75)
                }
            }.frame(maxWidth: .infinity)
        }
        .tint(current ? pastureGreen : charcoal)
        .foregroundStyle(.white)
        .accessibilityLabel("Chapter \(chapter + 1), \(item.name), \(item.lesson)")
        .accessibilityValue(records.isEmpty ? (done ? "Completed" : "Unfinished") : description)
        .accessibilityAddTraits(current ? .isSelected : [])
    }
}

private extension Scorecard {
    var clickText: String { clicks == 1 ? "1 click" : "\(clicks) clicks" }
    var dogText: String { dogsUsed == 1 ? "1 dog" : "\(dogsUsed) dogs" }
    var spoken: String {
        if isSilver { return "\(sheep) out of 3 silver sheep. \(time.spoken), \(dogText)." }
        return "\(sheep) out of 3 golden sheep. \(time.spoken), \(clickText), \(dogText)."
    }
    var goals: String {
        let team = parDogs == 1 ? "1 dog" : "\(parDogs) dogs"
        if isSilver { return "Silver sheep     •     Time ≤ \(parSeconds)s     •     Team ≤ \(team)" }
        return "Time goal ≤ \(parSeconds)s     •     Team goal ≤ \(parClicks) clicks and \(team)"
    }
}

private struct ChapterResult: View {
    let card: Scorecard

    var body: some View {
        HStack(spacing: 24) {
            SheepGrade(count: card.sheep, size: 34, silver: card.isSilver)
            VStack(spacing: 2) {
                HStack(spacing: 22) {
                    Label(card.time.display, systemImage: "stopwatch")
                    if !card.isSilver { Label(card.clickText, systemImage: "hand.tap.fill") }
                    Label(card.dogText, systemImage: "dog.fill")
                }
                .font(.headline).monospacedDigit()
                Text(card.goals).font(.subheadline).foregroundStyle(.secondary)
            }
            .lineLimit(1).minimumScaleFactor(0.8)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(card.spoken)
        .accessibilityHint((card.isSilver ? "One silver sheep each for finishing, time and dogs. " :
            "One golden sheep for finishing, one for the time goal and one for meeting both team targets. ") + card.goals)
    }
}

// Scorecard fleece reflects the control scheme, independent of the flock.
private struct SheepGrade: View {
    let count: Int
    let size: CGFloat
    let silver: Bool

    var body: some View {
        HStack(spacing: size / 8) {
            ForEach(0..<3, id: \.self) { slot in
                let earned = slot < count
                Canvas { context, _ in
                    context.scaleBy(x: size / 20, y: size / 20)
                    func block(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ color: Color) {
                        context.fill(Path(CGRect(x: x, y: y, width: w, height: h)), with: .color(color))
                    }
                    let rim = silver ? Color(red: 0.25, green: 0.34, blue: 0.42) : Color(red: 167/255, green: 99/255, blue: 13/255)
                    let shadow = silver ? Color(red: 0.55, green: 0.64, blue: 0.73) : Color(red: 236/255, green: 163/255, blue: 27/255)
                    let fleece = silver ? Color(red: 0.81, green: 0.87, blue: 0.93) : Color(red: 1, green: 207/255, blue: 56/255)
                    let glint = silver ? Color.white : Color(red: 1, green: 242/255, blue: 162/255)
                    let charcoal = Color(red: 56/255, green: 70/255, blue: 67/255)
                    let peach = Color(red: 1, green: 0.68, blue: 0.61)
                    block(5, 1, 10, 9, rim)
                    block(3, 3, 14, 7, rim)
                    block(1, 6, 18, 5, rim)
                    block(2, 7, 16, 3, shadow)
                    block(4, 4, 12, 6, shadow)
                    block(4, 4, 12, 4, fleece)
                    block(6, 2, 8, 7, fleece)
                    block(6, 2, 6, 1, glint)
                    block(4, 4, 3, 2, glint)
                    block(0, 9, 20, 5, charcoal)
                    block(1, 10, 3, 2, peach)
                    block(16, 10, 3, 2, peach)
                    block(4, 8, 3, 8, charcoal)
                    block(13, 8, 3, 8, charcoal)
                    block(6, 10, 8, 9, charcoal)
                    block(6, 11, 2, 3, .white)
                    block(12, 11, 2, 3, .white)
                    block(9, 15, 2, 1, peach)
                }
                .frame(width: size, height: size)
                .saturation(earned ? 1 : 0)
                .opacity(earned ? 1 : 0.3)
            }
        }
    }
}

// Read the clock here so ticks don't refresh the whole control panel.
@MainActor
private struct RunReadout: View {
    let game: GameSession

    var body: some View {
        HStack(spacing: 14) {
            if game.silver {
                Label("Silver", systemImage: "gamecontroller.fill").accessibilityLabel("Silver sheep")
            } else {
                Label("\(game.clicks)", systemImage: "hand.tap.fill")
                    .accessibilityLabel("Clicks")
                    .accessibilityValue("\(game.clicks)")
            }
            Label(game.clock.display, systemImage: "stopwatch")
                .accessibilityLabel("Elapsed time")
                .accessibilityValue(game.clock.spoken)
                .accessibilityAddTraits(game.complete ? [] : .updatesFrequently)
        }
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
}
