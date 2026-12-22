import Foundation

private func flexInt<K: CodingKey>(_ container: KeyedDecodingContainer<K>, _ key: K) -> Int? {
    if let value = try? container.decode(Int.self, forKey: key) { return value }
    if let value = try? container.decode(Bool.self, forKey: key) { return value ? 1 : 0 }
    if let value = try? container.decode(String.self, forKey: key) { return Int(value) }
    return nil
}

private func flexDouble<K: CodingKey>(_ container: KeyedDecodingContainer<K>, _ key: K) -> Double? {
    if let value = try? container.decode(Double.self, forKey: key) { return value }
    if let value = try? container.decode(Int.self, forKey: key) { return Double(value) }
    if let value = try? container.decode(String.self, forKey: key) { return Double(value) }
    return nil
}

// ── AI 识别 / 抖音导入 / 配料反推 ────────────────────────

struct AiRecipePayload: Codable {
    let name: String?
    let desc: String?
    let serving: String?
    let time: String?
    let tags: [String]?
    let ingredients: [Ingredient]?
    let steps: [String]?
}

struct AiScanResponse: Codable {
    let ok: Bool?
    let recipe: AiRecipePayload?
}

struct AiImportSource: Codable {
    let author: String?
    let caption: String?
    let imageCount: Int?
}

struct AiImportResponse: Codable {
    let ok: Bool?
    let recipe: AiRecipePayload?
    let source: AiImportSource?
    let warnings: [String]?
}

struct FormulaAdditive: Codable {
    let name: String?
    let role: String?
    let homeAlternative: String?
}

struct FormulaNutrition: Codable {
    let labelBasis: String?
    let labelSodiumMg: Double?
    let saltEquivalentG: Double?
    let note: String?
}

struct FormulaExtra: Codable {
    let confidence: String?
    let additivePlan: [FormulaAdditive]?
    let nutritionCheck: FormulaNutrition?
    let caveats: [String]?
}

struct FormulaProduct: Codable {
    let name: String?
}

struct FormulaLabel: Codable {
    let product: FormulaProduct?
}

struct FormulaResponse: Codable {
    let ok: Bool?
    let versionLabel: String?
    let recipe: AiRecipePayload?
    let formula: FormulaExtra?
    let label: FormulaLabel?
    let warnings: [String]?
}

struct FormulaImage: Encodable {
    let image: String
    let mime: String
}

struct FormulaRequest: Encodable {
    let images: [FormulaImage]
    let version: String
}

// ── 个人资料 / 通知 ──────────────────────────────────────

struct TitleItem: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let adminOnly: Int?

    enum CodingKeys: String, CodingKey {
        case id, name
        case adminOnly = "admin_only"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        name = (try? c.decode(String.self, forKey: .name)) ?? ""
        adminOnly = flexInt(c, .adminOnly)
    }
}

struct TitlesResponse: Codable {
    let titles: [TitleItem]
}

struct ProfileUpdateResponse: Codable {
    let user: ApiUser?
}

struct NotificationItem: Codable, Identifiable {
    let id: String
    let kind: String?
    let title: String?
    let body: String?
    let createdAt: Double?
    var seen: Int?

    enum CodingKeys: String, CodingKey {
        case id, kind, title, body, seen
        case createdAt = "created_at"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        kind = try? c.decodeIfPresent(String.self, forKey: .kind)
        title = try? c.decodeIfPresent(String.self, forKey: .title)
        body = try? c.decodeIfPresent(String.self, forKey: .body)
        createdAt = flexDouble(c, .createdAt)
        seen = flexInt(c, .seen)
    }

    var isSeen: Bool { (seen ?? 0) != 0 }

    var kindLabel: String {
        switch kind {
        case "notice", "notice_repeat": return "公告"
        case "account": return "账号"
        case "like": return "点赞"
        case "follow": return "关注"
        case "activity": return "活动"
        default: return "系统"
        }
    }

    var iconName: String {
        switch kind {
        case "notice", "notice_repeat": return "megaphone"
        case "account": return "person"
        case "like": return "heart.fill"
        case "follow": return "person.badge.plus"
        case "activity": return "megaphone"
        default: return "gearshape"
        }
    }
}

struct NotificationsResponse: Codable {
    let list: [NotificationItem]
    let unread: Int?
}

struct UnreadResponse: Codable {
    let unread: Int?
}

// ── 管理员 ───────────────────────────────────────────────

struct AdminPending: Codable {
    let users: Int?
    let hidden: Int?
}

struct AdminDashToday: Codable {
    let newUsers: Int?
    let newRecipes: Int?
    let scans: Int?
}

struct AdminDashDay: Codable {
    let start: Double?
    let calls: Int?
}

