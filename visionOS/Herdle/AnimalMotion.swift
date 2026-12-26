import Foundation

// Distances in pasture units and angles in radians. Only the puppet moves,
// never the animal's position, heading or destination in the simulation.
struct AnimalPose: Equatable {
    var stride: Float = 0, wag: Float = 0
    var nod: Float = 0, look: Float = 0, tilt: Float = 0
    var ears = SIMD2<Float>.zero
    var back: Float = 0, lean: Float = 0
    var lift: Float = 0, turn: Float = 0
    var stamp = SIMD2<Float>.zero
}

struct AnimalMotion {
    let kind: String
    private let phase, tempo, side, delay: Float

    init(kind: String, index: Int, chapter: Int, replay: Int) {
        self.kind = kind
        // Different grazing rhythms, even when the whole flock starts still.
        let seed = index * 11 + chapter * 7 + replay * 5
        phase = Float(seed % 37) * 0.21
        tempo = 0.92 + Float(seed % 9) * 0.022
        side = seed.isMultiple(of: 2) ? 1 : -1
        delay = Float(seed % 13) * 0.028
    }

    func pose(at time: Float, moving: Bool, victory: Float?, reduceMotion: Bool,
              facePlayer: Float = 0) -> AnimalPose {
        var pose = AnimalPose()
        if reduceMotion { return pose }
        let t = time * tempo + phase
        if moving && victory == nil {
            pose.stride = sin(time * 15 + phase)
            pose.back = abs(pose.stride) * 2.5
            pose.wag = sin(t * 12) * 0.55
            return pose
        }

        let beat = t.truncatingRemainder(dividingBy: 8)
        let party = ((victory ?? -1) - delay) * tempo
        let cheer = pulse(party, 0, 0.14, 1.65, 2.05)
        let idle = 1 - cheer
        let listen = pulse(beat, 0.1, 0.6, 1.3, 1.85)
        let glance = pulse(beat, 4.9, 5.35, 6.3, 7)
        let flick = pulse(beat, 3.6, 3.68, 3.72, 3.88) + pulse(beat, 3.93, 4.01, 4.04, 4.17)
        pose.back = sin(t * 3) * 0.75 * idle
        if kind == "sheep" {
            let graze = pulse(beat, 1.6, 2.35, 4.7, 5.3)
            pose.nod = (0.19 * glance - graze * (0.72 + 0.08 * sin(t * 11))) * idle
            pose.lean = -0.10 * graze * idle
            pose.look = side * (0.37 * glance - 0.18 * listen) * idle
            pose.ears = SIMD2(0.64 * flick, 0.25 * glance) * idle
        } else {
            let sniff = pulse(beat, 2.2, 2.7, 3.4, 3.95)
            pose.nod = ((kind == "duke" ? 0.27 : 0.13) * listen - (0.5 + 0.08 * sin(t * 15)) * sniff) * idle
            pose.lean = -0.12 * sniff * idle
            pose.look = side * (0.23 * listen - (kind == "shep" ? 0.66 : 0.48) * glance) * idle
            pose.tilt = side * (kind == "ace" ? 0.28 : 0.17) * listen * idle
            pose.ears = SIMD2(0.46 * listen, 0.30 * listen - 0.55 * flick) * idle
            let wagRate: Float = kind == "fido" ? 16 : (kind == "duke" ? 8 : 12)
            pose.wag = sin(t * wagRate) * (0.12 + 0.53 * max(listen, glance) * idle + 0.77 * cheer)
        }
        if side < 0 { pose.ears = SIMD2(pose.ears.y, pose.ears.x) }
        if let victory { pose.turn = facePlayer * ease(victory, 0, 0.4) }
        if cheer > 0 { celebrate(&pose, at: party, strength: cheer) }
        return pose
    }

