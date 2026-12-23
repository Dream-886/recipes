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
    @State private var phone = ""
    @State private var smsCode = ""
    @State private var codeSending = false
    @State private var codeSent = false
    @State private var binding = false

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    avatarSection
                    nameSection
                    titleSection
                    phoneSection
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
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button {
                    save()
                } label: {
                    Text(saving ? "保存中" : "保存")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.accent)
                        .contentShape(Rectangle())
                }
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
            .buttonStyle(FullHitButtonStyle())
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

    private var phoneSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("手机号")
            if let bound = auth.user?.phone, !bound.isEmpty {
                HStack {
                    Text(maskedPhone(bound))
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(Theme.ink)
                    Spacer()
                    Text("已绑定")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Theme.accent)
                }
                .padding(.horizontal, 14)
                .frame(height: 50)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.line, lineWidth: 1))
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    TextField("11 位手机号", text: $phone)
                        .keyboardType(.numberPad)
                        .font(.system(size: 16))
                        .padding(.horizontal, 14)
                        .frame(height: 48)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    HStack(spacing: 10) {
                        TextField("6 位验证码", text: $smsCode)
                            .keyboardType(.numberPad)
                            .font(.system(size: 16))
                            .padding(.horizontal, 14)
                            .frame(height: 48)
                            .background(Theme.card)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        Button {
                            sendBindCode()
                        } label: {
                            Text(codeSending ? "发送中…" : (codeSent ? "重新获取" : "获取验证码"))
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(Theme.onAccent)
                                .padding(.horizontal, 12)
                                .frame(height: 48)
                                .background(Theme.accent)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .contentShape(Rectangle())
                        }
                        .disabled(codeSending)
                    }
                    Button {
                        bindPhone()
                    } label: {
                        Text(binding ? "绑定中…" : "绑定手机号")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(Theme.onAccent)
                            .frame(maxWidth: .infinity)
                            .frame(height: 46)
                            .background(Theme.accent)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .contentShape(Rectangle())
                    }
                    .disabled(binding)
                }
            }
        }
    }

    private func maskedPhone(_ p: String) -> String {
        guard p.count == 11 else { return p }
        return String(p.prefix(3)) + "****" + String(p.suffix(4))
    }

    private func sendBindCode() {
        errorText = ""
        let raw = phone.trimmingCharacters(in: .whitespacesAndNewlines)
        guard raw.count == 11 else { errorText = "请填 11 位手机号"; return }
        codeSending = true
        Task { @MainActor in
            do { try await auth.phoneSendCode(phone: raw, purpose: "bind"); codeSent = true }
            catch let error as APIClient.APIError { errorText = error.message }
            catch { errorText = "验证码发送失败，稍后再试" }
            codeSending = false
        }
    }

    private func bindPhone() {
        errorText = ""
        let raw = phone.trimmingCharacters(in: .whitespacesAndNewlines)
        let code = smsCode.trimmingCharacters(in: .whitespacesAndNewlines)
        guard raw.count == 11, code.count == 6 else { errorText = "手机号 11 位、验证码 6 位都要填"; return }
        binding = true
        Task { @MainActor in
            do { try await auth.phoneBind(phone: raw, code: code); phone = ""; smsCode = ""; codeSent = false }
            catch let error as APIClient.APIError { errorText = error.message }
            catch { errorText = "绑定失败，稍后再试" }
            binding = false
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
        .buttonStyle(FullHitButtonStyle())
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
