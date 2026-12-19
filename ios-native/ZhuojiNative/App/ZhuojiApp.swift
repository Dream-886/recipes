import SwiftUI

@main
struct ZhuojiApp: App {
    @StateObject private var auth = AuthStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(auth)
                .preferredColorScheme(.light)
                .tint(Theme.accent)
        }
    }
}
