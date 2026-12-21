import SwiftUI

struct FeedbackItem: Codable, Identifiable {
    let id: String
    let userId: String?
    let content: String
    let status: Int?
    let createdAt: Double?
    let handledAt: Double?
    let userNick: String?
    let username: String?

    var displayName: String {
        if let nick = userNick, !nick.isEmpty { return nick }
        if let username, !username.isEmpty { return "@\(username)" }
        return "用户"
    }

    var isHandled: Bool { (status ?? 0) == 1 }
}

struct FeedbackListResponse: Codable {
    let list: [FeedbackItem]?
}

private struct FeedbackErrorBody: Codable {
    let error: String?
}

struct FeedbackView: View {
    @Environment(\.dismiss) private var dismiss

    @State private var content = ""
    @State private var sending = false
    @State private var errorText = ""
    @State private var sent = false

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ZStack(alignment: .topLeading) {
                        TextEditor(text: $content)
                            .font(.system(size: 15))
                            .lineSpacing(4)
                            .scrollContentBackground(.hidden)
                            .frame(minHeight: 170)
                            .padding(10)
                            .background(Theme.card)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 16, style: .continuous)
                                    .stroke(Theme.line, lineWidth: 1)
                            )
                            .onChange(of: content) { value in
                                if value.count > 2000 { content = String(value.prefix(2000)) }
                                if sent { sent = false }
                            }
                        if content.isEmpty {
                            Text("写下你的意见或建议…")
                                .font(.system(size: 15))
                                .foregroundStyle(Theme.muted.opacity(0.75))
                                .padding(.horizontal, 15)
                                .padding(.vertical, 18)
                                .allowsHitTesting(false)
                        }
                    }
                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                    }
                    if sent {
                        Text("已提交反馈，谢谢你的建议！")
                            .font(.system(size: 13, weight: .medium))
                            .foregroundStyle(Theme.accent)
                    }
                    Button {
                        submit()
                    } label: {
                        HStack {
                            Spacer()
                            if sending {
                                ProgressView().tint(Theme.onAccent)
                            } else {
                                Text("提交反馈")
                                    .font(.system(size: 15, weight: .semibold))
                            }
                            Spacer()
                        }
                        .frame(height: 48)
                        .foregroundStyle(Theme.onAccent)
                        .background(sending ? Theme.muted.opacity(0.45) : Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(sending)
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("意见反馈")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func submit() {
        if sending { return }
        let text = content.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty {
            errorText = "先写点内容再提交"
            return
        }
        errorText = ""
        sending = true
        Task { @MainActor in
            do {
                let _: OkResponse = try await APIClient.shared.post("/api/feedback", body: ["content": text])
                content = ""
                sent = true
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "提交失败，稍后再试"
            }
            sending = false
        }
    }
}

struct FeedbackSettingsView: View {
    @State private var list: [FeedbackItem] = []
    @State private var loading = true
    @State private var busy = false
    @State private var errorText = ""

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                    }
                    if loading && list.isEmpty {
                        ProgressView().tint(Theme.accent)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 60)
                    } else if list.isEmpty {
                        Text("还没有收到反馈")
                            .font(.system(size: 14))
                            .foregroundStyle(Theme.muted)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 60)
                    } else {
                        SectionTitle("意见反馈", detail: "\(list.count) 条")
                        ForEach(list) { item in
                            feedbackCard(item)
                        }
                    }
                }
                .padding(16)
                .padding(.bottom, 28)
            }
            .refreshable { await load() }
        }
        .navigationTitle("意见反馈")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private func feedbackCard(_ item: FeedbackItem) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(item.displayName)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                Text(item.isHandled ? "已处理" : "未处理")
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(item.isHandled ? Theme.accent : Theme.muted)
                    .padding(.horizontal, 7)
                    .frame(height: 20)
                    .background(Theme.paperDeep)
                    .clipShape(Capsule())
                Spacer(minLength: 4)
                Text(timeText(item.createdAt))
                    .font(.system(size: 11))
                    .foregroundStyle(Theme.muted)
            }
            Text(item.content)
                .font(.system(size: 14))
                .lineSpacing(3)
                .foregroundStyle(Theme.ink)
            HStack(spacing: 8) {
                Button(item.isHandled ? "恢复未处理" : "标为已处理") {
                    setStatus(item, status: item.isHandled ? 0 : 1)
                }
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Theme.accent)
                .padding(.horizontal, 10)
                .frame(height: 30)
                .background(Theme.paperDeep)
                .clipShape(Capsule())
                .buttonStyle(.plain)
                .disabled(busy)
                Button("删除") {
                    delete(item)
                }
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Theme.danger)
                .padding(.horizontal, 10)
                .frame(height: 30)
                .background(Theme.paperDeep)
                .clipShape(Capsule())
                .buttonStyle(.plain)
                .disabled(busy)
                Spacer()
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private func timeText(_ at: Double?) -> String {
        guard let at, at > 0 else { return "" }
        let date = at > 10_000_000_000 ? Date(timeIntervalSince1970: at / 1000) : Date(timeIntervalSince1970: at)
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "M/d HH:mm"
        return formatter.string(from: date)
    }

    private func load() async {
        do {
            let res: FeedbackListResponse = try await APIClient.shared.get("/api/admin/feedback")
            list = res.list ?? []
            errorText = ""
        } catch let error as APIClient.APIError {
            errorText = error.message
        } catch {
            errorText = "反馈加载失败，稍后再试"
        }
        loading = false
    }

    private func setStatus(_ item: FeedbackItem, status: Int) {
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let _: OkResponse = try await APIClient.shared.post("/api/admin/feedback/\(item.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? item.id)", body: ["status": status])
                await load()
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "操作失败，稍后再试"
            }
            busy = false
        }
    }

    private func delete(_ item: FeedbackItem) {
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let _: OkResponse = try await APIClient.shared.delete("/api/admin/feedback/\(item.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? item.id)")
                await load()
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "删除失败，稍后再试"
            }
            busy = false
        }
    }
}
