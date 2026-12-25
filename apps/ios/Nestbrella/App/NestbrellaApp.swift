import SwiftUI

@main
struct NestbrellaApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView().environment(model)
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scene
    @State private var shield = Shield()
    @State private var wasAway = true

    var body: some View {
        ZStack {
            switch model.phase {
            case .loading: Color.mist.ignoresSafeArea()
            case .setup: SetupView()
            case .ready: MainTabs()
            case .unreadable: UnreadableView()
            }
            // Covers the first frame, before the shield window exists.
            if model.lock.isLocked { Color.night.ignoresSafeArea() }
        }
        .tint(.night)
        .foregroundStyle(Color.night)
        .preferredColorScheme(.light)
        .onAppear { model.start() }
        .onChange(of: scene, initial: true) { _, now in
            if now == .background { wasAway = true; model.lock.lockIfEnabled() }
            shield.update(model, active: now == .active)
            guard now == .active else { return }
            model.refresh()
            // Only after being away, because the Face ID prompt itself makes the app inactive.
            if wasAway { wasAway = false; Task { await model.lock.unlock() } }
        }
        .onChange(of: model.lock.isLocked) { shield.update(model, active: scene == .active) }
        .alert("That could not be saved", isPresented: Bindable(model).saveFailed) {
            Button("Try again") { model.save() }
            Button("Not now", role: .cancel) {}
        } message: {
            Text("Your last change is still on screen, but it is not on the phone's storage yet. Check that the phone has free space.")
        }
    }
}

struct MainTabs: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        @Bindable var model = model
        TabView(selection: $model.tab) {
            TodayView().tabItem { Label("Today", systemImage: "house") }.tag(AppModel.Tab.today)
            SuppliesView().tabItem { Label("Supplies", systemImage: "archivebox") }.tag(AppModel.Tab.supplies)
            PlanView().tabItem { Label("Plan", systemImage: "doc.text") }.tag(AppModel.Tab.plan)
            CircleTab().tabItem { Label("Circle", systemImage: "circle.hexagongrid") }.tag(AppModel.Tab.circle)
        }
    }
}

/// Hides private lists while the app is locked or in the app switcher.
/// It has its own window, because sheets and full-screen views sit above the main one.
@MainActor
private final class Shield {
    private var window: UIWindow?

    func update(_ model: AppModel, active: Bool) {
        let locked = model.lock.isLocked
        guard locked || !active else { window?.isHidden = true; window = nil; return }
        if window == nil {
            guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return }
            scene.windows.forEach { $0.endEditing(true) }
            window = UIWindow(windowScene: scene)
            window?.windowLevel = .alert + 1
        }
        let cover = locked ? AnyView(LockView().environment(model)) : AnyView(PrivacyCover())
        window?.rootViewController = UIHostingController(rootView: cover)
        window?.isHidden = false
    }
}

private struct PrivacyCover: View {
    var body: some View {
        ZStack { Color.night.ignoresSafeArea(); BrandMark().frame(width: 96, height: 96) }
            .accessibilityHidden(true)
    }
}

private struct LockView: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        ZStack {
            Color.night.ignoresSafeArea()
            VStack(spacing: 24) {
                BrandMark().frame(width: 96, height: 96)
                Text("Nestbrella is locked").font(.heading(25)).foregroundStyle(.white)
                Button("Unlock") { Task { await model.lock.unlock() } }.buttonStyle(.lamp)
                if !model.vault.emergencyNumber.isEmpty { EmergencyCallButton() }
            }
            .padding(24)
        }
    }
}

private struct UnreadableView: View {
    @Environment(AppModel.self) private var model
    @State private var confirm = false
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Your saved plan could not be opened").font(.heading(28))
            Text("The key that unlocks it is missing or the file is damaged. This can happen after moving to a new phone. Nothing has been deleted.")
            Button("Try again") { model.start() }.buttonStyle(.night)
            Button("Start again with an empty plan") { confirm = true }.buttonStyle(.outline)
        }
        .padding(20)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(Color.mist)
        .confirmationDialog("Delete the saved plan and start again?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Delete and start again", role: .destructive) { model.eraseEverything() }
        }
    }
}
