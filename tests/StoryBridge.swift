// Compile alongside visionOS/Herdle/Simulation.swift on macOS. Place the
// bundled Simulation.js next to the test executable for Bundle.main to load.
import Foundation

@main
struct StoryBridge {
    @MainActor static func main() throws {
        let game = try Simulation()
        // Exercise all weather values at the real Swift decoding boundary.
        for (index, expected): (Int, Weather) in [(15, .storm), (16, .rain), (17, .clearing), (0, .clear)] {
            guard try game.load(index).weather == expected else {
                throw Failure("Unexpected weather for field \(index).")
            }
        }
        func go(to point: Point2) throws -> Frame {
            try game.move(x: point.x, y: point.y)
            for _ in 0..<160 {
                let frame = try game.step(0.05)
                if frame.dogs.allSatisfy({ $0.destination == nil }) { return frame }
            }
            throw Failure("The selected dog never arrived.")
        }

        // These cues are optional fields. A renamed key can silently drop one
        // on the Swift side even when JavaScript sends a valid frame.
        _ = try game.load(19)
        let friends = try game.step(0).dogs.filter { $0.state == "lost" }
        guard friends.count == 2 else { throw Failure("Missing heart targets.") }
        let duke = friends[0]
        let found = try go(to: Point2(x: duke.x, y: duke.y))
        guard found.dogs.first(where: { $0.id == duke.id })?.matchedBy == "ace" else {
            throw Failure("Missing first rescuer for the dog switch.")
        }

        _ = try game.load(20)
        guard let gap = try game.step(0).gap else { throw Failure("Missing shield.") }
        let held = try go(to: gap)
        guard held.guard == "ace", let paw = held.guidePoint else {
            throw Failure("Missing guard or paw behind the ewe.")
        }
        try game.toggle("ace")
        try game.toggle("shep")
        let drive = try go(to: paw)
        guard drive.guard == "ace", drive.guidePoint == nil else {
            throw Failure("Expected only the guard marker while the ewe moves.")
        }
        print("JavaScriptCore delivered both hearts, the rescuer, the guard and the paw.")
    }

    private struct Failure: Error {
        let reason: String
        init(_ reason: String) { self.reason = reason }
    }
}
