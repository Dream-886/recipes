import Foundation
import SwiftUI
import UIKit

/// 当前生效的原生界面风格（paper 暖纸手记 / obsidian 墨夜鎏金 / scrapbook 水彩手账 / xstyle X 极简黑白）。
/// 由管理员在原生设置里统一选择（settings.native_skin），不影响网页端。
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
    let onAccent: Color
    let dockStroke: Color
    let dockLiquid: Color
    let glassColors: [Color]
}

enum Theme {
    static var palette: SkinPalette {
        palette(for: SkinState.current)
    }

    static func palette(for id: String) -> SkinPalette {
        switch id {
        case "obsidian":
            return SkinPalette(
                id: "obsidian",
                name: "墨夜鎏金",
                background: Color(hex: "0D0D0F"),
                backgroundBottom: Color(hex: "191511"),
                paperDeep: Color.white.opacity(0.08),
                card: Color.white.opacity(0.06),
                cardStroke: Color.white.opacity(0.10),
                ink: Color(hex: "F4EFE5"),
                muted: Color(hex: "A69C8C"),
                line: Color.white.opacity(0.10),
                accent: Color(hex: "E8B86A"),
                accentSoft: Color(hex: "E8B86A").opacity(0.18),
                danger: Color(hex: "E0574A"),
                cardShadow: Color.black.opacity(0.55),
                onAccent: Color(hex: "1A140C"),
                dockStroke: Color.white.opacity(0.12),
                dockLiquid: Color.white.opacity(0.10),
                glassColors: [
                    Color(hex: "2A2621").opacity(0.88),
                    Color(hex: "181512").opacity(0.86),
                    Color(hex: "100E0C").opacity(0.90),
                ]
            )
        case "scrapbook":
            return SkinPalette(
                id: "scrapbook",
                name: "水彩手账",
                background: Color(hex: "FBF4E6"),
                backgroundBottom: Color(hex: "F5EBD8"),
                paperDeep: Color(hex: "F5E7CF"),
                card: Color(hex: "FFF8EC"),
                cardStroke: Color(hex: "EADFC8"),
                ink: Color(hex: "3B3128"),
                muted: Color(hex: "8D7A66"),
                line: Color(hex: "E5D8C0"),
                accent: Color(hex: "E46A4A"),
                accentSoft: Color(hex: "FBE3D9"),
                danger: Color(hex: "D6553E"),
                cardShadow: Color(hex: "805A28").opacity(0.18),
                onAccent: Color.white,
                dockStroke: Color(hex: "8D7A66").opacity(0.28),
                dockLiquid: Color(hex: "E46A4A").opacity(0.16),
                glassColors: [
                    Color(hex: "FFFCF4").opacity(0.94),
                    Color(hex: "F9F0DF").opacity(0.88),
                    Color(hex: "F4E9D4").opacity(0.90),
                ]
            )
        case "xstyle":
            return SkinPalette(
                id: "xstyle",
                name: "X 极简黑白",
                background: Color(hex: "FFFFFF"),
                backgroundBottom: Color(hex: "FFFFFF"),
                paperDeep: Color(hex: "F7F9FA"),
                card: Color(hex: "FFFFFF"),
                cardStroke: Color(hex: "EFF3F4"),
                ink: Color(hex: "0F1419"),
                muted: Color(hex: "536471"),
                line: Color(hex: "EFF3F4"),
                accent: Color(hex: "1D9BF0"),
                accentSoft: Color(hex: "E8F5FE"),
                danger: Color(hex: "F4212E"),
                cardShadow: Color.black.opacity(0.04),
                onAccent: Color.white,
                dockStroke: Color(hex: "EFF3F4"),
                dockLiquid: Color(hex: "E8F5FE"),
                glassColors: [
                    Color.white.opacity(0.97),
                    Color.white.opacity(0.90),
                    Color.white.opacity(0.94),
                ]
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
                cardShadow: Color.black.opacity(0.05),
                onAccent: Color.white,
                dockStroke: Color.white.opacity(0.7),
                dockLiquid: Color.black.opacity(0.065),
                glassColors: [
                    Color(hex: "FFFDF8").opacity(0.86),
                    Color(hex: "FCF9F2").opacity(0.72),
                    Color(hex: "F8F4EC").opacity(0.82),
                ]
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
    static var onAccent: Color { palette.onAccent }
    static var dockStroke: Color { palette.dockStroke }
    static var dockLiquid: Color { palette.dockLiquid }
    static var glassColors: [Color] { palette.glassColors }
}

/// 全站背景，按当前原生皮肤切换。
struct SkinBackground: View {
    var body: some View {
        let palette = Theme.palette
        ZStack {
            if palette.id == "xstyle" {
                Color.white
            } else {
                LinearGradient(
                    colors: [palette.background, palette.backgroundBottom],
                    startPoint: .top,
                    endPoint: .bottom
                )
            }
            if palette.id == "obsidian" {
                GeometryReader { geo in
                    ZStack {
                        Circle()
                            .fill(Color(hex: "C9852E").opacity(0.38))
                            .frame(width: 300, height: 300)
                            .blur(radius: 55)
                            .position(x: geo.size.width * 0.86, y: 70)
                        Circle()
                            .fill(Color(hex: "7A4A1C").opacity(0.34))
                            .frame(width: 280, height: 280)
                            .blur(radius: 55)
                            .position(x: geo.size.width * 0.04, y: geo.size.height * 0.4)
                        Circle()
                            .fill(Color(hex: "E8B86A").opacity(0.2))
                            .frame(width: 260, height: 260)
                            .blur(radius: 60)
                            .position(x: geo.size.width * 0.9, y: geo.size.height * 0.78)
                    }
                }
            } else if palette.id == "scrapbook" {
                Canvas { context, size in
                    let spacing: CGFloat = 18
                    let shading = GraphicsContext.Shading.color(Color(hex: "8D7A66").opacity(0.16))
                    var y: CGFloat = 9
                    while y < size.height {
                        var x: CGFloat = 9
                        while x < size.width {
                            context.fill(
                                Path(ellipseIn: CGRect(x: x - 0.8, y: y - 0.8, width: 1.6, height: 1.6)),
                                with: shading
                            )
                            x += spacing
                        }
                        y += spacing
                    }
                }
                GeometryReader { geo in
                    ZStack {
                        Circle()
                            .fill(Color(hex: "FFD9C8").opacity(0.4))
                            .frame(width: 240, height: 240)
                            .blur(radius: 45)
                            .position(x: geo.size.width * 0.1, y: 90)
                        Circle()
                            .fill(Color(hex: "D9ECCF").opacity(0.38))
                            .frame(width: 260, height: 260)
                            .blur(radius: 50)
                            .position(x: geo.size.width * 0.9, y: geo.size.height * 0.55)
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


/// 原生克制动效（方案 A）：短时长、低弹性，系统开启「减弱动态效果」时退化为淡入淡出。
enum Motion {
    static var reduce: Bool { UIAccessibility.isReduceMotionEnabled }
    static var page: Animation { Animation.timingCurve(0.25, 0.8, 0.25, 1, duration: 0.26) }
    static var pill: Animation { Animation.timingCurve(0.25, 0.85, 0.3, 1, duration: 0.26) }
    static var sheet: Animation { Animation.timingCurve(0.25, 0.85, 0.3, 1, duration: 0.32) }
    static var soft: Animation { Animation.easeOut(duration: 0.26) }
    static var press: Animation { Animation.easeOut(duration: 0.16) }
    static var searchIn: AnyTransition {
        reduce ? .opacity : .asymmetric(
            insertion: .scale(scale: 0.94, anchor: .bottomTrailing).combined(with: .opacity),
            removal: .scale(scale: 0.96, anchor: .bottomTrailing).combined(with: .opacity)
        )
    }
}

/// 按钮按压缩小（0.985），松开弹回，用于卡片、标签、底栏和主要按钮。
struct PressableButtonStyle: ButtonStyle {
    var scale: CGFloat = 0.985
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(Rectangle())
            .scaleEffect(configuration.isPressed && !Motion.reduce ? scale : 1)
            .animation(Motion.press, value: configuration.isPressed)
    }
}

/// 与 .plain 一样不改变外观，但把整块按钮区域都纳入点击范围，避免只有文字能点。
struct FullHitButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(Rectangle())
    }
}
