import Foundation
import GameController
import JavaScriptCore

struct Point2: Codable, Equatable {
    let x, y: Float
}

struct Rock: Codable, Equatable {
    let x, y, radius: Float
}

// Pens and flooded areas use the upper-left corner as their origin.
struct FieldRect: Codable, Equatable {
    let x, y, width, height: Float
}

enum GateSide: String, Codable, CaseIterable {
    case left, right, top, bottom

    // The top of the field is the far edge of the tabletop.
    var label: String {
        switch self {
        case .top: return "far"
        case .bottom: return "near"
        default: return rawValue
        }
    }
}

struct FieldPen: Codable, Equatable {
    let x, y, width, height: Float
    let gateSide: GateSide
}

struct Animal: Codable, Identifiable, Equatable {
    let id: String
    let x, y, angle: Float
    let moving, selected: Bool
    let black: Bool?
    let destination: Point2?
    let state: String
    let matchedBy: String?
}

struct Predator: Codable, Equatable {
    enum Kind: String, Codable { case coyote, wolf, bear }
    let kind: Kind
    let x, y, angle, guardRadius: Float
    let moving, held: Bool
    let guardedBy, required: Int
}

enum Weather: String, Codable {
    case storm, rain, clearing, clear
}

struct Chapter: Decodable {
    let name, lesson, title, passage, action, hint: String

    // Put two pairs on a page, or give one three-part lesson a page of its own.
    static func pages(for chapters: [Chapter]) -> [Range<Int>] {
        var pages: [Range<Int>] = []
        var start = 0
        while start < chapters.count {
            var end = min(start + 4, chapters.count)
            if end < chapters.count && chapters[end - 1].lesson == chapters[end].lesson {
                while end > start && chapters[end - 1].lesson == chapters[end].lesson { end -= 1 }
                if end == start { end = start + 4 }
            }
            pages.append(start..<end)
            start = end
        }
        return pages
    }
}

struct Gap: Codable, Equatable {
    let x, y: Float
    let `guard`: String?
}

struct Field: Codable, Equatable {
    let weather: Weather
    let chapter: Int
    let pen: FieldPen
    let blackPen: FieldPen?
    let obstacles: [Rock]
    let water: [FieldRect]

    var horizontalDivider: Bool { pen.x == blackPen?.x }

    var penGuide: String? {
        guard let blackPen else { return nil }
        let halves = horizontalDivider ? ("far", "near") : ("left", "right")
        return "White sheep go in the \(halves.0) half through the \(pen.gateSide.label) gate. " +
            "Black sheep go in the \(halves.1) half through the \(blackPen.gateSide.label) gate."
    }
}

struct Frame: Codable, Equatable {
    let dogs, sheep: [Animal]
    let predators: [Predator]
    let penned, clicks, elapsedTicks, dogsUsed: Int
    let silver: Bool?
    let scorecard: Scorecard?
    let voice: String?
    let droppings: [Point2]
    let complete: Bool
    let guidePoint: Point2?
    let gaps: [Gap]
    let feedback: String
    let regrouping: Bool
}

// The game engine scores one whole run. Preserve that run's stats together.
struct Scorecard: Codable, Equatable {
    let sheep, elapsedTicks, clicks, dogsUsed: Int
    let parSeconds, parClicks, parDogs: Int
    var silver: Bool?

    var isSilver: Bool { silver == true }

    var time: ChapterTime { ChapterTime(ticks: elapsedTicks, complete: true) }

    func beats(_ other: Scorecard) -> Bool {
        if sheep != other.sheep { return sheep > other.sheep }
        if isSilver { return (elapsedTicks, dogsUsed) < (other.elapsedTicks, other.dogsUsed) }
        return (elapsedTicks, clicks, dogsUsed) < (other.elapsedTicks, other.clicks, other.dogsUsed)
    }
}

// Use the same simulation ticks as the pasture. Updating at tenths keeps
// the live readout steady. Show the nearest hundredth on the story card.
struct ChapterTime: Equatable {
    let duration: Duration
    let precision: Int

    init(ticks: Int, complete: Bool) {
        let hundredths = complete ? (ticks * 100 + 30) / 60 : ticks / 6 * 10
        duration = .milliseconds(hundredths * 10)
        precision = complete ? 2 : 1
    }

    var display: String {
        duration.formatted(.time(pattern: .minuteSecond(padMinuteToLength: 1, fractionalSecondsLength: precision)))
    }

    var spoken: String {
        duration.formatted(.units(allowed: [.minutes, .seconds], width: .wide, fractionalPart: .show(length: precision)))
    }
}

// Preserve the original save, including the retired homecoming. Only
// transfer checkmarks for skills the player has already demonstrated.
enum CampaignProgress {
    static let location = "campaignChapter"
    static let completions = "completedCampaignChapters"

    private static func scoreKey(_ chapter: Int, silver: Bool) -> String {
        silver ? "campaignSilverScorecard.\(chapter)" : "campaignScorecard.\(chapter)"
    }

