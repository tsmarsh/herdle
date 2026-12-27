// Compile alongside visionOS/Herdle/Simulation.swift on macOS. Place the
// bundled Simulation.js next to the test executable for Bundle.main to load.
import Foundation
import GameController

@main
struct StoryBridge {
    @MainActor static func main() throws {
        try checkMigration()
        try checkClock()
        let game = try Simulation()
        guard game.chapters.count == 29, game.levels == game.chapters.map(\.name),
              game.chapters.last?.title == "Home at last" else {
            throw Failure("Incomplete campaign in the chapter picker.")
        }
        let pages = Chapter.pages(for: game.chapters)
        guard pages.flatMap({ $0 }) == Array(game.chapters.indices), pages.suffix(3) == [20..<23, 23..<26, 26..<29] else {
            throw Failure("The chapter picker split Night Watch or Two flocks across lesson headings.")
        }
        for chapter in game.chapters.indices {
            let field = try game.load(chapter)
            let frame = try game.step(0)
            guard field.chapter == chapter, !frame.dogs.isEmpty else { throw Failure("Missing chapter or team.") }
            guard frame.predators.isEmpty == !(23...25).contains(chapter) else { throw Failure("Wrong night watch.") }
            if chapter >= 26 {
                guard let second = field.blackPen, second != field.pen,
                      frame.sheep.contains(where: { $0.black == true }), frame.sheep.contains(where: { $0.black == false }),
                      !frame.regrouping else { throw Failure("Missing fleece, pen or split cue.") }
            } else if field.blackPen != nil || frame.sheep.contains(where: { $0.black == true }) {
                throw Failure("The split flock leaked into an earlier field.")
            }
            guard frame.droppings.isEmpty else { throw Failure("Droppings followed the flock to a new pasture.") }
        }
        // Exercise all weather values at the real Swift decoding boundary.
        for (index, expected): (Int, Weather) in [(0, .storm), (1, .rain), (2, .clearing), (3, .clear)] {
            guard try game.load(index).weather == expected else {
                throw Failure("Unexpected weather for field \(index).")
            }
        }
        func go(to point: Point2) throws -> Frame {
            try game.move(x: point.x, y: point.y)
            for _ in 0..<160 {
                let frame = try game.step(0.05)
                if frame.complete || frame.dogs.allSatisfy({ $0.destination == nil }) { return frame }
            }
            throw Failure("The selected dog never arrived.")
        }

        // These cues are optional fields. A renamed key can silently drop one
        // on the Swift side even when JavaScript sends a valid frame.
        _ = try game.load(8)
        let friends = try game.step(0).dogs.filter { $0.state == "lost" }
        guard friends.count == 2 else { throw Failure("Missing heart targets.") }
        let duke = friends[0]
        let found = try go(to: Point2(x: duke.x, y: duke.y))
        guard found.dogs.first(where: { $0.id == duke.id })?.matchedBy == "ace" else {
            throw Failure("Missing first rescuer for the dog switch.")
        }

        _ = try game.load(10)
        guard let gap = try game.step(0).gaps.first else { throw Failure("Missing shield.") }
        let held = try go(to: Point2(x: gap.x, y: gap.y))
        guard held.gaps.first?.guard == "ace" else { throw Failure("Missing guard.") }
        try game.toggle("ace")
        try game.toggle("shep")
        guard let paw = try game.step(0).guidePoint else { throw Failure("Missing paw behind the ewe.") }
        let nudge = try go(to: paw)
        guard nudge.gaps.first?.guard == "ace", !nudge.complete,
              let next = nudge.guidePoint, next.x > paw.x,
              let ewe = nudge.sheep.first, ewe.moving else {
            throw Failure("Expected live guidance while the ewe moves.")
        }
        try game.move(x: 760, y: 490)
        var home = nudge
        for _ in 0..<120 {
            home = try game.step(0.05)
            if home.complete { break }
        }
        guard home.complete, home.penned == 1, home.guidePoint == nil else {
            throw Failure("The second pinch did not bring the ewe home.")
        }

        guard home.clicks == 3, home.elapsedTicks > nudge.elapsedTicks else {
            throw Failure("Expected one guard order and two driving orders on the clock.")
        }

        guard nudge.scorecard == nil, home.dogsUsed == 2, let card = home.scorecard,
              card.dogsUsed == home.dogsUsed, card.clicks == home.clicks, card.elapsedTicks == home.elapsedTicks,
              card.sheep == 3, card.parDogs == 2 else {
            throw Failure("Missing two-dog scorecard for The Open Gate.")
        }
        try checkPersonalBest(card)
        try checkFarmCues(game)

        let ford = try game.load(21)
        guard !ford.water.isEmpty else { throw Failure("Missing floodwater.") }
        _ = try game.load(22)
        let finale = try game.step(0)
        guard finale.gaps.count == 3, finale.regrouping else { throw Failure("Missing final pasture cues.") }
        guard finale.clicks == 0, finale.elapsedTicks == 0, finale.dogsUsed == 0, finale.scorecard == nil else {
            throw Failure("The Last Pasture inherited the previous run.")
        }
        let sorting = try game.load(26)
        guard sorting.penGuide?.contains("far half through the left gate") == true,
              let dark = sorting.blackPen, sorting.pen.y + sorting.pen.height == dark.y,
              sorting.pen.x == dark.x, dark.gateSide == .left else {
            throw Failure("Missing adjacent gates in the divided pasture.")
        }
        func inside(_ pen: FieldPen, _ lamb: Animal) -> Bool {
            lamb.state == "penned" && (pen.x...pen.x + pen.width).contains(lamb.x)
                && (pen.y...pen.y + pen.height).contains(lamb.y)
        }
        let half = try go(to: Point2(x: 845, y: 365))
        guard half.penned == 1, !half.complete,
              half.sheep.contains(where: { $0.black == false && inside(sorting.pen, $0) }) else {
            throw Failure("The white lamb should be in the far half, with the black one still outside.")
        }
        _ = try go(to: Point2(x: 215, y: 350))
        _ = try go(to: Point2(x: 215, y: 541))
        let sorted = try go(to: Point2(x: 865, y: 532))
        guard sorted.complete, sorted.scorecard?.sheep == 3,
              sorted.sheep.allSatisfy({ inside($0.black == true ? dark : sorting.pen, $0) }) else {
            throw Failure("Each lamb should be in its matching half.")
        }
        print("Chalk and Coal sorted both lambs with four pinches.")
        try checkNightWatch(game)
        try checkGamepad(game)
        try checkRemote(game)
        print("JavaScriptCore decoded all 29 chapters, a divided pasture, lost dogs, guards, strays, predators, floodwater, clicks, time, chapter scorecards and animal cues.")
    }

