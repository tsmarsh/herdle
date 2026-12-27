import RealityKit
import UIKit
import simd

// The simulation's xy plane maps to RealityKit's xz plane. Author every
// dimension in simulation units so changing the table scale is lossless.
let unit: Float = 0.0005
typealias V3 = SIMD3<Float>

func position(_ x: Float, _ y: Float) -> V3 {
    V3(x - 600, 0, y - 450) * unit
}

// Batch the blocks of each rigid part into one flat-shaded mesh. Sheep share
// the same mesh resources, and no mesh or material is created during animation.
struct Blocks {
    private var vertices: [V3] = []
    private var normals: [V3] = []
    private var indices: [UInt32] = []
    private var faces: [UInt32] = []
    private var palette: [Int] = []
    private var slots: [Int: UInt32] = [:]

    // x and y are the footprint center, z is the bottom of the block.
    mutating func box(_ x: Float, _ y: Float, _ z: Float, _ width: Float,
                      _ depth: Float, _ height: Float, _ rgb: Int) {
        let center = V3(x, z + height / 2, y) * unit
        let dx = V3(width * unit / 2, 0, 0)
        let dy = V3(0, height * unit / 2, 0)
        let dz = V3(0, 0, depth * unit / 2)
        let slot = slots[rgb] ?? UInt32(palette.count)
        if slots[rgb] == nil {
            slots[rgb] = slot
            palette.append(rgb)
        }
        // Counterclockwise winding viewed from the outside of each face.
        face(center + dx, dy, dz, [1, 0, 0], slot)
        face(center - dx, dz, dy, [-1, 0, 0], slot)
        face(center + dy, dz, dx, [0, 1, 0], slot)
        face(center - dy, dx, dz, [0, -1, 0], slot)
        face(center + dz, dx, dy, [0, 0, 1], slot)
        face(center - dz, dy, dx, [0, 0, -1], slot)
    }

    private mutating func face(_ p: V3, _ u: V3, _ v: V3, _ n: V3, _ slot: UInt32) {
        let i = UInt32(vertices.count)
        vertices.append(contentsOf: [p - u - v, p + u - v, p + u + v, p - u + v])
        normals.append(contentsOf: [n, n, n, n])
        indices.append(contentsOf: [i, i + 1, i + 2, i, i + 2, i + 3])
        faces.append(contentsOf: [slot, slot])
    }

    @MainActor func model(_ name: String, pivot: V3 = .zero) -> ModelEntity {
        var mesh = MeshDescriptor(name: name)
        mesh.positions = MeshBuffers.Positions(pivot == .zero ? vertices : vertices.map { $0 - pivot * unit })
        mesh.normals = MeshBuffers.Normals(normals)
        mesh.primitives = .triangles(indices)
        mesh.materials = .perFace(faces)
        #if os(tvOS)
        // Cool the grass and timber under the warm key light. Keep the
        // animals and gameplay cues bright against the meadow.
        let balance = name == "Flower meadow" ? SIMD3<Double>(0.82, 0.875, 0.965) : .one
        #else
        let balance = SIMD3<Double>.one
        #endif
        let materials: [SimpleMaterial] = palette.map { color in
            let tint = UIColor(red: CGFloat((color >> 16) & 255) / 255 * balance.x,
                               green: CGFloat((color >> 8) & 255) / 255 * balance.y,
                               blue: CGFloat(color & 255) / 255 * balance.z, alpha: 1)
            return SimpleMaterial(color: tint, roughness: 0.9, isMetallic: false)
        }
        let model = ModelEntity()
        model.name = name
        #if os(tvOS)
        model.components.set(EnvironmentLightingConfigurationComponent(environmentLightingWeight: 0.13))
        if name == "Contact shadow", let shade = TVPastureView.contactShadow {
            model.model = shade
            model.position.y = 1.2 * unit
            model.components.set(DynamicLightShadowComponent(castsShadow: false))
            return model
        }
        if name == "Rain" || name == "Splash" {
            model.components.set(DynamicLightShadowComponent(castsShadow: false))
        }
        #endif
        do {
            let resource = try MeshResource.generate(from: [mesh])
            model.model = ModelComponent(mesh: resource, materials: materials)
        } catch {
            assertionFailure("Invalid voxel mesh \(name): \(error)")
        }
        return model
    }
}

// Each shower is a handful of drops that fall together, then splash at the
// same footprints. Animate a few rigid meshes instead of one entity per drop.
@MainActor
private final class Rain {
    let root = Entity()
    private var showers: [(drops: ModelEntity, spray: ModelEntity, offset: Float)] = []
    private let wind: Float
    private let duration: Float
    private var elapsed: Float = 0

    init(storm: Bool) {
        wind = storm ? 0.38 : 0.23
        duration = storm ? 0.60 : 0.74
        let count = storm ? 19 : 14
        var seed = 1943
        func random() -> Float {
            seed = seed * 16807 % 2147483647
            return Float(Double(seed) / 2147483647)
        }
        for i in 0..<count {
            var drops = Blocks(), spray = Blocks()
            for _ in 0..<(storm ? 8 : 6) {
                let x = 74 + random() * 1110
                let y = 26 + random() * 849
                let h = 6 + random() * 3
                for step in 0..<3 {
                    let z = Float(step) * h
                    drops.box(x - z * wind, y, z, 4, 4, h, 0xb3e6ff)
                }
                spray.box(x, y, 2, 17, 5, 2, 0xc4ecff)
                spray.box(x - 7, y, 5, 4, 4, 5, 0xc4ecff)
                spray.box(x + 10, y, 8, 4, 4, 4, 0xc4ecff)
            }
            let falling = drops.model("Rain")
            let splash = spray.model("Splash")
            splash.position = position(0, 0)
            splash.isEnabled = false
            root.addChild(falling)
            root.addChild(splash)
            showers.append((falling, splash, Float(i) / Float(count)))
        }
        advance(0)
    }

    func advance(_ seconds: Double) {
        elapsed = (elapsed + Float(seconds) / duration).truncatingRemainder(dividingBy: 1)
        for (drops, spray, offset) in showers {
            let phase = (elapsed + offset).truncatingRemainder(dividingBy: 1)
            let falling = phase < 0.8
            if drops.isEnabled != falling {
                drops.isEnabled = falling
                spray.isEnabled = !falling
            }
            if falling {
                let height = (1 - phase / 0.8) * 159
                drops.position = position(-height * wind, 0) + V3(0, height * unit, 0)
            } else {
                spray.scale.y = 0.35 + 0.65 * sin((phase - 0.8) * 5 * .pi)
            }
        }
    }
}

