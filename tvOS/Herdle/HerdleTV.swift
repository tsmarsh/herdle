import SwiftUI

@main
struct HerdleTV: App {
    var body: some Scene {
        WindowGroup { LivingRoom() }
    }
}

private let cream = Color(red: 1, green: 0.985, blue: 0.925)
private let pine = Color(red: 0.065, green: 0.245, blue: 0.205)
private let leaf = Color(red: 0.10, green: 0.41, blue: 0.28)
private let honey = Color(red: 1, green: 0.82, blue: 0.39)

private struct LivingRoom: View {
    @State private var game = TVGame()
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reduced

    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            let playing = game.screen == .playing
            ZStack {
                FarmSky(weather: game.weather, night: (23...25).contains(game.chapter))
                TVPastureView(pasture: game.pasture)
                    .frame(width: playing ? size.width : size.width * 0.61,
                           height: playing ? size.height : size.height * 0.72)
                    .offset(x: playing ? 0 : size.width * 0.177)
                    .accessibilityHidden(true)
                if game.screen == .failure {
                    VStack(spacing: 32) {
                        Text("The pasture couldn’t open").font(.title)
                        Text(game.failure)
                        Button("Try again") { game.start() }
                    }.padding(64).background(cream, in: RoundedRectangle(cornerRadius: 42))
                } else if !game.chapters.isEmpty {
                    switch game.screen {
                    case .playing:
                        PastureControls(game: game)
                            .onExitCommand { game.pause() }
                            .onPlayPauseCommand { game.pause() }
                        HUD(game: game)
                            .padding(.horizontal, 86).padding(.vertical, 47)
                            .allowsHitTesting(false)
                    case .chapters:
                        ChapterPicker(game: game)
                    default:
                        Story(game: game)
                            .frame(width: size.width * 0.36)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.leading, 90)
                    }
                } else { ProgressView() }
            }
            .fontDesign(.rounded)
            .foregroundStyle(pine)
            .frame(width: size.width, height: size.height)
        }
        .ignoresSafeArea()
        .onChange(of: reduced, initial: true) { _, value in game.reduceMotion = value }
        .onChange(of: phase, initial: true) { _, value in game.setActive(value == .active) }
        .onDisappear { game.setActive(false) }
    }
}

private struct FarmSky: View {
    let weather: Weather
    let night: Bool
    var body: some View {
        let storm = weather == .storm || weather == .rain
        let top = night ? Color(red: 0.09, green: 0.14, blue: 0.32) :
            storm ? Color(red: 0.23, green: 0.41, blue: 0.54) : Color(red: 0.36, green: 0.75, blue: 0.94)
        let base = night ? Color(red: 0.47, green: 0.46, blue: 0.69) :
            storm ? Color(red: 0.74, green: 0.85, blue: 0.87) : Color(red: 0.97, green: 0.99, blue: 0.93)
        LinearGradient(colors: [top, base], startPoint: .top, endPoint: .bottom)
            .overlay {
                Canvas { context, size in
                    if night {
                        for i in 0..<75 {
                            let x = size.width * CGFloat(i * 2351 % 961) / 961
                            let y = size.height * CGFloat(i * 131 % 573) / 623
                            let r = CGFloat(2 + i % 4)
                            context.fill(Path(CGRect(x: x, y: y, width: r, height: r)), with: .color(cream.opacity(0.6)))
                        }
                    } else {
                        for (x, y, scale) in [(0.03, 0.3, 1.2), (0.14, 0.75, 0.64), (0.48, 0.15, 0.7),
                                              (0.9, 0.69, 1.1), (0.98, 0.22, 1.5), (0.7, 0.82, 0.65)] {
                            var cloud = Path()
                            for (offset, width) in [(-110, 220), (-86, 172), (-46, 84), (-26, 47)].enumerated() {
                                cloud.addRect(CGRect(x: x * size.width + Double(width.0) * scale,
                                                     y: y * size.height - Double(offset * 19) * scale,
                                                     width: Double(width.1) * scale, height: 20 * scale))
                            }
                            context.fill(cloud, with: .color(.white.opacity(storm ? 0.16 : 0.35)))
                        }
                    }
                }.accessibilityHidden(true)
            }
    }
}

