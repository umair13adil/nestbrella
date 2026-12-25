import CoreLocation
import NestCircle
import NestShare
import Observation
import SwiftUI

/// Reads location only while the outdoor view or a place question is open. Nothing is stored.
@MainActor @Observable
final class Compass: NSObject, CLLocationManagerDelegate {
    private(set) var spot: Spot?
    private(set) var accuracy = 0.0
    private(set) var heading: Double?
    private(set) var denied = false
    private let manager = CLLocationManager()

    func start() {
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.requestWhenInUseAuthorization()
        manager.startUpdatingLocation()
        if CLLocationManager.headingAvailable() { manager.startUpdatingHeading() }
    }
    func stop() { manager.stopUpdatingLocation(); manager.stopUpdatingHeading() }

    nonisolated func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last, l.horizontalAccuracy >= 0 else { return }
        let spot = Spot(lat: l.coordinate.latitude, lon: l.coordinate.longitude), accuracy = l.horizontalAccuracy
        Task { @MainActor in self.spot = spot; self.accuracy = accuracy }
    }
    nonisolated func locationManager(_ m: CLLocationManager, didUpdateHeading h: CLHeading) {
        let value: Double? = h.headingAccuracy < 0 ? nil : h.trueHeading >= 0 ? h.trueHeading : h.magneticHeading
        Task { @MainActor in self.heading = value }
    }
    nonisolated func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        let refused = [.denied, .restricted].contains(m.authorizationStatus)
        Task { @MainActor in self.denied = refused }
    }
    nonisolated func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}
}

/// Something in the circle that somebody gave a place.
struct SharedPlace: Identifiable {
    var id: String
    var title: String
    var detail: String
    var spot: Spot
    var medical = false
    var request: HelpRequest?

    static func all(_ c: CircleState, now: Millis) -> [SharedPlace] {
        func spot(_ place: Place?) -> Spot? { if case .point(let lat, let lon, _) = place { return Spot(lat: lat, lon: lon) } else { return nil } }
        return c.requests.compactMap { r in
            spot(r.place).map { SharedPlace(id: r.id, title: "\(r.who) \(r.status.words.lowercased())",
                                            detail: r.placeExpiresAt.map { "Shared until \(clock($0))" } ?? ago(r.at, now: now),
                                            spot: $0, medical: r.status == .needMedical, request: r) }
        } + c.offers.compactMap { o in
            spot(o.body.place).map { SharedPlace(id: o.id, title: o.body.note ?? o.body.kind.words, detail: "Offered by \(o.who)", spot: $0) }
        } + c.rallies.compactMap { r in
            spot(r.place).map { SharedPlace(id: r.rallyId, title: r.label, detail: "Shared meeting point", spot: $0) }
        }
    }
}

extension Direction {
    /// "Turn left, about 60 m", or a compass word when the phone has no compass.
    var words: String {
        let far = metres >= 1000 ? "about \(plain(Double(metres) / 1000, 1)) km" : "about \(metres) m"
        switch turn {
        case .ahead: return "Straight on, \(far)"
        case .left: return "Turn left, \(far)"
        case .right: return "Turn right, \(far)"
        case .behind: return "Behind you, \(far)"
        case nil:
            let names = ["North", "North-east", "East", "South-east", "South", "South-west", "West", "North-west"]
            return "\(names[Int((bearing / 45).rounded()) % 8]), \(far)"
        }
    }
}

struct OutsideFinder: View {
    @Environment(AppModel.self) private var model
    var camera: Bool
    @State private var compass = Compass()

    var body: some View {
        ZStack {
            Color(hex: 0x5B7087)
            if camera { CameraPicture() }
            VStack(alignment: .leading, spacing: 12) {
                Spacer(minLength: 80)
                if !model.circle.joined { note("Join a circle to see places neighbours have shared.") }
                else if compass.denied { note("Location is off for Nestbrella. The list shows the same places.") }
                else if let here = compass.spot {
                    let places = SharedPlace.all(model.circle.state, now: model.circle.now)
                        .map { ($0, Direction(from: here, accuracy: compass.accuracy, heading: compass.heading, to: $0.spot)) }
                        .sorted { ($0.0.medical ? 0 : 1, $0.1.metres) < ($1.0.medical ? 0 : 1, $1.1.metres) }
                    if places.isEmpty { note("Nobody has shared a place right now.") }
                    ForEach(places.prefix(3), id: \.0.id) { PlaceCard(place: $0.0, direction: $0.1) }
                    note("Stand still while you look")
                } else { note("Finding where you are") }
            }
            .padding(20)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
        .onAppear { if model.circle.joined { compass.start() } }
        .onDisappear { compass.stop() }
        .onChange(of: compass.spot) { _, spot in if let spot { model.circle.placeSamples(near: spot) } }
    }
    private func note(_ text: String) -> some View {
        Text(text).font(.headline).foregroundStyle(.white).padding(12).background(Color.night, in: RoundedRectangle(cornerRadius: 12))
    }
}

private struct PlaceCard: View {
    var place: SharedPlace
    var direction: Direction
    var body: some View {
        HStack(spacing: 12) {
            if !direction.isClose {
                Image(systemName: "location.north.fill").font(.title2).foregroundStyle(Color.lamp)
                    .rotationEffect(.degrees(direction.relative ?? direction.bearing))
                    .frame(width: 60, height: 60).background(Color.night, in: Circle()).accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(direction.isClose ? "You are close" : place.title).font(.headline)
                Text(direction.isClose ? "\(place.title). Look around or ask, because the arrow stops here." : direction.words)
                Text(place.detail).bold()
            }
            .font(.callout)
            .foregroundStyle(place.medical ? Color.white : .night)
            .padding(14)
            .background(place.medical ? Color.signal : .white, in: RoundedRectangle(cornerRadius: 14))
        }
        .accessibilityElement(children: .combine)
    }
}

struct PlacesList: View {
    @Environment(AppModel.self) private var model
    @State private var compass = Compass()
    var body: some View {
        Page(title: "Shared places", subtitle: "Phone location cannot point at one door, so ask or check the bells.") {
            VStack(spacing: 0) {
                let places = SharedPlace.all(model.circle.state, now: model.circle.now)
                if places.isEmpty { Text(model.circle.joined ? "Nobody has shared a place right now." : "Join a circle to see shared places.") }
                ForEach(places) { place in
                    let words = compass.spot.map { Direction(from: $0, accuracy: compass.accuracy, heading: nil, to: place.spot) }
                        .map { $0.isClose ? "Close to you" : $0.words }
                    Row(title: place.title, detail: [words, place.detail].compactMap { $0 }.joined(separator: ". "))
                }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { if model.circle.joined { compass.start() } }
        .onDisappear { compass.stop() }
        .onChange(of: compass.spot) { _, spot in if let spot { model.circle.placeSamples(near: spot) } }
    }
}
