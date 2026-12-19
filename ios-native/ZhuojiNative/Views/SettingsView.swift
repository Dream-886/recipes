import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var auth: AuthStore

    @State private var refreshing = false
    @State private var statusText = ""

    var body: some View {
        ZStack {
            Theme.paper.ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    VStack(alignment: .leading, spacing: 10) {
                        SectionTitle("关于")
                        VStack(spacing: 0) {
                            infoRow(label: "版本", value: AppInfo.version)
                            Divider().overlay(Theme.line)
                            infoRow(label: "构建", value: AppInfo.build)
                            Divider().overlay(Theme.line)
                            NavigationLink {
                                ChangelogView()
                            } label: {
                                HStack {
                                    Text("更新日志")
                                        .font(.system(size: 15))
                                        .foregroundStyle(Theme.ink)
                                    Spacer()
                                    Text("\(ZHUOJI_CHANGELOG.count) 个版本")
                                        .font(.system(size: 13))
                                        .foregroundStyle(Theme.muted)
                                    Image(systemName: "chevron.right")
                                        .font(.system(size: 12, weight: .semibold))
                                        .foregroundStyle(Theme.muted.opacity(0.5))
                                }
                                .padding(.horizontal, 14)
                                .frame(height: 50)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        SectionTitle("数据")
                        VStack(spacing: 0) {
                            Button {
                                refreshData()
                            } label: {
                                HStack {
                                    Text(refreshing ? "正在刷新…" : "刷新数据")
                                        .font(.system(size: 15, weight: .medium))
                                        .foregroundStyle(Theme.ink)
                                    Spacer()
                                    Image(systemName: "arrow.clockwise")
                                        .font(.system(size: 13))
                                        .foregroundStyle(Theme.accent)
                                }
                                .padding(.horizontal, 14)
                                .frame(height: 50)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .disabled(refreshing)
                        }
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )
                    }

                    if !statusText.isEmpty {
                        Text(statusText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.muted)
                            .frame(maxWidth: .infinity, alignment: .center)
                    }

                    VStack(spacing: 4) {
                        Text("灼记原生 · 预览版 \(AppInfo.versionText)")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                        Text("数据接口 api.aiyz.cloud")
                            .font(.system(size: 11))
                            .foregroundStyle(Theme.muted.opacity(0.75))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.top, 4)
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("设置")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
    }

    private func infoRow(label: String, value: String) -> some View {
        HStack {
            Text(label)
                .font(.system(size: 15))
                .foregroundStyle(Theme.ink)
            Spacer()
            Text(value)
                .font(.system(size: 14))
                .foregroundStyle(Theme.muted)
        }
        .padding(.horizontal, 14)
        .frame(height: 50)
    }

    private func refreshData() {
        if refreshing { return }
        refreshing = true
        statusText = ""
        Task { @MainActor in
            await auth.refreshMe()
            refreshing = false
            statusText = "已刷新"
        }
    }
}

struct ChangelogView: View {
    var body: some View {
        ZStack {
            Theme.paper.ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    ForEach(Array(ZHUOJI_CHANGELOG.enumerated()), id: \.element.id) { index, entry in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Text(entry.version)
                                    .font(.system(size: 19, weight: .bold, design: .serif))
                                    .foregroundStyle(Theme.ink)
                                if index == 0 {
                                    Text("当前版本")
                                        .font(.system(size: 10, weight: .semibold))
                                        .foregroundStyle(Theme.accent)
                                        .padding(.horizontal, 7)
                                        .frame(height: 20)
                                        .background(Theme.paperDeep)
                                        .clipShape(Capsule())
                                }
                                Spacer()
                                Text(entry.time)
                                    .font(.system(size: 11))
                                    .foregroundStyle(Theme.muted)
                            }
                            ForEach(Array(entry.items.enumerated()), id: \.offset) { _, item in
                                HStack(alignment: .top, spacing: 8) {
                                    Circle()
                                        .fill(Theme.muted.opacity(0.5))
                                        .frame(width: 4, height: 4)
                                        .padding(.top, 7)
                                    Text(item)
                                        .font(.system(size: 13))
                                        .lineSpacing(3)
                                        .foregroundStyle(Theme.muted)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("更新日志")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
    }
}