// Block colours mirror the portraits on the web selector.
private struct Pup: View {
    var id = "ace"
    var body: some View {
        Canvas { context, size in
            context.scaleBy(x: size.width / 18, y: size.height / 18)
            func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ color: Color) {
                context.fill(Path(CGRect(x: x, y: y, width: w, height: h)), with: .color(color))
            }
            let dark = Color(red: 0.15, green: 0.17, blue: 0.20)
            let coat = id == "shep" ? Color(red: 0.68, green: 0.31, blue: 0.10) :
                id == "duke" ? Color(red: 0.39, green: 0.22, blue: 0.15) :
                id == "fido" ? Color(red: 0.49, green: 0.52, blue: 0.60) : dark
            box(1, 4, 16, 8, coat)
            box(3, 11, 12, 4, coat)
            box(5, 15, 8, 2, coat)
            for x: CGFloat in [1, 13] {
                box(x, 0, 4, 5, coat)
                box(x + 1, 2, 2, 3, .pink)
            }
            for x: CGFloat in [4, 12] {
                box(x, 7, 2, 1, honey)
                box(x, 9, 2, 2, .white)
            }
            box(8, 4, 2, 10, cream)
            box(7, 9, 4, 8, cream)
            box(5, 11, 8, 4, cream)
            box(7, 11, 4, 2, dark)
            box(8, 15, 2, 3, .pink)
        }.accessibilityHidden(true)
    }
}

private struct FarmButton: ButtonStyle {
    @Environment(\.isFocused) private var focused
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 32, weight: .bold, design: .rounded))
            .lineLimit(1).minimumScaleFactor(0.78)
            .padding(.horizontal, 30).frame(maxWidth: .infinity, minHeight: 77)
            .foregroundStyle(focused ? pine : cream)
            .background(focused ? honey : leaf, in: RoundedRectangle(cornerRadius: 24))
            .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(focused ? pine : .clear, lineWidth: 5))
            .scaleEffect(configuration.isPressed ? 0.98 : focused ? 1.035 : 1)
    }
}

private struct Story: View {
    let game: TVGame
    @FocusState private var primary: Bool
    private var opening: Bool { game.screen == .opening }
    private var paused: Bool { game.screen == .paused }

    var body: some View {
        let current = game.chapters[game.chapter]
        VStack(alignment: .leading, spacing: 27) {
            HStack(spacing: 22) {
                Pup().frame(width: 72, height: 72)
                Text("Herdle").font(.system(size: 82, weight: .black))
            }.accessibilityAddTraits(.isHeader)
            VStack(alignment: .leading, spacing: 16) {
                Text(opening ? "The Way Home" : paused ? "Paused" : current.title)
                    .font(.system(size: 52, weight: .bold)).lineLimit(2).minimumScaleFactor(0.78)
                Text(opening ? "A storm has scattered the dogs across the farm. Ace hears a faint bark by the haystack. Can you find Shep?" :
                     paused ? current.name : current.passage)
                    .font(.system(size: 33, weight: .medium)).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                if let card = game.result {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 26) {
                            SheepGrade(count: card.sheep, size: 46, silver: card.isSilver)
                            Label(card.time.display, systemImage: "stopwatch")
                            Label("\(card.dogsUsed)", systemImage: "dog.fill")
                        }.font(.system(size: 31, weight: .bold)).monospacedDigit()
                        Text("Silver goals   ·   \(card.parSeconds)s   ·   \(card.parDogs) \(card.parDogs == 1 ? "dog" : "dogs")")
                            .font(.system(size: 27, weight: .semibold))
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(card.sheep) out of 3 silver sheep, \(card.time.spoken), \(card.dogsUsed) dogs")
                } else {
                    Label {
                        Text(game.gamepad ? "Left stick to steer, right to choose dogs. Y or R3 selects all. Or use the remote’s clickpad and centre button." :
                            "Hold the clickpad edges to steer. Press the centre to switch dogs.")
                    } icon: {
                        Image(systemName: game.gamepad ? "gamecontroller.fill" : "appletvremote.gen4.fill")
                    }
                    .font(.system(size: 27, weight: .semibold)).foregroundStyle(leaf)
                    .fixedSize(horizontal: false, vertical: true)
                }
            }
            VStack(spacing: 15) {
                Button(opening ? "Begin" : paused ? "Resume" : current.action) {
                    if game.result == nil { game.begin() } else { game.advance() }
                }.focused($primary)
                if !opening { Button("Restart") { game.load(game.chapter) } }
                Button("Chapters") { game.choose() }
                if paused && game.optionalPaw {
                    Button(game.showPaw ? "Hide gold paw" : "Show gold paw") { game.toggleHint() }
                }
            }.buttonStyle(FarmButton())
        }
        .padding(48)
        .background(cream, in: RoundedRectangle(cornerRadius: 45))
        .shadow(color: pine.opacity(0.14), radius: 20, y: 12)
        .onAppear { primary = true }
        .onExitCommand(perform: paused ? { game.begin() } : nil)
        .onPlayPauseCommand { if paused { game.begin() } }
    }
}

