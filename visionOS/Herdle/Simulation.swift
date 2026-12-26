import Foundation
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

struct Animal: Codable, Identifiable, Equatable {
    let id: String
    let x, y, angle: Float
    let moving, selected: Bool
    let destination: Point2?
    let state: String
    let matchedBy: String?
}

enum Weather: String, Codable {
    case storm, rain, clearing, clear
}

struct Chapter: Decodable {
    let name, lesson, title, passage, action, hint: String
}

struct Gap: Codable, Equatable {
    let x, y: Float
    let `guard`: String?
}

struct Field: Codable, Equatable {
    let weather: Weather
    let chapter: Int
    let pen: FieldRect
    let obstacles: [Rock]
    let water: [FieldRect]
}

struct Frame: Codable, Equatable {
    let dogs, sheep: [Animal]
    let penned, clicks, elapsedTicks, dogsUsed: Int
    let scorecard: Scorecard?
    let complete: Bool
    let guidePoint: Point2?
    let gaps: [Gap]
    let feedback: String
    let regrouping: Bool
}

// Detect transitions once, even when controls ask for another copy of the
// same frame. Cooldowns use active game time, just like the stopwatch.
struct FarmCues {
    private var previous: Frame?
    private var nextBark = 0, lastBleat = -180
    private var lastDog = ""
    private var variants = [String: Int]()

    mutating func reset() {
        previous = nil
        nextBark = 0
        lastBleat = -180
    }

    mutating func clip(for frame: Frame) -> String? {
        defer { previous = frame }
        guard let previous, frame.clicks > 0 else { return nil }
        let now = frame.elapsedTicks
        if frame.clicks > previous.clicks, now >= nextBark {
            let sent = frame.dogs.filter { $0.selected && $0.state == "dog" && $0.destination != nil }
            if !sent.isEmpty {
                // One voice per order. Rotate through a group on repeated sends.
                let index = sent.firstIndex { $0.id == lastDog } ?? -1
                lastDog = sent[(index + 1) % sent.count].id
                nextBark = now + 24
                return variant(lastDog, count: 2)
            }
        }
        guard now >= nextBark else { return nil }
        let penned = frame.sheep.contains { $0.state == "penned" } && frame.penned > previous.penned
        let reacting = zip(previous.sheep, frame.sheep).contains { before, after in
            (before.state == "grazing" && after.state == "flocking") ||
            (before.state != "spooked" && after.state == "spooked")
        }
        // Allow three seconds between reactions. At the pen, just wait
        // for the previous bleat to finish (the longest is under 1.5s).
        guard (penned && now - lastBleat >= 90) || (reacting && now - lastBleat >= 180) else { return nil }
        lastBleat = now
        return variant("sheep", count: 4)
    }

    private mutating func variant(_ name: String, count: Int) -> String {
        let index = variants[name, default: 0] % count + 1
        variants[name] = index
        return "\(name)-\(index)"
    }
}

// The game engine scores one whole run. Preserve that run's stats together.
struct Scorecard: Codable, Equatable {
    let sheep, elapsedTicks, clicks, dogsUsed: Int
    let parSeconds, parClicks, parDogs: Int

    var time: ChapterTime { ChapterTime(ticks: elapsedTicks, complete: true) }

    func beats(_ other: Scorecard) -> Bool {
        if sheep != other.sheep { return sheep > other.sheep }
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

    private static func scoreKey(_ chapter: Int) -> String { "campaignScorecard.\(chapter)" }

    static func best(for chapter: Int, in defaults: UserDefaults) -> Scorecard? {
        guard let data = defaults.data(forKey: scoreKey(chapter)),
              let card = try? JSONDecoder().decode(Scorecard.self, from: data),
              (1...3).contains(card.sheep), (1...4).contains(card.dogsUsed),
              card.clicks > 0, (1...Int.max / 100).contains(card.elapsedTicks) else { return nil }
        return card
    }

    static func record(_ card: Scorecard, for chapter: Int, in defaults: UserDefaults) -> Scorecard {
        if let previous = best(for: chapter, in: defaults), !card.beats(previous) { return previous }
        defaults.set(try? JSONEncoder().encode(card), forKey: scoreKey(chapter))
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
