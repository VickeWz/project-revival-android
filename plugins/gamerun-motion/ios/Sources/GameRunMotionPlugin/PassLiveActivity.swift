import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

/// A pass's minutes, like PassLiveText.java and src/lib/movement-formula.ts (verifiedPass, passPoints,
/// minutesForPoints): only steps the GPS distance confirms count, and the points grow on the pass's
/// own curve, 80 × (2^(points / 40) − 1) up to 80 points, then the same per point.
enum PassLiveMath {
    static func minutes(steps: Int, gpsMeters: Double, stepsPerMinute: Int, minutesPerKm: Int) -> Int {
        guard gpsMeters >= 0, gpsMeters.isFinite, stepsPerMinute > 0 else { return 0 }
        let counted = Double(max(0, steps))
        let gps = gpsMeters.rounded(.down)
        let verifiedSteps = min(counted, (gps * 2.5).rounded(.down))
        let verifiedMeters = min(gps, counted * 2)
        let spm = Double(stepsPerMinute)
        let points = (verifiedSteps * 1000 + verifiedMeters * Double(max(0, minutesPerKm)) * spm) / (spm * 1000)
        let minutes: Double
        if !(points > 0) {
            minutes = 0
        } else if points <= 80 {
            minutes = 80 * (pow(2, points / 40) - 1)
        } else {
            minutes = 80 * (pow(2, 2) - 1) + (80.0 / 40) * log(2) * pow(2, 2) * (points - 80)
        }
        return Int((minutes + 1e-9).rounded(.down))
    }
}

/// The running pass as a Live Activity (iOS 16.2+): the phone updates it from its own steps and GPS,
/// at most every few seconds, also while GameRun is in the background during a pass. It stays on the
/// lock screen when GameRun is closed (only "Avsluta pass" ends a pass); a GameRun that starts again
/// takes over the one for the same pass instead of starting a new one. Every update says it is stale
/// after `staleAfter`, and the controller renews it every `keepAlive` while GameRun runs, so the lock
/// screen shows "Öppna GameRun …" only when GameRun has been closed for a while and the numbers stand
/// still. Used on the main thread only.
final class PassLiveController {
    static let extensionName = "GameRunPassWidget.appex"
    private static let minInterval: TimeInterval = 3
    private static let staleAfter: TimeInterval = 10 * 60
    private static let keepAlive: TimeInterval = 4 * 60

    private(set) var sessionId: String?
    private var startedAt = Date()
    private var balance = -1
    private var stepsPerMinute = 200
    private var minutesPerKm = 0
    private var sensorSteps = 0
    private var appSteps = 0
    private var fastSteps = 0
    private var meters = -1.0
    private var lastPosted = Date.distantPast
    private var lastState: [Double] = []
    private var pending: DispatchWorkItem?
    private var activity: AnyObject?
    private var renew: Timer?

    /// The extension that draws the pass on the lock screen is part of the app.
    static var extensionInstalled: Bool {
        guard let plugins = Bundle.main.builtInPlugInsURL else { return false }
        return FileManager.default.fileExists(atPath: plugins.appendingPathComponent(extensionName).path)
    }

