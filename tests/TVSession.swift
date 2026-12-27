import Foundation
import GameController

// Compile for the TV simulator with the same campaign, scene and TVGame as the app.
// Run as a separate executable so these checks never read or edit a player's saves.
@main
struct TVSession {
    struct Failure: Error {
        let reason: String
        init(_ reason: String) { self.reason = reason }
    }

    @MainActor static func checkSteering() throws {
        let device = GCController.withExtendedGamepad()
        guard let pad = device.extendedGamepad else { throw Failure("No gamepad profile.") }
        let engine = try Simulation()
        _ = try engine.load(19)
        var input = TVSteering()
        func tick() throws -> Frame {
            try input.sample(pad, engine: engine, seconds: 0.05)
            return try engine.step(0.05)
        }
        let start = try tick()
        input.directions = [.upArrow]
        let remote = try tick()
        guard remote.dogs[0].y < start.dogs[0].y else {
            throw Failure("An idle gamepad blocked the remote.")
        }
        pad.rightThumbstick.setValueForXAxis(0, yAxis: -1)
        let chosen = try tick()
        guard chosen.dogs.filter(\.selected).map(\.id) == ["duke"], input.directions.isEmpty else {
            throw Failure("A synthetic arrow blocked right-stick selection.")
        }
        input.directions = [.upArrow]
        pad.rightThumbstick.setValueForXAxis(0, yAxis: 0)
        pad.leftThumbstick.setValueForXAxis(0.4, yAxis: 0)
        let walk = try tick()
        guard walk.dogs[2].x > chosen.dogs[2].x, walk.dogs[2].y == chosen.dogs[2].y,
              walk.dogs[2].x - chosen.dogs[2].x < start.dogs[0].y - remote.dogs[0].y else {
            throw Failure("A synthetic arrow replaced a gentle tilt with full speed.")
        }
        pad.leftThumbstick.setValueForXAxis(0, yAxis: 0)
        guard try tick().dogs.allSatisfy({ !$0.moving }) else { throw Failure("A direction stuck on release.") }
    }

    @MainActor static func main() throws {
        try checkSteering()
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
