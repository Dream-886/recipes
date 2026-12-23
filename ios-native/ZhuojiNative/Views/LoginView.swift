import SwiftUI

struct LoginView: View {
    @EnvironmentObject private var auth: AuthStore

    private enum Mode: Equatable {
        case login
        case register
        case phone
    }

    @State private var mode: Mode = .login
    @State private var username = ""
    @State private var password = ""
    @State private var nick = ""
    @State private var inviteCode = ""
    @State private var loading = false
    @State private var errorText = ""
    @State private var pendingAuth: AuthResponse?
    @State private var recoverCode: String?
    @State private var showRecover = false
    @State private var phone = ""
    @State private var smsCode = ""
    @State private var codeSent = false
    @State private var codeSending = false

    var body: some View {
        NavigationStack {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(spacing: 0) {
                    Spacer(minLength: 48)
                    Image("Logo")
                        .resizable()
                        .frame(width: 76, height: 76)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    Text("灼记")
                        .font(.system(size: 36, weight: .bold, design: .serif))
                        .foregroundStyle(Theme.ink)
                        .padding(.top, 14)
                    Text("百味配方\n一同共享")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.center)
                        .lineSpacing(4)
                        .padding(.top, 6)

                    modeSwitch
                        .padding(.top, 26)

                    VStack(spacing: 12) {
                        if mode == .phone {
                            field("手机号") {
                                TextField("11 位手机号", text: $phone)
                                    .keyboardType(.numberPad)
                                    .textContentType(.telephoneNumber)
                            }
                            HStack(spacing: 10) {
                                field("验证码") {
                                    TextField("6 位验证码", text: $smsCode)
                                        .keyboardType(.numberPad)
                                        .textContentType(.oneTimeCode)
                                }
                                Button {
                                    sendPhoneCode()
                                } label: {
                                    Text(codeSending ? "发送中…" : (codeSent ? "重新获取" : "获取验证码"))
                                        .font(.system(size: 13, weight: .semibold))
                                        .foregroundStyle(Theme.onAccent)
                                        .padding(.horizontal, 14)
                                        .frame(height: 48)
                                        .background(Theme.accent)
                                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                        .contentShape(Rectangle())
                                }
                                .disabled(codeSending)
                                .padding(.top, 18)
                            }
                            if codeSent {
                                Text("验证码已发送，10 分钟内有效")
                                    .font(.system(size: 12))
                                    .foregroundStyle(Theme.muted)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            if auth.regMode == "code" {
                                field("邀请码") {
                                    TextField("首次用手机号注册需要邀请码", text: $inviteCode)
                                        .textInputAutocapitalization(.characters)
                                        .autocorrectionDisabled()
                                }
                            }
                        } else {
                            field("用户名") {
                                TextField("你的用户名", text: $username)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                            }
                            if mode == .register {
                                field("昵称（可不填）") {
                                    TextField("别人看到的名字", text: $nick)
                                }
                            }
                            field("密码") {
                                SecureField("你的密码", text: $password)
                            }
                            if mode == .register && auth.regMode == "code" {
                                field("邀请码") {
                                    TextField("输入邀请码", text: $inviteCode)
                                        .textInputAutocapitalization(.characters)
                                        .autocorrectionDisabled()
                                }
                            }
                        }
                    }
                    .padding(.top, 16)

                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.top, 12)
                    }

                    Button(action: submit) {
                        HStack(spacing: 8) {
                            Spacer()
                            if loading {
                                ProgressView().tint(.white)
                            } else {
                                Text(mode == .login ? "登录" : (mode == .register ? "注册" : "登录 / 注册"))
                                    .font(.system(size: 16, weight: .semibold))
                            }
                            Spacer()
                        }
                        .frame(height: 52)
                        .foregroundStyle(Theme.onAccent)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .contentShape(Rectangle())
                    .disabled(loading)
                    .padding(.top, 18)

                    Button {
                        showRecover = true
                    } label: {
                        Text("用恢复码重设密码")
                            .font(.system(size: 13, weight: .medium))
                            .foregroundStyle(Theme.accent)
                            .contentShape(Rectangle())
                    }
                    .padding(.top, 16)

                    if mode == .register {
                        Text(registerHint)
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                            .padding(.top, 10)
                    }
                    HStack(spacing: 4) {
                        Button("《用户协议》") { openLegal("terms.html") }
                        Text("和")
                        Button("《隐私政策》") { openLegal("privacy.html") }
                    }
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.muted)
                    .padding(.top, 14)
                    Spacer(minLength: 40)
                }
                .padding(.horizontal, 24)
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .navigationDestination(isPresented: $showRecover) {
            RecoverView()
                .toolbar(.visible, for: .navigationBar)
        }
        .alert("请记下恢复码", isPresented: Binding(
            get: { recoverCode != nil },
            set: { if !$0 { recoverCode = nil } }
        )) {
            Button("我已记下") {
                let pending = pendingAuth
                pendingAuth = nil
                recoverCode = nil
                if let pending {
                    Task { await auth.adopt(pending) }
                }
            }
        } message: {
            Text("恢复码：\(recoverCode ?? "")\n忘记密码时可用它重设密码，请截图或抄下来。")
        }
        }
    }

    private var registerHint: String {
        switch auth.regMode {
        case "review": return "注册后需要管理员审核才能使用"
        case "code": return "需要邀请码才能注册"
        default: return ""
        }
    }

    private var modeSwitch: some View {
        HStack(spacing: 4) {
            modeButton(.login, title: "登录")
            modeButton(.register, title: "注册")
            modeButton(.phone, title: "手机号")
        }
        .padding(4)
        .background(Theme.paperDeep)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func modeButton(_ target: Mode, title: String) -> some View {
        Button {
            mode = target
            errorText = ""
        } label: {
            Text(title)
                .font(.system(size: 14, weight: mode == target ? .semibold : .regular))
                .foregroundStyle(mode == target ? Theme.ink : Theme.muted)
                .frame(maxWidth: .infinity)
                .frame(height: 36)
                .background(mode == target ? Theme.card : Color.clear)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        }
    }

    @ViewBuilder
    private func field<Content: View>(_ label: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(Theme.muted)
            content()
                .font(.system(size: 16))
                .padding(.horizontal, 14)
                .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
        }
    }

    private func openLegal(_ file: String) {
        if let url = URL(string: "https://app.aiyz.cloud/" + file) { UIApplication.shared.open(url) }
    }

    private func sendPhoneCode() {
        errorText = ""
        let raw = phone.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: " ", with: "")
        guard raw.count == 11 else { errorText = "请填 11 位手机号"; return }
        codeSending = true
        Task { @MainActor in
            do {
                try await auth.phoneSendCode(phone: raw, purpose: "login")
                codeSent = true
            } catch let error as APIClient.APIError { errorText = error.message }
            catch { errorText = "验证码发送失败，稍后再试" }
            codeSending = false
        }
    }

    private func submit() {
        errorText = ""
        if mode == .phone {
            let raw = phone.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: " ", with: "")
            guard raw.count == 11, smsCode.count == 6 else { errorText = "手机号 11 位、验证码 6 位都要填"; return }
            loading = true
            Task { @MainActor in
                do {
                    try await auth.phoneLogin(phone: raw, code: smsCode.trimmingCharacters(in: .whitespacesAndNewlines), invite: inviteCode)
                } catch let error as APIClient.APIError { errorText = error.message }
                catch { errorText = "操作失败，稍后再试" }
                loading = false
            }
            return
        }
        let name = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, !password.isEmpty else {
            errorText = "用户名和密码都要填"
            return
        }
        loading = true
        Task { @MainActor in
            do {
                if mode == .login {
                    try await auth.login(username: name, password: password)
                } else {
                    let data = try await auth.register(
                        username: name,
                        password: password,
                        nick: nick,
                        code: inviteCode
                    )
                    pendingAuth = data
                    recoverCode = data.recover ?? "（服务端未返回恢复码）"
                }
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "操作失败，稍后再试"
            }
            loading = false
        }
    }
}

