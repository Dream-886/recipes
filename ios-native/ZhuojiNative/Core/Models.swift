import Foundation

struct ApiUser: Codable, Identifiable {
    let id: String
    var username: String
    var nick: String
    var avatar: String?
    var points: Int?
    var admin: Bool?
    var approved: Bool?
    var title: String?
    var level: Int?
    var levelName: String?
    var levelFloor: Int?
    var nextAt: Int?
    var nextName: String?
    var tone: String?
    var phone: String?
    var createdAt: Double?

    enum CodingKeys: String, CodingKey {
        case id, username, nick, avatar, points, admin, approved, title
        case level, levelName, levelFloor, nextAt, nextName, tone, phone, createdAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        username = (try? c.decode(String.self, forKey: .username)) ?? ""
        nick = (try? c.decode(String.self, forKey: .nick)) ?? ""
        avatar = try? c.decodeIfPresent(String.self, forKey: .avatar)
        points = try? c.decodeIfPresent(Int.self, forKey: .points)
        admin = try? c.decodeIfPresent(Bool.self, forKey: .admin)
        approved = try? c.decodeIfPresent(Bool.self, forKey: .approved)
        title = try? c.decodeIfPresent(String.self, forKey: .title)
        level = try? c.decodeIfPresent(Int.self, forKey: .level)
        levelName = try? c.decodeIfPresent(String.self, forKey: .levelName)
        levelFloor = try? c.decodeIfPresent(Int.self, forKey: .levelFloor)
        nextAt = try? c.decodeIfPresent(Int.self, forKey: .nextAt)
        nextName = try? c.decodeIfPresent(String.self, forKey: .nextName)
        tone = try? c.decodeIfPresent(String.self, forKey: .tone)
        createdAt = try? c.decodeIfPresent(Double.self, forKey: .createdAt)
        phone = try? c.decodeIfPresent(String.self, forKey: .phone)
    }

    var displayName: String {
        if !nick.isEmpty { return nick }
        if !username.isEmpty { return username }
        return "我"
    }

    var initial: String {
        String(displayName.prefix(1))
    }
}

struct PointsEntry: Codable, Identifiable, Hashable {
    let delta: Int
    let reason: String
    let refId: String?
    let createdAt: Double

    var id: String { "\(createdAt)-\(reason)-\(delta)" }

    enum CodingKeys: String, CodingKey {
        case delta, reason
        case refId = "ref_id"
        case createdAt = "created_at"
    }

    var reasonText: String {
        switch reason {
        case "register": return "注册"
        case "daily": return "每日打开"
        case "recipe", "recipe.add": return "添加菜谱"
        case "rich": return "完整菜谱奖励"
        case "admin": return "管理员调整"
        default: return reason
        }
    }
}

struct UserStats: Codable {
    var mine: Int?
    var total: Int?
    var recent: [PointsEntry]?
}

struct Ingredient: Codable, Hashable {
    var name: String
    var amount: String
    var group: String

    enum CodingKeys: String, CodingKey {
        case name, amount, group
    }

    init(name: String, amount: String, group: String = "") {
        self.name = name
        self.amount = amount
        self.group = group
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = (try? c.decode(String.self, forKey: .name)) ?? ""
        amount = (try? c.decode(String.self, forKey: .amount)) ?? ""
        let rawGroup = (try? c.decodeIfPresent(String.self, forKey: .group)) ?? ""
        group = IngredientGroup.isValid(rawGroup) ? rawGroup : ""
    }
}

struct Recipe: Codable, Identifiable, Hashable {
    let id: String
    var title: String
    var ingredients: [Ingredient]
    var steps: [String]
    var tags: [String]
    var notes: String
    var servings: String
    var time: String
    var imageIds: [String]
    var aiCover: String
    var createdAt: Double?
    var updatedAt: Double?
    var authorId: String
    var authorName: String
    var fromId: String
    var fromName: String
    var likes: Int
    var liked: Bool

    enum CodingKeys: String, CodingKey {
        case id, title, ingredients, steps, tags, notes, servings, time
        case imageIds, aiCover, createdAt, updatedAt
        case authorId, authorName, fromId, fromName, likes, liked
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        title = (try? c.decode(String.self, forKey: .title)) ?? "未命名菜谱"
        ingredients = (try? c.decodeIfPresent([Ingredient].self, forKey: .ingredients)) ?? []
        steps = (try? c.decodeIfPresent([String].self, forKey: .steps)) ?? []
        tags = (try? c.decodeIfPresent([String].self, forKey: .tags)) ?? []
        notes = (try? c.decodeIfPresent(String.self, forKey: .notes)) ?? ""
        servings = (try? c.decodeIfPresent(String.self, forKey: .servings)) ?? ""
        time = (try? c.decodeIfPresent(String.self, forKey: .time)) ?? ""
        imageIds = (try? c.decodeIfPresent([String].self, forKey: .imageIds)) ?? []
        aiCover = (try? c.decodeIfPresent(String.self, forKey: .aiCover)) ?? ""
        createdAt = try? c.decodeIfPresent(Double.self, forKey: .createdAt)
        updatedAt = try? c.decodeIfPresent(Double.self, forKey: .updatedAt)
        authorId = (try? c.decodeIfPresent(String.self, forKey: .authorId)) ?? ""
        authorName = (try? c.decodeIfPresent(String.self, forKey: .authorName)) ?? ""
        fromId = (try? c.decodeIfPresent(String.self, forKey: .fromId)) ?? ""
        fromName = (try? c.decodeIfPresent(String.self, forKey: .fromName)) ?? ""
        likes = (try? c.decodeIfPresent(Int.self, forKey: .likes)) ?? 0
        liked = (try? c.decodeIfPresent(Bool.self, forKey: .liked)) ?? false
    }

    var coverId: String? {
        if let first = imageIds.first, !first.isEmpty { return first }
        if !aiCover.isEmpty { return aiCover }
        return nil
    }
}

struct AuthResponse: Codable {
    let token: String
    let user: ApiUser
    let recover: String?
}

struct MeResponse: Codable {
    let user: ApiUser
    let stats: UserStats?
}

struct RecipesResponse: Codable {
    let recipes: [Recipe]
}

struct AuthModeResponse: Codable {
    let mode: String
}

struct SkinResponse: Codable {
    let skin: String
    let nativeSkin: String?
    let shareStyle: String?
}

struct OkResponse: Codable {
    let ok: Bool?
}

struct PointsResponse: Codable {
    let points: Int?
    let list: [PointsEntry]?
}

struct NoticeItem: Codable, Identifiable {
    let id: String
    let kind: String?
    let title: String?
    let body: String?
    let createdAt: Double?

    enum CodingKeys: String, CodingKey {
        case id, kind, title, body
        case createdAt = "created_at"
    }
}

struct NoticeResponse: Codable {
    let notice: NoticeItem?
}
