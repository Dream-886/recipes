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
                background: Color(hex: "FBF9FA"),
                backgroundBottom: Color(hex: "F1EEF3"),
                paperDeep: Color(hex: "ECEEF2"),
                card: Color(hex: "FFFFFF"),
                cardStroke: Color(hex: "FFFFFF"),
                ink: Color(hex: "1B1D22"),
                muted: Color(hex: "7C8390"),
                line: Color(hex: "E7E9EE"),
                accent: Color(hex: "FF5A1A"),
                accentSoft: Color(hex: "FFE9DD"),
                danger: Color(hex: "E5483B"),
                cardShadow: Color.black.opacity(0.10)
            )
        case "glass":
            return SkinPalette(
                id: "glass",
                name: "暖橙玻璃",
                background: Color(hex: "FFFAF6"),
                backgroundBottom: Color(hex: "FFF2E7"),
                paperDeep: Color(hex: "FFEFE2"),
                card: Color(hex: "FFFDFB"),
                cardStroke: Color(hex: "FFFFFF"),
                ink: Color(hex: "2B211B"),
                muted: Color(hex: "8A7C72"),
                line: Color(hex: "F0E2D6"),
                accent: Color(hex: "FF6B1A"),
                accentSoft: Color(hex: "FFE8DC"),
                danger: Color(hex: "E04A3A"),
                cardShadow: Color(hex: "FF6B1A").opacity(0.10)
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
                            .fill(Color(hex: "FF6B1A").opacity(0.22))
                            .frame(width: 320, height: 320)
                            .blur(radius: 55)
                            .position(x: geo.size.width * 0.86, y: 70)
                        Circle()
                            .fill(Color(hex: "FFAA6E").opacity(0.16))
                            .frame(width: 280, height: 280)
                            .blur(radius: 60)
                            .position(x: geo.size.width * 0.04, y: geo.size.height * 0.38)
                    }
                }
            } else if palette.id == "pocket" {
                LinearGradient(
                    colors: [Color.white.opacity(0.7), Color.clear],
                    startPoint: .top,
                    endPoint: .center
                )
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
