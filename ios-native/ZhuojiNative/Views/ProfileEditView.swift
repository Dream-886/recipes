import SwiftUI
import PhotosUI
import UIKit

struct ProfileEditView: View {
    @EnvironmentObject private var auth: AuthStore
    @Environment(\.dismiss) private var dismiss

    @State private var nick = ""
    @State private var title = ""
    @State private var avatarURL = ""
    @State private var avatarItem: PhotosPickerItem?
    @State private var pickedAvatar: UIImage?
    @State private var titles: [TitleItem] = []
    @State private var initialized = false
    @State private var saving = false
    @State private var errorText = ""

    var body: some View {
        ZStack {
            Theme.paper.ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    avatarSection
                    nameSection
                    titleSection
                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("个人资料")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(saving ? "保存中" : "保存") {
                    save()
                }
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Theme.accent)
                .disabled(saving)
            }
        }
        .task {
            if !initialized, let user = auth.user {
                initialized = true
                nick = user.nick
                title = user.title ?? ""
                avatarURL = user.avatar ?? ""
            }
            if let res: TitlesResponse = try? await APIClient.shared.get("/api/auth/titles") {
                titles = res.titles
            }
        }
        .onChange(of: avatarItem) { item in
            guard let item else { return }
            avatarItem = nil
            Task { @MainActor in
                if let data = try? await item.loadTransferable(type: Data.self),
                   let image = UIImage(data: data) {
                    pickedAvatar = image
                }
            }
        }
    }

    private var avatarSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("头像")
            PhotosPicker(selection: $avatarItem, matching: .images) {
                HStack(spacing: 14) {
                    avatarPreview
                    VStack(alignment: .leading, spacing: 4) {
                        Text("更换头像")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                        Text("从相册选一张")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Image(systemName: "chevron.right")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Theme.muted.opacity(0.5))
                }
                .padding(14)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private var avatarPreview: some View {
        ZStack {
            Theme.paperDeep
            if let pickedAvatar {
                Image(uiImage: pickedAvatar)
                    .resizable()
                    .scaledToFill()
            } else if !avatarURL.isEmpty, let url = APIClient.shared.avatarURL(avatarURL) {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFill()
                    default:
                        letterAvatar
                    }
                }
            } else {
                letterAvatar
            }
        }
        .frame(width: 64, height: 64)
        .clipShape(Circle())
        .overlay(Circle().stroke(Theme.line, lineWidth: 1))
    }

    private var letterAvatar: some View {
        Text(String((nick.isEmpty ? (auth.user?.displayName ?? "我") : nick).prefix(1)))
            .font(.system(size: 26, weight: .bold, design: .serif))
            .foregroundStyle(Theme.accent)
            .frame(width: 64, height: 64)
    }

    private var nameSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("名称")
            VStack(alignment: .leading, spacing: 8) {
                Text("昵称")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(Theme.muted)
                TextField("别人看到的名字", text: $nick)
                    .font(.system(size: 16))
                    .padding(.horizontal, 14)
                    .frame(height: 48)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .stroke(Theme.line, lineWidth: 1)
                    )
                Text("用户名：@\(auth.user?.username ?? "")（只读）")
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.muted)
            }
        }
    }

    private var titleSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("称号")
            VStack(spacing: 0) {
                titleRow(name: "", label: "不显示称号")
                ForEach(titles) { item in
                    Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 16)
                    titleRow(name: item.name, label: item.name)
                }
            }
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
        }
    }

    private func titleRow(name: String, label: String) -> some View {
        Button {
            title = title == name ? "" : name
        } label: {
            HStack {
                Text(label.isEmpty ? "未命名" : label)
                    .font(.system(size: 15))
                    .foregroundStyle(Theme.ink)
                Spacer()
                if title == name {
                    Image(systemName: "checkmark")
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(Theme.accent)
                }
            }
            .padding(.horizontal, 16)
            .frame(height: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func save() {
        if saving { return }
        saving = true
        errorText = ""
        Task { @MainActor in
            do {
                var finalAvatar = avatarURL
                if let pickedAvatar {
                    finalAvatar = try await APIClient.shared.uploadPhotoPair(
                        image: pickedAvatar,
                        fullMax: 640,
                        thumbMax: 640,
                        quality: 0.8
                    )
                    avatarURL = finalAvatar
                }
                _ = try await APIClient.shared.updateProfile(
                    nick: nick.trimmingCharacters(in: .whitespacesAndNewlines),
                    avatar: finalAvatar,
                    title: title
                )
                await auth.refreshMe()
                saving = false
                dismiss()
            } catch let error as APIClient.APIError {
                errorText = error.message
                saving = false
            } catch {
                errorText = "保存失败，稍后再试"
                saving = false
            }
        }
    }
}
