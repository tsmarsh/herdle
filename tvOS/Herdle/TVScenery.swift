import Foundation

// The TV has a fixed viewing angle. The grass can be much finer here without
// filling the underside of every blade, and the front cutaway can carry roots.
extension Blocks {
    mutating func tvMeadow(_ field: Field, night: Bool, random: () -> Float) {
        let tones: [Int]
        switch field.weather {
        case .storm:
            tones = [0x255850, 0x286456, 0x337459, 0x3b7e5e, 0x418763, 0x4a8e64, 0x559765, 0x609e68, 0x70a86c, 0x80b273]
        case .rain:
            tones = [0x256348, 0x2a714e, 0x368053, 0x408c58, 0x4b975b, 0x589f60, 0x64a860, 0x72af66, 0x7eb866, 0x8fc16a]
        case .clear where night:
            tones = [0x1b4a4a, 0x215858, 0x29655d, 0x337161, 0x3c7b63, 0x468465, 0x518e6b, 0x5c9872, 0x69a079, 0x74aa7e]
        case .clearing, .clear:
            tones = [0x37784c, 0x478b44, 0x589c44, 0x6baf45, 0x7dbb49, 0x8cc74d, 0x99ce51, 0xa5d457, 0xb2dc5b, 0xbfe263]
        }

        cutaway(tones, random: random)
        // The predators enter through a break in the back fence. Give
        // their watch badges and the outer dashes of the ring clear space.
        let farLamp: Float = field.water.isEmpty ? 681 : 803
        let lamps: [Float] = night ? [190, farLamp, 1093] : []
        let orchard: [(Float, Float, Int)] = [
            (10, 2, 2), (101, -8, 0), (night ? 284 : 361, 0, 1), (night ? 864 : 817, 0, 0),
            (928, 1, 2), (1183, 0, 1), (1200, 240, 0), (-4, 546, 1), (0, 676, 0)
        ]
        let shrubs: [(Float, Float)] = [
            (66, 26), (157, 14), (313, 10), (410, 10), (761, 12), (865, 12),
            (1002, 5), (1154, 58), (1198, 288), (1198, 555), (7, 162), (0, 198),
            (0, 640), (19, 737), (86, 895), (131, 897), (534, 902), (803, 902), (851, 896)
        ].filter { !(night && $0.0 > 280 && $0.0 < 810 && $0.1 < 32) }
        // Colour in successive swathes of grass. Nudge the transitions with
        // small islands and paint darker earth under each stationary object.
        for row in 0..<60 {
            let y = Float(row) * 15.8 - 16.1
            for col in 0..<78 {
                let x = Float(col) * 16 - 16
                let edge = min(x, 1200 - x, y, 900 - y)
                let bend = sin(x / 123 + y / 103) + cos(y / 108 - x / 84)
                let patch = sin(y / 48 + x / 65) * cos(y / 17 - x / 43)
                var tone = 5.7 + 0.68 * bend + 0.72 * patch + random() * 0.9
                if edge < 102 { tone -= (102 - edge) * 0.025 }
                for (a, b, _) in orchard where abs(x - a) < 86 && abs(y - b) < 86 {
                    tone -= max(0, 4.6 - hypot(x - a, y - b) * 0.055)
                }
                for (a, b) in shrubs where abs(x - a) < 52 && abs(y - b) < 52 {
                    tone -= max(0, 3.1 - hypot(x - a, y - b) * 0.064)
                }
                for rock in field.obstacles {
                    let margin = hypot(x - rock.x, y - rock.y) - rock.radius
                    if margin < 42 { tone -= min(4, (42 - margin) * 0.074) }
                }
                var grass = tones[min(9, max(0, Int(tone)))]
                // A dappled pool of amber fading out into the moonlight.
                if y < 112 {
                    for light in lamps where abs(x - light) < 112 {
                        let distance = hypot(x - light, y)
                        let falloff = Int((distance + 4 - 2 * (bend + patch)) / 16)
                        if falloff < 7 {
                            grass = [0xe9bd57, 0xcea94d, 0xb2a352, 0x909451, 0x738953, 0x54845e, 0x498364][falloff]
                        }
                    }
                }
                lawnTile(x, y, grass)
            }
        }
        let pens = [field.pen, field.blackPen].compactMap { $0 }
        let wet = field.weather == .storm || field.weather == .rain
        for i in 0..<570 {
            let x = random() * 1180, y = random() * 878
            if field.chapter == 4 && y < 125 { continue }
            if night && y < 60 && x > 270 && x < 670 { continue }
            if pens.contains(where: { x > $0.x - 26 && x < $0.x + $0.width && y > $0.y - 26 && y < $0.y + $0.height }) { continue }
            if field.water.contains(where: { x > $0.x - 24 && x < $0.x + $0.width && y > $0.y - 24 && y < $0.y + $0.height }) { continue }
            let edge = min(x, 1200 - x, y, 900 - y)
            // The guard posts can switch banks. Keep tall planting in the
            // verge so both the old and new shield read cleanly on grass.
            let verge = x < 130 || x > 1050 || y < 32 || y > 870
            if verge && edge < 90 && i % 5 == 0 {
                let color = (night ? [0xa5beff, 0xffd679, 0xfff0e0] : [0xfff9d8, 0xffbd27, 0xff7864, 0xe7abff])[i % (night ? 3 : 4)]
                wildflowers(x, y, color)
            } else if verge && i % 3 == 0 {
                box(x, y, 0, 5, 6, 11, tones[3])
                box(x + 5, y, 0, 4, 5, 7, tones[6])
                box(x - 5, y + 2, 0, 5, 4, 5, tones[8])
            } else if wet && i % 6 == 0 {
                box(x, y, 0, 10, 7, 0.8, 0xd89b4b)
                box(x + 7, y - 3, 0, 6, 5, 0.8, 0xf6bd53)
            } else {
                box(x, y, 0, i % 3 == 0 ? 13 : 9, 5, 0.5, tones[i % 2 == 0 ? 4 : 8])
                if i % 4 == 0 { box(x + 8, y + 6, 0, 6, 4, 0.5, tones[7]) }
            }
        }
        for (x, y, style) in orchard { orchardTree(x, y, style) }
        for (i, point) in shrubs.enumerated() { hedgerow(point.0, point.1, berry: i % 4 == 0) }
        boundaryRail(130, count: night ? 2 : 3, lamps: lamps)
        if night {
            boundaryRail(farLamp, count: 2, lamps: lamps)
        } else {
            boundaryRail(436, count: 5, lamps: lamps)
        }
        boundaryRail(973, count: 3, lamps: lamps)
        nestBox(night ? 222 : 236, 0)
    }

