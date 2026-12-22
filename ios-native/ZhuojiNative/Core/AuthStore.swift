import Foundation
import SwiftUI

@MainActor
final class AuthStore: ObservableObject {
    @Published var ready = false
    @Published var user: ApiUser?
    @Published var stats: UserStats?
    @Published var regMode = "open"
    @Published var skin = "paper"
    @Published var nativeSkin = "paper" {
        didSet {
            UserDefaults.standard.set(nativeSkin, forKey: "zhuoji.nativeSkin")
            SkinState.current = nativeSkin
        }
    }
    @Published var shareStyle = "j"
    @Published var unread = 0
    @Published var updateInfo: AppUpdateInfo?
    @Published var showUpdate = false
    @Published var updateForced = false
    @Published var updateAlertText: String?

    private let api = APIClient.shared
    private var started = false

    init() {
        let cached = UserDefaults.standard.string(forKey: "zhuoji.nativeSkin") ?? "paper"
        nativeSkin = cached
        SkinState.current = cached
    }

    /// 从云端拉取全站原生皮肤（未登录也可读），失败时自动重试几次；成功会写进本地缓存。
    func reloadSkin() async {
        for attempt in 0..<3 {
            if let sk: SkinResponse = try? await api.get("/api/skin") {
                if let value = sk.nativeSkin, !value.isEmpty {
                    if nativeSkin != value { nativeSkin = value } else { SkinState.current = value }
                }
                if let share = sk.shareStyle, !share.isEmpty { shareStyle = share }
                return
            }
            if attempt < 2 { try? await Task.sleep(nanoseconds: 400_000_000) }
        }
    }

    func bootstrap() async {
        if started { return }
        started = true

        let mode: AuthModeResponse? = try? await api.get("/api/auth/mode")
        regMode = mode?.mode ?? "open"
        await reloadSkin()

        if TokenStore.shared.hasToken {
            await refreshMe(silent: true)
        }
        ready = true
    }

    func refreshMe(silent: Bool = false) async {
        do {
            let me: MeResponse = try await api.get("/api/auth/me")
            user = me.user
            stats = me.stats
        } catch let error as APIClient.APIError {
            if error.status == 401 {
                TokenStore.shared.token = nil
                user = nil
                stats = nil
            }
        } catch {
            // 保持现状，下次刷新再试
        }
    }


    func refreshUnread() async {
        guard TokenStore.shared.hasToken else {
            unread = 0
            return
        }
        if let res: UnreadResponse = try? await api.get("/api/notifications/count") {
            unread = max(0, res.unread ?? 0)
        }
    }

    static func compareVersion(_ a: String, _ b: String) -> Int {
        let pa = a.split(separator: ".").map { Int($0) ?? 0 }
        let pb = b.split(separator: ".").map { Int($0) ?? 0 }
        let n = max(pa.count, pb.count)
        for i in 0..<n {
            let x = i < pa.count ? pa[i] : 0
            let y = i < pb.count ? pb[i] : 0
            if x != y { return x > y ? 1 : -1 }
        }
        return 0
    }

    /// 拉取服务端版本配置：支持普通更新提示与强制更新。
    func checkUpdate(manual: Bool = false) async {
        guard let info: AppUpdateInfo = try? await api.loadAppUpdate() else {
            if manual { updateAlertText = "检查更新失败，稍后再试" }
            return
        }
        let current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        let newer = Self.compareVersion(info.latest, current) > 0
        let belowMin = info.min.map { Self.compareVersion(current, $0) < 0 } ?? false
        let forced = info.force == true || belowMin
        if newer || forced {
            updateInfo = info
            updateForced = forced
            showUpdate = true
        } else if manual {
            updateAlertText = "已是最新版本（v\(current)）"
        }
    }

    func login(username: String, password: String) async throws {
        let body = [
            "username": username.trimmingCharacters(in: .whitespacesAndNewlines),
            "password": password,
        ]
        let data: AuthResponse = try await api.post("/api/auth/login", body: body)
        await adopt(data)
    }

    /// 注册成功不直接进主页：先把恢复码展示给用户记下，再调用 adopt。
    func register(username: String, password: String, nick: String, code: String) async throws -> AuthResponse {
        var body: [String: String] = [
            "username": username.trimmingCharacters(in: .whitespacesAndNewlines),
            "password": password,
        ]
        let trimmedNick = nick.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedNick.isEmpty { body["nick"] = trimmedNick }
        let trimmedCode = code.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedCode.isEmpty { body["code"] = trimmedCode }
        return try await api.post("/api/auth/register", body: body)
    }

    /// 用恢复码重设密码：返回新 token 和新恢复码，由界面展示新恢复码后再 adopt。
    func recover(username: String, code: String, password: String) async throws -> AuthResponse {
        let body = [
            "username": username.trimmingCharacters(in: .whitespacesAndNewlines),
            "code": code.trimmingCharacters(in: .whitespacesAndNewlines),
            "password": password,
        ]
        return try await api.post("/api/auth/recover", body: body)
    }

    func adopt(_ data: AuthResponse) async {
        TokenStore.shared.token = data.token
        user = data.user
        await refreshMe(silent: true)
        await reloadSkin()
    }

    func logout() async {
        let _: OkResponse? = try? await api.postEmpty("/api/auth/logout")
        TokenStore.shared.token = nil
        user = nil
        stats = nil
        unread = 0
    }

    func loadPoints() async -> [PointsEntry] {
        if let res: PointsResponse = try? await api.get("/api/auth/points") {
            return res.list ?? []
        }
        return []
    }

    // MARK: 手机号验证码登录 / 绑定 / 注销账号
    func phoneSendCode(phone: String, purpose: String) async throws {
        let body = ["phone": phone, "purpose": purpose]
        let _: OkResponse = try await api.post("/api/auth/phone/send-code", body: body)
    }

    func phoneLogin(phone: String, code: String, invite: String = "") async throws {
        var body: [String: String] = ["phone": phone, "code": code]
        if !invite.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            body["inviteCode"] = invite.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let data: AuthResponse = try await api.post("/api/auth/phone/login", body: body)
        await adopt(data)
    }

    func phoneBind(phone: String, code: String) async throws {
        let body = ["phone": phone, "code": code]
        let _: OkResponse = try await api.post("/api/auth/phone/bind", body: body)
        await refreshMe()
    }

    func deleteAccount() async throws {
        let body = ["confirm": "注销"]
        let _: OkResponse = try await api.post("/api/auth/delete", body: body)
        TokenStore.shared.token = nil
        user = nil
        stats = nil
    }
}
