import ActivityKit
import SwiftUI
import WidgetKit

// The GameRunPassWidget extension: draws GameRun's Live Activities on the lock screen and in the
// Dynamic Island: a movement pass and unlocked screen time. The app starts, updates and ends them
// (PassLiveActivity.swift in the GameRunMotion plugin). Needs
// ../Sources/GameRunMotionPlugin/GameRunPassAttributes.swift in this target too.

@main
struct GameRunPassWidgetBundle: WidgetBundle {
    var body: some Widget {
        GameRunPassLiveActivity()
        GameRunUnlockLiveActivity()
    }
}

/// GameRun's white, navy and silver, and a dark version that follows the phone's dark mode.
struct Palette {
    let background: Color
    let text: Color
    let muted: Color
    let green: Color
    let tile: Color
    let button: Color
    let buttonText: Color
    let progress: Color

    init(_ scheme: ColorScheme) {
        if scheme == .dark {
            background = Color(red: 16 / 255, green: 24 / 255, blue: 38 / 255)
            text = Color.white
            muted = Color(red: 166 / 255, green: 176 / 255, blue: 192 / 255)
            green = Color(red: 74 / 255, green: 201 / 255, blue: 140 / 255)
            tile = Color(red: 38 / 255, green: 50 / 255, blue: 70 / 255)
            button = Color.white
            buttonText = Color(red: 11 / 255, green: 31 / 255, blue: 58 / 255)
            progress = Color(red: 96 / 255, green: 165 / 255, blue: 250 / 255)
        } else {
            background = Color.white
            text = Color(red: 11 / 255, green: 31 / 255, blue: 58 / 255)
            muted = Color(red: 91 / 255, green: 101 / 255, blue: 117 / 255)
            green = Color(red: 29 / 255, green: 122 / 255, blue: 83 / 255)
            tile = Color(red: 221 / 255, green: 226 / 255, blue: 232 / 255)
            button = Color(red: 11 / 255, green: 31 / 255, blue: 58 / 255)
            buttonText = Color.white
            progress = Color(red: 59 / 255, green: 130 / 255, blue: 246 / 255)
        }
    }
}

private struct IconTile: View {
    let systemName: String
    let palette: Palette

    var body: some View {
        Image(systemName: systemName)
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(palette.text)
            .frame(width: 34, height: 34)
            .background(RoundedRectangle(cornerRadius: 10).fill(palette.tile))
    }
}

private struct ActionCapsule: View {
    let title: String
    let systemImage: String
    let url: URL
    let palette: Palette

    var body: some View {
        Link(destination: url) {
            HStack(spacing: 6) {
                Image(systemName: systemImage).font(.system(size: 12, weight: .bold))
                Text(title).font(.subheadline.weight(.semibold))
            }
            .foregroundStyle(palette.buttonText)
            .frame(maxWidth: .infinity, minHeight: 40)
            .background(Capsule().fill(palette.button))
        }
    }
}

// MARK: - Unlocked screen time

struct GameRunUnlockLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: GameRunUnlockAttributes.self) { context in
            UnlockLockScreenView(attributes: context.attributes, state: context.state)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Skärmtid kvar").font(.caption2).foregroundStyle(.secondary)
                        Text(timerInterval: context.attributes.startedAt...max(context.attributes.startedAt, context.state.expiresAt), countsDown: true)
                            .font(.title3.weight(.bold)).monospacedDigit()
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("till \(PassLiveFormat.clock(context.state.expiresAt))")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        ProgressView(timerInterval: context.attributes.startedAt...max(context.attributes.startedAt, context.state.expiresAt), countsDown: true) {
                            EmptyView()
                        } currentValueLabel: {
                            EmptyView()
                        }
                        .tint(.blue)
                        Link(destination: PassLiveFormat.unlockEndURL(context.attributes.sessionId)) {
                            Label("Avsluta och lås", systemImage: "lock.fill").font(.footnote.weight(.semibold))
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "lock.open.fill").foregroundStyle(.blue)
            } compactTrailing: {
                Text(timerInterval: context.attributes.startedAt...max(context.attributes.startedAt, context.state.expiresAt), countsDown: true)
                    .monospacedDigit()
                    .frame(maxWidth: 52)
            } minimal: {
                Image(systemName: "lock.open.fill").foregroundStyle(.blue)
            }
        }
    }
}

/// Lock screen: the time left counting down, when the apps lock, a bar that empties, the balance
/// after, and "Avsluta och lås". Once the time is up it says the apps are locked.
struct UnlockLockScreenView: View {
    @Environment(\.colorScheme) private var scheme
    let attributes: GameRunUnlockAttributes
    let state: GameRunUnlockAttributes.ContentState

