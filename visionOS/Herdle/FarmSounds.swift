import AVFoundation

@MainActor
final class FarmSounds {
    private enum Group { case dogs, flock }
    private var players = [String: AVAudioPlayer]()
    private var current = [Group: AVAudioPlayer]()

    init() {
        // Let the player's music continue underneath the pasture.
        #if os(visionOS)
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        #endif
        for url in Bundle.main.urls(forResourcesWithExtension: "wav", subdirectory: "sounds") ?? [] {
            players[url.deletingPathExtension().lastPathComponent] = try? AVAudioPlayer(contentsOf: url)
        }
    }

    // The shared simulation chooses the speaker and expression. A bark and
    // a bleat can overlap, but an urgent call can replace a quieter one.
    func play(_ voice: String) {
        guard let player = players[voice] else { return }
        let group: Group = voice.hasPrefix("lamb-") || voice.hasPrefix("ewe-") ? .flock : .dogs
        if let previous = current[group], previous !== player, previous.isPlaying {
            previous.setVolume(0, fadeDuration: 0.025)
        }
        current[group] = player
        player.currentTime = 0
        player.volume = group == .flock ? 0.5 : 0.65
        player.play()
    }

    // Keep the startled bleat and any answering bark audible through impact.
    func plop() {
        guard let player = players["plop"] else { return }
        player.currentTime = 0
        player.volume = 0.55
        player.play()
    }

    func stop() {
        for player in players.values where player.isPlaying { player.stop() }
        current.removeAll()
    }
}
