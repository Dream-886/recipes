import Foundation
import SwiftUI

/// 当前生效的全站界面风格（paper 暖纸手记 / pocket 磨砂收纳 / glass 暖橙玻璃）。
/// 由管理员后台统一设置，原生版启动时从 /api/skin 读取；颜色随它切换，排版保持不变。
enum SkinState {
    static var current = "paper"
}

struct SkinPalette {
    let id: String
    let name: String
    let background: Color
    let backgroundBottom: Color
    let paperDeep: Color
    let card: Color
    let cardStroke: Color
    let ink: Color
    let muted: Color
    let line: Color
    let accent: Color
    let accentSoft: Color
    let danger: Color
    let cardShadow: Color
}

enum Theme {
    static var palette: SkinPalette {
        palette(for: SkinState.current)
    }

    static func palette(for id: String) -> SkinPalette {
        switch id {
        case "pocket":
            return SkinPalette(
                id: "pocket",
                name: "磨砂收纳",
                background: Color(hex: "EEF3FB"),
                backgroundBottom: Color(hex: "E0E8F4"),
                paperDeep: Color(hex: "DCE5F2"),
                card: Color.white.opacity(0.78),
                cardStroke: Color.white,
                ink: Color(hex: "182031"),
                muted: Color(hex: "66748B"),
                line: Color(hex: "D6DFEC"),
                accent: Color(hex: "FF5A1A"),
                accentSoft: Color(hex: "FFE0D1"),
                danger: Color(hex: "E5483B"),
                cardShadow: Color(hex: "1B2A4A").opacity(0.16)
            )
        case "glass":
            return SkinPalette(
                id: "glass",
                name: "暖橙玻璃",
                background: Color(hex: "FFF7EF"),
                backgroundBottom: Color(hex: "FFE2C6"),
                paperDeep: Color(hex: "FFDCC0"),
                card: Color.white.opacity(0.72),
                cardStroke: Color(hex: "FFE2CB"),
                ink: Color(hex: "3A2316"),
                muted: Color(hex: "9B7962"),
                line: Color(hex: "F2D2BA"),
                accent: Color(hex: "FF6212"),
                accentSoft: Color(hex: "FFDFC7"),
                danger: Color(hex: "E04A3A"),
                cardShadow: Color(hex: "FF6B1A").opacity(0.20)
            )
        default:
            return SkinPalette(
                id: "paper",
                name: "暖纸手记",
                background: Color(hex: "FAF5EC"),
                backgroundBottom: Color(hex: "F6EFE3"),
                paperDeep: Color(hex: "F3ECDF"),
                card: Color(hex: "FFFDF9"),
                cardStroke: Color(hex: "E7DFD3"),
                ink: Color(hex: "2B211B"),
                muted: Color(hex: "8A7C72"),
                line: Color(hex: "E7DFD3"),
                accent: Color(hex: "E85A12"),
                accentSoft: Color(hex: "F6E7D8"),
                danger: Color(hex: "D64A37"),
                cardShadow: Color.black.opacity(0.05)
            )
        }
    }

    static var paper: Color { palette.background }
    static var paperDeep: Color { palette.paperDeep }
    static var card: Color { palette.card }
    static var cardStroke: Color { palette.cardStroke }
    static var ink: Color { palette.ink }
    static var muted: Color { palette.muted }
    static var line: Color { palette.line }
    static var accent: Color { palette.accent }
    static var accentSoft: Color { palette.accentSoft }
    static var danger: Color { palette.danger }
    static var cardShadow: Color { palette.cardShadow }
}

/// 全站背景：暖纸是纯纸色，磨砂收纳是浅灰紫渐变，暖橙玻璃是奶白底 + 暖橙光球。
struct SkinBackground: View {
    var body: some View {
        let palette = Theme.palette
        ZStack {
            LinearGradient(
                colors: [palette.background, palette.backgroundBottom],
                startPoint: .top,
                endPoint: .bottom
            )
            if palette.id == "glass" {
                GeometryReader { geo in
                    ZStack {
                        Circle()
                            .fill(Color(hex: "FF7A2E").opacity(0.36))
                            .frame(width: 360, height: 360)
                            .blur(radius: 55)
                            .position(x: geo.size.width * 0.86, y: geo.size.height * 0.06)
                        Circle()
                            .fill(Color(hex: "FFB25E").opacity(0.30))
                            .frame(width: 300, height: 300)
                            .blur(radius: 55)
                            .position(x: geo.size.width * 0.04, y: geo.size.height * 0.42)
                        Circle()
                            .fill(Color(hex: "FF8A4C").opacity(0.18))
                            .frame(width: 280, height: 280)
                            .blur(radius: 60)
                            .position(x: geo.size.width * 0.9, y: geo.size.height * 0.8)
                    }
                }
            } else if palette.id == "pocket" {
                GeometryReader { geo in
                    ZStack {
                        Circle()
                            .fill(Color(hex: "AFC6F4").opacity(0.55))
                            .frame(width: 280, height: 280)
                            .blur(radius: 50)
                            .position(x: geo.size.width * 0.1, y: geo.size.height * 0.12)
                        Circle()
                            .fill(Color(hex: "D9C9FA").opacity(0.48))
                            .frame(width: 300, height: 300)
                            .blur(radius: 55)
                            .position(x: geo.size.width * 0.92, y: geo.size.height * 0.52)
                        Circle()
                            .fill(Color(hex: "FFD4BE").opacity(0.35))
                            .frame(width: 240, height: 240)
                            .blur(radius: 45)
                            .position(x: geo.size.width * 0.82, y: geo.size.height * 0.08)
                    }
                }
            }
        }
        .ignoresSafeArea()
    }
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
                    .stroke(Theme.cardStroke, lineWidth: 1)
            )
            .shadow(color: Theme.cardShadow, radius: 10, x: 0, y: 4)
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
