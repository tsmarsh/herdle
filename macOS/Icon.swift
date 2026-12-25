// Reuse the three existing visionOS layers in the Mac's rounded-square icon.
import AppKit

let stack = URL(fileURLWithPath: "visionOS/Herdle/Assets.xcassets/AppIcon.solidimagestack")
let output = URL(fileURLWithPath: CommandLine.arguments[1])
let layers = ["Back", "Middle", "Front"].map { name in
    NSImage(contentsOf: stack.appendingPathComponent("\(name).solidimagestacklayer/Content.imageset/\(name).png"))!
}
for points in [16, 32, 128, 256, 512] {
    for scale in 1...2 {
        let pixels = points * scale
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
                                      bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                      colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)!
        let side = CGFloat(pixels)
        let bounds = NSRect(x: 0, y: 0, width: side, height: side).insetBy(dx: side * 0.09, dy: side * 0.09)
        NSBezierPath(roundedRect: bounds, xRadius: side * 0.18, yRadius: side * 0.18).addClip()
        for layer in layers { layer.draw(in: bounds) }
        NSGraphicsContext.restoreGraphicsState()
        let suffix = scale == 2 ? "@2x" : ""
        let name = "icon_\(points)x\(points)\(suffix).png"
        try bitmap.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent(name))
    }
}