// The simulation has already chosen the point and rolled the odds. Clone
// only the three rigid parts, with no collisions or input targets.
@MainActor
private final class Dropping {
    private static let models: (shadow: ModelEntity, swirl: ModelEntity, dust: ModelEntity) = {
        var shadow = Blocks(), swirl = Blocks(), dust = Blocks()
        shadow.box(0, 0, 0, 29, 18, 1, 0x638f43)
        swirl.box(0, 0, 1, 26, 18, 11, 0x98512e)
        swirl.box(-1, 0, 12, 18, 13, 7, 0xb96e3d)
        swirl.box(2, 0, 19, 9, 7, 5, 0xcd8350)
        swirl.box(5, 0, 24, 4, 5, 2, 0xcd8350)
        let ink = 0x301d27, cream = 0xfff8d6
        swirl.box(0, 9, 3, 4, 2, 1.5, ink)
        for side: Float in [-1, 1] {
            swirl.box(side * 6, 9, 6, 3, 2, 4, ink)
            swirl.box(side * 9, 9, 4, 4, 2, 2, 0xff9990)
            swirl.box(side * 2.5, 9, 4.5, 1.5, 2, 1.5, ink)
            dust.box(side * 16, 1, 3, 6, 6, 5, cream)
            dust.box(side * 21, -3, 8, 4, 4, 4, cream)
        }
        return (shadow.model("Dropping shadow"), swirl.model("Sheep dropping"), dust.model("Little puff"))
    }()

    let root = models.shadow.clone(recursive: false)
    private let swirl = models.swirl.clone(recursive: false)
    private let dust = models.dust.clone(recursive: false)
    private var motion = DroppingMotion()
    private var previous: DroppingPose?

    init(at point: Point2) {
        root.position = position(point.x, point.y)
        root.addChild(swirl)
        root.addChild(dust)
    }

    func advance(_ seconds: Double, reduceMotion: Bool, onLanding: () -> Void) -> Bool {
        guard let (pose, plop) = motion.advance(seconds, reduceMotion: reduceMotion) else {
            root.removeFromParent()
            return false
        }
        if plop { onLanding() }
        if pose != previous {
            draw(pose)
            previous = pose
        }
        return true
    }

    private func draw(_ pose: DroppingPose) {
        root.scale = V3(repeating: pose.scale)
        swirl.position.y = pose.lift * unit
        dust.isEnabled = pose.puff > 0
        if dust.isEnabled {
            dust.scale = V3(1 + pose.puff * 0.6, 1 - pose.puff, 1 - pose.puff)
            dust.position.y = 12 * pose.puff * unit
        }
    }
}

@MainActor
final class Pasture {
    let root = Entity()
    let surface = Entity()
    private var terrain: Entity?
    private var rain: Rain?
    private var droppings: [Dropping] = []
    var onPlop: (() -> Void)?
    private let hearts, checks, gates, shields: [ModelEntity]
    private let paw, stray: ModelEntity
    private var herd: [String: Puppet] = [:]
    private var predators: [PredatorActor] = []
    private var chapter = 0
    private var runs = [Int: Int]()
    private var time = 0.0
    private var finishedAt: Double?
    private var prototypes: [String: Parts] = [:]

    init() {
        root.name = "Herdle"
        var marker = Blocks()
        // Float hearts over lost dogs and replace each with a check when found.
        for i in 0..<5 {
            let width = Float(i * 2 + 1) * 7
            marker.box(0, 0, Float(i) * 7, width, 10, 7, 0xff4261)
        }
        for side: Float in [-1, 1] {
            marker.box(side * 17.5, 0, 35, 28, 10, 7, 0xff4261)
            marker.box(side * 17.5, 0, 42, 14, 10, 7, 0xff4261)
        }
        marker.box(-18, 6, 33, 7, 3, 7, 0xffd5d2)
        let heart = marker.model("Waiting for the pack")
        hearts = [heart, heart.clone(recursive: false)]
        var check = Blocks()
        check.box(0, 0, 4, 58, 10, 38, 0x007957)
        check.box(0, 0, 0, 42, 10, 46, 0x007957)
        for (i, z): (Int, Float) in [21, 15, 9, 15, 21, 27, 33].enumerated() {
            check.box(Float(i - 3) * 6, 6, z, 8, 4, 8, 0xfffdeb)
        }
        let tick = check.model("Dog in position")
        checks = [tick, tick.clone(recursive: false), tick.clone(recursive: false)]

        var mark = Blocks()
        mark.box(0, 0, 0, 18, 8, 17, 0x99501e)
        mark.box(0, 0, 20, 18, 8, 34, 0x99501e)
        mark.box(0, 5, 3, 12, 4, 11, 0xffda41)
        mark.box(0, 5, 23, 12, 4, 28, 0xffda41)
        stray = mark.model("Stray lamb")

        // Low, flat targets keep a gaze-directed pinch on the grass. The
        // blue shield and gold paw have distinct silhouettes as well as hues.
        var print = Blocks()
        print.box(0, 0, 1, 82, 78, 2, 0x92501f)
        print.box(0, 0, 1, 62, 98, 2, 0x92501f)
        print.box(0, 0, 3, 72, 68, 1, 0xffdc4f)
        print.box(0, 0, 3, 52, 88, 1, 0xffdc4f)
        print.box(0, 11, 4, 38, 20, 1, 0x73361e)
        print.box(0, 1, 4, 22, 10, 1, 0x73361e)
        for side: Float in [-1, 1] {
            print.box(side * 9, -20, 4, 12, 16, 2, 0x73361e)
            print.box(side * 25, -8, 4, 11, 14, 2, 0x73361e)
            print.box(side * 14, 21, 4, 16, 10, 2, 0x73361e)
        }
        paw = print.model("Gold paw")
        var badge = Blocks()
        for i in 0..<5 {
            let size = 108 - 20 * Float(i)
            let row = 10 + Float(i) * 11
            badge.box(0, row, 1, size, 11, 2, 0xfffdeb)
            badge.box(0, row - 7, 3, size - 12, 11, 1, 0x166fd4)
        }
        badge.box(0, -23, 1, 108, 55, 2, 0xfffdeb)
        badge.box(0, -23, 3, 96, 43, 1, 0x166fd4)
        badge.box(0, -5, 4, 10, 48, 1, 0xfffdeb)
        badge.box(0, -14, 4, 46, 10, 1, 0xfffdeb)
        let shield = badge.model("Guard the gap")
        shields = [shield, shield.clone(recursive: false), shield.clone(recursive: false)]
        var rails = Blocks()
        for side: Float in [-1, 1] {
            let length: Float = 92
            for i in 0...2 {
                let x = side * (60 + Float(i) * length / 2)
                rails.box(x, 0, 0, 12, 12, 37, 0xa45d34)
                rails.box(x, 0, 37, 14, 14, 4, 0xffcf80)
            }
            for z: Float in [8, 23] {
                rails.box(side * (60 + length / 2), 0, z, length, 6, 7, 0xdc914e)
            }
        }
        let gate = rails.model("Open gate")
        gates = [gate, gate.clone(recursive: false), gate.clone(recursive: false)]
        let cues = hearts + checks + [paw, stray] + shields + gates
        for cue in cues {
            cue.isEnabled = false
            root.addChild(cue)
        }
        // Trees and the flock never raise the hit point. A predator has its
        // own target so a pinch on its badge sends the pack to its feet.
        surface.name = "Pasture surface"
        surface.position.y = -0.005
        surface.components.set(InputTargetComponent())
        surface.components.set(CollisionComponent(shapes: [
            .generateBox(size: [1200 * unit, 0.01, 900 * unit])
        ]))
        root.addChild(surface)
    }

