import SwiftUI

// A stepped landscape behind the 3D pasture. The sky, distant fields and
// water are static, so they do not need meshes, lighting or a per-frame tick.
struct FarmSky: View {
    let weather: Weather
    let night: Bool
    let playing: Bool

    private var overcast: Bool { weather == .storm || weather == .rain }
    private func tint(_ day: Int, _ storm: Int, _ dusk: Int) -> Color {
        let rgb = night ? dusk : overcast ? storm : day
        return Color(red: Double(rgb >> 16) / 255,
                     green: Double(rgb >> 8 & 255) / 255,
                     blue: Double(rgb & 255) / 255)
    }

    var body: some View {
        Canvas { context, size in
            context.scaleBy(x: size.width / 480, y: size.height / 270)
            let zenith = tint(0x4da3eb, 0x364676, 0x101739)
            let haze = tint(0xfff4ca, 0xc4e3df, 0x8a83ad)
            let shore = tint(0x9fc781, 0x709d99, 0x37506a)
            let lawn = tint(0x7fa65f, 0x517d76, 0x24375b)
            gradient(context, from: 0, to: 126,
                     [zenith, tint(0x88dbfa, 0x7195b3, 0x384f85), haze])
            lights(context)
            clouds(context)

            // Valleys overlap towards the centre, like layers of cut paper.
            ridge(context, base: 100, amplitude: 15, phase: 4, step: 3,
                  color: tint(0x99c6cf, 0x89aabd, 0x606797))
            ridge(context, base: 118, amplitude: 14, phase: 24, step: 3,
                  color: tint(0x83b6b1, 0x628fa0, 0x475983), trees: 1.4)

            ridge(context, base: 139, amplitude: 10, phase: 60, step: 4,
                  color: tint(0x92bf8f, 0x6d9b95, 0x384c72), trees: 2.2)
            ridge(context, base: 153, amplitude: 8, phase: 10, step: 4,
                  color: shore)
            homestead(context)
            gradient(context, from: 162, to: 212, [
                tint(0xa7d9de, 0x9fbec7, 0x6576a7),
                tint(0x76c7d6, 0x6f9ba9, 0x314d77)])
            // The distant bank is mirrored in the still water.
            var reflection = context
            reflection.translateBy(x: 0, y: 162)
            reflection.scaleBy(x: 1, y: -0.48)
            reflection.translateBy(x: 0, y: -162)
            reflection.clip(to: Path(CGRect(x: 0, y: 90, width: 480, height: 72)))
            reflection.opacity = 0.27
            ridge(reflection, base: 139, amplitude: 10, phase: 60, step: 4, color: lawn)
            homestead(reflection)
            // Wind ripples in the reservoir.
            for i in 0..<70 {
                let x = Double(i * 239 % 484)
                let y = Double(i * 17 % 41) + 163
                context.block(x, y, Double(4 + (i * 7 % 16)), 1, haze.opacity(0.50))
            }
            ridge(context, base: 196, amplitude: 12, phase: 30, step: 4,
                  color: lawn, trees: 3.8)
            ridge(context, base: 211, amplitude: 9, phase: 5, step: 6,
                  color: tint(0xa6c977, 0x719f89, 0x354f6d))
            gradient(context, from: 220, to: 270, [
                tint(0xa6c977, 0x719f89, 0x354f6d), lawn])
            for i in 0..<100 {
                let x = Double(i * 91 % 480)
                let y = Double(i * 67 % 47) + 222
                context.block(x, y, Double(2 + i % 8), 1.5, haze.opacity(0.22))
            }
            let shadow = Gradient(colors: [.black.opacity(0.43), .black.opacity(0.24), .clear])
            context.translateBy(x: playing ? 240 : 325, y: playing ? 227 : 193)
            context.scaleBy(x: playing ? 1 : 0.66, y: playing ? 0.175 : 0.12)
            context.fill(Path(ellipseIn: CGRect(x: -208, y: -208, width: 416, height: 416)),
                         with: .radialGradient(shadow, center: .zero, startRadius: 0, endRadius: 208))
        }
        .accessibilityHidden(true)
    }

    private func gradient(_ context: GraphicsContext, from top: Double, to bottom: Double, _ colors: [Color]) {
        context.fill(Path(CGRect(x: 0, y: top, width: 480, height: 270 - top)),
                     with: .linearGradient(Gradient(colors: colors), startPoint: CGPoint(x: 0, y: top),
                                           endPoint: CGPoint(x: 0, y: bottom)))
    }

    private func lights(_ context: GraphicsContext) {
        if night {
            for i in 1...90 {
                let x = Double(i * 173 % 467), y = Double(i * 71 % 100)
                context.block(x, y, 1, 1, .white.opacity(i.isMultiple(of: 3) ? 0.85 : 0.42))
                if i.isMultiple(of: 11) {
                    context.block(x - 1, y, 3, 1, .white.opacity(0.52))
                    context.block(x, y - 1, 1, 3, .white.opacity(0.68))
                }
            }
        }
        let x = playing ? 211.0 : 287.0, y = 34.0
        let light = tint(0xffec96, 0xd2faff, 0xa4ceff)
        context.fill(Path(CGRect(x: 0, y: 0, width: 480, height: 140)),
                     with: .radialGradient(Gradient(colors: [light.opacity(0.70), light.opacity(0.22), .clear]),
                                           center: CGPoint(x: x, y: y), startRadius: 5, endRadius: 100))
        guard night || !overcast else { return }
        let disk = tint(0xfffbd6, 0xffffff, 0xe5f4ff)
        var disc = Path()
        for (row, width) in [5, 9, 12, 14, 15, 15, 15, 14, 12, 9, 5].enumerated() {
            let w = Double(width)
            disc.addRect(CGRect(x: x - w, y: y - 16 + Double(row * 3), width: w * 2, height: 3))
        }
        context.fill(disc, with: .color(disk))
        if night {
            for (u, v, w) in [(-9, -5, 5), (3, 5, 4), (6, 2, 2), (-5, -8, 2)] {
                context.block(x + Double(u), y + Double(v), Double(w), Double(w), light.opacity(0.67))
            }
        }
    }

