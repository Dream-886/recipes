import Foundation

struct AdminLimits: Codable {
    var register: Int?
    var login: Int?
    var recover: Int?
    var ai: Int?
    var photo: Int?

    enum CodingKeys: String, CodingKey {
        case register, login, recover, ai, photo
    }

    init(register: Int? = nil, login: Int? = nil, recover: Int? = nil, ai: Int? = nil, photo: Int? = nil) {
        self.register = register
        self.login = login
        self.recover = recover
        self.ai = ai
        self.photo = photo
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        register = try? c.decodeIfPresent(Int.self, forKey: .register)
        login = try? c.decodeIfPresent(Int.self, forKey: .login)
        recover = try? c.decodeIfPresent(Int.self, forKey: .recover)
        ai = try? c.decodeIfPresent(Int.self, forKey: .ai)
        photo = try? c.decodeIfPresent(Int.self, forKey: .photo)
    }
}

struct AdminSettings: Codable {
    let regMode: String?
    let regCode: String?
    let skin: String?
    let nativeSkin: String?
    let shareStyle: String?
    let imageModel: String?
    let aiCoverEnabled: Bool?
    let titles: [TitleItem]?
    let limits: AdminLimits?
    let appUpdate: AppUpdateInfo?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        regMode = try? c.decodeIfPresent(String.self, forKey: .regMode)
        regCode = try? c.decodeIfPresent(String.self, forKey: .regCode)
        skin = try? c.decodeIfPresent(String.self, forKey: .skin)
        nativeSkin = try? c.decodeIfPresent(String.self, forKey: .nativeSkin)
        shareStyle = try? c.decodeIfPresent(String.self, forKey: .shareStyle)
        imageModel = try? c.decodeIfPresent(String.self, forKey: .imageModel)
        aiCoverEnabled = try? c.decodeIfPresent(Bool.self, forKey: .aiCoverEnabled)
        titles = try? c.decodeIfPresent([TitleItem].self, forKey: .titles)
        limits = try? c.decodeIfPresent(AdminLimits.self, forKey: .limits)
        appUpdate = try? c.decodeIfPresent(AppUpdateInfo.self, forKey: .appUpdate)
    }

    enum CodingKeys: String, CodingKey {
        case regMode, regCode, skin, nativeSkin, shareStyle, imageModel, aiCoverEnabled, titles, limits, appUpdate
    }
}

struct AdminSettingsPatch: Encodable {
    var regMode: String? = nil
    var regCode: String? = nil
    var skin: String? = nil
    var nativeSkin: String? = nil
    var shareStyle: String? = nil
    var imageModel: String? = nil
    var aiCoverEnabled: Bool? = nil
    var limits: [String: Int]? = nil
    var appUpdate: AppUpdatePayload? = nil
}

struct AppUpdatePayload: Encodable {
    let latest: String
    let min: String
    let force: Bool
    let notes: [String]
    let androidUrl: String
    let iosUrl: String
}

struct CarouselResponse: Codable {
    let carousel: [CarouselSlide]?
}

struct CarouselSaveBody: Encodable {
    let carousel: [CarouselSlidePayload]
}

struct TitleAddBody: Encodable {
    let name: String
    let adminOnly: Bool
}

struct UsageStat: Codable {
    let calls: Int?
    let prompt: Int?
    let completion: Int?
    let total: Int?

    enum CodingKeys: String, CodingKey {
        case calls, prompt, completion, total
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        calls = try? c.decodeIfPresent(Int.self, forKey: .calls)
        prompt = try? c.decodeIfPresent(Int.self, forKey: .prompt)
        completion = try? c.decodeIfPresent(Int.self, forKey: .completion)
        total = try? c.decodeIfPresent(Int.self, forKey: .total)
    }
}

struct QuotaUsage: Codable {
    let today: UsageStat?
    let month: UsageStat?
    let all: UsageStat?
}

struct AdminQuotaCost: Codable {
    let paidTokens: Int?
    let input: Double?
    let output: Double?
    let total: Double?
    let currency: String?
    let unitCost: Double?
    let note: String?
}

struct AdminModelBill: Codable, Identifiable {
    let id: String
    let label: String?
    let kind: String?
    let model: String?
    let free: FreeQuota?
    let usage: QuotaUsage?
    let cost: AdminQuotaCost?
    let price: String?
}

struct FreeQuota: Codable {
    let total: Int?
    let used: Int?
    let remaining: Int?
}

struct AdminBalance: Codable {
    let available: Double?
    let cash: Double?
    let freeze: Double?
    let arrears: Double?

    enum CodingKeys: String, CodingKey {
        case available, cash, freeze, arrears
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        available = try? c.decodeIfPresent(Double.self, forKey: .available)
        cash = try? c.decodeIfPresent(Double.self, forKey: .cash)
        freeze = try? c.decodeIfPresent(Double.self, forKey: .freeze)
        arrears = try? c.decodeIfPresent(Double.self, forKey: .arrears)
    }
}

struct QuotaModelInfo: Codable {
    let model: String?
    let free: FreeQuota?
    let usage: QuotaUsage?
}