    @MainActor static func checkRemote(_ game: Simulation) throws {
        _ = try game.load(0)
        func hold(_ x: Float, _ y: Float, _ ticks: Int) throws -> Frame {
            for _ in 0..<ticks {
                try game.steerRemote(x: x, y: y, seconds: 0.05)
                _ = try game.step(0.05)
            }
            return try game.step(0)
        }
        _ = try hold(0, 0, 1)
        let above = try hold(0, -1, 15)
        guard above.dogs[0].y < 325 else { throw Failure("Up must move Ace toward the far edge.") }
        try game.resetGamepad()
        let resumed = try hold(1, 0, 5)
        guard resumed.dogs[0].x == above.dogs[0].x else {
            throw Failure("A held direction slipped through pause.")
        }
        _ = try hold(0, 0, 1)
        let found = try hold(1, 0, 80)
        guard found.complete, found.scorecard?.isSilver == true, found.scorecard?.sheep == 3,
              found.clicks == 0 else { throw Failure("A remote rescue should earn silver sheep.") }
        print("Remote directions found Shep, respected pause and earned three silver sheep.")
    }

    // Exercise Apple's real extended profile and the bundled JSCore adapter
    // together, including the sign change between thumbstick and pasture y.
    @MainActor static func checkGamepad(_ game: Simulation) throws {
        let controller = GCController.withExtendedGamepad()
        guard let pad = controller.extendedGamepad else { throw Failure("Missing extended controller profile.") }
        func tick() throws -> Frame {
            try game.gamepad(pad, seconds: 0.05)
            return try game.step(0.05)
        }
        _ = try game.load(19)
        let start = try tick()
        pad.rightThumbstick.setValueForXAxis(0, yAxis: -1)
        let chosen = try tick()
        guard chosen.dogs.filter(\.selected).map(\.id) == ["duke"], chosen.elapsedTicks == 0,
              chosen.dogsUsed == 0, chosen.silver != true else { throw Failure("Choosing Duke issued an order.") }
        pad.rightThumbstick.setValueForXAxis(0, yAxis: 0)
        pad.leftThumbstick.setValueForXAxis(0, yAxis: 1)
        let run = try tick()
        guard run.silver == true, run.clicks == 0, run.dogs[2].y < start.dogs[2].y,
              run.dogs.filter(\.moving).map(\.id) == ["duke"] else { throw Failure("Duke didn't run up the field.") }
        pad.buttonY.setValue(1)
        let all = try tick()
        guard all.dogs.allSatisfy({ $0.selected && $0.moving }) else { throw Failure("The pack didn't join Duke.") }
        try game.resetGamepad()
        guard try tick().dogs.allSatisfy({ !$0.moving }) else { throw Failure("Held input resumed after a reset.") }

        _ = try game.load(0)
        pad.buttonY.setValue(0)
        pad.leftThumbstick.setValueForXAxis(0, yAxis: 0)
        _ = try tick()
        pad.leftThumbstick.setValueForXAxis(1, yAxis: 150.0 / 740)
        var finish = try tick()
        for _ in 0..<120 where !finish.complete { finish = try tick() }
        guard let silver = finish.scorecard, silver.isSilver, silver.clicks == 0,
              silver.dogsUsed == 1, silver.sheep == 3 else { throw Failure("Missing silver rescue score.") }

        _ = try game.load(0)
        try game.move(x: 920, y: 300)
        var tap = try game.step(0.05)
        for _ in 0..<120 where !tap.complete { tap = try game.step(0.05) }
        guard let gold = tap.scorecard, !gold.isSilver, gold.clicks == 1 else {
            throw Failure("Pinches lost gold after a gamepad run.")
        }
        let suite = "Herdle-Gamepad-" + UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        for score in [gold, silver] { _ = CampaignProgress.record(score, for: 0, in: defaults) }
        let restored = UserDefaults(suiteName: suite)!
        guard CampaignProgress.best(for: 0, in: restored) == gold,
              CampaignProgress.best(for: 0, in: restored, silver: true) == silver else {
            throw Failure("Gold and silver records must survive together.")
        }
        print("Apple extended gamepad selected Duke, steered the pack and saved a silver rescue alongside gold.")
    }