    static func best(for chapter: Int, in defaults: UserDefaults, silver: Bool = false) -> Scorecard? {
        guard let data = defaults.data(forKey: scoreKey(chapter, silver: silver)),
              let card = try? JSONDecoder().decode(Scorecard.self, from: data),
              (1...3).contains(card.sheep), (1...4).contains(card.dogsUsed),
              card.isSilver == silver, silver ? card.clicks == 0 : card.clicks > 0,
              (1...Int.max / 100).contains(card.elapsedTicks) else { return nil }
        return card
    }

    static func record(_ card: Scorecard, for chapter: Int, in defaults: UserDefaults) -> Scorecard {
        if let previous = best(for: chapter, in: defaults, silver: card.isSilver), !card.beats(previous) {
            return previous
        }
        defaults.set(try? JSONEncoder().encode(card), forKey: scoreKey(chapter, silver: card.isSilver))
        return card
    }

    static func restore(in defaults: UserDefaults, chapters: Range<Int>) -> (chapter: Int, completed: Set<Int>) {
        let lessons = [0, 3, 4, 7, 9, 10]
        if defaults.object(forKey: completions) == nil {
            let prior = defaults.array(forKey: "completedChapters") as? [Int] ?? []
            defaults.set(prior.filter { lessons.indices.contains($0) }.map { lessons[$0] }, forKey: completions)
        }
        if defaults.object(forKey: location) == nil {
            let selected = defaults.integer(forKey: "storyChapter")
            let routes = lessons + [11]
            defaults.set(routes.indices.contains(selected) ? routes[selected] : 0, forKey: location)
        }
        let saved = defaults.integer(forKey: location)
        let done = defaults.array(forKey: completions) as? [Int] ?? []
        return (chapters.contains(saved) ? saved : 0, Set(done.filter(chapters.contains)))
    }
}

@MainActor
final class Simulation {
    private struct Failure: LocalizedError {
        let reason: String
        var errorDescription: String? { reason }
    }

    private let context: JSContext
    private let game: JSValue
    private let decoder = JSONDecoder()
    private(set) var levels: [String] = []
    private(set) var chapters: [Chapter] = []

    init() throws {
        guard let url = Bundle.main.url(forResource: "Simulation", withExtension: "js"),
              let engine = JSContext() else {
            throw Failure(reason: "Could not load the Herdle game engine.")
        }
        context = engine
        let source = try String(contentsOf: url, encoding: .utf8)
        engine.evaluateScript(source, withSourceURL: url)
        guard engine.exception == nil, let api = engine.objectForKeyedSubscript("Herdle"),
              api.isObject else {
            throw Failure(reason: engine.exception?.toString() ?? "Missing Herdle simulation.")
        }
        game = api
        levels = try read("levels", [])
        chapters = try read("passages", [])
        guard !chapters.isEmpty, levels == chapters.map(\.name) else {
            throw Failure(reason: "The chapters don’t match the pasture list.")
        }
    }

    func load(_ chapter: Int) throws -> Field {
        let field: Field = try read("load", [chapter])
        guard field.chapter == chapter else {
            throw Failure(reason: "The pasture doesn’t match the selected chapter.")
        }
        return field
    }

    func step(_ seconds: Double) throws -> Frame { try read("step", [seconds]) }
    func toggle(_ id: String) throws { _ = try call("toggle", [id]) }
    func move(x: Float, y: Float) throws { _ = try call("move", [x, y]) }

    // Apple axes point up. The tabletop extends away from the player along
    // negative z, which is the negative y direction in the shared pasture.
    func gamepad(_ pad: GCExtendedGamepad, seconds: Double) throws {
        let left = pad.leftThumbstick, right = pad.rightThumbstick
        let all = pad.buttonY.isPressed || pad.rightThumbstickButton?.isPressed == true
        _ = try call("gamepad", [left.xAxis.value, -left.yAxis.value,
                                 right.xAxis.value, -right.yAxis.value, all, seconds])
    }

    // A remote has no pack stick. Its clickpad comes from UIKit in field
    // coordinates, while direction, speed and scoring stay in GamepadSticks.
    func steerRemote(x: Float, y: Float, seconds: Double) throws {
        _ = try call("gamepad", [x, y, 0, 0, false, seconds])
    }

    func resetGamepad() throws { _ = try call("resetGamepad", []) }

    private func read<T: Decodable>(_ method: String, _ arguments: [Any]) throws -> T {
        let value = try call(method, arguments)
        guard value.isString, let json = value.toString() else {
            throw Failure(reason: "Invalid simulation response for \(method).")
        }
        return try decoder.decode(T.self, from: Data(json.utf8))
    }

    private func call(_ method: String, _ arguments: [Any]) throws -> JSValue {
        context.exception = nil
        let result = game.invokeMethod(method, withArguments: arguments)
        guard context.exception == nil, let result else {
            throw Failure(reason: context.exception?.toString() ?? "Could not run \(method).")
        }
        return result
    }
}