struct AdminDashWeek: Codable {
    let active: Int?
    let days: [AdminDashDay]?
}

struct AdminDashMonth: Codable {
    let calls: Int?
    let tokens: Int?
}

struct AdminDashStorage: Codable {
    let photos: Int?
    let bytes: Double?
}

struct AdminModelDash: Codable {
    let model: String?
    let free: FreeQuota?
    let usage: QuotaUsage?
}

struct AdminOverview: Codable {
    let users: Int?
    let recipes: Int?
    let photos: Int?
    let pending: AdminPending?
    let today: AdminDashToday?
    let week: AdminDashWeek?
    let month: AdminDashMonth?
    let storage: AdminDashStorage?
    let aiPro: AdminModelDash?
    let aiLite: AdminModelDash?
    let aiImage: ImageQuotaInfo?
}

struct AdminUserRow: Codable, Identifiable {
    let id: String
    let username: String
    let nick: String
    let points: Int
    let role: String
    let status: Int
    let approved: Int
    let title: String
    let recipeCount: Int
    let avatar: String

    enum CodingKeys: String, CodingKey {
        case id, username, nick, points, role, status, approved, title, avatar
        case recipeCount = "recipe_count"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        username = (try? c.decode(String.self, forKey: .username)) ?? ""
        nick = (try? c.decode(String.self, forKey: .nick)) ?? ""
        points = flexInt(c, .points) ?? 0
        role = (try? c.decode(String.self, forKey: .role)) ?? "user"
        status = flexInt(c, .status) ?? 1
        approved = flexInt(c, .approved) ?? 1
        title = (try? c.decodeIfPresent(String.self, forKey: .title)) ?? ""
        recipeCount = flexInt(c, .recipeCount) ?? 0
        avatar = (try? c.decodeIfPresent(String.self, forKey: .avatar)) ?? ""
    }
}

struct AdminUsersResponse: Codable {
    let users: [AdminUserRow]
    let stats: AdminOverview?
}

struct AdminRecipeRow: Codable, Identifiable {
    let id: String
    let title: String
    let authorName: String
    let deleted: Int
    let updatedAt: Double?

    enum CodingKeys: String, CodingKey {
        case id, title, deleted
        case authorName = "author_name"
        case updatedAt = "updated_at"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        title = (try? c.decode(String.self, forKey: .title)) ?? "未命名菜谱"
        authorName = (try? c.decodeIfPresent(String.self, forKey: .authorName)) ?? ""
        deleted = flexInt(c, .deleted) ?? 0
        updatedAt = flexDouble(c, .updatedAt)
    }
}

struct AdminRecipesResponse: Codable {
    let recipes: [AdminRecipeRow]
    let stats: AdminOverview?
}

struct AuditLog: Codable, Identifiable {
    let id: String
    let actorName: String
    let action: String
    let target: String
    let detail: String
    let createdAt: Double?

    enum CodingKeys: String, CodingKey {
        case id, action, target, detail
        case actorName = "actor_name"
        case createdAt = "created_at"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        actorName = (try? c.decodeIfPresent(String.self, forKey: .actorName)) ?? ""
        action = (try? c.decodeIfPresent(String.self, forKey: .action)) ?? ""
        target = (try? c.decodeIfPresent(String.self, forKey: .target)) ?? ""
        detail = (try? c.decodeIfPresent(String.self, forKey: .detail)) ?? ""
        createdAt = flexDouble(c, .createdAt)
    }
}

struct AuditResponse: Codable {
    let logs: [AuditLog]
}

struct AdminUserPatchBody: Encodable {
    var status: Int? = nil
    var role: String? = nil
    var approved: Int? = nil
    var title: String? = nil
    var points: Int? = nil
    var username: String? = nil
    var password: String? = nil
}

struct CopyRecipeRequest: Encodable {
    let id: String
    let title: String
    let ingredients: [Ingredient]
    let steps: [String]
    let tags: [String]
    let notes: String
    let servings: String
    let time: String
    let imageIds: [String]
    let aiCover: String
    let copyOf: String
    let fromName: String
}

struct AdminRecipeFlagBody: Encodable {
    let deleted: Int
}

struct AdminNoticeBody: Encodable {
    let title: String
    let body: String
    let once: Bool
}

struct SaveRecipeRequest: Encodable {
    let id: String
    let title: String
    let ingredients: [Ingredient]
    let steps: [String]
    let tags: [String]
    let notes: String
    let servings: String
    let time: String
    let imageIds: [String]
    let createdAt: Double?
    let authorId: String
    let authorName: String
    let fromId: String
    let fromName: String
}

struct SaveRecipeResponse: Codable {
    let recipe: Recipe?
}