    @MainActor static func checkNightWatch(_ game: Simulation) throws {
        let visitors: [Predator.Kind] = [.coyote, .wolf, .bear]
        for (index, kind) in visitors.enumerated() {
            _ = try game.load(23 + index)
            let start = try game.step(0)
            guard start.predators.count == 1, let animal = start.predators.first,
                  animal.kind == kind, animal.guardRadius > 0, animal.required == index + 1,
                  !animal.moving, !animal.held, animal.guardedBy == 0, start.feedback.contains(kind.rawValue) else {
                throw Failure("Missing opening cue for the \(kind).")
            }
            // One pinch sends the selected team. See the stalk and the live
            // transition to a full watch, then walk one dog away.
            for dog in start.dogs.dropFirst().prefix(index) { try game.toggle(dog.id) }
            try game.move(x: animal.x, y: animal.y)
            guard try game.step(0.05).predators.first?.moving == true else {
                throw Failure("The \(kind) never approached.")
            }
            var next = try game.step(0)
            for _ in 0..<120 {
                next = try game.step(0.05)
                if next.predators.first?.held == true { break }
            }
            guard let held = next.predators.first, held.held, !held.moving,
                  held.guardedBy == animal.required, held.y > animal.y, next.feedback != start.feedback else {
                throw Failure("The dogs failed to stop the \(kind).")
            }
            for dog in start.dogs.dropFirst().prefix(index) { try game.toggle(dog.id) }
            try game.move(x: 90, y: 185)
            for _ in 0..<70 { next = try game.step(0.05) }
            guard let loose = next.predators.first, !loose.held, loose.guardedBy == index,
                  loose.y > held.y, !next.complete else {
                throw Failure("The \(kind) failed to resume its approach.")
            }
        }
        _ = try game.load(0)
        guard try game.step(0).predators.isEmpty else { throw Failure("Night Watch leaked into the storm.") }
    }

