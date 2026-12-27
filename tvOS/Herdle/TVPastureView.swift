import RealityKit
import SwiftUI

/// Keep the stick axes parallel to the screen and the far edge as wide as
/// the near edge. The board and moving animals are shared with the tabletop.
@MainActor
struct TVPastureView: View {
    let pasture: Pasture

    var body: some View {
        RealityView { content in
            content.camera = .virtual
            content.renderingEffects.motionBlur = .disabled
            content.renderingEffects.depthOfField = .disabled
            content.renderingEffects.cameraGrain = .disabled
            content.renderingEffects.dynamicRange = .standard

            let camera = Entity()
            var lens = OrthographicCameraComponent()
            lens.near = 0.1
            lens.far = 3
            lens.scaleDirection = .vertical
            // Frame the 948-unit field, its raised canopy and the soil
            // between the HUD and controls, including the narrower menu.
            lens.scale = 500 * unit
            camera.components.set(lens)
            let target = V3(0, 58 * unit, 0)
            camera.look(at: target, from: target + V3(0, 0.72, 1), relativeTo: nil)
            content.add(camera)

            let sun = DirectionalLight()
            sun.light.intensity = 1_250
            sun.look(at: .zero, from: [-0.55, 1, 0.38], relativeTo: nil)
            content.add(sun)
            content.add(pasture.root)
        }
    }
}
