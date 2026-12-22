import UIKit

extension APIClient {
    /// 上传一张照片的大图和缩略图，返回可直接存进菜谱 imageIds 的地址。
    func uploadPhotoPair(image: UIImage, fullMax: CGFloat = 1600, thumbMax: CGFloat = 480, quality: CGFloat = 0.78) async throws -> String {
        guard let full = ImageTools.jpeg(image, maxSide: fullMax, quality: quality) else {
            throw APIError(status: 0, message: "照片压缩失败，换一张试试", code: "image", pending: false)
        }
        let key = ImageTools.randomKey()
        try await uploadData("/api/photos?key=\(key)", data: full)
        if let thumb = ImageTools.jpeg(image, maxSide: thumbMax, quality: 0.7) {
            try? await uploadData("/api/photos?key=\(key)&k=thumb", data: thumb)
        }
        return baseURL.absoluteString + "/api/photos/\(key)"
    }

    /// 识别单张照片。豆包视觉模型通常要 30–55 秒，前端等到 90 秒。
    func aiScan(base64: String) async throws -> AiScanResponse {
        try await post("/api/ai/scan", body: ["image": base64, "mime": "image/jpeg"], timeout: 90)
    }

    /// 抖音图文链接导入：后端抓图集再交给豆包读图，前端等 120 秒。
    func aiImport(text: String) async throws -> AiImportResponse {
        try await post("/api/ai/import", body: ["text": text], timeout: 120)
    }

    /// 配料表反推料汁：最多 3 张图 + 版本（home 家庭厨房版 / factory 工厂版），等 130 秒。
    func aiFormula(images: [String], version: String) async throws -> FormulaResponse {
        let request = FormulaRequest(
            images: images.map { FormulaImage(image: $0, mime: "image/jpeg") },
            version: version
        )
        return try await post("/api/ai/formula", body: request, timeout: 130)
    }

    func saveRecipe(_ request: SaveRecipeRequest, timeout: TimeInterval = 60) async throws -> Recipe? {
        let path = "/api/recipes/" + request.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!
        let res: SaveRecipeResponse = try await put(path, body: request, timeout: timeout)
        return res.recipe
    }

    /// 从广场复制一道别人的菜谱到自己的菜谱库（不加积分）。
    func copyRecipe(_ recipe: Recipe) async throws -> Recipe? {
        let id = UUID().uuidString
        let request = CopyRecipeRequest(
            id: id,
            title: recipe.title,
            ingredients: recipe.ingredients,
            steps: recipe.steps,
            tags: recipe.tags,
            notes: recipe.notes,
            servings: recipe.servings,
            time: recipe.time,
            imageIds: recipe.imageIds,
            aiCover: recipe.aiCover,
            copyOf: recipe.id,
            fromName: recipe.authorName
        )
        let path = "/api/recipes/" + id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!
        let res: SaveRecipeResponse = try await put(path, body: request)
        return res.recipe
    }

    func deleteRecipe(id: String) async throws {
        let path = "/api/recipes/" + id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!
        let _: OkResponse = try await delete(path)
    }

    /// 为无图菜谱生成 / 重新生成一张 AI 封面（Seedream，最多等 110 秒）。
    func requestAiCover(recipeId: String, timeout: TimeInterval = 110) async throws -> Recipe? {
        let path = "/api/recipes/" + recipeId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)! + "/ai-cover"
        let res: AdminGenerateCoverResponse = try await postEmpty(path, timeout: timeout)
        return res.recipe
    }

    func updateProfile(nick: String, avatar: String, title: String) async throws -> ApiUser? {
        let body = ["nick": nick, "avatar": avatar, "title": title]
        let res: ProfileUpdateResponse = try await post("/api/auth/profile", body: body)
        return res.user
    }
}

// MARK: - UGC 内容治理
struct BlockedUser: Codable, Identifiable {
    let userId: String
    let nick: String?
    let username: String?
    var id: String { userId }
    var display: String {
        if let n = nick, !n.isEmpty { return n }
        if let u = username, !u.isEmpty { return "@\(u)" }
        return userId
    }
}

struct BlocksResponse: Codable { let blocks: [BlockedUser] }
struct ReportActionResponse: Codable { let ok: Bool? }

extension APIClient {
    func reportRecipe(id: String, reason: String, detail: String) async throws {
        let path = "/api/recipes/" + (id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id) + "/report"
        let _: ReportActionResponse = try await post(path, body: ["reason": reason, "detail": detail])
    }

    func loadBlocks() async throws -> [BlockedUser] {
        let res: BlocksResponse = try await get("/api/blocks")
        return res.blocks
    }

    func blockUser(_ userId: String) async throws {
        let _: ReportActionResponse = try await post("/api/blocks", body: ["userId": userId])
    }

    func unblockUser(_ userId: String) async throws {
        let path = "/api/blocks/" + (userId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? userId)
        let _: ReportActionResponse = try await delete(path)
    }
}

struct ContentReport: Codable, Identifiable {
    let id: String
    let recipeId: String?
    let recipeTitle: String?
    let authorName: String?
    let reporterNick: String?
    let reporterUsername: String?
    let targetType: String?
    let targetName: String?
    let reply: String?
    let repliedAt: Double?
    let reason: String
    let detail: String?
    let status: Int?
    let createdAt: Double?

    enum CodingKeys: String, CodingKey {
        case id, recipeId, recipeTitle, authorName, reporterNick, reporterUsername, targetType, targetName, reply, repliedAt, reason, detail, status, createdAt
    }

    var isUserReport: Bool { targetType == "user" }
    var targetTitle: String {
        if isUserReport { return "举报用户：" + ((targetName ?? "").isEmpty ? "用户" : (targetName ?? "")) }
        return recipeTitle ?? "（菜谱已删除）"
    }
}

struct ReportsResponse: Codable {
    let reports: [ContentReport]
    let pending: Int?
}

extension APIClient {
    func loadAdminReports() async throws -> ReportsResponse {
        try await get("/api/admin/reports")
    }
    func handleAdminReport(id: String, action: String, hideRecipe: Bool, reply: String = "") async throws {
        let path = "/api/admin/reports/" + (id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id)
        let _: ReportActionResponse = try await post(path, body: ReportHandleBody(action: action, hideRecipe: hideRecipe, reply: reply))
    }
}

struct ReportHandleBody: Encodable {
    let action: String
    let hideRecipe: Bool
    let reply: String
}
