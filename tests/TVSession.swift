import Foundation

// Compile for the TV simulator with the same campaign, scene and TVGame as the app.
// Run as a separate executable so these checks never read or edit a player's saves.
@main
struct TVSession {
    struct Failure: Error {
        let reason: String
        init(_ reason: String) { self.reason = reason }
    }

    @MainActor static func main() throws {
        UserDefaults.standard.set(0, forKey: CampaignProgress.location)
        let game = TVGame()
        game.start()
        guard game.screen == .opening, game.selected == ["ace"] else {
            throw Failure("The first load must put Ace on the field before resetting input. " + game.failure)
        }
        game.begin()
        game.pause()
        game.choose()
        guard game.screen == .chapters, game.pages[game.page].contains(0) else {
            throw Failure("Chapters must start on the current field.")
        }
        game.closePicker()
        guard game.screen == .paused else { throw Failure("Back must restore the pause menu.") }
        game.load(19)
        for expected: Set<String> in [["shep"], ["duke"], ["fido"], ["ace", "shep", "duke", "fido"], ["ace"]] {
            game.cycleDog()
            guard game.selected == expected else { throw Failure("The clickpad skipped a dog or group.") }
        }
        game.setActive(false)
        guard game.screen == .paused, game.clock == ChapterTime(ticks: 0, complete: false) else {
            throw Failure("Leaving the app should pause the pasture. Selection should not start the clock.")
        }
        print("The TV app opened on Ace, returned to pause, cycled dogs and the full team, and suspended at zero.")
    }
}