    func destination(for entity: Entity, at point: V3) -> V3? {
        if entity === surface { return point }
        return predators.first { $0.target === entity }?.root.position
    }

    func load(_ field: Field) {
        chapter = field.chapter
        runs[chapter, default: 0] += 1
        time = 0
        finishedAt = nil
        for pile in droppings { pile.root.removeFromParent() }
        droppings.removeAll()
        terrain?.removeFromParent()
        rain?.root.removeFromParent()
        switch field.weather {
        case .storm, .rain:
            let shower = Rain(storm: field.weather == .storm)
            root.addChild(shower.root)
            rain = shower
        case .clearing, .clear:
            rain = nil
        }
        for actor in predators { actor.root.removeFromParent() }
        predators.removeAll()
        for actor in herd.values { actor.remove() }
        herd.removeAll(keepingCapacity: true)
        var blocks = Blocks()
        blocks.landscape(field)
        let model = blocks.model("Flower meadow")
        model.position = position(0, 0)
        root.addChild(model)
        terrain = model
        for animal in ["sheep", "ace", "shep", "duke", "fido"] where prototypes[animal] == nil {
            prototypes[animal] = Parts(animal)
        }
        if field.blackPen != nil && prototypes["blackSheep"] == nil {
            prototypes["blackSheep"] = Parts("sheep", black: true)
        }
    }

    func advance(_ seconds: Double, complete: Bool, reduceMotion: Bool) {
        if !reduceMotion {
            time += seconds
            rain?.advance(seconds)
        }
        advanceDroppings(seconds, reduceMotion: reduceMotion)
        guard complete else { return }
        // If Reduce Motion changes mid-jump, land once and skip the rest
        // of the celebration. Returning to motion resumes ordinary idles.
        if reduceMotion {
            guard finishedAt != nil else { return }
            finishedAt = nil
        }
        let victory = finishedAt.map { Float(time - $0) }
        for actor in herd.values {
            actor.animate(at: Float(time), victory: victory, reduceMotion: reduceMotion)
        }
    }

    private func advanceDroppings(_ seconds: Double, reduceMotion: Bool) {
        // Two sheep landing together should sound like one soft plop.
        var landed = false
        droppings.removeAll { !$0.advance(seconds, reduceMotion: reduceMotion, onLanding: { landed = true }) }
        if landed { onPlop?() }
    }

    func update(_ frame: Frame, showPaw: Bool, reduceMotion: Bool) {
        for point in frame.droppings {
            let pile = Dropping(at: point)
            root.addChild(pile.root)
            droppings.append(pile)
        }
        if !frame.droppings.isEmpty { advanceDroppings(0, reduceMotion: reduceMotion) }
        for (index, predator) in frame.predators.enumerated() {
            if index == predators.count {
                let actor = PredatorActor(predator)
                predators.append(actor)
                root.addChild(actor.root)
            }
            predators[index].place(predator, time: reduceMotion ? 0 : Float(time), complete: frame.complete)
        }
        let lost = frame.dogs.filter { $0.state == "lost" }
        let height = (86 + 9 * sin(Float(time) * 4)) * unit
        // Search and herding are disjoint. Reuse the check marks for
        // covered gaps and for dogs waiting with a rescued friend.
        for i in checks.indices {
            let dog = lost.indices.contains(i) ? lost[i] : nil
            let gap = frame.gaps.indices.contains(i) ? frame.gaps[i] : nil
            let posted = dog?.matchedBy != nil || gap?.guard != nil
            checks[i].isEnabled = posted && !frame.complete
            gates[i].isEnabled = gap != nil
            shields[i].isEnabled = gap != nil && !posted && !frame.complete
            if let gap {
                let point = position(gap.x, gap.y)
                gates[i].position = point
                shields[i].position = point
                checks[i].position = point + V3(0, height, 0)
            }
            if hearts.indices.contains(i) {
                hearts[i].isEnabled = dog != nil && !posted
                if let dog {
                    let cue = posted ? checks[i] : hearts[i]
                    cue.position = position(dog.x, dog.y) + V3(0, height, 0)
                }
            }
        }
        stray.isEnabled = frame.regrouping && !frame.complete
        if stray.isEnabled, let sheep = frame.sheep.dropFirst().first {
            stray.position = position(sheep.x, sheep.y) + V3(0, height, 0)
        }
        paw.isEnabled = showPaw && frame.guidePoint != nil && !frame.complete
        if let point = frame.guidePoint, paw.isEnabled {
            paw.position = position(point.x, point.y)
            paw.scale = V3(repeating: 1 + 0.07 * sin(Float(time) * 4))
        }
        if frame.complete && !reduceMotion { finishedAt = time }
        func pose(_ animal: Animal, kind: String) {
            let model = animal.black == true ? "blackSheep" : kind
            if herd[animal.id] == nil, let parts = prototypes[model] {
                let motion = AnimalMotion(kind: kind, index: herd.count, chapter: chapter,
                                          replay: runs[chapter, default: 1] - 1)
                herd[animal.id] = Puppet(parts, parent: root, motion: motion)
            }
            guard let actor = herd[animal.id] else { return }
            actor.place(animal, complete: frame.complete)
            actor.animate(at: Float(time), victory: frame.complete ? 0 : nil,
                          reduceMotion: reduceMotion)
        }
        for dog in frame.dogs { pose(dog, kind: dog.id) }
        for sheep in frame.sheep { pose(sheep, kind: "sheep") }
    }
}