    private mutating func cutaway(_ tones: [Int], random: () -> Float) {
        box(600, 450, -70, 1248, 948, 15, 0x653c32)
        box(600, 450, -55, 1248, 948, 26, 0x9e5938)
        box(600, 450, -29, 1248, 948, 15, 0xb16c42)
        // Keep the underlay below the coplanar grass tiles.
        box(600, 450, -14, 1248, 948, 13.5, tones[2])
        let mud = [0xad6341, 0xb47146, 0xc08350, 0x955332]
        for i in 0..<52 {
            let x = Float(i) * 24 - 12
            let thick = floor(random() * 4) * 4 + 12
            box(x, 925, -thick, 24, 3, thick, tones[2 + i % 3])
            box(x, 926, -5, 24, 2, 5, tones[4 + i % 3])
            box(x, 924, -49 + random() * 9, 23.8, 2, 11 + random() * 6, mud[i % 4])
            if i % 5 == 1 {
                box(x, 927, -thick - 10, 5, 2, 13, 0xdb984f)
                box(x - 3, 927, -thick - 17, 5, 2, 8, 0xce884c)
                box(x + 4, 927, -thick - 12, 5, 2, 5, 0xeaa95e)
            }
            if random() < 0.48 {
                let z = -floor(random() * 22) - 40
                box(x, 926, z, 11, 3, 6, 0x774335)
                box(x - 2, 928, z + 2, 8, 2, 5, i % 3 == 0 ? 0xd7a372 : 0xb98663)
            }
        }
    }

