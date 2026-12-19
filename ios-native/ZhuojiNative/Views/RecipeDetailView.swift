import SwiftUI

struct RecipeDetailView: View {
    @EnvironmentObject private var auth: AuthStore
    @Environment(\.dismiss) private var dismiss

    let recipe: Recipe
    let onChange: () -> Void

    @State private var editorTarget: EditorTarget?
    @State private var showDeleteConfirm = false
    @State private var deleting = false
    @State private var alertText = ""

    init(recipe: Recipe, onChange: @escaping () -> Void = {}) {
        self.recipe = recipe
        self.onChange = onChange
    }

    private var canEdit: Bool {
        guard let myId = auth.user?.id else { return false }
        return recipe.authorId == myId || recipe.authorId.isEmpty
    }

    var body: some View {
        ZStack {
            Theme.paper.ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    hero
                    titleBlock
                    if !recipe.ingredients.isEmpty {
                        ingredientsBlock
                    }
                    if !recipe.steps.isEmpty {
                        stepsBlock
                    }
                    if !recipe.notes.isEmpty {
                        notesBlock
                    }
                    if !recipe.fromName.isEmpty {
                        Text("参考自 \(recipe.fromName)")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 32)
            }
        }
        .navigationTitle("菜谱详情")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                if canEdit {
                    Menu {
                        Button {
                            editorTarget = EditorTarget(draft: RecipeDraft.from(recipe: recipe))
                        } label: {
                            Label("编辑菜谱", systemImage: "square.and.pencil")
                        }
                        Button(role: .destructive) {
                            showDeleteConfirm = true
                        } label: {
                            Label("删除菜谱", systemImage: "trash")
                        }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                    }
                }
            }
        }
        .sheet(item: $editorTarget) { target in
            EditorView(draft: target.draft) {
                onChange()
                dismiss()
            }
        }
        .confirmationDialog("确定删除这道菜谱？", isPresented: $showDeleteConfirm, titleVisibility: .visible) {
            Button("删除", role: .destructive) {
                deleteRecipe()
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("删除后菜谱广场和列表里都不再显示。")
        }
        .alert("提示", isPresented: Binding(
            get: { !alertText.isEmpty },
            set: { if !$0 { alertText = "" } }
        )) {
            Button("知道了", role: .cancel) {}
        } message: {
            Text(alertText)
        }
    }

    private func deleteRecipe() {
        if deleting { return }
        deleting = true
        Task { @MainActor in
            do {
                try await APIClient.shared.deleteRecipe(id: recipe.id)
                deleting = false
                onChange()
                dismiss()
            } catch let error as APIClient.APIError {
                deleting = false
                alertText = error.message
            } catch {
                deleting = false
                alertText = "删除失败，稍后再试"
            }
        }
    }

    private var hero: some View {
        Group {
            if let cover = recipe.coverId {
                RecipePhoto(id: cover, thumb: false, title: recipe.title)
            } else {
                ZStack {
                    Theme.paperDeep
                    Text(String(recipe.title.prefix(1)))
                        .font(.system(size: 72, weight: .bold, design: .serif))
                        .foregroundStyle(Theme.muted)
                }
            }
        }
        .frame(height: 210)
        .frame(maxWidth: .infinity)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
        .padding(.top, 8)
    }

    private var titleBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(recipe.title)
                .font(.system(size: 27, weight: .bold, design: .serif))
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: 8) {
                if !recipe.time.isEmpty {
                    metaChip(icon: "clock", text: recipe.time)
                }
                if !recipe.servings.isEmpty {
                    metaChip(icon: "person.2", text: recipe.servings)
                }
                metaChip(icon: "list.number", text: "\(recipe.steps.count) 步")
            }

            if !recipe.tags.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(recipe.tags, id: \.self) { tag in
                            Text(tag)
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(Theme.accent)
                                .padding(.horizontal, 10)
                                .frame(height: 26)
                                .background(Theme.paperDeep)
                                .clipShape(Capsule())
                        }
                    }
                }
            }

            if !recipe.authorName.isEmpty {
                Text("作者 · \(recipe.authorName)")
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.muted)
            }
        }
    }

    private func metaChip(icon: String, text: String) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 11))
            Text(text)
                .font(.system(size: 12))
                .lineLimit(1)
        }
        .foregroundStyle(Theme.muted)
        .padding(.horizontal, 10)
        .frame(height: 28)
        .background(Theme.card)
        .clipShape(Capsule())
        .overlay(Capsule().stroke(Theme.line, lineWidth: 1))
    }

    private var ingredientsBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("食材", detail: "\(recipe.ingredients.count) 种")
            VStack(spacing: 0) {
                ForEach(Array(recipe.ingredients.enumerated()), id: \.offset) { index, item in
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        Text(item.name)
                            .font(.system(size: 15))
                            .foregroundStyle(Theme.ink)
                        Spacer(minLength: 8)
                        Text(item.amount.isEmpty ? "—" : item.amount)
                            .font(.system(size: 14))
                            .foregroundStyle(item.amount.isEmpty ? Theme.muted : Theme.ink)
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 11)
                    if index < recipe.ingredients.count - 1 {
                        Rectangle()
                            .fill(Theme.line)
                            .frame(height: 1)
                            .padding(.leading, 14)
                    }
                }
            }
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
        }
    }

    private var stepsBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("做法", detail: "\(recipe.steps.count) 步")
            VStack(spacing: 10) {
                ForEach(Array(recipe.steps.enumerated()), id: \.offset) { index, step in
                    HStack(alignment: .top, spacing: 12) {
                        Text("\(index + 1)")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(.white)
                            .frame(width: 24, height: 24)
                            .background(Theme.accent)
                            .clipShape(Circle())
                        Text(step)
                            .font(.system(size: 15))
                            .lineSpacing(4)
                            .foregroundStyle(Theme.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                    }
                    .padding(14)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(Theme.line, lineWidth: 1)
                    )
                }
            }
        }
    }

    private var notesBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("备注")
            Text(recipe.notes)
                .font(.system(size: 14))
                .lineSpacing(5)
                .foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
        }
    }
}
