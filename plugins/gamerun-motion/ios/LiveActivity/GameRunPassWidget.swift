import ActivityKit
import SwiftUI
import WidgetKit

// The GameRunPassWidget extension: draws the running pass on the lock screen and in the Dynamic
// Island. The app starts, updates and ends it (PassLiveActivity.swift in the GameRunMotion plugin).
// Needs ../Sources/GameRunMotionPlugin/GameRunPassAttributes.swift in this target too.

@main
struct GameRunPassWidgetBundle: WidgetBundle {
    var body: some Widget {
        GameRunPassLiveActivity()
    }
}

private let navy = Color(red: 11 / 255, green: 31 / 255, blue: 58 / 255)
private let green = Color(red: 29 / 255, green: 122 / 255, blue: 83 / 255)
private let muted = Color(red: 91 / 255, green: 101 / 255, blue: 117 / 255)
private let silver = Color(red: 221 / 255, green: 226 / 255, blue: 232 / 255)

struct GameRunPassLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: GameRunPassAttributes.self) { context in
            PassLockScreenView(attributes: context.attributes, state: context.state)
                .activityBackgroundTint(Color.white)
                .activitySystemActionForegroundColor(navy)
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
    let attributes: GameRunPassAttributes
    let state: GameRunPassAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Image(systemName: state.saved ? "checkmark" : "figure.walk")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(navy)
                    .frame(width: 34, height: 34)
                    .background(RoundedRectangle(cornerRadius: 10).fill(silver))
                Text(state.saved ? "Passet är sparat" : "Pass pågår")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(navy)
                Spacer()
                PassTimer(attributes: attributes, state: state)
                    .font(.title3.weight(.semibold)).monospacedDigit()
                    .foregroundStyle(navy)
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: 90, alignment: .trailing)
            }
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text("+\(state.minutes) min")
                    .font(.system(size: 30, weight: .bold)).monospacedDigit()
                    .foregroundStyle(green)
                Text(state.saved ? "skärmtid" : "skärmtid i passet")
                    .font(.subheadline).foregroundStyle(muted)
            }
            Text(PassFacts.line(state)).font(.footnote).foregroundStyle(muted)
            if let balance = PassFacts.balance(state) {
                Text(balance).font(.footnote.weight(.semibold)).foregroundStyle(navy)
            }
            if !state.saved {
                Link(destination: PassLiveFormat.endURL(attributes.sessionId)) {
                    HStack(spacing: 6) {
                        Image(systemName: "stop.fill").font(.system(size: 12))
                        Text("Avsluta pass").font(.subheadline.weight(.semibold))
                    }
                    .foregroundStyle(Color.white)
                    .frame(maxWidth: .infinity, minHeight: 40)
                    .background(Capsule().fill(navy))
                }
            }
        }
        .padding(16)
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
