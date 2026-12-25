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
    @State private var game = GameSession()

    var body: some View {
        GeometryReader3D { geometry in
            RealityView { content, attachments in
                content.add(game.table)
                if let panel = attachments.entity(for: "controls") {
                    panel.position = [0, -0.105, 0.268]
                    panel.scale = SIMD3(repeating: 0.8)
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
    @ObservationIgnored private var engine: Simulation?
    @ObservationIgnored private var elapsed = 0.0
    private(set) var levels: [String] = []
    private(set) var current = 0
    private(set) var finished = Set(UserDefaults.standard.array(forKey: "finished") as? [Int] ?? [])
    private(set) var dogs: [String] = []
    private(set) var selected: Set<String> = []
    private(set) var score = ""
    private(set) var complete = false
    private(set) var failure: String?
    var paused = false
    var choosing = false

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
            let saved = UserDefaults.standard.integer(forKey: "level")
            load(levels.indices.contains(saved) ? saved : 0)
        } catch {
            failure = error.localizedDescription
        }
    }

    func load(_ index: Int) {
        guard let engine, levels.indices.contains(index) else { return }
        do {
            pasture.load(try engine.load(index))
            current = index
            elapsed = 0
            paused = false
            choosing = false
            complete = false
            failure = nil
            try render(engine.step(0))
            UserDefaults.standard.set(index, forKey: "level")
        } catch {
            failure = error.localizedDescription
        }
    }

    private var playing: Bool { active && !paused && !choosing && !complete && failure == nil }

    func tick(_ delta: Double) {
        guard playing, let engine else { return }
        do {
            let seconds = min(delta, 0.05)
            elapsed += seconds
            try render(engine.step(seconds))
        } catch {
            failure = error.localizedDescription
        }
    }

    func sendDogs(to point: SIMD3<Float>) {
        guard playing, let engine, !selected.isEmpty else { return }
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
        let names = frame.dogs.map(\.id)
        let selection = Set(frame.dogs.filter(\.selected).map(\.id))
        let count = "\(frame.penned) / \(frame.sheep.count - frame.fallen) penned"
            + (frame.fallen > 0 ? " · \(frame.fallen) fallen" : "")
        if dogs != names { dogs = names }
        if selected != selection { selected = selection }
        if score != count { score = count }
        if frame.complete && !complete {
            complete = true
            finished.insert(current)
            UserDefaults.standard.set(Array(finished), forKey: "finished")
        }
    }
}

@MainActor
private struct ControlPanel: View {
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
                controls
            } else {
                ProgressView("Opening the pasture")
            }
        }
        .fontDesign(.rounded)
        .frame(width: 710, height: 180)
        .padding(.horizontal, 18)
        .glassBackgroundEffect(in: RoundedRectangle(cornerRadius: 40, style: .continuous))
    }

    @ViewBuilder private var controls: some View {
        HStack(spacing: 12) {
            Button { game.choosing = true } label: {
                Label(game.levels[game.current], systemImage: "square.grid.2x2")
                    .lineLimit(1).minimumScaleFactor(0.7)
            }
            .accessibilityHint("Choose a level")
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
                if game.current + 1 < game.levels.count {
                    Button("Next level") { game.load(game.current + 1) }
                } else {
                    Button("Choose a level") { game.choosing = true }
                }
            }
        } else {
            HStack(spacing: 12) {
                ForEach(game.dogs, id: \.self) { id in
                    let selected = game.selected.contains(id)
                    Button { game.toggle(id) } label: {
                        Label(id.capitalized, systemImage: selected ? "checkmark.circle.fill" : "pawprint.fill")
                    }
                    .tint(selected ? Color.mint : Color.secondary)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            Text(hint).font(.callout)
        }
    }

    private var hint: String {
        if game.paused { return "Paused" }
        if game.selected.isEmpty { return "Choose a dog to move." }
        let who = game.selected.count == 1 ? (game.selected.first ?? "").capitalized : "your dogs"
        return "Look at the grass and pinch to send \(who) there."
    }

    @ViewBuilder private var levelPicker: some View {
        HStack {
            Text("Choose a level").font(.headline)
            Spacer()
            Button("Back") { game.choosing = false }
        }
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 8), spacing: 6) {
            ForEach(game.levels.indices, id: \.self) { i in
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
    }
}