struct RecoverView: View {
    @EnvironmentObject private var auth: AuthStore
    @Environment(\.dismiss) private var dismiss

    @State private var username = ""
    @State private var code = ""
    @State private var password = ""
    @State private var loading = false
    @State private var errorText = ""
    @State private var pendingAuth: AuthResponse?
    @State private var newCode: String?

    var body: some View {
        ZStack {
            SkinBackground()
            VStack(alignment: .leading, spacing: 14) {
                Text("用注册时给你的 6 位恢复码重设密码，成功后会自动登录并换一个新的恢复码。")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                    field("用户名") {
                        TextField("你的用户名", text: $username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                    field("恢复码") {
                        TextField("6 位恢复码", text: $code)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                    field("新密码") {
                        SecureField("至少 6 位", text: $password)
                    }
                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                    }
                    Button(action: submit) {
                        HStack {
                            Spacer()
                            if loading {
                                ProgressView().tint(.white)
                            } else {
                                Text("重设密码").font(.system(size: 16, weight: .semibold))
                            }
                            Spacer()
                        }
                        .frame(height: 50)
                        .foregroundStyle(Theme.onAccent)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                    }
                    .contentShape(Rectangle())
                    .disabled(loading)
                    .padding(.top, 6)
                    Spacer()
                }
                .padding(24)
            }
            .navigationTitle("用恢复码重设密码")
            .navigationBarTitleDisplayMode(.inline)
            .alert("新的恢复码", isPresented: Binding(
                get: { newCode != nil },
                set: { if !$0 { newCode = nil } }
            )) {
                Button("我已记下") {
                    let pending = pendingAuth
                    pendingAuth = nil
                    newCode = nil
                    dismiss()
                    if let pending {
                        Task { await auth.adopt(pending) }
                    }
                }
            } message: {
                Text("新恢复码：\(newCode ?? "")\n旧恢复码已失效，请重新记下这个新码。")
            }
    }

    @ViewBuilder
    private func field<Content: View>(_ label: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(Theme.muted)
            content()
                .font(.system(size: 16))
                .padding(.horizontal, 14)
                .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
        }
    }

    private func submit() {
        errorText = ""
        let name = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, !code.isEmpty, password.count >= 6 else {
            errorText = "用户名、恢复码都要填，新密码至少 6 位"
            return
        }
        loading = true
        Task { @MainActor in
            do {
                let data = try await auth.recover(username: name, code: code, password: password)
                pendingAuth = data
                newCode = data.recover ?? "（服务端未返回恢复码）"
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "操作失败，稍后再试"
            }
            loading = false
        }
    }
}
