import Foundation

/// 预览期先把登录 token 放在 UserDefaults，后续接正式版时会挪进 Keychain。
final class TokenStore {
    static let shared = TokenStore()

    private let key = "zhuoji.native.token"

    var token: String? {
        get { UserDefaults.standard.string(forKey: key) }
        set {
            if let newValue, !newValue.isEmpty {
                UserDefaults.standard.set(newValue, forKey: key)
            } else {
                UserDefaults.standard.removeObject(forKey: key)
            }
        }
    }

    var hasToken: Bool {
        !(token ?? "").isEmpty
    }
}