    private func clouds(_ context: GraphicsContext) {
        let cap = tint(0xfffcdf, 0xb6cfe2, 0x576595)
        let side = tint(0xf8fbff, 0x849fbd, 0x3e5283)
        let base = tint(0xbcdfee, 0x5d789d, 0x303e69)
        func cloud(_ x: Double, _ y: Double, _ scale: Double, _ opacity: Double, flipped: Bool = false) {
            var fog = context
            fog.translateBy(x: x, y: y)
            fog.scaleBy(x: flipped ? -scale : scale, y: scale)
            fog.opacity = opacity
            for (offset, height, width) in [(-50, 6, 24), (-39, 13, 26), (-26, 21, 19),
                                            (-13, 29, 21), (8, 19, 16), (24, 11, 17), (41, 5, 10)] {
                let u = Double(offset), h = Double(height), w = Double(width)
                fog.block(u, -h, w, h, side)
                fog.block(u, -h, w, 3, cap)
                fog.block(u + w - 4, -h + 3, 4, h - 3, base.opacity(0.5))
            }
            fog.block(-42, 0, 84, 4, base)
            fog.block(-28, -3, 40, 3, base.opacity(0.5))
            fog.block(53, -2, 9, 3, cap)
        }
        cloud(76, 69, 0.62, 0.45)
        cloud(399, 80, 0.74, 0.55, flipped: true)
        cloud(341, 45, 0.86, 0.73)
        cloud(15, 60, 1.24, 0.95, flipped: true)
        cloud(463, 54, 1.16, 0.9)
        cloud(playing ? 159 : 179, 37, 0.70, 0.76, flipped: true)
        if overcast && !night {
            cloud(91, 17, 1.6, 0.68)
            cloud(221, 21, 1.5, 0.96, flipped: true)
            cloud(377, 14, 1.6, 0.73)
        }
    }

    private func ridge(_ context: GraphicsContext, base: Double, amplitude: Double, phase: Double,
                       step: Int, color: Color, trees: Double = 0) {
        var silhouette = Path()
        silhouette.move(to: CGPoint(x: 0, y: 270))
        for x in stride(from: 0, through: 480, by: step) {
            let u = Double(x) + phase
            let slope = sin(u * 0.037) + 0.48 * sin(u * 0.086 + phase) + 0.28 * cos(u * 0.149)
            let y = floor((base + amplitude * slope) / 2) * 2
            let v = Double(x)
            silhouette.addLine(to: CGPoint(x: v, y: y))
            silhouette.addLine(to: CGPoint(x: v + Double(step), y: y))
            if trees > 0, cos(u * 0.118) > -0.18 {
                let t = trees * (0.7 + Double((x * 11 + 7) % 21) / 27)
                let canopy = color
                context.block(v - t, y - 2 * t, 2 * t, 2.8 * t, canopy)
                context.block(v - 0.5 * t, y - 3 * t, t, 1.2 * t, canopy)
            }
        }
        silhouette.addLine(to: CGPoint(x: 480, y: 270))
        silhouette.closeSubpath()
        context.fill(silhouette, with: .color(color))
    }

    private func homestead(_ context: GraphicsContext) {
        let roof = tint(0xc67755, 0x986464, 0x463f5f)
        let wall = tint(0xf5d6a4, 0xc7b9a2, 0x625979)
        let window = tint(0x638181, 0xffd694, 0xffdb86)
        var house = context
        house.translateBy(x: 436, y: 149)
        house.block(-4, 1, 36, 2, tint(0x6da884, 0x588780, 0x283956))
        house.block(0, -10, 25, 12, wall)
        house.block(11, -10, 14, 12, roof.opacity(0.38))
        house.block(2, -7, 3, 4, window)
        house.block(8, -7, 2, 4, window)
        house.block(18, -7, 4, 8, roof)
        house.block(20, -21, 3, 9, roof)
        for row in 0..<4 {
            let inset = Double(row * 2)
            house.block(inset - 2, -12 - inset, 29 - 2 * inset, 2, roof)
        }
        house.block(15, -7, 2, 3, window)
        let mist = tint(0xfcf4d9, 0xd0e2f3, 0x9ca6c4)
        for (x, y, w, opacity) in [(21, -25, 3, 0.6), (24, -28, 5, 0.45), (29, -31, 7, 0.3)] {
            house.block(Double(x), Double(y), Double(w), 3, mist.opacity(opacity))
        }
        let bark = tint(0x507d71, 0x46737b, 0x263657)
        let pine = tint(0x5e9c84, 0x568588, 0x31496b)
        for (x, h) in [(6, 19), (17, 29), (24, 17), (41, 20), (424, 16), (430, 21), (466, 20), (476, 27)] {
            let u = Double(x), height = Double(h)
            context.block(u - 2, 157 - height / 2, 3, height / 2, bark)
            context.block(u - 6, 157 - height * 0.65, 12, height * 0.45, pine)
            context.block(u - 4, 157 - height * 0.84, 8, height * 0.50, pine)
            context.block(u - 2, 157 - height, 4, height * 0.32, pine)
            context.block(u, 157 - height * 0.65, 6, height * 0.45, bark.opacity(0.41))
        }
    }
}

private extension GraphicsContext {
    func block(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ color: Color) {
        fill(Path(CGRect(x: x, y: y, width: w, height: h)), with: .color(color))
    }
}