private extension Blocks {
    mutating func landscape(_ field: Field) {
        // Reproducible patches keep the landscape stable across restarts.
        let chapter = field.chapter
        let wet = field.weather != .clear
        let night = (23...25).contains(chapter)
        let farmhouse = chapter == 22 || chapter == 25
        var seed = 2137 + chapter * 53
        func random() -> Float {
            seed = seed * 16807 % 2147483647
            return Float(Double(seed) / 2147483647)
        }
        let p = field.pen
        #if os(tvOS)
        tvMeadow(field, night: night, random: random)
        #else
        box(600, 450, -70, 1248, 948, 17, 0x804730)
        box(600, 450, -53, 1248, 948, 34, 0xba7142)
        box(600, 450, -19, 1248, 948, 17, 0x639c37)
        // Model the soil on all four sides so the pasture reads from behind.
        for side: Float in [-1, 1] {
            for i in 0..<26 {
                let x = Float(i) * 48
                box(x, 450 + side * 474, -23 - random() * 11, 47, 3, 19, 0x78b740)
                box(x + 10, 450 + side * 474, -51, 15, 3, 7, 0xdf995b)
            }
            for i in 0..<20 {
                let y = Float(i) * 47 + 3
                box(600 + side * 624, y, -23 - random() * 11, 3, 46, 19, 0x78b740)
                box(600 + side * 624, y + 10, -48, 3, 12, 6, 0xdf995b)
            }
        }
        let greens: [Int]
        switch field.weather {
        case .storm:
            greens = [0x33766b, 0x397d6a, 0x43876f, 0x4c9371, 0x539975, 0x5ca475, 0x67ac78]
            cloud(202, 27, 0.89)
            cloud(570, 105, 1.26, mirrored: true)
            cloud(1028, 12, 0.96)
        case .rain:
            greens = [0x438763, 0x4b9062, 0x519a65, 0x5aa467, 0x64ad6a, 0x70b670, 0x76be73]
            cloud(226, 28, 0.95)
            cloud(992, 64, 1.07, mirrored: true)
        case .clearing:
            greens = [0x69a55c, 0x74b061, 0x7fba62, 0x87c269, 0x91c669, 0xa0ce6e, 0xaad675]
        case .clear where night:
            greens = [0x478a77, 0x4e9177, 0x57977b, 0x5c9d7b, 0x63a37c, 0x69a97c, 0x72af7e]
            moonlight()
        case .clear:
            greens = [0x93cc51, 0x99d152, 0x9fd454, 0xa4d958, 0xa9dc59, 0xb0df5c, 0xb6e260]
        }
        for ix in 0..<32 {
            for iy in 0..<24 {
                let x = Float(ix) * 39 - 4.5
                let y = Float(iy) * 39.5 - 4.25
                let wave = sin(x / 90 + y / 71) + cos(y / 82 - x / 145)
                let tone = Int((3 + wave + random() * 2 - 1).rounded())
                box(x, y, -2, 39, 39.5, 2, greens[tone])
            }
        }
        let pens = [field.pen, field.blackPen].compactMap { $0 }
        for i in 0..<300 {
            let x = random() * 1170, y = random() * 870
            if pens.contains(where: {
                x + 26 > $0.x && x < $0.x + $0.width && y + 26 > $0.y && y < $0.y + $0.height
            }) { continue }
            if chapter == 4 && y < 130 { continue }
            if field.water.contains(where: {
                x + 28 > $0.x && x < $0.x + $0.width && y + 28 > $0.y && y < $0.y + $0.height
            }) { continue }
            // Keep flowers and tall grass outside the changing paw targets.
            if i < 96 && x > 175 && x < 855 && y > 65 && y < 725 { continue }
            if farmhouse && x > p.x && y < p.y { continue }
            if wet && i < 110 {
                box(x, y, 0, 14, 8, 1, [0xe09844, 0xe3bf47, 0x7b9236][i % 3])
                if i % 3 == 0 { box(x + 10, y + 6, 0, 9, 7, 1, 0xbc7231) }
            } else if i < 32 {
                let petals = [0xfffbee, 0xffbd36, 0xff7063][i % 3]
                flower(x, y, petals)
                flower(x + 17, y + 8, petals)
                if i % 2 == 1 { flower(x + 7, y + 22, 0xfffbee) }
            } else if i < 96 {
                box(x, y, 0, 4, 4, 8, 0x78b740)
                box(x + 6, y, 0, 4, 4, 5, 0x89bf46)
            } else {
                let grass = night ? (0x488775, 0x89c788) : (0x89bf46, 0xc6e96b)
                box(x, y, 0, 11, 4, 0.5, i % 2 == 0 ? grass.0 : grass.1)
            }
        }
        let orchard: [(Float, Float, Int)] = [
            (14, 12, 2), (102, 0, 0), (370, 0, 1), (850, 0, 0),
            (950, 0, 2), (1180, 12, 1), (1200, 250, 0), (0, 590, 1), (0, 720, 0)
        ]
        for (x, y, style) in orchard { tree(x, y, style) }
        let bushes: [(Float, Float)] = [
            (145, 15), (310, 0), (410, 25), (790, 0), (1015, 5), (1160, 85),
            (1195, 305), (1190, 540), (5, 175), (0, 210), (0, 660), (50, 745),
            (140, 890), (180, 895), (530, 895), (820, 890), (855, 895)
        ]
        for (x, y) in bushes {
            box(x, y, 0, 39, 33, 28, 0x58ad38)
            box(x, y, 28, 23, 21, 10, 0x91cd40)
            box(x + 19, y + 6, 0, 22, 22, 18, 0x79bd36)
        }
        #endif
        for rock in field.obstacles {
            let x = rock.x, y = rock.y, r = rock.radius
            if chapter == 2 {
                box(x, y, 0, 1.55 * r, 1.9 * r, 39, 0x416f33)
                box(x, y, 39, 1.48 * r, 1.8 * r, 27, 0x559232)
                box(x + 2, y, 66, 1.18 * r, 1.6 * r, 9, 0x86c54e)
                box(x - r / 3, y + r / 4, 75, 19, 13, 4, 0xbada50)
                continue
            }
            if chapter == 6 {
                box(x, y, 0, 1.45 * r, 1.95 * r, 34, 0x818683)
                for side: Float in [-1, 1] {
                    box(x, y + side * r * 0.46, 34, r * 1.4, r * 0.87, 19, side < 0 ? 0xc4c8b8 : 0xb7baa7)
                }
                box(x - r * 0.4, y, 53, 26, 25, 4, 0x86a844)
                continue
            }
            if chapter == 3 {
                box(x, y, 0, 1.7 * r, 1.6 * r, 5, 0x6b8f3b)
                box(x, y, 5, 1.5 * r, 1.4 * r, 2, 0x97bc53)
                tree(x, y, 2)
                box(x - 29, y + 34, 7, 11, 11, 10, 0xef543a)
                continue
            }
            #if os(tvOS)
            outcrop(rock)
            #else
            box(x, y, 0, 1.58 * r, 1.5 * r, 0.72 * r, 0x899196)
            box(x, y, 0.72 * r, 1.05 * r, r, 0.28 * r, 0xaab6b0)
            box(x + r * 0.68, y + r * 0.37, 0, r * 0.58, r * 0.54, r * 0.42, 0x747d84)
            if random() > 0.6 {
                box(x - r * 0.2, y - r * 0.25, r, r * 0.6, r * 0.44, r * 0.08, 0x74b339)
            }
            #endif
        }
        let center = p.x + p.width / 2
        let row = p.y + p.height / 2
        for water in field.water { flood(water) }
        if wet && field.water.isEmpty {
            puddle(307, 164, 136)
            puddle(687, 758, 108)
            puddle(164, 756, 80)
            if chapter == 0 { brokenTree(438, 85) }
            if chapter != 2 { brokenTree(273, 813) }
        }
        switch chapter {
        case 0:
            haystack(center + 60, row - 119)
            puddle(615, 459, 129)
            brokenTree(911, 647)
        case 1:
            puddle(570, 357, 144)
            brokenTree(703, 783)
        case 2, 3, 16:
            break // The hedge, apple rows or flooded brook define the search.
        case 8, 9:
            haystack(chapter == 9 ? 1085 : 655, 797)
        default:
            if chapter == 4 { brook() }
            if chapter == 7 {
                brokenTree(410, 114)
                puddle(325, 803, 119)
            }
            if (12...15).contains(chapter) || chapter == 20 {
                let buttercup = chapter < 14 ? 0xffdb2c : 0xff94ae
                for i in 0..<42 {
                    let x = 100 + random() * 630
                    let y = i % 2 == 0 ? 26 + random() * 92 : 782 + random() * 94
                    flower(x, y, buttercup)
                    flower(x + 17, y + 13, 0xfffcda)
                }
            }
            if farmhouse { cottage(center + 45, chapter == 22 ? 246 : p.y - 154) }
            var posts: Set<SIMD2<Float>> = []
            fence(p, black: field.blackPen == nil ? nil : false, horizontal: field.horizontalDivider, night: night, posts: &posts)
            if let second = field.blackPen {
                fence(second, black: true, horizontal: field.horizontalDivider, night: night, posts: &posts)
            }
        }
    }

