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

    var body: some View {
        ZStack {
            switch model.phase {
            case .loading: Color.mist.ignoresSafeArea()
            case .setup: SetupView()
            case .ready: MainTabs()
            case .unreadable: UnreadableView()
            }
            if model.lock.isLocked { LockView() }
            // Keeps private lists out of the app switcher picture.
            if scene != .active { PrivacyCover() }
        }
        .tint(.night)
        .foregroundStyle(Color.night)
        .preferredColorScheme(.light)
        .onAppear { model.start() }
        .onChange(of: scene) { _, now in
            if now == .active { model.refresh() }
            if now == .background { model.lock.lockIfEnabled() }
        }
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
        .task { await model.lock.unlock() }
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
