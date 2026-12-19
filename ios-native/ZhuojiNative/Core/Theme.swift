import Foundation
import SwiftUI

enum Theme {
    static let paper = Color(hex: "FAF5EC")
    static let paperDeep = Color(hex: "F3ECDF")
    static let card = Color(hex: "FFFDF9")
    static let ink = Color(hex: "2B211B")
    static let muted = Color(hex: "8A7C72")
    static let line = Color(hex: "E7DFD3")
    static let accent = Color(hex: "E85A12")
    static let danger = Color(hex: "D64A37")
}

extension Color {
    init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&value)
        self.init(
            .sRGB,
            red: Double((value >> 16) & 0xFF) / 255.0,
            green: Double((value >> 8) & 0xFF) / 255.0,
            blue: Double(value & 0xFF) / 255.0,
            opacity: 1.0
        )
    }
}

struct WarmCardModifier: ViewModifier {
    var radius: CGFloat = 18
    var padding: CGFloat = 12

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
    }
}

extension View {
    func warmCard(radius: CGFloat = 18, padding: CGFloat = 12) -> some View {
        modifier(WarmCardModifier(radius: radius, padding: padding))
    }
}

struct SectionTitle: View {
    let title: String
    let detail: String?

    init(_ title: String, detail: String? = nil) {
        self.title = title
        self.detail = detail
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(.system(size: 21, weight: .bold, design: .serif))
                .foregroundStyle(Theme.ink)
            if let detail, !detail.isEmpty {
                Text(detail)
                    .font(.system(size: 13))
                    .foregroundStyle(Theme.muted)
            }
            Spacer()
        }
    }
}