    @MainActor static func checkFarmCues(_ game: Simulation) throws {
        _ = try game.load(4)
        guard try game.step(0).voice == nil else { throw Failure("The field opened with a bark.") }
        try game.move(x: 935, y: 450)
        guard try game.step(0).voice == "ace-ack", try game.step(0).voice == nil else {
            throw Failure("Ace must answer exactly once per order.")
        }
        var calls: [String] = []
        for _ in 0..<140 {
            let frame = try game.step(0.05)
            if let voice = frame.voice { calls.append(voice) }
            if frame.complete { break }
        }
        guard calls == ["lamb-alert", "lamb-safe"] else {
            throw Failure("Expected the same lamb to react and settle, heard \(calls).")
        }

        _ = try game.load(0)
        try game.move(x: 750, y: 500)
        guard try game.step(0).voice == "ace-ack" else { throw Failure("Ace did not acknowledge the order.") }
        for _ in 0..<12 { _ = try game.step(0.05) }
        try game.move(x: 920, y: 300)
        guard try game.step(0).voice == "ace-redirect" else {
            throw Failure("Ace should react differently to a mid-run change of direction.")
        }
        for _ in 0..<140 {
            let frame = try game.step(0.05)
            if frame.complete {
                guard frame.voice == "shep-reunion", try game.step(0).voice == nil else {
                    throw Failure("Expected one happy reply from Shep at the reunion.")
                }
                return
            }
        }
        throw Failure("Ace did not reach Shep.")
    }

    static func checkPersonalBest(_ winningRun: Scorecard) throws {
        let name = "Herdle-Scorecard-" + UUID().uuidString
        let defaults = UserDefaults(suiteName: name)!
        defer { defaults.removePersistentDomain(forName: name) }
        func save(_ run: Scorecard) -> Scorecard { CampaignProgress.record(run, for: 10, in: defaults) }
        let fast = Scorecard(sheep: 2, elapsedTicks: winningRun.elapsedTicks - 1,
                             clicks: winningRun.parClicks + 1, dogsUsed: 2,
                             parSeconds: winningRun.parSeconds, parClicks: winningRun.parClicks, parDogs: 2)
        guard save(fast) == fast, save(winningRun) == winningRun, save(fast) == winningRun,
              CampaignProgress.best(for: 10, in: UserDefaults(suiteName: name)!) == winningRun,
              CampaignProgress.best(for: 11, in: defaults) == nil else {
            throw Failure("Keep the highest-rated run together, including its own slower time.")
        }
    }

    static func checkClock() throws {
        // One tick past a minute. The live readout only advances on a whole
        // tenth, while the result is rounded from the actual finishing tick.
        let live = ChapterTime(ticks: 3601, complete: false)
        let result = ChapterTime(ticks: 3601, complete: true)
        guard live.duration == .seconds(60), live.precision == 1,
              result.duration == .milliseconds(60_020), result.precision == 2 else {
            throw Failure("The stopwatch lost its finishing precision.")
        }
    }

    static func checkMigration() throws {
        let name = "Herdle-StoryBridge-" + UUID().uuidString
        let defaults = UserDefaults(suiteName: name)!
        defer { defaults.removePersistentDomain(forName: name) }
        defaults.set([0, 1, 2, 3, 4, 5, 6], forKey: "completedChapters")
        defaults.set(6, forKey: "storyChapter")
        defaults.set(true, forKey: "playClassic")
        defaults.set(12, forKey: "level")
        defaults.set([0, 4], forKey: "finished")
        let migrated = CampaignProgress.restore(in: defaults, chapters: 0..<29)
        guard migrated.completed == [0, 3, 4, 7, 9, 10], migrated.chapter == 11 else {
            throw Failure("Migration must preserve completed lessons and resume the story.")
        }
        defaults.set(20, forKey: CampaignProgress.location)
        defaults.set([0, 15, 19], forKey: CampaignProgress.completions)
        let restored = CampaignProgress.restore(in: defaults, chapters: 0..<29)
        guard restored.chapter == 20, restored.completed == [0, 15, 19] else {
            throw Failure("Reopening the app overwrote the saved chapter or its checkmarks.")
        }
        defaults.set(23, forKey: CampaignProgress.location)
        defaults.set(Array(0..<23), forKey: CampaignProgress.completions)
        let watch = CampaignProgress.restore(in: defaults, chapters: 0..<29)
        guard watch.chapter == 23, watch.completed == Set(0..<23) else {
            throw Failure("Starting Night Watch should preserve the original campaign.")
        }
        defaults.set(26, forKey: CampaignProgress.location)
        defaults.set(Array(0..<26), forKey: CampaignProgress.completions)
        let sorting = CampaignProgress.restore(in: defaults, chapters: 0..<29)
        guard sorting.chapter == 26, sorting.completed == Set(0..<26) else {
            throw Failure("A new morning should preserve the whole night watch.")
        }
        defaults.set(29, forKey: CampaignProgress.location)
        guard CampaignProgress.restore(in: defaults, chapters: 0..<29).chapter == 0 else {
            throw Failure("An unknown field should open the first chapter.")
        }
    }

    private struct Failure: Error {
        let reason: String
        init(_ reason: String) { self.reason = reason }
    }
}
