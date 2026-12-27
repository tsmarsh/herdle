import RealityKit
import SwiftUI

@MainActor
struct TVPastureView: View {
    let pasture: Pasture
    let weather: Weather
    let night: Bool

    var body: some View {
        RealityView { content in
            content.camera = .virtual
            content.renderingEffects.motionBlur = .disabled
            content.renderingEffects.depthOfField = .disabled
            content.renderingEffects.cameraGrain = .disabled
            content.renderingEffects.dynamicRange = .standard

            // A long lens keeps the back row readable and the front corners
            // clear of the controls, even in the narrower story view.
            let camera = PerspectiveCamera()
            camera.camera = .init(near: 0.25, far: 3, fieldOfViewInDegrees: 16,
                                  fieldOfViewOrientation: .vertical)
            let eye = simd_normalize(V3(0, 0.715, 1)) * 1.8
            camera.look(at: .zero, from: eye, relativeTo: nil)
            content.add(camera)

            let sun = DirectionalLight()
            sun.look(at: .zero, from: [-0.68, 1, -0.50], relativeTo: nil)
            // Fit a single shadow map to the entire 0.62 m tabletop. Keeping
            // it fixed preserves even fine silhouettes as the animals move.
            sun.shadow = .init(shadowProjection: .fixed(zNear: 0.85, zFar: 1.8,
                                                        orthographicScale: 0.43),
                               depthBias: 0.8)
            content.add(sun)
            let sky = DirectionalLight()
            sky.light = .init(color: UIColor(red: 0.67, green: 0.8, blue: 1, alpha: 1), intensity: 620)
            sky.look(at: .zero, from: [0.6, 0.48, 1], relativeTo: nil)
            content.add(sky)
            content.add(pasture.root)
        } update: { content in
            // Changing chapters can keep the same camera and pasture root.
            for case let light as DirectionalLight in content.entities where light.shadow != nil {
                light.light = sunlight
            }
        }
    }

    private var sunlight: DirectionalLightComponent {
        if night {
            return .init(color: UIColor(red: 0.64, green: 0.76, blue: 1, alpha: 1), intensity: 1_980)
        }
        switch weather {
        case .storm, .rain:
            return .init(color: UIColor(red: 0.78, green: 0.89, blue: 1, alpha: 1), intensity: 2_700)
        case .clear, .clearing:
            return .init(color: UIColor(red: 1, green: 0.94, blue: 0.78, alpha: 1), intensity: 4_000)
        }
    }
}

// The ground beneath a body receives less skylight, even at noon. Share a
// feathered contact patch across every animal. It turns and shrinks with
// the existing animated shadow pivot when a pup jumps.
extension TVPastureView {
    static let contactShadow: ModelComponent? = {
        let color = UIColor(red: 0.03, green: 0.11, blue: 0.17, alpha: 1)
        let stops = [0.61, 0.44, 0.0].map { color.withAlphaComponent($0).cgColor }
        guard let fade = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
                                    colors: stops as CFArray, locations: [0, 0.44, 1]) else { return nil }
        let bitmap = UIGraphicsImageRenderer(size: CGSize(width: 64, height: 64)).image { context in
            let center = CGPoint(x: 32, y: 32)
            context.cgContext.drawRadialGradient(fade, startCenter: center, startRadius: 0,
                                                  endCenter: center, endRadius: 32, options: [])
        }
        guard let image = bitmap.cgImage,
              let texture = try? TextureResource(image: image, options: .init(semantic: .color))
        else { return nil }
        var shade = UnlitMaterial()
        shade.color = .init(texture: .init(texture))
        shade.blending = .transparent(opacity: 1.0)
        shade.writesDepth = false
        return ModelComponent(mesh: .generatePlane(width: 74 * unit, depth: 56 * unit), materials: [shade])
    }()
}