    private mutating func wildflowers(_ x: Float, _ y: Float, _ color: Int) {
        for (a, b, h): (Float, Float, Float) in [(0, 0, 12), (14, -5, 15), (20, 9, 9)] {
            box(x + a, y + b, 0, 3, 3, h, 0x367336)
            box(x + a + 3, y + b, 3, 6, 3, 3, 0x60a334)
            box(x + a, y + b, h, 11, 5, 4, color)
            box(x + a, y + b, h - 0.2, 5, 11, 4, color)
            box(x + a, y + b, h + 4, 4, 4, 2, 0xffad28)
        }
    }

    private mutating func hedgerow(_ x: Float, _ y: Float, berry: Bool) {
        for (a, b, w, h): (Float, Float, Float, Float) in [(-12, 0, 25, 18), (3, -5, 28, 27), (19, 3, 20, 14)] {
            box(x + a, y + b, 0, w, w, h, 0x347947)
            box(x + a - 2, y + b + 3, h * 0.45, w, w, 0.6 * h, 0x5eab3d)
            box(x + a + 1, y + b, h, w * 0.68, w * 0.78, 6, 0x90c844)
        }
        if berry {
            for (dx, z): (Float, Float) in [(-10, 12), (4, 21), (13, 10)] {
                box(x + dx, y + 12, z, 6, 6, 6, 0xe85a48)
            }
        }
    }

    mutating func orchardTree(_ x: Float, _ y: Float, _ style: Int) {
        box(x, y, 0, 23, 22, 75, 0x783f2b)
        box(x - 6, y + 11, 4, 7, 2, 44, 0xb2733d)
        box(x + 7, y + 11, 14, 5, 2, 17, 0x995234)
        for side: Float in [-1, 1] {
            box(x + side * 13, y + 2, 0, 11, 20, 10, 0x965431)
            box(x + side * 16, y + 3, 35, 14, 13, 15, 0x784634)
        }
        if style == 0 {
            // Crossed boughs with an overhanging dark skirt and sunlit tips.
            for i in 0..<4 {
                let width = 98 - Float(i) * 20
                let trunk = 37 + Float(i) * 25
                let colour = [0x237449, 0x288756, 0x3b9952, 0x60b657][i]
                box(x, y, trunk, width, 0.52 * width, 16, 0x1c6747)
                box(x, y, trunk + 1, 0.52 * width, width, 16, 0x1c6747)
                box(x, y, trunk + 6, width * 0.83, width * 0.81, 19, colour)
                box(x - 3, y + 5, trunk + 21, width * 0.56, width * 0.62, 10, colour)
                box(x - width * 0.28, y + 7, trunk + 25, 12, 12, 5, 0x63b750)
            }
            box(x, y, 143, 17, 18, 10, 0x98d554)
        } else {
            let light = style == 1 ? 0x9ecd3b : 0x70ba3d
            let middle = style == 1 ? 0x74ac37 : 0x449945
            let dark = style == 1 ? 0x518941 : 0x307c44
            let clumps: [(Float, Float, Float, Float)] = [
                (-28, -9, 55, 50), (15, -17, 64, 61), (-7, 16, 47, 56),
                (31, 10, 57, 39), (-32, 13, 66, 37), (-9, -4, 87, 47)
            ]
            for (i, c) in clumps.enumerated() {
                let (a, b, h, w) = c
                box(x + a, y + b, h - 9, w * 0.78, w * 0.80, 16, dark)
                box(x + a, y + b, h, w, w, 25, middle)
                box(x + a + 2, y + b, h + 25, w * 0.82, w * 0.84, 12, light)
                box(x + a - 3, y + b + 4, h + 37, w * 0.43, w * 0.48, 6, 0xa9da4e)
                if style == 2 && i > 1 {
                    let u = x + a, v = y + b + w / 2
                    box(u, v, h + 12, 11, 11, 11, 0xee4b41)
                    box(u - 2, v + 5, h + 18, 5, 2, 4, 0xff9671)
                    box(u + 3, v + 3, h + 23, 6, 4, 4, 0x98ce35)
                }
            }
        }
    }