    // Water blocks movement to its exact rectangular edge. A sharp wet bank
    // and whitecaps distinguish deep water from the small, shallow puddles.
    mutating func flood(_ water: FieldRect) {
        let x = water.x + water.width / 2
        let y = water.y + water.height / 2
        #if os(tvOS)
        riverbank(water)
        #endif
        box(x, y, 0, water.width, water.height, 2, 0x755336)
        box(x, y, 2, water.width - 10, water.height - 9, 1, 0x85e3ed)
        box(x, y, 3, water.width - 25, water.height - 18, 1, 0x2087ba)
        box(x, y, 4, water.width - 54, water.height - 28, 1, 0x16659c)
        for i in 0..<Int(water.height / 32) {
            let u = (Float(i * 13 % 19) / 19 - 0.5) * (water.width - 72)
            let v = water.y + 18 + Float(i) * 32
            box(x + u, v, 5, 34, 6, 1, i % 3 == 0 ? 0xe8ffff : 0x5cbdda)
            box(x + u + 18, v + 6, 5, 11, 5, 1, 0x68d3e2)
        }
        for side: Float in [-1, 1] {
            let u = x + side * (water.width / 2 + 4)
            for step in 0..<4 {
                let v = water.y + 66 + Float(step) * (water.height - 106) / 4
                box(u, v, 0, 6, 7, 28, 0x4a8739)
                box(u, v, 28, 7, 7, 14, 0xbf6b28)
                box(u + 8, v + 6, 0, 6, 7, 21, 0x86ab36)
            }
        }
    }

    // Keep the stepped cloud bank behind the playable ground. The tilted
    // rear edge of the table has less headroom than the foreground.
    mutating func moonlight() {
        // A small crescent and pinpricks of starlight along the back edge
        // leave the room visible around the tabletop.
        for (row, width) in [3, 3, 2, 2, 2, 3, 3].enumerated() {
            let inset = Float(max(0, abs(row - 3) - 1))
            let length = Float(width) * 10
            box(662 + inset * 10 + length / 2, 24, 141 + Float(row) * 10, length, 12, 10, 0xffed9f)
        }
        for (x, y, z): (Float, Float, Float) in [(72, 30, 168), (210, 44, 107), (287, 19, 161),
                                                (583, 42, 143), (771, 12, 179), (934, 17, 201)] {
            box(x, y, z - 3, 21, 6, 6, 0xfff9cd)
            box(x, y, z - 11, 6, 6, 22, 0xfff9cd)
        }
    }

    mutating func cloud(_ x: Float, _ y: Float, _ size: Float, mirrored: Bool = false) {
        let offset = mirrored ? -size : size
        box(x, y, 133, 216 * size, 78, 20, 0x536583)
        box(x + 6 * offset, y, 148, 268 * size, 83, 20, 0x7e94b1)
        box(x - 16 * offset, y, 157, 184 * size, 92, 23, 0x97acc6)
        box(x - 24 * offset, y + 9, 175, 91 * size, 72, 21 * size, 0xb1c6db)
        box(x + 65 * offset, y + 10, 166, 52 * size, 55, 17, 0xa9bfd6)
    }

    // Rain pools dry up as the pack works its way home.
    mutating func puddle(_ x: Float, _ y: Float, _ size: Float) {
        box(x, y, 0, size, 38, 1, 0x579aaf)
        box(x, y, 0, size * 0.65, 65, 1.1, 0x579aaf)
        box(x, y, 1, size - 8, 30, 0.6, 0x73d6dc)
        box(x, y, 1, size * 0.6, 57, 0.8, 0x73d6dc)
        box(x - 7, y - 13, 1.8, 23, 4, 0.5, 0xe5ffff)
        box(x + 8, y - 6, 1.8, 12, 4, 0.5, 0xe5ffff)
        box(x + 2, y + 12, 1.8, 19, 4, 0.5, 0xbaffff)
    }

    mutating func brokenTree(_ x: Float, _ y: Float) {
        box(x, y, 0, 32, 34, 32, 0x8e5033)
        box(x - 6, y, 32, 20, 32, 11, 0xdda764)
        box(x - 11, y, 43, 8, 15, 12, 0xe4be78)
        box(x + 84, y, 0, 109, 25, 22, 0x8e5033)
        box(x + 31, y, 3, 8, 18, 16, 0xe4be78)
        box(x + 80, y + 19, 6, 13, 30, 12, 0xa66b37)
        box(x + 99, y + 31, 6, 33, 9, 9, 0x8e5033)
        box(x + 144, y, 0, 42, 54, 33, 0x438554)
        box(x + 171, y - 12, 0, 31, 35, 26, 0x79bd36)
    }

    mutating func haystack(_ x: Float, _ y: Float) {
        for i in 0..<3 {
            let u = x + (i == 2 ? 0 : (i == 0 ? -42 : 42))
            let z: Float = i == 2 ? 46 : 0
            box(u, y, z, 80, 65, 46, 0xf6bc4b)
            box(u, y, z + 43, 74, 60, 4, 0xffdf77)
            for side: Float in [-1, 1] {
                box(u + 24 * side, y, z, 6, 67, 49, 0xa46b36)
            }
            box(u + 4, y + 33, z + 12, 23, 2, 5, 0xffdf77)
            box(u - 8, y + 33, z + 24, 16, 2, 5, 0xffdf77)
        }
    }

    mutating func brook() {
        // The brook runs along the back of the first paddock, out of the
        // direct line from the lamb to its pen.
        for i in 0..<24 {
            let x = Float(i) * 50 + 25
            let y = 58 + 12 * sin(Float(i) * 0.6)
            box(x, y, 0, 50, 92, 1, 0x90beb1)
            box(x, y, 1, 50, 75, 0.5, 0x359ebd)
            box(x, y, 1.5, 50, 55, 0.4, 0x58d1df)
            box(x, y + (i % 2 == 0 ? 10 : -10), 1.9, 22, 5, 0.4, 0xbfedef)
        }
        for i in 0..<9 {
            let y = 58 + Float(i - 4) * 17
            box(600, y, 1, 91, 16, 4, i % 2 == 0 ? 0xda9049 : 0xeaa655)
        }
        for x: Float in [555, 645] {
            for side: Float in [-1, 1] {
                box(x, 58 + side * 68, 0, 15, 15, 34, 0x874b2a)
                box(x, 58 + side * 68, 34, 17, 17, 4, 0xffcf80)
            }
            box(x, 58, 22, 6, 136, 6, 0xbb7437)
        }
    }