struct AdminQuotaModels: Codable {
    let pro: QuotaModelInfo?
    let lite: QuotaModelInfo?
}

struct AdminPricing: Codable {
    let input: Double?
    let output: Double?
}

struct AdminLiteQuota: Codable {
    let model: String?
    let enabled: Bool?
    let free: FreeQuota?
    let usage: QuotaUsage?
    let pricing: AdminPricing?
    let cost: AdminQuotaCost?
}

struct AdminQuota: Codable {
    let enabled: Bool?
    let configured: Bool?
    let balance: AdminBalance?
    let usage: QuotaUsage?
    let free: FreeQuota?
    let lite: AdminLiteQuota?
    let models: AdminQuotaModels?
    let dailyLimit: Int?
    let error: String?
    let model: String?
    let baseline: UsageStat?
    let arrears: Bool?
    let updatedAt: Double?
    let cost: AdminQuotaCost?
    let estimatedCostTotal: Double?
    let modelBills: [AdminModelBill]?
}

struct CoverModelInfo: Codable, Identifiable {
    let id: String
    let label: String
}

struct ImageQuotaModel: Codable, Identifiable {
    let id: String
    let label: String
    let model: String?
    let used: Int?
    let freeTotal: Int?
    let freeRemaining: Int?
    let billable: Int?
    let unitCost: Double?
    let cost: Double?
    let price: String?
}

struct ImageQuotaInfo: Codable {
    let imageModel: String?
    let models: [ImageQuotaModel]?
}

struct CoverItem: Codable, Identifiable {
    let id: String
    let title: String
    let hasCover: Bool?
}

struct AdminCoversResponse: Codable {
    let model: String?
    let aiCoverEnabled: Bool?
    let models: [CoverModelInfo]?
    let quota: ImageQuotaInfo?
    let items: [CoverItem]?
    let total: Int?
    let missing: Int?
    let covered: Int?
}

struct AdminCoverGenerateBody: Encodable {
    let recipeId: String
    let force: Bool
}

struct AdminGenerateCoverResponse: Codable {
    let ok: Bool?
    let recipe: Recipe?
    let skipped: Bool?
}

// 首页运营配置（推荐位 / 活动）
struct SiteRecommend: Codable {
    let enabled: Bool?
    let title: String?
    let text: String?
    let actionType: String?
    let actionValue: String?
    let startAt: Double?
    let endAt: Double?
}

struct SiteActivity: Codable {
    let enabled: Bool?
    let id: String?
    let title: String?
    let text: String?
    let buttonText: String?
    let actionType: String?
    let actionValue: String?
    let startAt: Double?
    let endAt: Double?
    let once: Bool?
}

struct CarouselSlide: Codable, Identifiable, Hashable {
    let id: String
    let enabled: Bool?
    let tag: String?
    let title: String?
    let subtitle: String?
    let content: String?
    let image: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        enabled = try? c.decodeIfPresent(Bool.self, forKey: .enabled)
        tag = try? c.decodeIfPresent(String.self, forKey: .tag)
        title = try? c.decodeIfPresent(String.self, forKey: .title)
        subtitle = try? c.decodeIfPresent(String.self, forKey: .subtitle)
        content = try? c.decodeIfPresent(String.self, forKey: .content)
        image = try? c.decodeIfPresent(String.self, forKey: .image)
    }

    init(id: String, enabled: Bool = true, tag: String = "", title: String = "", subtitle: String = "", content: String = "", image: String = "") {
        self.id = id; self.enabled = enabled; self.tag = tag; self.title = title; self.subtitle = subtitle; self.content = content; self.image = image
    }

    enum CodingKeys: String, CodingKey { case id, enabled, tag, title, subtitle, content, image }

    var isOn: Bool { enabled != false }
    var bodyText: String { content ?? "" }
}

struct SiteConfig: Codable {
    let recommend: SiteRecommend?
    let activity: SiteActivity?
    let carousel: [CarouselSlide]?
}

struct SiteConfigResponse: Codable {
    let siteConfig: SiteConfig?
}


struct SiteRecommendPayload: Encodable {
    let enabled: Bool
    let title: String
    let text: String
    let actionType: String
    let actionValue: String
    let startAt: Double
    let endAt: Double
}

struct SiteActivityPayload: Encodable {
    let enabled: Bool
    let title: String
    let text: String
    let buttonText: String
    let actionType: String
    let actionValue: String
    let startAt: Double
    let endAt: Double
    let once: Bool
}

struct CarouselSlidePayload: Encodable {
    let id: String
    let enabled: Bool
    let tag: String
    let title: String
    let subtitle: String
    let content: String
    let image: String
}

struct SiteConfigPayload: Encodable {
    let recommend: SiteRecommendPayload
    let activity: SiteActivityPayload
    let carousel: [CarouselSlidePayload]?
}

struct SiteConfigSaveBody: Encodable {
    let siteConfig: SiteConfigPayload
}

struct SiteConfigSaveResponse: Codable {
    let ok: Bool?
    let siteConfig: SiteConfig?
}
