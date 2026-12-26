import AVFoundation

@MainActor
final class FarmSounds {
    private var cues = FarmCues()
    private var players = [String: AVAudioPlayer]()

    init() {
        // Let the player's music continue underneath the pasture.
        #if os(visionOS)
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        #endif
        for name in ["ace", "shep", "duke", "fido", "sheep"] {
            for index in 1...(name == "sheep" ? 4 : 2) {
                let clip = "\(name)-\(index)"
                guard let url = Bundle.main.url(forResource: clip, withExtension: "wav", subdirectory: "sounds"),
                      let player = try? AVAudioPlayer(contentsOf: url) else { continue }
                player.volume = name == "sheep" ? 0.5 : 0.65
                players[clip] = player
            }
        }
    }

    func update(_ frame: Frame, audible: Bool) {
        guard let clip = cues.clip(for: frame), audible, let player = players[clip] else { return }
        player.currentTime = 0
        player.play()
    }

    func stop() {
        for player in players.values where player.isPlaying { player.stop() }
    }

    func reset() {
        stop()
        cues.reset()
    }
}