    mutating func cottage(_ x: Float, _ y: Float) {
        let cream = 0xffedbc, beam = 0x73432e, terra = 0xc84435
        box(x, y - 80, 0, 230, 148, 13, 0x8d7664)
        box(x, y - 80, 13, 224, 142, 90, cream)
        for side: Float in [-1, 1] {
            let window = x + side * 68
            box(x + side * 108, y - 9, 12, 10, 10, 91, beam)
            box(window, y - 9, 34, 49, 8, 48, beam)
            box(window, y - 4, 38, 41, 4, 40, 0xffbf38)
            box(window, y - 1, 38, 4, 3, 40, cream)
            box(window, y - 1, 56, 41, 3, 4, cream)
            box(window, y - 2, 30, 58, 15, 6, 0xfffaf0)
            box(window, y + 5, 18, 49, 16, 14, 0xaa5136)
            for i in -1...1 {
                flower(window + Float(i) * 16, y + 6, i == 0 ? 0xffeb77 : 0xff7063, base: 32)
            }
        }
        box(x, y - 9, 0, 53, 11, 79, beam)
        box(x, y - 2, 3, 43, 6, 71, 0x1f7365)
        box(x, y + 1, 47, 24, 6, 18, 0xffd85e)
        box(x + 14, y + 3, 30, 6, 5, 6, 0xffbb3c)
        // The welcome mat faces the last pen.
        box(x, y + 27, 0, 112, 49, 3, terra)
        box(x, y + 27, 3, 105, 41, 1, 0xf7b34f)
        for side: Float in [-1, 1] {
            for i in 0..<5 {
                flower(x + side * 132, y + 26 + Float(i) * 40, i % 2 == 0 ? 0xff7063 : cream)
            }
        }
        for i in 0..<9 {
            let z = 100 + Float(i) * 10
            let width = 250 - Float(i) * 26
            box(x, y - 80, z, width - 18, 142, 10, cream)
            for side: Float in [-1, 1] {
                box(x + side * (width / 2 - 10), y - 80, z, 21, 175, 11, i % 2 == 0 ? terra : 0xdb5740)
            }
        }
        box(x, y - 80, 190, 25, 178, 9, 0xa6362f)
        box(x + 68, y - 121, 141, 28, 30, 61, 0xad553c)
        box(x + 68, y - 121, 202, 35, 37, 10, 0x73432e)
    }

    mutating func flower(_ x: Float, _ y: Float, _ petals: Int, base: Float = 0) {
        box(x, y, base, 3, 3, 10, 0x58903c)
        box(x, y, base + 10, 10, 10, 4, petals)
        box(x, y, base + 14, 4, 4, 2, 0xffbe24)
    }

    mutating func tree(_ x: Float, _ y: Float, _ style: Int) {
        #if os(tvOS)
        orchardTree(x, y, style)
        #else
        box(x + 6, y, 0, 54, 43, 0.8, 0x75af42)
        box(x, y, 0, 20, 20, 65, 0x99532f)
        box(x, y, 0, 27, 24, 8, 0xb17440)
        if style == 0 {
            for i in 0..<4 {
                let size = 88 - Float(i) * 20
                box(x, y, 37 + Float(i) * 23, size, size, 24, i == 3 ? 0x80c854 : 0x389655)
            }
        } else {
            let crown = style == 1 ? 0x97ce3a : 0x58ad38
            box(x, y, 40, 78, 78, 51, 0x488e37)
            box(x - 3, y, 52, 96, 54, 42, crown)
            box(x, y, 56, 59, 91, 44, crown)
            box(x, y, 92, 61, 61, 24, crown)
            box(x - 5, y - 8, 116, 34, 32, 9, 0x9dda49)
            if style == 2 {
                box(x - 14, y + 46, 74, 10, 10, 10, 0xff6450)
                box(x + 45, y + 7, 86, 10, 10, 10, 0xff6450)
                box(x + 13, y + 46, 59, 10, 10, 10, 0xff6450)
            }
        }
        #endif
    }

    // A stepped fleece, contrasting face and two pink ears on both sides
    // of the board. Leave the opening and the central rail clear.
    mutating func sheepSign(_ x: Float, _ y: Float, black: Bool) {
        func tile(_ u: Float, _ z: Float, _ w: Float, _ d: Float, _ h: Float, _ paint: Int) {
            let size: Float = 0.78
            box(x + u * size, y, z * size, w * size, d * size, h * size, paint)
        }
        let wool = black ? 0x302c3e : 0xfffdf0
        let face = black ? 0xfffdf0 : 0x302c3e
        tile(0, 40, 12, 12, 58, 0x99532f)
        tile(0, 56, 110, 10, 33, 0x56392e)
        tile(0, 50, 82, 11, 58, 0x56392e)
        tile(0, 44, 60, 12, 73, 0x56392e)
        tile(0, 83, 46, 13, 43, 0x56392e)
        tile(0, 62, 100, 14, 21, face)
        tile(0, 56, 72, 15, 46, wool)
        tile(0, 50, 50, 16, 61, wool)
        tile(0, 83, 38, 17, 37, wool)
        tile(0, 58, 47, 18, 26, face)
        tile(0, 49, 30, 19, 16, face)
        for side: Float in [-1, 1] {
            tile(side * 42, 67, 12, 20, 10, 0xffa796)
            tile(side * 14, 67, 9, 20, 10, wool)
        }
        tile(0, 55, 12, 21, 6, wool)
    }

