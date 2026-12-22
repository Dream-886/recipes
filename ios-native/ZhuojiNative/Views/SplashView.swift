import SwiftUI

/// 启动页：按后台原生风格显示暖纸手记（默认）或墨夜鎏金开屏。
/// 暖纸：竖排「一餐一味 / 尽在灼记」+「手记本味 · 好好吃饭」；
/// 墨夜鎏金：竖排「灶火不熄 / 手记常新」+「今日下厨 · 记一笔」。
struct SplashView: View {
    var skinId: String = "paper"

    @State private var col1: CGFloat = 0
    @State private var col2: CGFloat = 0
    @State private var meta: CGFloat = 0
    @State private var line: CGFloat = 0
    @State private var brand: CGFloat = 0

    private var dark: Bool { skinId == "obsidian" }
    private var ink: Color { dark ? Color(hex: "F4EFE5") : Color(hex: "2B211B") }
    private var accent: Color { dark ? Color(hex: "E8B86A") : Color(hex: "E85A12") }
    private var subline: Color { dark ? Color(hex: "8F8474") : Color(hex: "9A8A7B") }
    private var pillColors: [Color] {
        dark ? [Color(hex: "EBC27A"), Color(hex: "C18A3A")] : [Color(hex: "F49A66"), Color(hex: "E85A12")]
    }
    private var pillForeground: Color { dark ? Color(hex: "20150A") : .white }

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height
            ZStack {
                background(w: w, h: h)
                SplashLines(dark: dark)
                    .frame(width: w, height: h)
                VStack(spacing: 0) {
                    headline
                        .padding(.top, h * (154.0 / 844.0))
                    metaBlock
                        .padding(.top, 34)
                    Spacer(minLength: 0)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                brandBlock
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                    .padding(.bottom, h * (74.0 / 844.0))
            }
            .frame(width: w, height: h)
        }
        .ignoresSafeArea()
        .onAppear(perform: startEntrance)
    }

    @ViewBuilder
    private func background(w: CGFloat, h: CGFloat) -> some View {
        if dark {
            RadialGradient(
                gradient: Gradient(stops: [
                    .init(color: Color(hex: "2B1C11"), location: 0.0),
                    .init(color: Color(hex: "17120F"), location: 0.45),
                    .init(color: Color(hex: "0C0B0B"), location: 1.0)
                ]),
                center: UnitPoint(x: 0.22, y: 1.0),
                startRadius: 0,
                endRadius: max(w, h) * 0.96
            )
            .background(Color(hex: "0C0B0B"))
        } else {
            RadialGradient(
                gradient: Gradient(stops: [
                    .init(color: Color(hex: "FFE4D5"), location: 0.0),
                    .init(color: Color(hex: "FDF4E8"), location: 0.40),
                    .init(color: Color(hex: "FAF2E2"), location: 1.0)
                ]),
                center: UnitPoint(x: 0.82, y: 0.14),
                startRadius: 0,
                endRadius: w * 1.35
            )
            .background(Color(hex: "FAF2E2"))
        }
    }

    private var headline: some View {
        HStack(alignment: .top, spacing: 15) {
            verticalColumn(dark ? "手记常新" : "尽在灼记")
                .padding(.top, 47)
                .opacity(col2)
                .offset(y: (1 - col2) * 14)
            verticalColumn(dark ? "灶火不熄" : "一餐一味")
                .opacity(col1)
                .offset(y: (1 - col1) * 14)
        }
    }

    private func verticalColumn(_ text: String) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(text.enumerated()), id: \.offset) { _, ch in
                Text(String(ch))
                    .font(.system(size: 46, weight: .heavy, design: .serif))
                    .foregroundStyle(ink)
                    .frame(width: 50, height: 51.5)
            }
        }
    }

    private var metaBlock: some View {
        VStack(spacing: 4) {
            HStack(spacing: 8) {
                HStack(spacing: 6) {
                    Image(systemName: dark ? "flame" : "book.closed")
                        .font(.system(size: 13, weight: .bold))
                    Text(dark ? "今日下厨" : "手记本味")
                        .font(.system(size: 15, weight: .bold))
                        .tracking(0.2)
                }
                .foregroundStyle(pillForeground)
                .padding(.leading, 10)
                .padding(.trailing, 14)
                .frame(height: 36)
                .background(
                    LinearGradient(colors: pillColors, startPoint: .topLeading, endPoint: .bottomTrailing)
                )
                .clipShape(Capsule())
                .shadow(color: accent.opacity(dark ? 0.28 : 0.32), radius: 8, x: 0, y: 4)

                Text(dark ? "记一笔" : "好好吃饭")
                    .font(.system(size: 18, weight: .heavy))
                    .tracking(0.2)
                    .foregroundStyle(accent)
            }
            SplashSwoosh()
                .trim(from: 0, to: line)
                .stroke(accent, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                .frame(width: 180, height: 24)
        }
        .opacity(meta)
        .offset(y: (1 - meta) * 10)
    }

    private var brandBlock: some View {
        VStack(spacing: 11) {
            HStack(spacing: 9) {
                Image("Logo")
                    .resizable()
                    .interpolation(.high)
                    .frame(width: 42, height: 42)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .stroke(Color.white.opacity(dark ? 0.18 : 0.0), lineWidth: 1)
                    )
                    .shadow(color: dark ? .clear : Color.black.opacity(0.18), radius: 9, x: 0, y: 5)
                Text("灼记")
                    .font(.system(size: 23, weight: .bold, design: .serif))
                    .tracking(1.2)
                    .foregroundStyle(ink)
            }
            Text("手记本味 · 灶火与家常")
                .font(.system(size: 10.5, weight: .medium))
                .tracking(1.8)
                .foregroundStyle(subline)
        }
        .opacity(brand)
        .offset(y: (1 - brand) * 10)
    }

    private func startEntrance() {
        if Motion.reduce {
            col1 = 1
            col2 = 1
            meta = 1
            line = 1
            brand = 1
            return
        }
        DispatchQueue.main.async {
            withAnimation(.timingCurve(0.2, 0.7, 0.2, 1, duration: 0.8).delay(0.02)) { col1 = 1 }
            withAnimation(.timingCurve(0.2, 0.7, 0.2, 1, duration: 0.8).delay(0.14)) { col2 = 1 }
            withAnimation(.timingCurve(0.2, 0.7, 0.2, 1, duration: 0.65).delay(0.42)) { meta = 1 }
            withAnimation(.timingCurve(0.3, 0.7, 0.2, 1, duration: 0.65).delay(0.55)) { line = 1 }
            withAnimation(.timingCurve(0.2, 0.7, 0.2, 1, duration: 0.65).delay(0.58)) { brand = 1 }
        }
    }
}

