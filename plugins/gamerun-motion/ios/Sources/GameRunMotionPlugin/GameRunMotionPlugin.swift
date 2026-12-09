import Capacitor
import CoreLocation
import CoreMotion
import UIKit

@objc(GameRunMotionPlugin)
public class GameRunMotionPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "GameRunMotionPlugin"
    public let jsName = "GameRunMotion"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startDistance", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "distance", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopDistance", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startUnlockLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endUnlockLive", returnType: CAPPluginReturnPromise)
    ]
    private let pedometer = CMPedometer()
    private var sessionId: String?

    // GPS distance during a pass (only the distance is kept; no positions are saved or sent).
    private var locationManager: CLLocationManager?
    private var distanceSession: String?
    private var gps = GpsDistance()
    private var pendingDistanceCall: CAPPluginCall?
    private var distanceRunning = false
    private var distanceSavedAt = Date.distantPast
    private static let savedDistanceKey = "gamerun.passGps"

    // The running pass on the lock screen (Live Activity, PassLiveActivity.swift).
    private let live = PassLiveController()
    // Unlocked screen time on the lock screen.
    private let unlockLive = UnlockLiveController()

    public override func load() {
        // "Avsluta pass" on the lock screen opens gamerun://pass/avsluta?id=…
        NotificationCenter.default.addObserver(self, selector: #selector(openedURL(_:)), name: .capacitorOpenURL, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(wentToBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        // A pass stays on the lock screen when GameRun is closed during it (the app ends strays with
        // keepLive once it knows which pass runs); only very old ones and unlocks whose time is up go now.
        DispatchQueue.main.async {
            PassLiveController.endOld()
            UnlockLiveController.endExpired()
        }
    }

    @objc private func wentToBackground() {
        unlockLive.appWentToBackground()
    }

    @objc private func openedURL(_ notification: Notification) {
        guard let object = notification.object as? [String: Any?],
              let url = object["url"] as? URL,
              url.scheme == "gamerun", url.path == "/avsluta", url.host == "pass" || url.host == "skarmtid" else { return }
        let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "id" })?.value
        var data: [String: Any] = [:]
        if let id = id { data["sessionId"] = id }
        notifyListeners(url.host == "pass" ? "passEndRequested" : "unlockEndRequested", data: data, retainUntilConsumed: true)
    }

    /// Shows the running pass on the lock screen. Resolves { status: "shown" | "off" | "unavailable" }.
    @objc func startLive(_ call: CAPPluginCall) {
        guard let id = call.getString("sessionId"), !id.isEmpty, id.count <= 64,
              let milliseconds = call.getDouble("startedAt") else {
            call.reject("Okänt pass.")
            return
        }
        DispatchQueue.main.async {
            let status = self.live.start(
                id: id,
                startedAt: Date(timeIntervalSince1970: milliseconds / 1000),
                balance: call.getInt("balance") ?? -1,
                stepsPerMinute: call.getInt("stepsPerMinute") ?? 200,
                minutesPerKm: call.getInt("minutesPerKm") ?? 0
            )
            if status == "shown", id == self.distanceSession { self.live.moved(id: id, meters: self.gps.meters) }
            call.resolve(["status": status])
        }
    }

    /// Keeps only the pass that is running (sessionId, or none) on the lock screen.
    @objc func keepLive(_ call: CAPPluginCall) {
        let id = call.getString("sessionId")
        DispatchQueue.main.async {
            if let shown = self.live.sessionId, shown != id { self.live.cancel(id: shown) }
            PassLiveController.endAll(except: id)
            call.resolve()
        }
    }

    /// Shows unlocked screen time on the lock screen (iOS 16.2+). Resolves { status }.
    @objc func startUnlockLive(_ call: CAPPluginCall) {
        guard let id = call.getString("sessionId"), !id.isEmpty, id.count <= 64,
              let expires = call.getDouble("expiresAt") else {
            call.reject("Okänd upplåsning.")
            return
        }
        let started = call.getDouble("startedAt") ?? Date().timeIntervalSince1970 * 1000
        DispatchQueue.main.async {
            let status = self.unlockLive.start(
                id: id,
                startedAt: Date(timeIntervalSince1970: started / 1000),
                expiresAt: Date(timeIntervalSince1970: expires / 1000),
                minutes: call.getInt("minutes") ?? 0,
                balance: call.getInt("balance") ?? -1
            )
            call.resolve(["status": status])
        }
    }

    /// The unlock ended: it leaves the lock screen at once. Without an id, every unlock shown does.
    @objc func endUnlockLive(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.unlockLive.end(id: call.getString("sessionId"))
            call.resolve()
        }
    }

    /// The app's own step count (Hälsa when Core Motion has none), the steps taken too fast, and the balance.
    @objc func updateLive(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let id = call.getString("sessionId") {
                self.live.fromApp(id: id, steps: call.getInt("steps") ?? -1, fast: call.getInt("fastSteps") ?? -1, balance: call.getInt("balance") ?? -1)
            }
            call.resolve()
        }
    }

    /// With minutes: the pass is saved and the result stays a while; without: it goes at once.
    @objc func endLive(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let id = call.getString("sessionId")
            if let id = id, let minutes = call.getInt("minutes") {
                self.live.saved(id: id, minutes: minutes, balance: call.getInt("balance") ?? -1)
            } else {
                self.live.cancel(id: id)
            }
            call.resolve()
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard let id = call.getString("sessionId"), let milliseconds = call.getDouble("startedAt") else {
            call.reject("Missing session start")
            return
        }
        // iOS terminates an app requesting motion without its privacy description.
        guard let usage = Bundle.main.object(forInfoDictionaryKey: "NSMotionUsageDescription") as? String,
              !usage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            call.reject("NSMotionUsageDescription is missing from Info.plist")
            return
        }
        guard CMPedometer.isStepCountingAvailable() else {
            call.reject("Step counting is unavailable")
            return
        }
        let status = CMPedometer.authorizationStatus()
        guard status != .denied && status != .restricted else {
            call.reject("Motion access is denied")
            return
        }
        DispatchQueue.main.async {
            self.pedometer.stopUpdates()
            self.sessionId = id
            self.pedometer.startUpdates(from: Date(timeIntervalSince1970: milliseconds / 1000)) { [weak self] data, error in
                DispatchQueue.main.async {
                    guard let self = self, self.sessionId == id else { return }
                    if let error = error {
                        self.notifyListeners("motionError", data: ["sessionId": id, "message": error.localizedDescription])
                        self.pedometer.stopUpdates()
                        self.sessionId = nil
                        return
                    }
                    guard let data = data else { return }
                    self.live.sensor(id: id, steps: data.numberOfSteps.intValue)
                    var payload: [String: Any] = ["sessionId": id, "steps": data.numberOfSteps.intValue]
                    if let distance = data.distance { payload["distance"] = distance.doubleValue }
                    self.notifyListeners("motionUpdate", data: payload)
                }
            }
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // An old screen's cleanup must not stop a newer pass.
            if self.sessionId == call.getString("sessionId") {
                self.pedometer.stopUpdates()
                self.sessionId = nil
            }
            call.resolve()
        }
    }

    /// Starts measuring the pass's distance with GPS. Resolves { status }: "running", "denied"
    /// (no precise location), "off" (Location Services off) or "unavailable" (the app lacks the
    /// location description in Info.plist). The pass runs either way.
    @objc func startDistance(_ call: CAPPluginCall) {
        guard let id = call.getString("sessionId"), !id.isEmpty, id.count <= 64 else {
            call.reject("Okänt pass.")
            return
        }
        // iOS terminates an app asking for location without its privacy description.
        guard let usage = Bundle.main.object(forInfoDictionaryKey: "NSLocationWhenInUseUsageDescription") as? String,
              !usage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            call.resolve(["status": "unavailable"])
            return
        }
        // Asked here, off the main thread, where it may take a moment.
        guard CLLocationManager.locationServicesEnabled() else {
            call.resolve(["status": "off"])
            return
        }
        DispatchQueue.main.async {
            // The same pass again (GameRun came back): it goes on with the distance it had.
            if id == self.distanceSession, self.distanceRunning {
                call.resolve(["status": "running"])
                return
            }
            let manager = self.locationManager ?? CLLocationManager()
            self.locationManager = manager
            manager.delegate = self
            manager.stopUpdatingLocation()
            self.pendingDistanceCall?.resolve(["status": "off"])
            self.pendingDistanceCall = nil
            self.distanceSession = id
            self.gps = GpsDistance()
            // GameRun or the phone restarted during this pass: continue from what was saved.
            if let saved = UserDefaults.standard.dictionary(forKey: GameRunMotionPlugin.savedDistanceKey),
               saved["sessionId"] as? String == id {
                self.gps.restore(
                    meters: saved["meters"] as? Double ?? 0,
                    fixes: saved["fixes"] as? Int ?? 0,
                    fast: saved["fast"] as? [Double] ?? []
                )
            } else {
                UserDefaults.standard.set(["sessionId": id, "meters": 0.0, "fixes": 0, "fast": [Double]()], forKey: GameRunMotionPlugin.savedDistanceKey)
            }
            switch manager.authorizationStatus {
            case .notDetermined:
                self.pendingDistanceCall = call
                manager.requestWhenInUseAuthorization()
            case .authorizedWhenInUse, .authorizedAlways:
                self.beginDistance(call)
            default:
                self.distanceSession = nil
                call.resolve(["status": "denied"])
            }
        }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard let call = pendingDistanceCall else { return }
        switch manager.authorizationStatus {
        case .notDetermined:
            return
        case .authorizedWhenInUse, .authorizedAlways:
            pendingDistanceCall = nil
            beginDistance(call)
        default:
            pendingDistanceCall = nil
            distanceSession = nil
            call.resolve(["status": "denied"])
        }
    }

    private func beginDistance(_ call: CAPPluginCall) {
        guard let manager = locationManager, distanceSession != nil else {
            call.resolve(["status": "off"])
            return
        }
        // "Approximate location" is kilometers off: no use for a walk.
        if manager.accuracyAuthorization == .reducedAccuracy {
            distanceSession = nil
            call.resolve(["status": "denied"])
            return
        }
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = kCLDistanceFilterNone
        manager.activityType = .fitness
        manager.pausesLocationUpdatesAutomatically = false
        // Keeps measuring with the screen off, but only with the "location" background mode in
        // Info.plist (setting this without it stops the app).
        if let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String], modes.contains("location") {
            manager.allowsBackgroundLocationUpdates = true
            manager.showsBackgroundLocationIndicator = true
        }
        manager.startUpdatingLocation()
        distanceRunning = true
        live.moved(id: distanceSession, meters: gps.meters)
        call.resolve(["status": "running"])
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard distanceSession != nil else { return }
        for location in locations {
            gps.add(
                latitude: location.coordinate.latitude,
                longitude: location.coordinate.longitude,
                accuracy: location.horizontalAccuracy,
                millis: Int64(location.timestamp.timeIntervalSince1970 * 1000)
            )
        }
        live.moved(id: distanceSession, meters: gps.meters)
        saveDistance()
    }

    /// The distance so far, saved at most every 5 seconds, so a pass goes on after GameRun was closed.
    private func saveDistance() {
        guard let id = distanceSession, Date().timeIntervalSince(distanceSavedAt) >= 5 else { return }
        distanceSavedAt = Date()
        UserDefaults.standard.set(
            ["sessionId": id, "meters": gps.meters, "fixes": gps.fixes, "fast": gps.fastList],
            forKey: GameRunMotionPlugin.savedDistanceKey
        )
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // Core Location keeps trying by itself (for example indoors); the distance just stays as it is.
    }

    /// { meters (-1 without GPS), fixes, running, fast } for the pass; fast lists the stretches
    /// faster than 25 km/h as start, end, … in ms.
    @objc func distance(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(self.reading(call.getString("sessionId")))
        }
    }

    /// Stops the GPS and resolves the pass's final distance.
    @objc func stopDistance(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let result = self.reading(call.getString("sessionId"))
            // An old screen's cleanup must not stop a newer pass.
            if let id = call.getString("sessionId"), id == self.distanceSession {
                self.stopLocation()
                UserDefaults.standard.removeObject(forKey: GameRunMotionPlugin.savedDistanceKey)
            }
            call.resolve(result)
        }
    }

    private func reading(_ id: String?) -> [String: Any] {
        guard let id = id, id == distanceSession else { return ["meters": -1, "fixes": 0, "running": false, "fast": [Double]()] }
        return ["meters": gps.meters, "fixes": gps.fixes, "running": true, "fast": gps.fastList]
    }

    private func stopLocation() {
        locationManager?.stopUpdatingLocation()
        if locationManager?.allowsBackgroundLocationUpdates == true {
            locationManager?.allowsBackgroundLocationUpdates = false
        }
        distanceSession = nil
        distanceRunning = false
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        pedometer.stopUpdates()
        locationManager?.stopUpdatingLocation()
    }
}