    mutating func fence(_ p: FieldPen, black: Bool?, horizontal: Bool, night: Bool, posts: inout Set<SIMD2<Float>>) {
        let openRight = p.gateSide == .right
        let across = p.gateSide == .top || p.gateSide == .bottom
        let rail = black.map { $0 ? 0x383443 : 0xfffdf0 } ?? 0xdc914e
        let x = p.x + p.width / 2, y = p.y + p.height / 2
        let far = openRight ? p.x : p.x + p.width
        #if os(tvOS)
        let moonlit = night
        #else
        let moonlit = false
        #endif
        box(x, y, 0, p.width, p.height, 1, moonlit ? 0x2b674c : 0x498f46)
        box(x, y, 1, p.width - 12, p.height - 12, 0.7, moonlit ? 0x5baa73 : 0x86db63)
        for i in 0..<35 {
            let u = Float((i * 29) % 89) / 89
            let v = Float((i * 73) % 97) / 97
            box(p.x + 14 + u * (p.width - 28), p.y + 11 + v * (p.height - 22), 1.7,
                13, 4, 0.3, i % 2 == 0 ? (moonlit ? 0x478d63 : 0x69bb55) : (moonlit ? 0x84c37f : 0xc4ed6d))
        }
        // The trough runs parallel to the opening, against the opposite rail.
        let size: Float = black == nil ? 1 : 0.72
        let inset = (black == nil ? 32 : 44) * size
        let u = across ? x : far + (openRight ? inset : -inset)
        let v = !across ? y : p.gateSide == .top ? p.y + p.height - inset : p.y + inset
        func plank(_ z: Float, _ w: Float, _ d: Float, _ h: Float, _ paint: Int) {
            box(u, v, z, (across ? d : w) * size, (across ? w : d) * size, h, paint)
        }
        plank(1.8, 52, 106, 12, 0x864c30)
        plank(13.8, 52, 106, 5, 0xffcf80)
        plank(18.8, 44, 98, 1, 0x158ace)
        plank(19.8, 37, 89, 0.5, 0x32ceff)
        for side: Float in [-1, 1] {
            box(u + side * (across ? 23 : 4) * size, v + side * (across ? 4 : 23) * size, 20.3,
                (across ? 5 : 18) * size, (across ? 18 : 5) * size, 0.5, 0xe5ffff)
            for i in 0..<6 {
                let u = p.x + 17 + (p.width - 39) * Float(i) / 5
                let v = y + side * (p.height / 2 - 17)
                box(u, v, 1.7, 5, 5, 10, 0x42883c)
                box(u + 5, v, 1.7, 5, 5, 7, 0x69bb55)
                if i % 2 == 1 { flower(u - 7, v, 0xfffbee, base: 1.7) }
            }
        }
        let divider: GateSide? = black.map { dark in
            horizontal ? (dark ? .top : .bottom) : (dark ? .left : .right)
        }
        for side in GateSide.allCases where side != p.gateSide {
            if side == divider && black == true { continue }
            let along = side == .top || side == .bottom
            let a = side == .right ? p.x + p.width : p.x
            let b = side == .bottom ? p.y + p.height : p.y
            for z: Float in [8, 23] {
                box(along ? x : a, along ? b : y, z, along ? p.width : 6, along ? 6 : p.height, 7,
                    side == divider ? 0xdc914e : rail)
            }
            let length = along ? p.width : p.height
            let count = black == nil ? 4 : max(2, Int(ceil(length / 82)))
            for i in 0...count {
                let step = length * Float(i) / Float(count)
                let post = SIMD2(a + (along ? step : 0), b + (along ? 0 : step))
                if posts.insert(post).inserted {
                    box(post.x, post.y, 0, 12, 12, 37, 0xa45d34)
                    box(post.x, post.y, 37, 14, 14, 4, 0xffcf80)
                    #if os(tvOS)
                    box(post.x, post.y, 2, 16, 16, 5, 0x814631)
                    box(post.x, post.y + 6, 24, 4, 2, 4, 0x663b2c)
                    box(post.x - 4, post.y + 6, 11, 2, 2, 9, 0xc7804c)
                    #endif
                }
            }
        }
        if let black {
            let direction: Float = p.gateSide == .top || p.gateSide == .left ? 1 : -1
            for i in -2...2 {
                let step = direction * (30 - Float(abs(i)) * 7)
                let offset = Float(i) * 9
                let a = x + (across ? offset : step - direction * p.width / 2)
                let b = y + (across ? step - direction * p.height / 2 : offset)
                box(a, b, 2.1, 12, 12, 0.5, rail)
            }
            let side = p.gateSide == .top || (horizontal && black)
            let left = openRight || (!horizontal && !black)
            sheepSign(side ? (left ? p.x : p.x + p.width) : x, side ? y : p.y, black: black)
            return
        }
        box(far, p.y, 41, 6, 6, 60, 0x99532f)
        box(far, p.y, 101, 10, 10, 9, 0xffcf80)
        for i in 0..<5 {
            let n = Float(i)
            box(far + (openRight ? -1 : 1) * (7.5 + n * 9), p.y, 68 + n * 3, 9, 4, 30 - n * 6, i == 1 ? 0xfffbee : 0xf65037)
        }
    }
}

#if os(tvOS)
extension Blocks {
    // A lawn tile has no visible sides. Only its upward face is needed
    // even at the oblique TV camera angle, keeping the scene in one mesh.
    mutating func lawnTile(_ x: Float, _ y: Float, _ rgb: Int) {
        let slot = slots[rgb] ?? UInt32(palette.count)
        if slots[rgb] == nil {
            slots[rgb] = slot
            palette.append(rgb)
        }
        face(V3(x, 0, y) * unit, V3(0, 0, 7.9 * unit), V3(8 * unit, 0, 0), [0, 1, 0], slot)
    }
}
#endif

@MainActor
private struct Parts {
    let body: ModelEntity
    let head, leg: ModelEntity
    let ears: [ModelEntity]
    let tail: ModelEntity?
    let shadow: ModelEntity
    let selection: ModelEntity?
    let destination: ModelEntity?

