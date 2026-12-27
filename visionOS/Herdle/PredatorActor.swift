import RealityKit
import simd

// The shared simulation owns stalking and the watch. Keep its ground point
// fixed under the animated puppet, the badge and the spatial pinch target.
@MainActor
final class PredatorActor {
    let root = Entity()
    let target = Entity()
    private let figure = Entity()
    private let body, head, tail: ModelEntity
    private let paws: [ModelEntity]
    private let ears: [ModelEntity]
    private let badge = Entity()
    private let checks: [ModelEntity]
    private let ring: [ModelEntity]
    private let bear: Bool

    init(_ animal: Predator) {
        let wolf = animal.kind == .wolf
        bear = animal.kind == .bear
        let fur, dark, bib: Int
        switch animal.kind {
        case .coyote: (fur, dark, bib) = (0xdf8737, 0x72402c, 0xfff1d8)
        case .wolf: (fur, dark, bib) = (0x6e87a4, 0x40546d, 0xe2edf5)
        case .bear: (fur, dark, bib) = (0x894528, 0x45251b, 0xf7bc78)
        }
        let ink = 0x201d29, cream = 0xfffdf5, rose = 0xfb917b
        var coat = Blocks(), face = Blocks(), brush = Blocks(), foot = Blocks(), shade = Blocks()
        coat.box(-4, 0, 10, 42, bear ? 36 : 26, bear ? 30 : 22, fur)
        if bear {
            coat.box(-6, 0, 38, 34, 32, 6, fur)
            coat.box(14, 0, 16, 10, 31, 22, fur)
            brush.box(-3, 0, 0, 8, 10, 10, dark)
        } else {
            coat.box(-8, 0, 31, 29, 15, 3, dark)
            if wolf {
                coat.box(8, 0, 12, 19, 37, 24, fur)
                coat.box(9, 0, 28, 14, 31, 11, dark)
            }
            coat.box(14, 0, 10, 11, wolf ? 35 : 26, 21, bib)
            brush.box(-2, 0, 0, 12, 9, 11, fur)
            brush.box(-9, 0, -5, 11, 13, 13, fur)
            brush.box(-16, 0, -6, 9, 11, 10, wolf ? bib : dark)
        }

        let half: Float = bear ? 18 : wolf ? 16 : 14
        let mask = wolf ? dark : fur
        face.box(7, 0, 0, 24, half * 2, 24, mask)
        face.box(16, 0, 0, 8, half * 2, 10, bear ? fur : bib)
        let snout: Float = bear ? 8 : wolf ? 10 : 13
        face.box(19 + snout / 2, 0, 1, snout, bear ? 17 : 13, 10, bib)
        face.box(19 + snout, 0, 7, 5, bear ? 10 : 7, 5, ink)
        var hinges: [ModelEntity] = []
        for side: Float in [-1, 1] {
            let y = side * (half - 6)
            if wolf {
                face.box(11, half * side, 2, 14, 10, 9, bib)
                face.box(10, (half + 3) * side, 7, 9, 7, 6, bib)
                face.box(19, y, 6, 2, 10, 10, bib)
                face.box(19, y, 15, 2, 9, 4, fur)
            }
            face.box(20, y, 10, 2, 5, 6, ink)
            face.box(21.1, y + 1, 13, 0.5, 2, 2, cream)
            var ear = Blocks()
            if bear {
                face.box(19.5, y, 18, 2, 5, 2, bib)
                ear.box(0, 0, 0, 8, 14, 11, dark)
                ear.box(0, 0, 11, 8, 9, 3, dark)
                ear.box(4, 0, 2, 1, 8, 7, fur)
            } else {
                face.box(20, y + side * 2, 6, 1, 4, 2, rose)
                let height: Float = wolf ? 8 : 14
                ear.box(0, 0, 0, 9, 11, height, mask)
                ear.box(0, 0, height, 7, 7, 4, dark)
                ear.box(0, 0, height + 4, 5, 3, 3, dark)
                ear.box(4.5, 0, 1, 1, 5, height - 1, rose)
            }
            let hinge = ear.model("Ear")
            hinge.position = V3(4, 22, side * (half - 2)) * unit
            hinges.append(hinge)
        }
        ears = hinges
        let width: Float = bear ? 10 : 7
        foot.box(0, 0, 4, width, width, 14, bear ? dark : fur)
        foot.box(1, 0, 0, width + 2, width, 5, bear ? dark : bib)
        let paw = foot.model("Paw")
        paws = (0..<4).map { _ in paw.clone(recursive: false) }
        shade.box(-1, 0, 0, 52, bear ? 33 : 26, 1.2, 0x326655)
        shade.box(-1, 0, 0, 39, bear ? 41 : 33, 1, 0x326655)
        body = coat.model(animal.kind.rawValue)
        head = face.model("Head")
        tail = brush.model("Tail")
        tail.position = V3(-22, 19, 0) * unit

        // One empty gold slot per required dog. A check fills each slot
        // independently so partial progress is visible without relying on hue.
        var slot = Blocks(), tick = Blocks()
        slot.box(0, 0, 0, 32, 8, 32, 0xffdc75)
        slot.box(0, 5, 5, 22, 3, 22, 0x753d1f)
        tick.box(0, 7, 0, 32, 5, 32, 0x007957)
        for (i, z): (Int, Float) in [15, 11, 7, 11, 15, 19, 23].enumerated() {
            tick.box(Float(i - 3) * 4, 10, z, 5, 3, 5, cream)
        }
        let frame = slot.model("Watch"), mark = tick.model("In position")
        var marks: [ModelEntity] = []
        for i in 0..<animal.required {
            let box = frame.clone(recursive: false)
            box.position.x = (Float(i) - Float(animal.required - 1) / 2) * 37 * unit
            let check = mark.clone(recursive: false)
            box.addChild(check)
            badge.addChild(box)
            marks.append(check)
        }
        checks = marks
        badge.position.y = 101 * unit

        var dash = Blocks()
        dash.box(0, 0, 1, 20, 8, 1.5, 0x73401f)
        dash.box(0, 0, 2.5, 18, 5, 1, 0xffdf83)
        let segment = dash.model("Watch radius")
        ring = (0..<32).map { i in
            let piece = segment.clone(recursive: false)
            let angle = Float(i) * .pi / 16
            piece.position = V3(sin(angle), 0, cos(angle)) * (animal.guardRadius * unit)
            piece.orientation = simd_quatf(angle: angle, axis: [0, 1, 0])
            return piece
        }
        target.position.y = 66 * unit
        target.components.set(InputTargetComponent())
        let hit = V3(max(94, Float(animal.required) * 37), 132, 82)
        target.components.set(CollisionComponent(shapes: [.generateBox(size: hit * unit)]))
        root.addChild(target)
        root.addChild(badge)
        root.addChild(figure)
        for piece in ring { root.addChild(piece) }
        figure.scale = V3(repeating: bear ? 1.28 : wolf ? 1.14 : 1.02)
        figure.addChild(shade.model("Contact shadow"))
        figure.addChild(body)
        for paw in paws { figure.addChild(paw) }
        body.addChild(head)
        body.addChild(tail)
        for ear in ears { head.addChild(ear) }
    }