    var body: some View {
        let palette = Palette(scheme)
        let running = state.expiresAt > Date()
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                IconTile(systemName: running ? "lock.open.fill" : "lock.fill", palette: palette)
                VStack(alignment: .leading, spacing: 1) {
                    Text("Skärmtid").font(.subheadline.weight(.semibold)).foregroundStyle(palette.text)
                    Text(running ? "Apparna är öppna till \(PassLiveFormat.clock(state.expiresAt))" : "Apparna är låsta igen")
                        .font(.footnote).foregroundStyle(palette.muted)
                }
                Spacer()
            }
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(timerInterval: attributes.startedAt...max(attributes.startedAt, state.expiresAt), countsDown: true)
                    .font(.system(size: 34, weight: .bold)).monospacedDigit()
                    .foregroundStyle(palette.text)
                Text("kvar").font(.subheadline).foregroundStyle(palette.muted)
                Spacer()
                if state.balance >= 0 {
                    Text("Saldo \(state.balance) min").font(.footnote.weight(.semibold)).foregroundStyle(palette.muted)
                }
            }
            ProgressView(timerInterval: attributes.startedAt...max(attributes.startedAt, state.expiresAt), countsDown: true) {
                EmptyView()
            } currentValueLabel: {
                EmptyView()
            }
            .tint(palette.progress)
            if running {
                ActionCapsule(title: "Avsluta och lås", systemImage: "lock.fill", url: PassLiveFormat.unlockEndURL(attributes.sessionId), palette: palette)
            }
        }
        .padding(16)
        .activityBackgroundTint(palette.background)
        .activitySystemActionForegroundColor(palette.text)
    }
}

// MARK: - Movement pass

struct GameRunPassLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: GameRunPassAttributes.self) { context in
            PassLockScreenView(attributes: context.attributes, state: context.state, stale: context.isStale)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.state.saved ? "Sparat" : "Intjänat")
                            .font(.caption2).foregroundStyle(.secondary)
                        Text("+\(context.state.minutes) min")
                            .font(.title3.weight(.bold)).monospacedDigit().foregroundStyle(.green)
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    PassTimer(attributes: context.attributes, state: context.state)
                        .font(.title3.weight(.semibold)).monospacedDigit()
                        .multilineTextAlignment(.trailing)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text(PassFacts.line(context.state)).font(.footnote).foregroundStyle(.secondary)
                        Spacer()
                        if !context.state.saved {
                            Link(destination: PassLiveFormat.endURL(context.attributes.sessionId)) {
                                Label("Avsluta", systemImage: "stop.fill")
                                    .font(.footnote.weight(.semibold))
                            }
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "figure.walk").foregroundStyle(.green)
            } compactTrailing: {
                Text("+\(context.state.minutes)").monospacedDigit().foregroundStyle(.green)
            } minimal: {
                Image(systemName: "figure.walk").foregroundStyle(.green)
            }
        }
    }
}

/// Lock screen: what the pass has given, the time, steps and distance, the balance, and "Avsluta pass".
struct PassLockScreenView: View {
    @Environment(\.colorScheme) private var scheme
    let attributes: GameRunPassAttributes
    let state: GameRunPassAttributes.ContentState
    /// GameRun has not updated it for a while (it was closed): the numbers are the last ones it knew.
    var stale = false

    var body: some View {
        let palette = Palette(scheme)
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                IconTile(systemName: state.saved ? "checkmark" : "figure.walk", palette: palette)
                Text(state.saved ? "Passet är sparat" : "Pass pågår")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(palette.text)
                Spacer()
                PassTimer(attributes: attributes, state: state)
                    .font(.title3.weight(.semibold)).monospacedDigit()
                    .foregroundStyle(palette.text)
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: 90, alignment: .trailing)
            }
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text("+\(state.minutes) min")
                    .font(.system(size: 30, weight: .bold)).monospacedDigit()
                    .foregroundStyle(palette.green)
                Text(state.saved ? "skärmtid" : "skärmtid i passet")
                    .font(.subheadline).foregroundStyle(palette.muted)
            }
            Text(PassFacts.line(state)).font(.footnote).foregroundStyle(palette.muted)
            if stale && !state.saved {
                Text("Passet pågår. Öppna GameRun för att räkna med de senaste stegen.")
                    .font(.footnote.weight(.semibold)).foregroundStyle(palette.text)
            } else if let balance = PassFacts.balance(state) {
                Text(balance).font(.footnote.weight(.semibold)).foregroundStyle(palette.text)
            }
            if !state.saved {
                ActionCapsule(title: "Avsluta pass", systemImage: "stop.fill", url: PassLiveFormat.endURL(attributes.sessionId), palette: palette)
            }
        }
        .padding(16)
        .activityBackgroundTint(palette.background)
        .activitySystemActionForegroundColor(palette.text)
    }
}

/// The pass's time: running while it goes on, its length once saved.
struct PassTimer: View {
    let attributes: GameRunPassAttributes
    let state: GameRunPassAttributes.ContentState

    var body: some View {
        if state.saved, let ended = state.endedAt {
            Text(PassFacts.length(from: attributes.startedAt, to: ended))
        } else {
            Text(attributes.startedAt, style: .timer)
        }
    }
}

enum PassFacts {
    static func line(_ state: GameRunPassAttributes.ContentState) -> String {
        let steps = "\(PassLiveFormat.steps(state.steps)) steg"
        return state.meters >= 0 ? "\(steps) · \(PassLiveFormat.distance(state.meters))" : "\(steps) · Ingen GPS"
    }

    static func balance(_ state: GameRunPassAttributes.ContentState) -> String? {
        guard state.balance >= 0 else { return nil }
        if state.saved { return "Du har \(state.balance) min skärmtid" }
        if state.meters < 0 { return "Stegen räknas som vardagssteg" }
        return "Skärmtid \(state.balance) min nu, ≈ \(state.balance + state.minutes) min efter passet"
    }

    static func length(from start: Date, to end: Date) -> String {
        let seconds = max(0, Int(end.timeIntervalSince(start)))
        let hours = seconds / 3600
        let minutes = seconds / 60 % 60
        return hours > 0 ? String(format: "%d:%02d:%02d", hours, minutes, seconds % 60) : String(format: "%d:%02d", minutes, seconds % 60)
    }
}
