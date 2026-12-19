import Foundation

final class APIClient {
    static let shared = APIClient()

    let baseURL = URL(string: "https://api.aiyz.cloud")!

    struct APIError: LocalizedError {
        let status: Int
        let message: String
        let code: String?
        let pending: Bool

        var errorDescription: String? { message }
    }

    private struct ErrorBody: Decodable {
        let error: String?
        let code: String?
        let pending: Bool?
    }

    private init() {}

    func get<T: Decodable>(_ path: String, timeout: TimeInterval = 20) async throws -> T {
        try await send(path, method: "GET", body: nil, timeout: timeout)
    }

    func post<T: Decodable, B: Encodable>(_ path: String, body: B, timeout: TimeInterval = 25) async throws -> T {
        let data = try JSONEncoder().encode(body)
        return try await send(path, method: "POST", body: data, timeout: timeout)
    }

    func postEmpty<T: Decodable>(_ path: String, timeout: TimeInterval = 20) async throws -> T {
        try await send(path, method: "POST", body: Data("{}".utf8), timeout: timeout)
    }

    func put<T: Decodable, B: Encodable>(_ path: String, body: B, timeout: TimeInterval = 30) async throws -> T {
        let data = try JSONEncoder().encode(body)
        return try await send(path, method: "PUT", body: data, timeout: timeout)
    }

    func delete<T: Decodable>(_ path: String, timeout: TimeInterval = 20) async throws -> T {
        try await send(path, method: "DELETE", body: nil, timeout: timeout)
    }

    /// 直接上传二进制（照片），与网页版 /api/photos 接口保持同一套协议。
    func uploadData(_ path: String, data: Data, contentType: String = "image/jpeg", timeout: TimeInterval = 30) async throws {
        guard let url = URL(string: baseURL.absoluteString + path) else {
            throw APIError(status: 0, message: "接口地址不对", code: "bad_url", pending: false)
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = timeout
        request.httpBody = data
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token = TokenStore.shared.token, !token.isEmpty {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        do {
            let (body, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw APIError(status: 0, message: "服务器没有正确响应", code: "bad_response", pending: false)
            }
            if (200..<300).contains(http.statusCode) { return }
            let parsed = try? JSONDecoder().decode(ErrorBody.self, from: body)
            throw APIError(
                status: http.statusCode,
                message: parsed?.error ?? "上传失败（\(http.statusCode)）",
                code: parsed?.code,
                pending: parsed?.pending ?? false
            )
        } catch let error as APIError {
            throw error
        } catch let error as URLError {
            if error.code == .timedOut {
                throw APIError(status: 504, message: "上传超时，网络好像不太稳", code: "timeout", pending: false)
            }
            throw APIError(status: 0, message: "连不上服务器，检查一下网络", code: "network", pending: false)
        }
    }

    private func send<T: Decodable>(_ path: String, method: String, body: Data?, timeout: TimeInterval) async throws -> T {
        guard let url = URL(string: baseURL.absoluteString + path) else {
            throw APIError(status: 0, message: "接口地址不对", code: "bad_url", pending: false)
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = timeout
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if let token = TokenStore.shared.token, !token.isEmpty {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw APIError(status: 0, message: "服务器没有正确响应", code: "bad_response", pending: false)
            }
            if (200..<300).contains(http.statusCode) {
                do {
                    return try JSONDecoder().decode(T.self, from: data)
                } catch {
                    throw APIError(status: http.statusCode, message: "返回数据格式不对", code: "decode", pending: false)
                }
            }
            let parsed = try? JSONDecoder().decode(ErrorBody.self, from: data)
            throw APIError(
                status: http.statusCode,
                message: parsed?.error ?? "请求失败（\(http.statusCode)）",
                code: parsed?.code,
                pending: parsed?.pending ?? false
            )
        } catch let error as APIError {
            throw error
        } catch let error as URLError {
            if error.code == .timedOut {
                throw APIError(status: 504, message: "等太久了", code: "timeout", pending: false)
            }
            throw APIError(status: 0, message: "连不上服务器，检查一下网络", code: "network", pending: false)
        } catch {
            throw APIError(status: 0, message: "请求失败，稍后再试", code: "unknown", pending: false)
        }
    }

    func photoURL(_ id: String, thumb: Bool) -> URL? {
        guard !id.isEmpty else { return nil }
        if id.hasPrefix("http://") || id.hasPrefix("https://") {
            if id.contains("/api/photos/ai") { return URL(string: id) }
            guard thumb else { return URL(string: id) }
            return URL(string: id + (id.contains("?") ? "&k=thumb" : "?k=thumb"))
        }
        let suffix = thumb ? "?k=thumb" : ""
        return URL(string: baseURL.absoluteString + "/api/photos/" + id + suffix)
    }

    func avatarURL(_ raw: String) -> URL? {
        guard !raw.isEmpty else { return nil }
        if raw.hasPrefix("http://") || raw.hasPrefix("https://") { return URL(string: raw) }
        if raw.hasPrefix("/") { return URL(string: baseURL.absoluteString + raw) }
        return URL(string: baseURL.absoluteString + "/api/photos/" + raw)
    }
}
