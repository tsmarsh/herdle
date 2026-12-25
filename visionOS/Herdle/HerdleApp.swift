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

private struct Chapter {
    let reunion: String
    let passage: String
    let action: String
    let hint: String
    let symbol: String

    static let route = [
        Chapter(reunion: "There’s Shep!",
                passage: "Shep sneezes out a mouthful of straw. A bark carries on the wind and he races into the orchard. Can Ace follow him through the rain?",
                action: "Follow Shep", hint: "Pinch the grass under the heart to send Ace to Shep.", symbol: "heart.fill"),
        Chapter(reunion: "A tiny bleat",
                passage: "The clouds are breaking. Shep trots ahead to sniff out the others. Between the last few raindrops, Ace hears a tiny bleat by the brook.",
                action: "Help the lamb", hint: "Pinch each gold paw to steer Ace around the apple trees.", symbol: "leaf.fill"),
        Chapter(reunion: "A long, cool drink",
                passage: "The lamb dips her nose in the trough. Across the lane, her brother is stranded behind a tumble of rocks.",
                action: "Round the rocks", hint: "Sheep move away from dogs. Pinch the gold paw behind the lamb.", symbol: "drop.fill"),
        Chapter(reunion: "Back together",
                passage: "The lambs tuck into the clover. Shep comes racing back. He’s heard two barks, one at each end of the field!",
                action: "Search in pairs", hint: "To turn the lamb, move Ace to the new paw behind him.", symbol: "leaf.fill"),
        Chapter(reunion: "Four tails wagging",
                passage: "Duke and Fido are safe! They stay with the lambs while Ace and Shep help one last ewe. Her favourite escape route is still wide open.",
                action: "Guard the gap", hint: "Send a dog around the rocks to one heart. His friend can take the other.", symbol: "pawprint.fill"),
        Chapter(reunion: "Everyone’s safe",
                passage: "With one dog guarding the gap and the other at her heels, the ewe settles in for supper. A light comes on at the farmhouse.",
                action: "Head home", hint: "Send one dog to guard the gap marked by the blue shield.", symbol: "sun.horizon.fill"),
        Chapter(reunion: "Home at last",
                passage: "Three sheep have grass and water. Four muddy dogs curl up by the fire. As the rain starts again, nobody stirs.",
                action: "Play again", hint: "Pinch the grass by the front door to bring the pack home.", symbol: "house.fill")
    ]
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
    private(set) var current = 0
    private(set) var chapter: Int?
    private(set) var opening = false
    private(set) var completedChapters = Set(UserDefaults.standard.array(forKey: "completedChapters") as? [Int] ?? [])
    var classicCount: Int { levels.count - Chapter.route.count }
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
            let defaults = UserDefaults.standard
            if defaults.bool(forKey: "playClassic") {
                let saved = defaults.integer(forKey: "level")
                load((0..<classicCount).contains(saved) ? saved : 0)
            } else {
                let saved = defaults.integer(forKey: "storyChapter")
                load(classicCount + (Chapter.route.indices.contains(saved) ? saved : 0))
            }
        } catch {
            failure = error.localizedDescription
        }
    }

    func load(_ index: Int) {
        guard let engine, levels.indices.contains(index) else { return }
        do {
            let field = try engine.load(index)
            chapter = Chapter.route.indices.contains(field.chapter) ? field.chapter : nil
            opening = chapter == 0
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
                UserDefaults.standard.set(chapter, forKey: "storyChapter")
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
        pasture.update(frame, time: elapsed)
        // Avoid invalidating SwiftUI for animal motion alone.
        let names = frame.dogs.filter { $0.state != "lost" }.map(\.id)
        let selection = Set(frame.dogs.filter(\.selected).map(\.id))
        let count: String
        switch chapter {
        case 0: count = "\(names.count) / 4 together"
        case 1: count = "\(frame.complete ? 1 : 0) / 1 Shep reached"
        case 4: count = "\(2 + frame.penned) / 4 together"
        case 6: count = "\(frame.penned) / 4 home"
        default:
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
                UserDefaults.standard.set(Array(completedChapters), forKey: "completedChapters")
                UserDefaults.standard.set((chapter + 1) % Chapter.route.count, forKey: "storyChapter")
            } else {
                finished.insert(current)
                UserDefaults.standard.set(Array(finished), forKey: "finished")
            }
        }
    }

    private func instructions(_ frame: Frame) -> String {
        if chapter == 4 || chapter == 5 {
            if frame.sheep.first?.state == "spooked" { return "She’s making for the gap! Send one dog to the blue shield first." }
            // Keep the first dog in place while teaching selection. Either dog
            // can be sent first, even when the player starts with both selected.
            if let posted = frame.guard ?? frame.dogs.compactMap(\.matchedBy).first,
               let other = dogs.first(where: { $0 != posted }) {
                if selected.contains(posted) {
                    let next = selected.contains(other) ? "" : " Then select \(other.capitalized)."
                    return "Deselect \(posted.capitalized) to leave him here." + next
                }
                if selected.isEmpty { return "Select \(other.capitalized) to move him on his own." }
                if chapter == 4 { return "Send \(other.capitalized) to the remaining heart." }
                if frame.guidePoint == nil { return "Keep \(posted.capitalized) at the gap until the ewe is safe." }
                return "Leave \(posted.capitalized) at the gap. Send \(other.capitalized) to the paw behind the ewe."
            }
            if selected.count > 1 { return "Both dogs will move. Deselect one dog to send the other alone." }
        }
        if selected.isEmpty { return "Choose a dog to move." }
        if frame.guidePoint == nil {
            switch chapter {
            case 1: return "Now pinch the grass under the heart to reach Shep."
            case 2: return "That’s it! The lamb is heading for the pen."
            case 3: return "Watch where the lamb stops. Then move Ace behind him again."
            default: break
            }
        }
        if chapter == 6 && selected.count < 4 { return "Select all four dogs, then pinch the grass by the front door." }
        if let chapter { return Chapter.route[chapter].hint }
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
                    let beat = Chapter.route[chapter]
                    storyCard(title: beat.reunion, symbol: beat.symbol, passage: beat.passage, action: beat.action) {
                        game.load(game.classicCount + (chapter + 1) % Chapter.route.count)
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
                Label(game.levels[game.current], systemImage: "square.grid.2x2")
                    .lineLimit(1).minimumScaleFactor(0.7)
            }
            .accessibilityHint("Choose a story chapter or a classic level")
            Spacer()
            Text(game.score).monospacedDigit().lineLimit(1).minimumScaleFactor(0.75)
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
                        Label(id.capitalized, systemImage: selected ? "checkmark.circle.fill" : "pawprint.fill")
                    }
                    .tint(selected ? pastureGreen : charcoal)
                    .foregroundStyle(.white)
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
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 6) {
                ForEach(Chapter.route.indices, id: \.self) { chapter in
                    let index = game.classicCount + chapter
                    let done = game.completedChapters.contains(chapter)
                    Button { game.load(index) } label: {
                        HStack(spacing: 4) {
                            if done { Image(systemName: "checkmark").font(.caption) }
                            Text(game.levels[index]).lineLimit(1).minimumScaleFactor(0.68)
                        }
                    }
                    .accessibilityValue(done ? "Completed" : "Unfinished")
                }
            }
        }
    }
}
