import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

// Shared by the app (this plugin) and the GameRunPassWidget extension: add this file to the
// extension's target too (docs/iphone-live-activity.md). Both must have the same types and fields.
// Two Live Activities: a movement pass (GameRunPassAttributes) and unlocked screen time
// (GameRunUnlockAttributes).

#if canImport(ActivityKit)
/// The running pass on the lock screen and in the Dynamic Island.
@available(iOS 16.1, *)
public struct GameRunPassAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// Whole minutes earned in the pass so far (final once saved).
        public var minutes: Int
        public var steps: Int
        /// GPS meters, or -1 when the pass has no GPS.
        public var meters: Double
        /// The balance when the pass started, or after saving; -1 when unknown.
        public var balance: Int
        /// The pass is saved: the minutes and balance are final and the timer stops.
        public var saved: Bool
        /// When the pass ended (saved), for its length.
        public var endedAt: Date?

        public init(minutes: Int, steps: Int, meters: Double, balance: Int, saved: Bool, endedAt: Date? = nil) {
            self.minutes = minutes
            self.steps = steps
            self.meters = meters
            self.balance = balance
            self.saved = saved
            self.endedAt = endedAt
        }
    }

    public var sessionId: String
    public var startedAt: Date

    public init(sessionId: String, startedAt: Date) {
        self.sessionId = sessionId
        self.startedAt = startedAt
    }
}

/// Unlocked screen time on the lock screen: the time left counts down by itself until `expiresAt`.
@available(iOS 16.1, *)
public struct GameRunUnlockAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var expiresAt: Date
        /// The balance after the unlock; -1 when unknown.
        public var balance: Int

        public init(expiresAt: Date, balance: Int) {
            self.expiresAt = expiresAt
            self.balance = balance
        }
    }

    public var sessionId: String
    public var startedAt: Date
    public var minutes: Int

    public init(sessionId: String, startedAt: Date, minutes: Int) {
        self.sessionId = sessionId
        self.startedAt = startedAt
        self.minutes = minutes
    }
}
#endif

/// Numbers as the app writes them (src/lib/pass-metrics.ts), so the lock screen matches the pass screen.
public enum PassLiveFormat {
    /// "85 m", "850 m", "1,8 km", "2 km".
    public static func distance(_ meters: Double) -> String {
        let whole = meters.isFinite ? max(0, Int(meters.rounded(.down))) : 0
        if whole <= 100 { return "\(whole) m" }
        if whole < 1000 { return "\(whole / 10 * 10) m" }
        let tenths = whole / 100
        return tenths % 10 == 0 ? "\(tenths / 10) km" : "\(tenths / 10),\(tenths % 10) km"
    }

    /// "2 345" with a no-break space.
    public static func steps(_ steps: Int) -> String {
        let formatter = NumberFormatter()
        formatter.locale = Locale(identifier: "sv_SE")
        formatter.numberStyle = .decimal
        formatter.groupingSeparator = "\u{00A0}"
        return formatter.string(from: NSNumber(value: max(0, steps))) ?? "\(max(0, steps))"
    }

    /// The link behind "Avsluta och lås": opens GameRun, which ends the unlock and gives back the minutes.
    public static func unlockEndURL(_ sessionId: String) -> URL {
        var components = URLComponents()
        components.scheme = "gamerun"
        components.host = "skarmtid"
        components.path = "/avsluta"
        components.queryItems = [URLQueryItem(name: "id", value: sessionId)]
        return components.url ?? URL(string: "gamerun://skarmtid/avsluta")!
    }

    /// "18:45".
    public static func clock(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "sv_SE")
        formatter.dateFormat = "HH:mm"
        return formatter.string(from: date)
    }

    /// The link behind "Avsluta pass": opens GameRun, which ends and saves the pass.
    public static func endURL(_ sessionId: String) -> URL {
        var components = URLComponents()
        components.scheme = "gamerun"
        components.host = "pass"
        components.path = "/avsluta"
        components.queryItems = [URLQueryItem(name: "id", value: sessionId)]
        return components.url ?? URL(string: "gamerun://pass/avsluta")!
    }
}