    /// "shown", "off" (Live Activities are turned off for GameRun) or "unavailable".
    func start(id: String, startedAt: Date, balance: Int, stepsPerMinute: Int, minutesPerKm: Int) -> String {
        // The pass screen opened again for the pass already shown: keep it and its numbers.
        if id == sessionId, activity != nil {
            if balance >= 0 { self.balance = balance }
            self.stepsPerMinute = max(1, stepsPerMinute)
            self.minutesPerKm = max(0, minutesPerKm)
            post()
            return "shown"
        }
        cancel(id: nil)
        sessionId = id
        self.startedAt = startedAt
        self.balance = balance
        self.stepsPerMinute = max(1, stepsPerMinute)
        self.minutesPerKm = max(0, minutesPerKm)
        sensorSteps = 0
        appSteps = 0
        fastSteps = 0
        meters = -1
        lastState = []
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            guard PassLiveController.extensionInstalled else { return "unavailable" }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return "off" }
            // GameRun was closed during this pass: the lock screen still has it, so go on with it.
            if let shown = Activity<GameRunPassAttributes>.activities.first(where: {
                $0.attributes.sessionId == id && $0.activityState == .active
            }) {
                PassLiveController.endAll(except: id)
                let last = shown.content.state
                sensorSteps = max(0, last.steps)
                meters = last.meters
                if self.balance < 0 { self.balance = last.balance }
                activity = shown
                lastPosted = .distantPast
                post()
                startRenewing()
                return "shown"
            }
            PassLiveController.endAll(except: nil)
            do {
                let created = try Activity<GameRunPassAttributes>.request(
                    attributes: GameRunPassAttributes(sessionId: id, startedAt: startedAt),
                    content: ActivityContent(state: state().content, staleDate: Date().addingTimeInterval(PassLiveController.staleAfter)),
                    pushType: nil
                )
                activity = created
                lastPosted = Date()
                startRenewing()
                return "shown"
            } catch {
                return "unavailable"
            }
        }
        #endif
        return "unavailable"
    }

    func sensor(id: String, steps: Int) {
        guard id == sessionId else { return }
        sensorSteps = max(sensorSteps, steps)
        post()
    }

    func moved(id: String?, meters: Double) {
        guard let id = id, id == sessionId, meters >= 0 else { return }
        self.meters = meters
        post()
    }

    /// A value below 0 keeps the one we have.
    func fromApp(id: String, steps: Int, fast: Int, balance: Int) {
        guard id == sessionId else { return }
        if steps >= 0 { appSteps = steps }
        if fast >= 0 { fastSteps = fast }
        if balance >= 0 { self.balance = balance }
        post()
    }

    /// The pass is saved: the result stays on the lock screen for 15 minutes.
    func saved(id: String, minutes: Int, balance: Int) {
        guard id == sessionId else { return }
        pending?.cancel()
        stopRenewing()
        let steps = max(sensorSteps, appSteps)
        let result = PassLiveState(minutes: minutes, steps: steps, meters: meters, balance: balance, saved: true)
        sessionId = nil
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *), let activity = activity as? Activity<GameRunPassAttributes> {
            let content = ActivityContent(state: result.content, staleDate: nil)
            Task { await activity.end(content, dismissalPolicy: .after(Date().addingTimeInterval(15 * 60))) }
        }
        #endif
        activity = nil
    }

    /// The pass was left without saving: it leaves the lock screen at once. nil ends whatever is shown.
    func cancel(id: String?) {
        if let id = id, id != sessionId { return }
        pending?.cancel()
        stopRenewing()
        sessionId = nil
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *), let activity = activity as? Activity<GameRunPassAttributes> {
            Task { await activity.end(nil, dismissalPolicy: .immediate) }
        }
        #endif
        activity = nil
    }

    /// Ends passes on the lock screen other than `id` (the pass that is running, if any).
    static func endAll(except id: String?) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            for activity in Activity<GameRunPassAttributes>.activities where activity.attributes.sessionId != id {
                Task { await activity.end(nil, dismissalPolicy: .immediate) }
            }
        }
        #endif
    }

    /// Passes iOS still shows that started more than a day ago: GameRun no longer continues those.
    static func endOld(now: Date = Date()) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            for activity in Activity<GameRunPassAttributes>.activities where now.timeIntervalSince(activity.attributes.startedAt) > 24 * 60 * 60 {
                Task { await activity.end(nil, dismissalPolicy: .immediate) }
            }
        }
        #endif
    }

    /// Renews the stale date while GameRun runs, also when nothing changes (standing still).
    private func startRenewing() {
        stopRenewing()
        let timer = Timer(timeInterval: PassLiveController.keepAlive, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            self.lastState = []
            self.post()
        }
        RunLoop.main.add(timer, forMode: .common)
        renew = timer
    }

    private func stopRenewing() {
        renew?.invalidate()
        renew = nil
    }

    private func state() -> PassLiveState {
        let steps = max(sensorSteps, appSteps)
        let counted = max(0, steps - min(steps, fastSteps))
        let minutes = PassLiveMath.minutes(steps: counted, gpsMeters: meters, stepsPerMinute: stepsPerMinute, minutesPerKm: minutesPerKm)
        return PassLiveState(minutes: minutes, steps: steps, meters: meters, balance: balance, saved: false)
    }

    private func post() {
        guard sessionId != nil, activity != nil else { return }
        let wait = PassLiveController.minInterval - Date().timeIntervalSince(lastPosted)
        if wait > 0 {
            guard pending == nil else { return }
            let work = DispatchWorkItem { [weak self] in
                self?.pending = nil
                self?.post()
            }
            pending = work
            DispatchQueue.main.asyncAfter(deadline: .now() + wait, execute: work)
            return
        }
        let next = state()
        let key = [Double(next.minutes), Double(next.steps), next.meters.rounded(.down), Double(next.balance)]
        guard key != lastState else { return }
        lastState = key
        lastPosted = Date()
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *), let activity = activity as? Activity<GameRunPassAttributes> {
            Task { await activity.update(ActivityContent(state: next.content, staleDate: Date().addingTimeInterval(PassLiveController.staleAfter))) }
        }
        #endif
    }
}