    func place(_ animal: Predator, time: Float, complete: Bool) {
        root.position = position(animal.x, animal.y)
        badge.isEnabled = !complete
        target.isEnabled = !complete && !animal.held
        for (i, check) in checks.enumerated() { check.isEnabled = i < animal.guardedBy }
        for piece in ring {
            let p = root.position + piece.position
            piece.isEnabled = !animal.held && !complete && abs(p.x) < 600 * unit && abs(p.z) < 450 * unit
        }
        figure.orientation = simd_quatf(angle: -animal.angle, axis: [0, 1, 0])
        let sit: Float = animal.held ? 1 : 0
        let stride: Float = animal.moving ? sin(time * (bear ? 6 : 9)) : 0
        let breath = sin(time * 2.8)
        let lift = breath * 0.8 + abs(stride) * 1.8 - sit * 5
        body.position.y = lift * unit
        body.orientation = simd_quatf(angle: sit * 0.14, axis: [0, 0, 1])
        let nod: Float = animal.moving ? -4 : sit * 3
        head.position = V3(12, (bear ? 25 : 23) + nod + breath, 0) * unit
        let look: Float = animal.held ? 0.22 : animal.moving ? 0.04 : 0.14
        head.orientation = simd_quatf(angle: look * sin(time * 2), axis: [0, 1, 0])
        tail.orientation = simd_quatf(angle: (0.27 - sit * 0.18) * sin(time * 4), axis: [0, 1, 0])
        for (i, ear) in ears.enumerated() {
            let angle = (0.32 * sit + 0.09 * sin(time * 3)) * (i == 0 ? -1 : 1)
            ear.orientation = simd_quatf(angle: angle, axis: [1, 0, 0])
        }
        for (i, leg) in paws.enumerated() {
            let end: Float = i < 2 ? -1 : 1
            let side: Float = i.isMultiple(of: 2) ? -1 : 1
            let step = stride * end * side * 5
            let hip = end * 14 - 3 + (end < 0 ? 8 : 4) * sit
            leg.position = V3(hip + step, max(step, 0), side * (bear ? 12 : 9)) * unit
            leg.scale.y = 1 + (lift + hip * sit * 0.14 - max(step, 0)) / 18
        }
    }
}