    private mutating func boundaryRail(_ x: Float, count: Int, lamps: [Float]) {
        for i in 0...count {
            let u = x + Float(i) * 60
            let height = 42 - Float(i % 3) * 2
            let lit = lamps.contains(u)
            let warm = lit || lamps.contains(u + 60)
            box(u, -5, 0, 12, 12, height, lit ? 0xc8813d : 0x9e603d)
            if lit { lantern(u, -5) }
            box(u, -5, height, 13, 13, 4, 0xffda8d)
            for z: Float in [10, 26] {
                box(u, 2, z + 3, 4, 3, 4, 0x633f2c)
                if i == count { continue }
                box(u + 30, -6, z, 49, 6, 9, warm ? 0xe39738 : (i % 2 == 0 ? 0xcb8c51 : 0xd79e5b))
                box(u + 30, -6, z + 9, 49, 6, 2, warm ? 0xffde86 : 0xffcb7b)
            }
        }
    }

    private mutating func nestBox(_ x: Float, _ y: Float) {
        box(x, y, 0, 10, 10, 66, 0x955437)
        box(x, y, 64, 36, 26, 30, 0xffd881)
        box(x, y + 13, 73, 11, 3, 12, 0x593532)
        box(x, y + 20, 68, 6, 18, 4, 0x9c5d39)
        for i in 0..<3 {
            box(x, y, 94 + Float(i) * 6, 46 - Float(i) * 13, 34, 6, i == 0 ? 0xb33e31 : 0xf46146)
        }
    }

    private mutating func lantern(_ x: Float, _ y: Float) {
        box(x, y, 42, 30, 27, 6, 0x563535)
        box(x, y, 48, 24, 21, 30, 0xffa62c)
        box(x, y, 51, 18, 23, 24, 0xffdf67)
        box(x, y + 12, 55, 10, 2, 17, 0xfffee1)
        for side: Float in [-1, 1] {
            box(x + side * 12, y + 10, 48, 3, 3, 30, 0x60352b)
        }
        box(x, y, 78, 34, 30, 4, 0xa45e38)
        box(x, y, 82, 26, 22, 7, 0x764333)
        box(x, y, 89, 15, 12, 5, 0xc37643)
        box(x, y, 94, 7, 7, 6, 0x503c37)
    }

    mutating func outcrop(_ rock: Rock) {
        let x = rock.x, y = rock.y, r = rock.radius
        // A broken silhouette inside the existing round, walkable footprint.
        box(x, y, 0, 1.56 * r, 1.45 * r, 0.42 * r, 0x6e7782)
        box(x, y, 0.4 * r, 1.52 * r, 1.29 * r, 0.30 * r, 0x97a1a3)
        box(x - 0.13 * r, y - 0.11 * r, 0.68 * r, r, r, 0.27 * r, 0xb7c0b6)
        box(x + 0.67 * r, y + 0.33 * r, 0, 0.55 * r, 0.55 * r, 0.43 * r, 0x849096)
        box(x - 0.22 * r, y + 0.72 * r, 0, 0.43 * r, 0.32 * r, 0.22 * r, 0x9aa49f)
        box(x - 0.30 * r, y - 0.27 * r, 0.95 * r, 0.64 * r, 0.49 * r, 4, 0x6da447)
        box(x + 0.16 * r, y - 0.10 * r, 0.95 * r, 0.33 * r, 0.28 * r, 4, 0x93bb50)
    }

    mutating func riverbank(_ water: FieldRect) {
        for side: Float in [0, 1] {
            let edge = water.x + side * water.width
            for i in 0..<Int(water.height / 25) {
                let y = water.y + Float(i) * 25 + 12
                let width: Float = [11, 7, 15, 8][i % 4]
                box(edge, y, 0, width, 24, 3, i % 2 == 0 ? 0xa27f55 : 0xc59f69)
                if i % 4 == 0 {
                    box(edge, y, 3, 9, 13, 6, 0x9ba39c)
                    box(edge + 4, y + 8, 3, 7, 7, 4, 0xb3c1ae)
                }
            }
        }
    }
}