private struct HUD: View {
    let game: TVGame

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 24) {
                HStack(spacing: 18) {
                    Pup().frame(width: 48, height: 48)
                    Text("Herdle").font(.system(size: 44, weight: .black))
                    Divider().frame(height: 38)
                    Text("\(game.chapter + 1)  ·  \(game.chapters[game.chapter].name)")
                }.plate()
                Spacer()
                HStack(spacing: 30) {
                    Text(game.count)
                    Label(game.clock.display, systemImage: "stopwatch").accessibilityAddTraits(.updatesFrequently)
                }.monospacedDigit().lineLimit(1).fixedSize().plate()
            }
            Spacer()
            HStack(spacing: 22) {
                HStack(spacing: 15) {
                    ForEach(Array(game.dogs.enumerated()), id: \.element) { index, id in
                        let active = game.selected.contains(id)
                        HStack(spacing: 10) {
                            Pup(id: id).frame(width: 44, height: 44)
                            if game.posted.contains(id) { Image(systemName: "shield.fill") }
                            Text(id.capitalized)
                            if game.gamepad, let arrow = direction(index) { Image(systemName: arrow) }
                        }
                        .foregroundStyle(active ? cream : pine)
                        .padding(.horizontal, 20).frame(height: 74)
                        .background(active ? leaf : cream, in: RoundedRectangle(cornerRadius: 23))
                        .overlay(RoundedRectangle(cornerRadius: 23).strokeBorder(active ? honey : .clear, lineWidth: 5))
                        .accessibilityElement(children: .combine).accessibilityAddTraits(active ? .isSelected : [])
                    }
                }.fixedSize()
                Text(game.hint)
                    .font(.system(size: 29, weight: .semibold))
                    .lineLimit(2).minimumScaleFactor(0.72).multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity).plate()
                Label("Pause", systemImage: game.gamepad ? "line.3.horizontal.circle.fill" : "playpause.fill")
                    .fixedSize().plate()
            }
        }
        .font(.system(size: 30, weight: .bold))
    }

    private func direction(_ index: Int) -> String? {
        switch game.dogs.count {
        case 2: return ["arrow.left", "arrow.right"][index]
        case 3: return ["arrow.up", "arrow.down.right", "arrow.down.left"][index]
        case 4: return ["arrow.up", "arrow.right", "arrow.down", "arrow.left"][index]
        default: return nil
        }
    }
}

private extension View {
    func plate() -> some View {
        padding(.horizontal, 26).frame(minHeight: 76)
            .background(cream, in: RoundedRectangle(cornerRadius: 25))
    }
}

private struct ChapterPicker: View {
    let game: TVGame
    @FocusState private var focus: Int?

