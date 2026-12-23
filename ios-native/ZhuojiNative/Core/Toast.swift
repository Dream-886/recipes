import SwiftUI
import UIKit

@MainActor
final class ToastCenter: ObservableObject {
    static let shared = ToastCenter()
    @Published var message: String?
    private var hideTask: Task<Void, Never>?

    private init() {}

    func show(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return }
        hideTask?.cancel()
        withAnimation(.easeOut(duration: 0.18)) { message = trimmed }
        let generator = UIImpactFeedbackGenerator(style: .light)
        generator.impactOccurred()
        hideTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            if Task.isCancelled { return }
            withAnimation(.easeIn(duration: 0.2)) { self.message = nil }
        }
    }
}

struct ToastOverlayView: View {
    @ObservedObject private var center = ToastCenter.shared

    var body: some View {
        ZStack {
            if let msg = center.message {
                Text(msg)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 11)
                    .background(Color.black.opacity(0.84), in: Capsule())
                    .shadow(color: .black.opacity(0.18), radius: 10, x: 0, y: 4)
                    .padding(.horizontal, 24)
                    .padding(.bottom, 30)
                    .transition(.opacity)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
        .allowsHitTesting(false)
    }
}
