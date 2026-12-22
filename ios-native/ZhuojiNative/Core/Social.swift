import Foundation

struct SocialUser: Codable, Identifiable, Hashable {
    var id: String
    var username: String
    var nick: String
    var avatar: String?
    var title: String?
    var level: Int?
    var levelName: String?
    var points: Int?
    var tone: String?
    var recipes: Int?
    var likes: Int?
    var followers: Int?
    var following: Int?
    var isFollowing: Bool?
    var isMe: Bool?

    enum CodingKeys: String, CodingKey {
        case id, username, nick, avatar, title, level, levelName, points, tone
        case recipes, likes, followers, following, isFollowing, isMe
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        username = (try? c.decode(String.self, forKey: .username)) ?? ""
        nick = (try? c.decode(String.self, forKey: .nick)) ?? ""
        avatar = try? c.decodeIfPresent(String.self, forKey: .avatar)
        title = try? c.decodeIfPresent(String.self, forKey: .title)
        level = try? c.decodeIfPresent(Int.self, forKey: .level)
        levelName = try? c.decodeIfPresent(String.self, forKey: .levelName)
        points = try? c.decodeIfPresent(Int.self, forKey: .points)
        tone = try? c.decodeIfPresent(String.self, forKey: .tone)
        recipes = try? c.decodeIfPresent(Int.self, forKey: .recipes)
        likes = try? c.decodeIfPresent(Int.self, forKey: .likes)
        followers = try? c.decodeIfPresent(Int.self, forKey: .followers)
        following = try? c.decodeIfPresent(Int.self, forKey: .following)
        isFollowing = try? c.decodeIfPresent(Bool.self, forKey: .isFollowing)
        isMe = try? c.decodeIfPresent(Bool.self, forKey: .isMe)
    }

    var displayName: String {
        if !nick.isEmpty { return nick }
        if !username.isEmpty { return username }
        return "用户"
    }

    var initial: String {
        String(displayName.prefix(1))
    }
}

struct SocialProfileResponse: Codable {
    let user: SocialUser
    let recipes: [Recipe]?
}

struct PeopleResponse: Codable {
    let list: [SocialUser]?
    let total: Int?
}

struct FollowToggleResponse: Codable {
    let following: Bool?
    let followers: Int?
}

struct LikeToggleResponse: Codable {
    let liked: Bool?
    let likes: Int?
}

struct AppUpdateInfo: Codable {
    let latest: String
    let min: String?
    let force: Bool?
    let notes: [String]?
    let androidUrl: String?
    let iosUrl: String?

    enum CodingKeys: String, CodingKey {
        case latest, min, force, notes, androidUrl, iosUrl
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        latest = (try? c.decode(String.self, forKey: .latest)) ?? ""
        min = try? c.decodeIfPresent(String.self, forKey: .min)
        force = try? c.decodeIfPresent(Bool.self, forKey: .force)
        notes = try? c.decodeIfPresent([String].self, forKey: .notes)
        androidUrl = try? c.decodeIfPresent(String.self, forKey: .androidUrl)
        iosUrl = try? c.decodeIfPresent(String.self, forKey: .iosUrl)
    }
}

private func socialPath(_ id: String) -> String {
    id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
}

extension APIClient {
    func socialProfile(userId: String) async throws -> SocialProfileResponse {
        try await get("/api/users/\(socialPath(userId))")
    }

    func toggleFollow(userId: String) async throws -> FollowToggleResponse {
        try await postEmpty("/api/users/\(socialPath(userId))/follow")
    }

    func loadFollowers(userId: String) async throws -> [SocialUser] {
        let res: PeopleResponse = try await get("/api/users/\(socialPath(userId))/followers")
        return res.list ?? []
    }

    func loadFollowing(userId: String) async throws -> [SocialUser] {
        let res: PeopleResponse = try await get("/api/users/\(socialPath(userId))/following")
        return res.list ?? []
    }

    func toggleRecipeLike(recipeId: String) async throws -> LikeToggleResponse {
        try await postEmpty("/api/recipes/\(socialPath(recipeId))/like")
    }

    func loadAppUpdate() async throws -> AppUpdateInfo {
        try await get("/api/app/update", timeout: 8)
    }

    func reportUser(userId: String, reason: String, detail: String) async throws {
        let _: OkResponse = try await post("/api/users/\(socialPath(userId))/report", body: ["reason": reason, "detail": detail])
    }

    func loadAdminCarousel() async throws -> [CarouselSlide] {
        let res: CarouselResponse = try await get("/api/admin/carousel")
        return res.carousel ?? []
    }

    func saveAdminCarousel(_ slides: [CarouselSlidePayload]) async throws -> [CarouselSlide] {
        let res: CarouselResponse = try await post("/api/admin/carousel", body: CarouselSaveBody(carousel: slides))
        return res.carousel ?? []
    }
}
