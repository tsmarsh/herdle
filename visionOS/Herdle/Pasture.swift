import RealityKit
import UIKit
import simd

// The simulation's xy plane maps to RealityKit's xz plane. Author every
// dimension in simulation units so changing the table scale is lossless.
private let unit: Float = 0.0005
private typealias V3 = SIMD3<Float>

private func position(_ x: Float, _ y: Float) -> V3 {
    V3(x - 600, 0, y - 450) * unit
}

// Batch the blocks of each rigid part into one flat-shaded mesh. Sheep share
// the same mesh resources, and no mesh or material is created during animation.
private struct Blocks {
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

    @MainActor func model(_ name: String) -> ModelEntity {
        var mesh = MeshDescriptor(name: name)
        mesh.positions = MeshBuffers.Positions(vertices)
        mesh.normals = MeshBuffers.Normals(normals)
        mesh.primitives = .triangles(indices)
        mesh.materials = .perFace(faces)
        let materials: [SimpleMaterial] = palette.map { color in
            let tint = UIColor(red: CGFloat((color >> 16) & 255) / 255,
                               green: CGFloat((color >> 8) & 255) / 255,
                               blue: CGFloat(color & 255) / 255, alpha: 1)
            return SimpleMaterial(color: tint, roughness: 0.9, isMetallic: false)
        }
        let model = ModelEntity()
        model.name = name
        do {
            let resource = try MeshResource.generate(from: [mesh])
            model.model = ModelComponent(mesh: resource, materials: materials)
        } catch {
            assertionFailure("Invalid voxel mesh \(name): \(error)")
        }
        return model
    }
}

@MainActor
final class Pasture {
    let root = Entity()
    private var terrain: Entity?
    private var herd: [String: Puppet] = [:]
    private var prototypes: [String: Parts] = [:]

    init() {
        root.name = "Herdle"
        // Only the grazing surface accepts a spatial tap. Animals and trees
        // never intercept a destination behind them or raise its hit point.
        let surface = Entity()
        surface.name = "Pasture surface"
        surface.position.y = -0.005
        surface.components.set(InputTargetComponent())
        surface.components.set(CollisionComponent(shapes: [
            .generateBox(size: [1200 * unit, 0.01, 900 * unit])
        ]))
        root.addChild(surface)
    }

    func load(_ field: Field) {
        terrain?.removeFromParent()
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
    }

    func update(_ frame: Frame, time: Double) {
        for dog in frame.dogs { pose(dog, kind: dog.id, time: Float(time)) }
        for sheep in frame.sheep { pose(sheep, kind: "sheep", time: Float(time)) }
    }

    private func pose(_ animal: Animal, kind: String, time: Float) {
        if herd[animal.id] == nil, let parts = prototypes[kind] {
            herd[animal.id] = Puppet(parts, parent: root, offset: Float(herd.count) * 1.7)
        }
        herd[animal.id]?.animate(animal, time: time)
    }
}