    var body: some View {
        let rows = game.pages[game.page]
        ZStack {
            pine.opacity(0.56)
            VStack(alignment: .leading, spacing: 23) {
                HStack {
                    Text("Chapters").font(.system(size: 55, weight: .black))
                    Spacer()
                    Text("\(game.completed.count) / \(game.chapters.count) complete")
                }
                ForEach(rows, id: \.self) { index in
                    let item = game.chapters[index]
                    if index == rows.lowerBound || item.lesson != game.chapters[index - 1].lesson {
                        Text(item.lesson).font(.system(size: 29, weight: .bold)).foregroundStyle(leaf)
                    }
                    Button {
                        game.load(index)
                    } label: {
                        HStack(spacing: 20) {
                            Text("\(index + 1)").monospacedDigit().frame(width: 53)
                            Text(item.name)
                            Spacer()
                            if let best = CampaignProgress.best(for: index, in: .standard, silver: true) {
                                SheepGrade(count: best.sheep, size: 34, silver: true)
                                Text(best.time.display).monospacedDigit()
                            } else if game.completed.contains(index) {
                                Image(systemName: "checkmark")
                            }
                        }
                    }.focused($focus, equals: index)
                    .accessibilityLabel("Chapter \(index + 1), \(item.name)")
                }
                HStack(spacing: 20) {
                    Button("Previous") { game.page -= 1 }
                        .disabled(game.page == 0).opacity(game.page == 0 ? 0.4 : 1)
                    Button("Back") { game.closePicker() }
                    Button("Next") { game.page += 1 }
                        .disabled(game.page == game.pages.count - 1)
                        .opacity(game.page == game.pages.count - 1 ? 0.4 : 1)
                }.padding(.top, 12)
            }
            .buttonStyle(FarmButton())
            .padding(54).frame(width: 1080)
            .background(cream, in: RoundedRectangle(cornerRadius: 48))
        }
        .onAppear { focus = game.chapter }
        .onChange(of: game.page) { _, page in focus = game.pages[page].lowerBound }
        .onExitCommand { game.closePicker() }
    }
}

private struct SheepGrade: View {
    let count: Int
    let size: CGFloat
    let silver: Bool

    var body: some View {
        HStack(spacing: size / 8) {
            ForEach(0..<3, id: \.self) { slot in
                let earned = slot < count
                Canvas { context, _ in
                    context.scaleBy(x: size / 20, y: size / 20)
                    func block(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ color: Color) {
                        context.fill(Path(CGRect(x: x, y: y, width: w, height: h)), with: .color(color))
                    }
                    let rim = silver ? Color(red: 0.25, green: 0.34, blue: 0.42) : Color(red: 167/255, green: 99/255, blue: 13/255)
                    let shadow = silver ? Color(red: 0.55, green: 0.64, blue: 0.73) : Color(red: 236/255, green: 163/255, blue: 27/255)
                    let fleece = silver ? Color(red: 0.81, green: 0.87, blue: 0.93) : Color(red: 1, green: 207/255, blue: 56/255)
                    let glint = silver ? Color.white : Color(red: 1, green: 242/255, blue: 162/255)
                    let charcoal = Color(red: 56/255, green: 70/255, blue: 67/255)
                    let peach = Color(red: 1, green: 0.68, blue: 0.61)
                    block(5, 1, 10, 9, rim)
                    block(3, 3, 14, 7, rim)
                    block(1, 6, 18, 5, rim)
                    block(2, 7, 16, 3, shadow)
                    block(4, 4, 12, 6, shadow)
                    block(4, 4, 12, 4, fleece)
                    block(6, 2, 8, 7, fleece)
                    block(6, 2, 6, 1, glint)
                    block(4, 4, 3, 2, glint)
                    block(0, 9, 20, 5, charcoal)
                    block(1, 10, 3, 2, peach)
                    block(16, 10, 3, 2, peach)
                    block(4, 8, 3, 8, charcoal)
                    block(13, 8, 3, 8, charcoal)
                    block(6, 10, 8, 9, charcoal)
                    block(6, 11, 2, 3, .white)
                    block(12, 11, 2, 3, .white)
                    block(9, 15, 2, 1, peach)
                }
                .frame(width: size, height: size)
                .saturation(earned ? 1 : 0)
                .opacity(earned ? 1 : 0.3)
            }
        }
    }
}