/// The distance walked or run during a pass, with the same rules as GpsDistance.java in the
/// Android plugin: a fix counts only once it is further from the last counted point than both
/// fixes' accuracy together (at least 15 m), so standing still or shaking the phone adds nothing;
/// fixes less accurate than 30 m are skipped; a stretch faster than 7 m/s (25 km/h, a car) does not
/// count, and its start and end are kept in `fast` so the app can leave out the steps taken then.
struct GpsDistance {
    static let maxAccuracy = 30.0
    static let minMove = 15.0
    static let maxSpeed = 7.0
    /// Fast stretches this close together become one (a car waiting at a red light).
    static let mergeGapMillis: Int64 = 60_000
    /// At most this many fast stretches are kept; after that the last one grows.
    static let maxStretches = 50

    private var point: (latitude: Double, longitude: Double, accuracy: Double, millis: Int64)?
    private(set) var meters = 0.0
    private(set) var fixes = 0
    /// Start and end (ms) of each stretch covered faster than maxSpeed, oldest first.
    private(set) var fast: [(start: Int64, end: Int64)] = []

    /// Continues a pass after GameRun or the phone restarted: the distance, fixes and fast stretches
    /// saved before. The next fix starts a new point, so the time in between adds no distance.
    mutating func restore(meters savedMeters: Double, fixes savedFixes: Int, fast savedFast: [Double]) {
        meters = savedMeters.isFinite ? max(0, savedMeters) : 0
        fixes = max(0, savedFixes)
        fast = []
        var index = 0
        while index + 1 < savedFast.count {
            addFast(start: Int64(savedFast[index]), end: Int64(savedFast[index + 1]))
            index += 2
        }
        point = nil
    }