/// 参考图同款的手绘感下划线。
private struct SplashSwoosh: Shape {
    func path(in rect: CGRect) -> Path {
        let sx = rect.width / 180
        let sy = rect.height / 24
        var p = Path()
        p.move(to: CGPoint(x: 5 * sx, y: 14 * sy))
        p.addCurve(
            to: CGPoint(x: 98 * sx, y: 11 * sy),
            control1: CGPoint(x: 38 * sx, y: 8 * sy),
            control2: CGPoint(x: 68 * sx, y: 6 * sy)
        )
        p.addCurve(
            to: CGPoint(x: 111 * sx, y: 19 * sy),
            control1: CGPoint(x: 112 * sx, y: 13 * sy),
            control2: CGPoint(x: 122 * sx, y: 18 * sy)
        )
        p.addCurve(
            to: CGPoint(x: 62 * sx, y: 14 * sy),
            control1: CGPoint(x: 96 * sx, y: 21 * sy),
            control2: CGPoint(x: 80 * sx, y: 16 * sy)
        )
        p.addCurve(
            to: CGPoint(x: 175 * sx, y: 8 * sy),
            control1: CGPoint(x: 98 * sx, y: 13 * sy),
            control2: CGPoint(x: 138 * sx, y: 11 * sy)
        )
        return p
    }
}

/// 开屏背景的横向细线，与设计稿保持同一组坐标（以 390×844 为基准）。
private struct SplashLines: View {
    let dark: Bool

    var body: some View {
        Canvas { context, size in
            let sx = size.width / 390
            let sy = size.height / 844
            let base = dark ? Color(hex: "E8B86A") : Color(hex: "E85A12")
            let baseAlpha: Double = dark ? 0.12 * 0.9 : 0.11
            var y = 56
            while y < 660 {
                let op: Double
                if y < 260 {
                    op = 0.95
                } else if y < 470 {
                    op = 0.55
                } else {
                    op = 0.28
                }
                let x1: CGFloat
                if y < 160 {
                    x1 = 40
                } else if y < 300 {
                    x1 = 10
                } else if y < 470 {
                    x1 = 150
                } else {
                    x1 = 215
                }
                var path = Path()
                path.move(to: CGPoint(x: x1 * sx, y: CGFloat(y) * sy))
                path.addLine(to: CGPoint(x: size.width, y: CGFloat(y) * sy))
                context.stroke(path, with: .color(base.opacity(baseAlpha * op)), lineWidth: max(0.8, sx))
                y += 8
            }
        }
        .allowsHitTesting(false)
    }
}