    init(_ kind: String, black: Bool = false) {
        let coats = ["ace": 0x302d37, "shep": 0xda813c, "duke": 0x90593b, "fido": 0x918fa2]
        let collars = ["ace": 0xff6865, "shep": 0x658cff, "duke": 0xffbc3c, "fido": 0xb172ff]
        let dog = kind != "sheep"
        let ink = 0x17141d, charcoal = 0x403646, pink = 0xff8b8c
        let cream = 0xfffef7
        let wool = black ? 0x383443 : 0xfff2d9
        let curl = black ? 0x504b5d : cream
        let mask = black ? 0xfffdf0 : charcoal
        let coat = coats[kind] ?? wool
        let base: Float = dog ? 24 : 18
        let spine = V3(0, 21, 0)
        let neck = V3(10, base + 5, 0)
        var torso = Blocks(), face = Blocks()
        var hinges: [ModelEntity] = []
        torso.box(-3, 0, 11, 38, 27, dog ? 21 : 25, coat)
        face.box(19, 0, base, 21, 27, 23, dog ? coat : mask)
        face.box(32, 0, base + 2, 8, 14, 8, dog ? cream : mask)
        face.box(36, 0, base + 7, 4, 7, 4, ink)
        for side: Float in [-1, 1] {
            face.box(30, side * 8, base + 9, 2, 5, 7, ink)
            face.box(31.2, side * 8 + 0.7, base + 13, 0.8, 2.4, 2.4, cream)
            var ear = Blocks()
            let hinge = dog ? V3(13, base + 22, side * 10) : V3(18, base + 16, side * 13)
            if dog {
                ear.box(13, side * 10, base + 22, 10, 9, 8, coat)
                ear.box(13, side * 11, base + 30, 7, 6, 5, coat)
                ear.box(18, side * 10, base + 23, 1, 5, 5, pink)
            } else {
                face.box(30, side * 10, base + 5, 1.5, 4, 2.5, pink)
                ear.box(18, side * 17, base + 13, 8, 10, 7, mask)
                ear.box(22, side * 17, base + 15, 1, 7, 4, pink)
            }
            let model = ear.model("Ear", pivot: hinge)
            model.position = (hinge - neck) * unit
            hinges.append(model)
        }
        ears = hinges
        if let collar = collars[kind] {
            torso.box(10, 0, 10, 13, 29, 25, cream)
            torso.box(12, 0, 17, 13, 32, 7, collar)
            face.box(30, 0, base + 8, 2, 5, 15, cream)
            face.box(32, 0, base - 2, 8, 6, 6, pink)
            face.box(18, 0, base + 23, 21, 5, 1, cream)
            var plume = Blocks()
            plume.box(-4, 0, 0, 10, 8, 9, coat)
            plume.box(-10, 0, 5, 9, 8, 9, coat)
            plume.box(-14, 0, 11, 8, 8, 8, cream)
            tail = plume.model("Wagging tail")
            var ring = Blocks()
            var target = Blocks()
            for side: Float in [-1, 1] {
                ring.box(0, side * 35, 2.5, 50, 6, 2, cream)
                ring.box(side * 35, 0, 2.5, 6, 50, 2, cream)
                for other: Float in [-1, 1] {
                    ring.box(side * 28.5, other * 28.5, 2.5, 8, 8, 2, collar)
                }
                target.box(0, side * 14, 3, 16, 5, 2, cream)
                target.box(side * 14, 0, 3, 5, 16, 2, cream)
            }
            target.box(0, 0, 2, 12, 12, 8, collar)
            selection = ring.model("Selected dog")
            destination = target.model("Destination")
        } else {
            torso.box(-23, 0, 19, 8, 11, 10, curl)
            torso.box(-4, 0, 15, 32, 35, 19, wool)
            torso.box(-4, 0, 32, 33, 30, 9, curl)
            torso.box(-6, 0, 41, 22, 20, 5, wool)
            face.box(17, 0, base + 19, 24, 30, 8, curl)
            face.box(17, 0, base + 27, 15, 20, 5, wool)
            face.box(28, 0, base + 17, 6, 11, 8, curl)
            tail = nil
            selection = nil
            destination = nil
        }
        body = torso.model(kind, pivot: spine)
        body.position = spine * unit
        head = face.model("Head", pivot: neck)
        head.position = (neck - spine) * unit
        var foot = Blocks()
        foot.box(0, 0, 4, 7, 7, 13, dog ? coat : charcoal)
        foot.box(1, 0, 0, 8, 7, 5, dog ? cream : ink)
        leg = foot.model("Paw")
        var shade = Blocks()
        shade.box(0, 0, 0, 43, 28, 1.2, 0x638f43)
        shade.box(0, 0, 0, 32, 34, 1, 0x638f43)
        shadow = shade.model("Contact shadow")
    }
}

@MainActor
private final class Puppet {
    // Keep ground marks on the pivot. A leap or spin only carries the animal.
    private let pivot = Entity()
    private let figure = Entity()
    private let body, head, shadow: ModelEntity
    private let ears: [ModelEntity]
    private let legs: [ModelEntity]
    private let tail: ModelEntity?
    private let selection: ModelEntity?
    private let destination: ModelEntity?
    private let motion: AnimalMotion
    private var moving = false
    private var facePlayer: Float = 0

    init(_ parts: Parts, parent: Entity, motion: AnimalMotion) {
        self.motion = motion
        body = parts.body.clone(recursive: false)
        head = parts.head.clone(recursive: false)
        shadow = parts.shadow.clone(recursive: false)
        ears = parts.ears.map { $0.clone(recursive: false) }
        legs = (0..<4).map { _ in parts.leg.clone(recursive: false) }
        tail = parts.tail?.clone(recursive: false)
        selection = parts.selection?.clone(recursive: false)
        destination = parts.destination?.clone(recursive: false)
        pivot.addChild(shadow)
        pivot.addChild(figure)
        figure.addChild(body)
        body.addChild(head)
        for ear in ears { head.addChild(ear) }
        for leg in legs { figure.addChild(leg) }
        if let tail {
            body.addChild(tail)
            tail.position = V3(-21, 1, 0) * unit
        }
        if let selection { pivot.addChild(selection) }
        if let destination { parent.addChild(destination) }
        parent.addChild(pivot)
    }

    func place(_ animal: Animal, complete: Bool) {
        let angle: Float = !animal.moving && animal.angle == 0 ? 0.62 : animal.angle
        moving = animal.moving && !complete
        if complete {
            // Take the shorter turn towards the player without moving the ring.
            let target: Float = cos(angle) >= 0 ? 0.93 : .pi - 0.93
            facePlayer = atan2(sin(angle - target), cos(angle - target))
        }
        pivot.position = position(animal.x, animal.y)
        if animal.state == "penned" { pivot.position.y += 2 * unit }
        pivot.orientation = simd_quatf(angle: -angle, axis: [0, 1, 0])
        selection?.isEnabled = animal.selected
        destination?.isEnabled = animal.destination != nil
        if let point = animal.destination {
            destination?.position = position(point.x, point.y)
        }
    }

    func animate(at time: Float, victory: Float?, reduceMotion: Bool) {
        let pose = motion.pose(at: time, moving: moving, victory: victory, reduceMotion: reduceMotion,
                               facePlayer: facePlayer)
        let x = V3(1, 0, 0), y = V3(0, 1, 0), z = V3(0, 0, 1)
        figure.position.y = pose.lift * unit
        figure.orientation = simd_quatf(angle: pose.turn, axis: y)
        shadow.scale = V3(repeating: 1 - pose.lift * 0.009)
        body.position.y = (21 + pose.back) * unit
        body.orientation = simd_quatf(angle: pose.lean, axis: z)
        head.orientation = simd_quatf(angle: pose.look, axis: y) *
                           simd_quatf(angle: pose.nod, axis: z) *
                           simd_quatf(angle: pose.tilt, axis: x)
        ears[0].orientation = simd_quatf(angle: pose.ears.x, axis: x)
        ears[1].orientation = simd_quatf(angle: -pose.ears.y, axis: x)
        tail?.orientation = simd_quatf(angle: pose.wag, axis: y)
        for (i, leg) in legs.enumerated() {
            let end: Float = i < 2 ? -1 : 1
            let side: Float = i.isMultiple(of: 2) ? -1 : 1
            let hip = end * (motion.kind == "sheep" ? 11 : 13) - 2
            let step = end * side * pose.stride * 5
            let stamp = end > 0 ? pose.stamp[i - 2] * 8 : 0
            let lift = max(step, 0) + stamp + pose.lift * 0.14
            leg.position = V3(hip + step, lift, side * 9) * unit
            // Shorten each leg independently, keeping planted feet on the grass.
            leg.scale.y = max(0.45, 1 + (pose.back + hip * sin(pose.lean) - lift) / 17)
        }
    }

    func remove() {
        pivot.removeFromParent()
        destination?.removeFromParent()
    }
}
