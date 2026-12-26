// The visionOS Build workflow runs these pose checks alongside StoryBridge.
// Compile with visionOS/Herdle/AnimalMotion.swift using swiftc -parse-as-library.
// No JavaScript bundle, scene, saved game or headset is needed.
import Foundation

@main
struct AnimalMotionChecks {
    static func main() {
        for kind in ["ace", "shep", "duke", "fido", "sheep"] {
            let motion = AnimalMotion(kind: kind, index: 0, chapter: 0, replay: 0)
            let rest = (0...450).map {
                motion.pose(at: Float($0) / 50, moving: false, victory: nil, reduceMotion: false)
            }
            precondition(rest.contains { $0.nod < -0.4 } && rest.contains { $0.nod > 0.1 },
                         "\(kind) should sniff or graze and look up again.")
            precondition(rest.contains { abs($0.look) > 0.32 } && rest.contains { $0.ears.x != $0.ears.y })
            if kind != "sheep" { precondition(rest.contains { abs($0.wag) > 0.5 }) }

            let first = celebration(kind)
            let replay = celebration(kind, replay: 1)
            let next = celebration(kind, chapter: 1)
            let beats = kind == "sheep" || kind == "duke" ? 2 : 1
            precondition(countBeats(first) == beats, "\(kind) lost its signature celebration.")
            precondition(countBeats(replay) == beats + 1 && countBeats(next) == beats + 1,
                         "\(kind) must change its routine on replay and in the next field.")
            precondition(first.allSatisfy { $0.lift >= 0 && $0.lift <= 35 })
            let settled = motion.pose(at: 12, moving: true, victory: 3, reduceMotion: false)
            precondition(settled == motion.pose(at: 12, moving: false, victory: nil, reduceMotion: false),
                         "The last stride and celebration must give way to idle.")
            for age: Float? in [nil, 0.41, 0.82, 1.64, 3] {
                let still = motion.pose(at: 12, moving: age != nil, victory: age,
                                        reduceMotion: true, facePlayer: 1.6)
                precondition(still == AnimalPose(), "Reduce Motion must keep the whole puppet still.")
            }
        }
        let ace = celebration("ace")
        let bow = ace.firstIndex { $0.lean < -0.25 }!
        let takeoff = ace.firstIndex { $0.lift > 0 }!
        let landing = ace.lastIndex { $0.lift > 0 }!
        precondition(bow < takeoff && ace[landing...].contains { $0.back < -2 })
        precondition(celebration("shep").contains { $0.lift > 25 && $0.turn > 1 })
        precondition(celebration("fido").contains { $0.turn > 6.2 })
        let duke = celebration("duke")
        precondition(duke.contains { $0.stamp.x > 0.9 } && duke.contains { $0.stamp.y > 0.9 })
        precondition(duke.allSatisfy { $0.lift == 0 } && duke.contains { $0.nod > 0.4 })
        let lamb = celebration("sheep", index: 1), ewe = celebration("sheep", index: 2)
        precondition(lamb.firstIndex { $0.lift > 0 } != ewe.firstIndex { $0.lift > 0 },
                     "The flock should spring up at different times.")
        checkDropping()
        checkPlop()
        print("Checked idle gestures, celebrations, landings, a startled sheep’s plop and Reduce Motion.")
    }

    static func checkDropping() {
        let rest = DroppingPose(age: 1, reduceMotion: false)!
        let falling = DroppingPose(age: 0, reduceMotion: false)!
        let landed = DroppingPose(age: 0.21, reduceMotion: false)!
        let rebound = DroppingPose(age: 0.33, reduceMotion: false)!
        precondition(falling.lift > rebound.lift && rebound.lift > 0 && landed.lift == 0)
        precondition(falling.puff == 0 && rebound.puff > 0 && rest.puff == 0)
        precondition(rest.lift == 0 && rest.scale == 1)
        precondition(DroppingPose(age: 3.9, reduceMotion: false)!.scale < rest.scale)
        for age in [0.0, 0.33, 1.5, 3.9] {
            precondition(DroppingPose(age: age, reduceMotion: true) == rest,
                         "A still dropping must never bounce or puff.")
        }
        for reduced in [false, true] {
            precondition(DroppingPose(age: 4, reduceMotion: reduced) == nil,
                         "Droppings must go away even when motion is reduced.")
        }
    }

    static func checkPlop() {
        var falling = DroppingMotion()
        for step in [0.0, 0.20, 0.0] {
            precondition(falling.advance(step, reduceMotion: false)?.plop == false, "No plop in midair.")
        }
        precondition(falling.advance(0.04, reduceMotion: false)?.plop == true,
                     "The frame crossing first contact must plop, even if it skipped the bottom.")
        for step in [0.0, 0.09, 0.12, 0.15] {
            precondition(falling.advance(step, reduceMotion: false)?.plop == false,
                         "A rebound must not replay the plop.")
        }
        var still = DroppingMotion()
        precondition(still.advance(0, reduceMotion: true)?.plop == true,
                     "A still pile arrives on the ground and plops immediately.")
        precondition(still.advance(0.24, reduceMotion: false)?.plop == false,
                     "Changing Reduce Motion must not replay a plop.")
    }

    static func celebration(_ kind: String, index: Int = 0, chapter: Int = 0, replay: Int = 0) -> [AnimalPose] {
        let motion = AnimalMotion(kind: kind, index: index, chapter: chapter, replay: replay)
        return (0...300).map { tick in
            let age = Float(tick) / 100
            return motion.pose(at: 9 + age, moving: true, victory: age, reduceMotion: false)
        }
    }

    static func countBeats(_ poses: [AnimalPose]) -> Int {
        func raised(_ pose: AnimalPose) -> Bool { pose.lift > 0 || pose.stamp != .zero }
        return zip(poses, poses.dropFirst()).filter { !raised($0) && raised($1) }.count
    }
}