private extension Blocks {
    mutating func landscape(_ field: Field) {
        // Reproducible patches keep the landscape stable across restarts.
        var seed = 2137
        func random() -> Float {
            seed = seed * 16807 % 2147483647
            return Float(Double(seed) / 2147483647)
        }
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
        let greens = [0x93cc51, 0x99d152, 0x9fd454, 0xa4d958, 0xa9dc59, 0xb0df5c, 0xb6e260]
        for ix in 0..<32 {
            for iy in 0..<24 {
                let x = Float(ix) * 39 - 4.5
                let y = Float(iy) * 39.5 - 4.25
                let wave = sin(x / 90 + y / 71) + cos(y / 82 - x / 145)
                let tone = Int((3 + wave + random() * 2 - 1).rounded())
                box(x, y, -2, 39, 39.5, 2, greens[tone])
            }
        }
        let p = field.pen
        for i in 0..<300 {
            let x = random() * 1170, y = random() * 870
            if x + 26 > p.x && x < p.x + p.width && y + 26 > p.y && y < p.y + p.height { continue }
            if field.cliffs.contains(where: {
                abs(x - $0.x) < $0.width / 2 + 25 && abs(y - $0.y) < $0.height / 2 + 25
            }) { continue }
            if i < 32 {
                let petals = [0xfffbee, 0xffbd36, 0xff7063][i % 3]
                flower(x, y, petals)
                flower(x + 17, y + 8, petals)
                if i % 2 == 1 { flower(x + 7, y + 22, 0xfffbee) }
            } else if i < 96 {
                box(x, y, 0, 4, 4, 8, 0x78b740)
                box(x + 6, y, 0, 4, 4, 5, 0x89bf46)
            } else {
                box(x, y, 0, 11, 4, 0.5, i % 2 == 0 ? 0x89bf46 : 0xc6e96b)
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
        for rock in field.obstacles {
            let x = rock.x, y = rock.y, r = rock.radius
            box(x, y, 0, 1.58 * r, 1.5 * r, 0.72 * r, 0x899196)
            box(x, y, 0.72 * r, 1.05 * r, r, 0.28 * r, 0xaab6b0)
            box(x + r * 0.68, y + r * 0.37, 0, r * 0.58, r * 0.54, r * 0.42, 0x747d84)
            if random() > 0.6 {
                box(x - r * 0.2, y - r * 0.25, r, r * 0.6, r * 0.44, r * 0.08, 0x74b339)
            }
        }
        for edge in field.cliffs { cliff(edge) }
        fence(p)
    }

    mutating func flower(_ x: Float, _ y: Float, _ petals: Int) {
        box(x, y, 0, 3, 3, 10, 0x58903c)
        box(x, y, 10, 10, 10, 4, petals)
        box(x, y, 14, 4, 4, 2, 0xffbe24)
    }

    mutating func tree(_ x: Float, _ y: Float, _ style: Int) {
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
    }

    mutating func cliff(_ edge: FieldRect) {
        let vertical = edge.height > edge.width
        let length = max(edge.width, edge.height)
        let width = min(edge.width, edge.height)
        box(edge.x, edge.y, 0, edge.width, edge.height, 2, 0x422f3e)
        for distance in stride(from: Float(0), to: length, by: 24) {
            let size = min(14, length - distance)
            let along = distance - length / 2 + size / 2
            let across = width / 2 - 2.5
            for sign: Float in [-1, 1] {
                let dx = vertical ? sign * across : along
                let dy = vertical ? along : sign * across
                box(edge.x + dx, edge.y + dy, 2, vertical ? 5 : size, vertical ? size : 5, 1.5, 0xffb727)
            }
        }
    }

    mutating func fence(_ p: FieldRect) {
        let x = p.x + p.width / 2, y = p.y + p.height / 2
        let far = p.x + p.width
        box(x, y, 0, p.width, p.height, 1, 0xe9af57)
        box(x, y, 1, p.width - 12, p.height - 12, 0.7, 0xffdf80)
        for i in 0..<35 {
            let u = Float((i * 29) % 89) / 89
            let v = Float((i * 73) % 97) / 97
            box(p.x + 14 + u * (p.width - 28), p.y + 11 + v * (p.height - 22), 1.7,
                13, 4, 0.3, i % 2 == 0 ? 0xefc666 : 0xfff09d)
        }
        for z: Float in [8, 23] {
            box(x, p.y, z, p.width, 6, 7, 0xdc914e)
            box(x, p.y + p.height, z, p.width, 6, 7, 0xdc914e)
            box(far, y, z, 6, p.height, 7, 0xdc914e)
        }
        for i in 0...4 {
            let post = p.x + Float(i) * p.width / 4
            for row in [p.y, p.y + p.height] {
                box(post, row, 0, 12, 12, 37, 0xa45d34)
                box(post, row, 37, 14, 14, 4, 0xffcf80)
            }
            if i > 0 && i < 4 {
                let row = p.y + Float(i) * p.height / 4
                box(far, row, 0, 12, 12, 37, 0xa45d34)
                box(far, row, 37, 14, 14, 4, 0xffcf80)
            }
        }
        box(far, p.y, 41, 6, 6, 60, 0x99532f)
        box(far, p.y, 101, 10, 10, 9, 0xffcf80)
        for i in 0..<5 {
            let n = Float(i)
            box(far + 7.5 + n * 9, p.y, 68 + n * 3, 9, 4, 30 - n * 6, i == 1 ? 0xfffbee : 0xf65037)
        }
    }
}

@MainActor
private struct Parts {
    let body: ModelEntity
    let legs: [ModelEntity]
    let tail: ModelEntity?
    let shadow: ModelEntity
    let selection: ModelEntity?
    let destination: ModelEntity?

    init(_ kind: String) {
        let coats = ["ace": 0x302d37, "shep": 0xda813c, "duke": 0x90593b, "fido": 0x918fa2]
        let collars = ["ace": 0xff6865, "shep": 0x658cff, "duke": 0xffbc3c, "fido": 0xb172ff]
        let dog = kind != "sheep"
        let ink = 0x17141d, charcoal = 0x403646, pink = 0xff8b8c
        let wool = 0xfff2d9, cream = 0xfffef7
        let coat = coats[kind] ?? wool
        let base: Float = dog ? 24 : 18
        var torso = Blocks()
        torso.box(-3, 0, 11, 38, 27, dog ? 21 : 25, coat)
        torso.box(19, 0, base, 21, 27, 23, dog ? coat : charcoal)
        torso.box(32, 0, base + 2, 8, 14, 8, dog ? cream : charcoal)
        torso.box(36, 0, base + 7, 4, 7, 4, ink)
        for side: Float in [-1, 1] {
            torso.box(30, side * 8, base + 9, 2, 5, 7, ink)
            torso.box(31.2, side * 8 + 0.7, base + 13, 0.8, 2.4, 2.4, cream)
            if dog {
                torso.box(13, side * 10, base + 22, 10, 9, 8, coat)
                torso.box(13, side * 11, base + 30, 7, 6, 5, coat)
                torso.box(18, side * 10, base + 23, 1, 5, 5, pink)
            } else {
                torso.box(30, side * 10, base + 5, 1.5, 4, 2.5, pink)
                torso.box(18, side * 17, base + 13, 8, 10, 7, charcoal)
                torso.box(22, side * 17, base + 15, 1, 7, 4, pink)
            }
        }
        if let collar = collars[kind] {
            torso.box(10, 0, 10, 13, 29, 25, cream)
            torso.box(12, 0, 17, 13, 32, 7, collar)
            torso.box(30, 0, base + 8, 2, 5, 15, cream)
            torso.box(32, 0, base - 2, 8, 6, 6, pink)
            torso.box(18, 0, base + 23, 21, 5, 1, cream)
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
            torso.box(-23, 0, 19, 8, 11, 10, cream)
            torso.box(-4, 0, 15, 32, 35, 19, wool)
            torso.box(-4, 0, 32, 33, 30, 9, cream)
            torso.box(-6, 0, 41, 22, 20, 5, wool)
            torso.box(17, 0, base + 19, 24, 30, 8, cream)
            torso.box(17, 0, base + 27, 15, 20, 5, wool)
            torso.box(28, 0, base + 17, 6, 11, 8, cream)
            tail = nil
            selection = nil
            destination = nil
        }
        body = torso.model(kind)
        // Opposite feet move together, so each pair needs just one transform.
        legs = [-1, 1].map { (pair: Float) in
            var feet = Blocks()
            for side: Float in [-1, 1] {
                let x = pair * side * (dog ? 13 : 11) - 2
                feet.box(x, side * 9, 4, 7, 7, 13, dog ? coat : charcoal)
                feet.box(x + 1, side * 9, 0, 8, 7, 5, dog ? cream : ink)
            }
            return feet.model("Diagonal feet")
        }
        var shade = Blocks()
        shade.box(0, 0, 0, 43, 28, 1.2, 0x638f43)
        shade.box(0, 0, 0, 32, 34, 1, 0x638f43)
        shadow = shade.model("Contact shadow")
    }
}

@MainActor
private final class Puppet {
    private let pivot = Entity()
    private let body: ModelEntity
    private let legs: [ModelEntity]
    private let tail: ModelEntity?
    private let selection: ModelEntity?
    private let destination: ModelEntity?
    private let offset: Float

    init(_ parts: Parts, parent: Entity, offset: Float) {
        self.offset = offset
        body = parts.body.clone(recursive: false)
        legs = parts.legs.map { $0.clone(recursive: false) }
        tail = parts.tail?.clone(recursive: false)
        selection = parts.selection?.clone(recursive: false)
        destination = parts.destination?.clone(recursive: false)
        pivot.addChild(parts.shadow.clone(recursive: false))
        pivot.addChild(body)
        for foot in legs { pivot.addChild(foot) }
        if let tail {
            body.addChild(tail)
            tail.position = V3(-21, 22, 0) * unit
        }
        if let selection { pivot.addChild(selection) }
        if let destination { parent.addChild(destination) }
        parent.addChild(pivot)
    }

    func animate(_ animal: Animal, time: Float) {
        pivot.isEnabled = animal.state != "fallen"
        guard pivot.isEnabled else { return }
        let gait: Float = animal.moving ? sin(time * 15 + offset) : 0
        let angle: Float = !animal.moving && animal.angle == 0 ? 0.62 : animal.angle
        pivot.position = position(animal.x, animal.y)
        if animal.state == "penned" { pivot.position.y += 2 * unit }
        pivot.orientation = simd_quatf(angle: -angle, axis: [0, 1, 0])
        body.position.y = (abs(gait) * 2.5 + sin(time * 3 + offset) * 0.65) * unit
        for (i, leg) in legs.enumerated() {
            let step = i == 0 ? -gait : gait
            leg.position = V3(step * 5, max(step * 5, 0), 0) * unit
        }
        tail?.orientation = simd_quatf(angle: sin(time * 12 + offset) * 0.55, axis: [0, 1, 0])
        selection?.isEnabled = animal.selected
        destination?.isEnabled = animal.destination != nil
        if let point = animal.destination {
            destination?.position = position(point.x, point.y)
        }
    }

    func remove() {
        pivot.removeFromParent()
        destination?.removeFromParent()
    }
}
