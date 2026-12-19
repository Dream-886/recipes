import SwiftUI

/// 液态玻璃底栏：左下胶囊（菜谱 / 广场）+ 右下独立搜索圆钮，尺寸与网页版一致（胶囊 187×61、圆钮 61）。
struct WxDock: View {
    let active: RecipeScope
    let onSelect: (RecipeScope) -> Void
    let onSearch: () -> Void

    private var index: Int {
        active == .mine ? 0 : 1
    }

    var body: some View {
        HStack(alignment: .center) {
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(Color(hex: "000000").opacity(0.065))
                    .frame(width: 89.9, height: 53.7)
                    .offset(x: 3.8 + CGFloat(index) * 89.9, y: 0)
                HStack(spacing: 0) {
                    tabButton(.mine, icon: "books.vertical.fill", title: "菜谱")
                    tabButton(.square, icon: "square.grid.2x2.fill", title: "广场")
                }
            }
            .padding(3.8)
            .frame(height: 61.3)
            .background(GlassMaterial())
            .clipShape(Capsule())
            .overlay(
                Capsule()
                    .stroke(Color.white.opacity(0.7), lineWidth: 0.6)
            )
            .shadow(color: Color.black.opacity(0.12), radius: 14, x: 0, y: 8)

            Spacer()

            Button(action: onSearch) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(Theme.ink)
                    .frame(width: 61.3, height: 61.3)
                    .background(GlassMaterial())
                    .clipShape(Circle())
                    .overlay(Circle().stroke(Color.white.opacity(0.7), lineWidth: 0.6))
                    .shadow(color: Color.black.opacity(0.12), radius: 14, x: 0, y: 8)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("搜索菜谱")
        }
        .padding(.horizontal, 22)
        .padding(.bottom, 6)
    }

    private func tabButton(_ tab: RecipeScope, icon: String, title: String) -> some View {
        let isOn = active == tab
        return Button {
            onSelect(tab)
        } label: {
            VStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.system(size: tab == .mine ? 20 : 18, weight: isOn ? .semibold : .regular))
                Text(title)
                    .font(.system(size: 12, weight: isOn ? .semibold : .medium))
            }
            .foregroundStyle(isOn ? Theme.ink : Theme.muted)
            .frame(width: 89.9, height: 53.7)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

struct GlassMaterial: View {
    private var colors: [Color] {
        switch Theme.palette.id {
        case "pocket":
            return [
                Color.white.opacity(0.92),
                Color(hex: "E9F0FC").opacity(0.76),
                Color(hex: "D9E5F6").opacity(0.84),
            ]
        case "glass":
            return [
                Color.white.opacity(0.94),
                Color(hex: "FFF1E4").opacity(0.78),
                Color(hex: "FFE0C8").opacity(0.86),
            ]
        default:
            return [
                Color(hex: "FFFDF8").opacity(0.86),
                Color(hex: "FCF9F2").opacity(0.72),
                Color(hex: "F8F4EC").opacity(0.82),
            ]
        }
    }

    var body: some View {
        ZStack {
            Rectangle().fill(.ultraThinMaterial)
            LinearGradient(colors: colors, startPoint: .top, endPoint: .bottom)
        }
    }
}