/// The values shown, without ActivityKit (which the plugin may not have on older iOS).
struct PassLiveState {
    var minutes: Int
    var steps: Int
    var meters: Double
    var balance: Int
    var saved: Bool

    #if canImport(ActivityKit)
    @available(iOS 16.1, *)
    var content: GameRunPassAttributes.ContentState {
        GameRunPassAttributes.ContentState(minutes: minutes, steps: steps, meters: meters, balance: balance, saved: saved, endedAt: saved ? Date() : nil)
    }
    #endif
}

/// Unlocked screen time as a Live Activity (iOS 16.2+). The countdown and the progress bar move by
/// themselves (Text and ProgressView with a timer interval), so nothing has to run during the unlock.
/// When GameRun goes to the background the activity is ended with its removal set to the unlock's end:
/// it stays on the lock screen until then and disappears by itself, also if GameRun is closed.
final class UnlockLiveController {
    private var activity: AnyObject?
    private var sessionId: String?
    private var expiresAt = Date.distantPast

    /// "shown", "off", "unavailable" or "ended" (the time is already up).
    func start(id: String, startedAt: Date, expiresAt: Date, minutes: Int, balance: Int) -> String {
        guard expiresAt > Date() else {
            end(id: nil)
            return "ended"
        }
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            guard PassLiveController.extensionInstalled else { return "unavailable" }
            let state = GameRunUnlockAttributes.ContentState(expiresAt: expiresAt, balance: balance)
            // The same unlock is shown already (also after GameRun came back): only a new balance changes it.
            if let current = activity as? Activity<GameRunUnlockAttributes>, sessionId == id {
                if current.activityState == .active, current.content.state != state {
                    Task { await current.update(ActivityContent(state: state, staleDate: expiresAt)) }
                }
                return "shown"
            }
            if let existing = Activity<GameRunUnlockAttributes>.activities.first(where: { $0.attributes.sessionId == id }) {
                activity = existing
                sessionId = id
                self.expiresAt = expiresAt
                return "shown"
            }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return "off" }
            end(id: nil)
            do {
                activity = try Activity<GameRunUnlockAttributes>.request(
                    attributes: GameRunUnlockAttributes(sessionId: id, startedAt: min(startedAt, Date()), minutes: max(1, minutes)),
                    content: ActivityContent(state: state, staleDate: expiresAt),
                    pushType: nil
                )
                sessionId = id
                self.expiresAt = expiresAt
                return "shown"
            } catch {
                return "unavailable"
            }
        }
        #endif
        return "unavailable"
    }

    /// The unlock ended (early, or its time is up): away at once. nil ends every unlock shown.
    func end(id: String?) {
        if let id = id, let current = sessionId, id != current { return }
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            var targets: [Activity<GameRunUnlockAttributes>] = Activity<GameRunUnlockAttributes>.activities
                .filter { id == nil || $0.attributes.sessionId == id }
            if let held = activity as? Activity<GameRunUnlockAttributes>, !targets.contains(where: { $0.id == held.id }) {
                targets.append(held)
            }
            for target in targets {
                Task { await target.end(nil, dismissalPolicy: .immediate) }
            }
        }
        #endif
        activity = nil
        sessionId = nil
    }

    /// GameRun goes to the background: from now on nothing updates it, so it is ended with its removal
    /// at the end time (at most four hours ahead, Apple's limit; unlocks are at most three).
    func appWentToBackground() {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let now = Date()
            for target in Activity<GameRunUnlockAttributes>.activities where target.activityState == .active {
                let ends = target.content.state.expiresAt
                let policy: ActivityUIDismissalPolicy = ends <= now ? .immediate : .after(min(ends, now.addingTimeInterval(4 * 3600)))
                Task { await target.end(target.content, dismissalPolicy: policy) }
            }
        }
        #endif
    }

    /// At start: unlocks whose time is up leave the lock screen.
    static func endExpired() {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let now = Date()
            for target in Activity<GameRunUnlockAttributes>.activities where target.content.state.expiresAt <= now {
                Task { await target.end(nil, dismissalPolicy: .immediate) }
            }
        }
        #endif
    }
}