    private func celebrate(_ pose: inout AnimalPose, at t: Float, strength: Float) {
        pose.ears += SIMD2(repeating: 0.34 * strength)
        pose.nod += 0.20 * strength
        // Change the routine as well as its pace on the next visit.
        let encore = side < 0
        switch kind {
        case "ace":
            let bow = pulse(t, 0.04, 0.27, 0.44, 0.61)
            pose.lean -= 0.31 * bow
            pose.nod -= 0.54 * bow
            pose.back -= 3 * bow
            jump(&pose, t - 0.60, duration: 0.51, height: 28)
            if encore { jump(&pose, t - 1.39, duration: 0.35, height: 16) }
        case "shep":
            pose.turn += side * 1.72 * pulse(t, 0.18, 0.60, 0.76, 1.48)
            jump(&pose, t - 0.25, duration: 0.58, height: 34)
            if encore { jump(&pose, t - 1.10, duration: 0.45, height: 22) }
        case "duke":
            let first = pulse(t, 0.10, 0.29, 0.34, 0.43)
            let second = pulse(t, 0.54, 0.73, 0.78, 0.87)
            pose.stamp = encore ? SIMD2(second, first) : SIMD2(first, second)
            pose.back -= 3 * (pulse(t, 0.39, 0.46, 0.47, 0.58) + pulse(t, 0.83, 0.9, 0.91, 1.09))
            if encore {
                pose.stamp += SIMD2(repeating: pulse(t, 1.05, 1.21, 1.27, 1.37))
                pose.back -= 3 * pulse(t, 1.33, 1.40, 1.43, 1.62)
            }
            pose.lean += 0.16 * max(pose.stamp.x, pose.stamp.y)
            pose.nod += 0.21 * pulse(t, 0.65, 1.18, 1.66, 2.02)
            pose.look += side * 0.36 * pulse(t, 0.85, 1.26, 1.59, 1.95)
        case "fido":
            var spin = ease(t, 0.18, 0.96)
            jump(&pose, t - 0.23, duration: 0.60, height: 28)
            if encore {
                spin -= ease(t, 1.03, 1.82)
                jump(&pose, t - 1.13, duration: 0.54, height: 23)
            }
            pose.turn += side * 2 * .pi * spin
        default:
            jump(&pose, t - 0.21, duration: 0.38, height: 17)
            jump(&pose, t - 0.86, duration: 0.43, height: 23)
            if encore { jump(&pose, t - 1.53, duration: 0.29, height: 12) }
        }
    }

    // Crouch, ballistic flight, then absorb the landing with bent legs.
    private func jump(_ pose: inout AnimalPose, _ t: Float, duration: Float, height: Float) {
        let u = min(1, max(0, t / duration))
        let arc = 4 * u * (1 - u)
        pose.lift += height * arc
        pose.lean += 0.28 * arc * (1 - 2 * u)
        pose.back -= 4 * pulse(t, -0.18, -0.09, -0.07, 0)
        pose.back -= 3 * pulse(t - duration, 0, 0.06, 0.08, 0.20)
    }

    private func pulse(_ t: Float, _ start: Float, _ up: Float, _ down: Float, _ end: Float) -> Float {
        ease(t, start, up) - ease(t, down, end)
    }

    private func ease(_ t: Float, _ start: Float, _ end: Float) -> Float {
        let u = min(1, max(0, (t - start) / (end - start)))
        return u * u * (3 - 2 * u)
    }
}

// A short fall, one rebound and a puff of dust at first contact.
// Its lifetime keeps running under Reduce Motion even though it sits still.
struct DroppingPose: Equatable {
    static let contact = 0.21
    var lift: Float = 0
    var scale: Float = 1
    var puff: Float = 0

    init?(age: Double, reduceMotion: Bool) {
        guard age < 4 else { return nil }
        guard !reduceMotion else { return }
        let t = Float(age)
        let contact = Float(Self.contact)
        if t < contact {
            let fall = t / contact
            lift = 17 * (1 - fall * fall)
        } else if t < 0.60 {
            let bounce = min(1, (t - contact) / 0.24)
            lift = 5 * 4 * bounce * (1 - bounce)
            puff = (t - contact) / 0.39
        }
        scale = min(1, (4 - t) / 0.28)
    }
}

// A pile can touch down twice, but only its first landing makes a sound.
// Advance on the same clock as the pose so pausing also pauses the fall.
struct DroppingMotion {
    private var age = 0.0
    private var landed = false

    mutating func advance(_ seconds: Double, reduceMotion: Bool) -> (pose: DroppingPose, plop: Bool)? {
        age += seconds
        guard let pose = DroppingPose(age: age, reduceMotion: reduceMotion) else { return nil }
        let plop = !landed && (reduceMotion || age >= DroppingPose.contact)
        if plop { landed = true }
        return (pose, plop)
    }
}
