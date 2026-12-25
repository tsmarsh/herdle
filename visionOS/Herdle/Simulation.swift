import Foundation
import JavaScriptCore

struct Point2: Codable, Equatable {
    let x, y: Float
}

struct Rock: Codable, Equatable {
    let x, y, radius: Float
}

// The shared rules place pens by their upper-left corner and cliffs by center.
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

struct Field: Codable, Equatable {
    let weather: Weather
    let chapter: Int
    let pen: FieldRect
    let obstacles: [Rock]
    let cliffs: [FieldRect]
}

struct Frame: Codable, Equatable {
    let dogs, sheep: [Animal]
    let penned, fallen: Int
    let complete: Bool
    let guidePoint, gap: Point2?
    let `guard`: String?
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
    }

    func load(_ index: Int) throws -> Field { try read("load", [index]) }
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
