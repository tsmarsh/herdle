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
            .simultaneousGesture(
                SpatialTapGesture().targetedToEntity(game.pasture.surface).onEnded { value in
                    let local = value.convert(value.location3D, from: .local, to: game.pasture.root)
                    game.sendDogs(to: local)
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
    @ObservationIgnored var active = false
    @ObservationIgnored var reduceMotion = false
    @ObservationIgnored private var engine: Simulation?
    @ObservationIgnored private var elapsed = 0.0
    private(set) var levels: [String] = []
    private(set) var chapters: [Chapter] = []
    var page = 0
    var pageCount: Int { (chapters.count + 3) / 4 }
    private(set) var current = 0
    private(set) var chapter: Int?
    private(set) var opening = false
    private(set) var completedChapters = Set<Int>()
    private(set) var posted = Set<String>()
    private(set) var showPaw = true
    // Offer optional help on the second herding challenge of each pair
    // and on the three final puzzles. Early navigation keeps its trail.
    var optionalPaw: Bool {
        guard let chapter else { return false }
        return chapter >= chapters.count - 3 || (chapter >= 5 && chapter % 2 == 1 && chapter != 9)
    }
    var classicCount: Int { levels.count - chapters.count }
    private(set) var finished = Set(UserDefaults.standard.array(forKey: "finished") as? [Int] ?? [])
    private(set) var dogs: [String] = []
    private(set) var selected: Set<String> = []
    private(set) var score = ""
    private(set) var hint = ""
    private(set) var complete = false
    private(set) var failure: String?
    var paused = false
    var choosing = false
    var browsingClassic = false

    func choose() {
        page = (chapter ?? 0) / 4
        browsingClassic = chapter == nil
        choosing = true
    }

    func begin() { opening = false }

    init() {
        // Lift the back edge so the player can see over the front fence.
        pasture.root.orientation = simd_quatf(angle: 0.31, axis: [1, 0, 0])
        pasture.root.position = [0, 0.044, -0.016]
        table.addChild(pasture.root)
    }

    func start() {
        do {
            let simulation = try Simulation()
            engine = simulation
            levels = simulation.levels
            chapters = simulation.chapters
            let defaults = UserDefaults.standard
            CampaignProgress.migrate(in: defaults)
            completedChapters = Set(defaults.array(forKey: CampaignProgress.completions) as? [Int] ?? [])
            if defaults.bool(forKey: "playClassic") {
                let saved = defaults.integer(forKey: "level")
                load((0..<classicCount).contains(saved) ? saved : 0)
            } else {
                let saved = defaults.integer(forKey: CampaignProgress.location)
                load(classicCount + (chapters.indices.contains(saved) ? saved : 0))
            }
        } catch {
            failure = error.localizedDescription
        }
    }

    func load(_ index: Int) {
        guard let engine, levels.indices.contains(index) else { return }
        do {
            let field = try engine.load(index)
            chapter = chapters.indices.contains(field.chapter) ? field.chapter : nil
            opening = chapter == 0
            showPaw = !optionalPaw
            pasture.load(field)
            current = index
            elapsed = 0
            paused = false
            choosing = false
            complete = false
            failure = nil
            try render(engine.step(0))
            UserDefaults.standard.set(chapter == nil, forKey: "playClassic")
            if let chapter {
                UserDefaults.standard.set(chapter, forKey: CampaignProgress.location)
            } else {
                UserDefaults.standard.set(index, forKey: "level")
            }
        } catch {
            failure = error.localizedDescription
        }
    }

    private var running: Bool { active && !paused && !choosing && failure == nil }

    func tick(_ delta: Double) {
        guard running, let engine else { return }
        let seconds = min(delta, 0.05)
        // Leave the weather running on story cards without advancing the game.
        if !reduceMotion { pasture.advanceRain(seconds) }
        guard !complete else { return }
        do {
            elapsed += seconds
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
        pasture.update(frame, time: elapsed, showPaw: showPaw)
        // Avoid invalidating SwiftUI for animal motion alone.
        let names = frame.dogs.filter { $0.state != "lost" }.map(\.id)
        let selection = Set(frame.dogs.filter(\.selected).map(\.id))
        let stationed = Set(frame.gaps.compactMap(\.guard) + frame.dogs.compactMap(\.matchedBy))
        if posted != stationed { posted = stationed }
        let count: String
        if chapter != nil && frame.sheep.isEmpty {
            let total = frame.complete ? frame.penned : frame.dogs.count - names.count
            count = "\(frame.penned) / \(total) found"
        } else {
            count = "\(frame.penned) / \(frame.sheep.count - frame.fallen) penned"
                + (frame.fallen > 0 ? " · \(frame.fallen) fallen" : "")
        }
        if dogs != names { dogs = names }
        if selected != selection { selected = selection }
        if score != count { score = count }
        let tip = instructions(frame)
        if hint != tip { hint = tip }
        if frame.complete && !complete {
            complete = true
            if let chapter {
                completedChapters.insert(chapter)
                UserDefaults.standard.set(Array(completedChapters), forKey: CampaignProgress.completions)
                UserDefaults.standard.set((chapter + 1) % chapters.count, forKey: CampaignProgress.location)
            } else {
                finished.insert(current)
                UserDefaults.standard.set(Array(finished), forKey: "finished")
            }
        }
    }

    private func instructions(_ frame: Frame) -> String {
        if !frame.feedback.isEmpty { return frame.feedback }
        if let chapter {
            let free = dogs.filter { !posted.contains($0) }
            if let waiting = dogs.first(where: { posted.contains($0) && selected.contains($0) }) {
                let next = selected.count == 1 && free.count == 1 ? " Then select \(free[0].capitalized)." : ""
                return "Deselect \(waiting.capitalized) to leave him here." + next
            }
            if selected.isEmpty {
                return free.count == 1 ? "Select \(free[0].capitalized) to move him." : "Select a free dog to move."
            }
            if selected.count > 1 {
                return "Choose one dog at a time. Deselect a dog to leave him behind."
            }
            if !posted.isEmpty, let dog = selected.first {
                if frame.sheep.isEmpty { return "Send \(dog.capitalized) to the remaining heart." }
                if frame.gaps.contains(where: { $0.guard == nil }) {
                    return "Send \(dog.capitalized) to an open shield. Leave the other guards in place."
                }
                if frame.guidePoint == nil { return "Keep the gaps covered while the sheep move." }
                if showPaw { return "Keep the gaps covered. Send \(dog.capitalized) to the gold paw." }
            }
            if chapter == 0 { return "Pinch the grass under the heart to send Ace to Shep." }
            if frame.regrouping && chapter == 12 {
                return "Look for the orange mark. Send Ace behind the stray to bring the pair together."
            }
            if chapter > 1 && frame.dogs.filter({ $0.state == "lost" }).count == 1 && frame.guidePoint == nil {
                return "Pinch the grass under the heart to reach Shep."
            }
            return chapters[chapter].hint
        }
        if selected.isEmpty { return "Choose a dog to move." }
        let who = selected.count == 1 ? (selected.first ?? "").capitalized : "your dogs"
        return "Look at the grass and pinch to send \(who) there."
    }
}

@MainActor
private struct ControlPanel: View {
    private let pastureGreen = Color(red: 0.035, green: 0.32, blue: 0.22)
    private let charcoal = Color(red: 0.16, green: 0.17, blue: 0.18)
    let game: GameSession

    var body: some View {
        VStack(spacing: 10) {
            if let failure = game.failure {
                Text("Herdle couldn’t open the pasture").font(.headline)
                Text(failure).lineLimit(2)
                Button("Try again") { game.start() }
            } else if game.choosing {
                levelPicker
            } else if game.levels.indices.contains(game.current) {
                if game.opening {
                    storyCard(title: "The Way Home", symbol: "cloud.bolt.rain.fill",
                              passage: "Thunder rattles the barn. The storm has scattered the four sheepdogs across the farm. Through the rain, Ace hears a woof from the haystack.",
                              action: "Find Shep") { game.begin() }
                } else if game.complete, let chapter = game.chapter {
                    let beat = game.chapters[chapter]
                    storyCard(title: beat.title,
                              symbol: chapter == game.chapters.count - 1 ? "house.fill" : "pawprint.fill",
                              passage: beat.passage, action: beat.action) {
                        game.load(game.classicCount + (chapter + 1) % game.chapters.count)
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
        HStack {
            Button { game.choose() } label: { Label("Chapters", systemImage: "book") }
            Button(action, action: advance).tint(pastureGreen).foregroundStyle(.white)
        }
    }

    @ViewBuilder private var controls: some View {
        HStack(spacing: 12) {
            Button { game.choose() } label: {
                Label(game.chapter.map { "\($0 + 1) · " + game.levels[game.current] } ?? game.levels[game.current], systemImage: "square.grid.2x2")
                    .lineLimit(1).minimumScaleFactor(0.7)
            }
            .accessibilityHint("Choose a story chapter or a classic level")
            Spacer()
            Text(game.score).monospacedDigit().lineLimit(1).minimumScaleFactor(0.75)
            if game.optionalPaw {
                Button { game.togglePaw() } label: {
                    Label(game.showPaw ? "Hide hint" : "Hint", systemImage: "lightbulb")
                }
                .accessibilityHint("Show or hide the paw that marks a useful position.")
            }
            if !game.complete {
                Button { game.paused.toggle() } label: {
                    Label(game.paused ? "Resume" : "Pause", systemImage: game.paused ? "play.fill" : "pause.fill")
                        .labelStyle(.iconOnly)
                }
            }
            Button { game.load(game.current) } label: {
                Label("Restart level", systemImage: "arrow.counterclockwise").labelStyle(.iconOnly)
            }
        }
        if game.complete {
            HStack {
                Label("Level complete", systemImage: "rosette").font(.title2)
                if game.current + 1 < game.classicCount {
                    Button("Next level") { game.load(game.current + 1) }
                } else {
                    Button("Choose a level") { game.choose() }
                }
            }
        } else {
            HStack(spacing: 12) {
                ForEach(game.dogs, id: \.self) { id in
                    let selected = game.selected.contains(id)
                    Button { game.toggle(id) } label: {
                        Label(id.capitalized, systemImage: game.posted.contains(id) ? "shield.fill" :
                              (selected ? "checkmark.circle.fill" : "pawprint.fill"))
                    }
                    .tint(selected ? pastureGreen : charcoal)
                    .foregroundStyle(.white)
                    .accessibilityValue(game.posted.contains(id) ? "In position" : "")
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            Text(game.paused ? "Paused" : game.hint).font(.body)
                .lineLimit(2).minimumScaleFactor(0.85).multilineTextAlignment(.center)
        }
    }

    @ViewBuilder private var levelPicker: some View {
        @Bindable var game = self.game
        HStack {
            Picker("Mode", selection: $game.browsingClassic) {
                Text("The Way Home").tag(false)
                Text("Classic levels").tag(true)
            }
            .pickerStyle(.segmented)
            if !game.browsingClassic {
                Button { game.page -= 1 } label: {
                    Label("Previous chapters", systemImage: "chevron.left")
                }.labelStyle(.iconOnly).disabled(game.page == 0)
                Text("\(game.page + 1) / \(game.pageCount)").monospacedDigit()
                    .accessibilityLabel("Page \(game.page + 1) of \(game.pageCount)")
                Button { game.page += 1 } label: {
                    Label("Next chapters", systemImage: "chevron.right")
                }.labelStyle(.iconOnly).disabled(game.page + 1 >= game.pageCount)
            }
            Button("Back") { game.choosing = false }
        }
        if game.browsingClassic {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 8), spacing: 6) {
                ForEach(0..<game.classicCount, id: \.self) { i in
                    let done = game.finished.contains(i)
                    Button { game.load(i) } label: {
                        HStack(spacing: 3) {
                            Text("\(i + 1)")
                            if done { Image(systemName: "checkmark").font(.caption) }
                        }
                    }
                    .buttonBorderShape(.capsule)
                    .accessibilityLabel(game.levels[i])
                    .accessibilityValue(done ? "Completed" : "Unfinished")
                }
            }
        } else {
            let start = game.page * 4
            let end = min(start + 4, game.chapters.count)
            if end - start == 3 {
                Text("The final three").font(.headline).accessibilityAddTraits(.isHeader)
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
    }

    private func chapterButton(_ chapter: Int) -> some View {
        let item = game.chapters[chapter]
        let done = game.completedChapters.contains(chapter)
        let current = chapter == game.chapter
        return Button { game.load(game.classicCount + chapter) } label: {
            HStack(spacing: 6) {
                Text("\(chapter + 1)").monospacedDigit().foregroundStyle(.secondary)
                Text(item.name).lineLimit(1).minimumScaleFactor(0.7)
                if done { Image(systemName: "checkmark").font(.caption) }
            }.frame(maxWidth: .infinity)
        }
        .tint(current ? pastureGreen : charcoal)
        .foregroundStyle(.white)
        .accessibilityLabel("Chapter \(chapter + 1), \(item.name), \(item.lesson)")
        .accessibilityValue(done ? "Completed" : "Unfinished")
        .accessibilityAddTraits(current ? .isSelected : [])
    }
}