    /// The fast stretches as start, end, start, end, … in ms since 1970.
    var fastList: [Double] {
        fast.flatMap { [Double($0.start), Double($0.end)] }
    }

    mutating func add(latitude: Double, longitude: Double, accuracy: Double, millis: Int64) {
        guard latitude.isFinite, longitude.isFinite, abs(latitude) <= 90, abs(longitude) <= 180,
              accuracy > 0, accuracy <= GpsDistance.maxAccuracy else { return }
        fixes += 1
        guard let last = point else {
            point = (latitude: latitude, longitude: longitude, accuracy: accuracy, millis: millis)
            return
        }
        guard millis > last.millis else { return }
        let moved = CLLocation(latitude: last.latitude, longitude: last.longitude)
            .distance(from: CLLocation(latitude: latitude, longitude: longitude))
        // Still near the point: wait (moving the point here would lose the stretch walked so far).
        guard moved >= max(GpsDistance.minMove, last.accuracy + accuracy) else { return }
        let seconds = Double(millis - last.millis) / 1000
        if moved / seconds <= GpsDistance.maxSpeed {
            meters += moved
        } else {
            addFast(start: last.millis, end: millis)
        }
        point = (latitude: latitude, longitude: longitude, accuracy: accuracy, millis: millis)
    }

    private mutating func addFast(start: Int64, end: Int64) {
        if let previous = fast.last,
           start - previous.end <= GpsDistance.mergeGapMillis || fast.count >= GpsDistance.maxStretches {
            fast[fast.count - 1] = (start: previous.start, end: max(previous.end, end))
        } else {
            fast.append((start: start, end: end))
        }
    }
}
