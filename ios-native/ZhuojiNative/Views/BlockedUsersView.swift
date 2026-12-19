import SwiftUI

struct BlockedUsersView: View {
    @State private var blocks: [BlockedUser] = []
    @State private var loading = true
    @State private var errorText = ""

    var body: some View {
        ZStack {
            SkinBackground()
            if loading {
                ProgressView().tint(Theme.accent)
            } else if blocks.isEmpty {
                Text(errorText.isEmpty ? "还没有拉黑任何人" : errorText)
                    .font(.system(size: 14))
                    .foregroundStyle(Theme.muted)
            } else {
                ScrollView {
                    VStack(spacing: 0) {
                        ForEach(Array(blocks.enumerated()), id: \.element.id) { index, item in
                            HStack(spacing: 10) {
                                Text(item.display)
                                    .font(.system(size: 15, weight: .medium))
                                    .foregroundStyle(Theme.ink)
                                Spacer()
                                Button("解除拉黑") {
                                    Task { @MainActor in
                                        do {
                                            try await APIClient.shared.unblockUser(item.userId)
                                            blocks.removeAll { $0.userId == item.userId }
                                        } catch let error as APIClient.APIError {
                                            errorText = error.message
                                        } catch {
                                            errorText = "操作失败，稍后再试"
                                        }
                                    }
                                }
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(Theme.accent)
                            }
                            .padding(.horizontal, 14)
                            .frame(height: 50)
                            if index < blocks.count - 1 {
                                Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 14)
                            }
                        }
                    }
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    .padding(16)
                }
            }
        }
        .navigationTitle("黑名单")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            do {
                blocks = try await APIClient.shared.loadBlocks()
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "加载失败，稍后再试"
            }
            loading = false
        }
    }
}
