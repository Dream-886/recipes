import SwiftUI

@main
struct ZhuojiAdminApp: App {
    @StateObject private var auth = AuthStore()

    var body: some Scene {
        WindowGroup {
            AdminRootView()
                .environmentObject(auth)
                .preferredColorScheme(auth.nativeSkin == "obsidian" ? .dark : .light)
                .tint(Theme.accent)
        }
    }
}

struct AdminRootView: View {
    @EnvironmentObject private var auth: AuthStore
    @State private var username = ""
    @State private var password = ""
    @State private var busy = false
    @State private var errorText = ""

    var body: some View {
        ZStack {
            SkinBackground()
            if !auth.ready {
                ProgressView().tint(Theme.accent)
            } else if let user = auth.user {
                if user.admin == true {
                    NavigationStack {
                        AdminView()
                            .toolbar {
                                ToolbarItem(placement: .topBarLeading) {
                                    Button {
                                        Task { await auth.logout() }
                                    } label: {
                                        Text("退出")
                                            .font(.system(size: 14, weight: .medium))
                                            .foregroundStyle(Theme.accent)
                                            .contentShape(Rectangle())
                                    }
                                }
                            }
                    }
                } else {
                    VStack(spacing: 14) {
                        Image(systemName: "lock.shield")
                            .font(.system(size: 38, weight: .light))
                            .foregroundStyle(Theme.muted)
                        Text("当前账号不是管理员")
                            .font(.system(size: 18, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                        Text("@\\(user.username) 没有管理权限，请使用管理员账号登录。")
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.muted)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 30)
                        Button {
                            Task { await auth.logout() }
                        } label: {
                            Text("退出登录")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.onAccent)
                                .padding(.horizontal, 22)
                                .frame(height: 42)
                                .background(Theme.accent)
                                .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(FullHitButtonStyle())
                    }
                }
            } else {
                loginView
            }
            ToastOverlayView()
                .zIndex(200)
        }
        .task { await auth.bootstrap() }
    }

    private var loginView: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("灼记管理")
                        .font(.system(size: 32, weight: .heavy, design: .serif))
                        .tracking(-0.5)
                        .foregroundStyle(Theme.ink)
                    Text("管理员专用登录")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                }
                .padding(.top, 40)
                VStack(spacing: 0) {
                    TextField("管理员用户名", text: $username)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .font(.system(size: 15))
                        .padding(.horizontal, 14)
                        .frame(height: 50)
                    Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 14)
                    SecureField("密码", text: $password)
                        .font(.system(size: 15))
                        .padding(.horizontal, 14)
                        .frame(height: 50)
                }
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.line, lineWidth: 1))
                if !errorText.isEmpty {
                    Text(errorText)
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.danger)
                }
                Button {
                    submit()
                } label: {
                    Text(busy ? "登录中…" : "登录管理端")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .frame(maxWidth: .infinity)
                        .frame(height: 48)
                        .background(busy || username.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty ? Theme.muted.opacity(0.45) : Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(busy || username.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty)
            }
            .padding(.horizontal, 18)
            .padding(.bottom, 30)
        }
    }

    private func submit() {
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                try await auth.login(username: username, password: password)
                if auth.user?.admin != true {
                    errorText = "这个账号没有管理员权限"
                    await auth.logout()
                }
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "登录失败，检查一下网络"
            }
            busy = false
        }
    }
}
