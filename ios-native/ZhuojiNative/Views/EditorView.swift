import SwiftUI
import PhotosUI
import UIKit

struct EditorTarget: Identifiable {
    let id = UUID()
    var draft: RecipeDraft
}

private let editorPresetTags = ["家常", "快手", "荤菜", "素菜", "汤羹", "主食", "甜品", "凉菜", "早餐", "宴客"]

struct EditorView: View {
    @Environment(\.dismiss) private var dismiss

    @State private var draft: RecipeDraft
    @State private var saving = false
    @State private var statusText = ""
    @State private var errorText = ""
    @State private var pickerItems: [PhotosPickerItem] = []
    @State private var showCamera = false
    @State private var customTag = ""

    let onSaved: () -> Void

    init(draft: RecipeDraft, onSaved: @escaping () -> Void = {}) {
        _draft = State(initialValue: draft)
        self.onSaved = onSaved
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.paper.ignoresSafeArea()
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        photosSection
                        basicsSection
                        tagsSection
                        ingredientsSection
                        stepsSection
                        notesSection
                        if !errorText.isEmpty {
                            Text(errorText)
                                .font(.system(size: 13))
                                .foregroundStyle(Theme.danger)
                        }
                    }
                    .padding(16)
                    .padding(.bottom, 24)
                }
                if saving {
                    Color.black.opacity(0.18).ignoresSafeArea()
                    VStack(spacing: 12) {
                        ProgressView().tint(Theme.accent)
                        Text(statusText.isEmpty ? "保存中…" : statusText)
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Theme.ink)
                    }
                    .padding(24)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                }
            }
            .navigationTitle(draft.existingId.isEmpty ? "新建菜谱" : "编辑菜谱")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Theme.paper, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                        .foregroundStyle(Theme.accent)
                        .disabled(saving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(saving ? "保存中" : "保存", action: save)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.accent)
                        .disabled(saving)
                }
            }
            .fullScreenCover(isPresented: $showCamera) {
                CameraPicker(isPresented: $showCamera) { image in
                    draft.newPhotos.append(PickedPhoto(image: image))
                }
                .ignoresSafeArea()
            }
            .onChange(of: pickerItems) { items in
                guard !items.isEmpty else { return }
                pickerItems = []
                let remaining = max(0, 12 - draft.imageIds.count - draft.newPhotos.count)
                guard remaining > 0 else { return }
                Task { @MainActor in
                    let images = await loadPickerImages(items, limit: remaining)
                    for image in images {
                        draft.newPhotos.append(PickedPhoto(image: image))
                    }
                }
            }
        }
    }

    private var photoCount: Int {
        draft.imageIds.count + draft.newPhotos.count
    }

    private var photosSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("照片", detail: "最多 12 张")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    if draft.imageIds.isEmpty && draft.newPhotos.isEmpty && !draft.existingAiCover.isEmpty {
                        ZStack(alignment: .bottomLeading) {
                            RecipePhoto(id: draft.existingAiCover, thumb: true, title: draft.title)
                                .frame(width: 84, height: 84)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            Text("AI 封面")
                                .font(.system(size: 9, weight: .semibold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 5)
                                .frame(height: 18)
                                .background(Color.black.opacity(0.55))
                                .clipShape(Capsule())
                                .padding(5)
                        }
                    }
                    ForEach(Array(draft.imageIds.enumerated()), id: \.offset) { index, id in
                        ZStack(alignment: .topTrailing) {
                            RecipePhoto(id: id, thumb: true, title: draft.title)
                                .frame(width: 84, height: 84)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            removeButton {
                                if index < draft.imageIds.count { draft.imageIds.remove(at: index) }
                            }
                        }
                    }
                    ForEach(draft.newPhotos) { photo in
                        ZStack(alignment: .topTrailing) {
                            Image(uiImage: photo.image)
                                .resizable()
                                .scaledToFill()
                                .frame(width: 84, height: 84)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            removeButton {
                                draft.newPhotos.removeAll { $0.id == photo.id }
                            }
                        }
                    }
                    if photoCount < 12 {
                        PhotosPicker(
                            selection: $pickerItems,
                            maxSelectionCount: max(1, 12 - photoCount),
                            matching: .images
                        ) {
                            addTile(icon: "photo.on.rectangle", text: "相册")
                        }
                        Button {
                            showCamera = true
                        } label: {
                            addTile(icon: "camera", text: "拍照")
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.vertical, 2)
            }
        }
    }

    private func removeButton(action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: "xmark.circle.fill")
                .font(.system(size: 18))
                .symbolRenderingMode(.palette)
                .foregroundStyle(.white, Theme.ink.opacity(0.7))
        }
        .offset(x: 4, y: -4)
    }

    private func addTile(icon: String, text: String) -> some View {
        VStack(spacing: 5) {
            Image(systemName: icon)
                .font(.system(size: 20))
                .foregroundStyle(Theme.accent)
            Text(text)
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(Theme.muted)
        }
        .frame(width: 84, height: 84)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Theme.line, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
        )
    }

    private var basicsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle("基本信息")
            inputBox {
                TextField("菜名", text: $draft.title)
                    .font(.system(size: 17, weight: .semibold))
            }
            HStack(spacing: 10) {
                inputBox {
                    TextField("耗时，如 30 分钟", text: $draft.time)
                }
                inputBox {
                    TextField("份量，如 2 人份", text: $draft.servings)
                }
            }
        }
    }

    private var tagsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("标签")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(editorPresetTags, id: \.self) { tag in
                        tagChip(tag, selected: draft.tags.contains(tag)) {
                            toggleTag(tag)
                        }
                    }
                    ForEach(draft.tags.filter { !editorPresetTags.contains($0) }, id: \.self) { tag in
                        tagChip(tag, selected: true) {
                            toggleTag(tag)
                        }
                    }
                }
            }
            HStack(spacing: 8) {
                inputBox {
                    TextField("自定义标签", text: $customTag)
                }
                Button("添加") {
                    let value = customTag.trimmingCharacters(in: .whitespacesAndNewlines)
                    customTag = ""
                    guard !value.isEmpty else { return }
                    if !draft.tags.contains(value) { draft.tags.append(value) }
                }
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(Theme.accent)
                .padding(.horizontal, 14)
                .frame(height: 44)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
            }
        }
    }

    private func tagChip(_ tag: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(tag)
                .font(.system(size: 13, weight: selected ? .semibold : .regular))
                .foregroundStyle(selected ? .white : Theme.ink)
                .padding(.horizontal, 12)
                .frame(height: 32)
                .background(selected ? Theme.accent : Theme.card)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(selected ? Color.clear : Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private func toggleTag(_ tag: String) {
        if let index = draft.tags.firstIndex(of: tag) {
            draft.tags.remove(at: index)
        } else {
            draft.tags.append(tag)
        }
    }

    private var ingredientsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("食材", detail: "\(draft.ingredients.filter { !$0.name.isEmpty }.count) 种")
            VStack(spacing: 8) {
                ForEach(draft.ingredients.indices, id: \.self) { index in
                    HStack(spacing: 8) {
                        inputBox {
                            TextField("食材", text: Binding(
                                get: { index < draft.ingredients.count ? draft.ingredients[index].name : "" },
                                set: { if index < draft.ingredients.count { draft.ingredients[index].name = $0 } }
                            ))
                        }
                        inputBox {
                            TextField("用量", text: Binding(
                                get: { index < draft.ingredients.count ? draft.ingredients[index].amount : "" },
                                set: { if index < draft.ingredients.count { draft.ingredients[index].amount = $0 } }
                            ))
                            .frame(width: 86)
                        }
                        if draft.ingredients.count > 1 {
                            Button {
                                draft.ingredients.remove(at: index)
                            } label: {
                                Image(systemName: "minus.circle")
                                    .foregroundStyle(Theme.muted)
                            }
                        }
                    }
                }
            }
            addRowButton(title: "添加食材") {
                draft.ingredients.append(Ingredient(name: "", amount: ""))
            }
        }
    }

    private var stepsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("做法", detail: "\(draft.steps.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }.count) 步")
            VStack(spacing: 8) {
                ForEach(draft.steps.indices, id: \.self) { index in
                    HStack(alignment: .top, spacing: 10) {
                        Text("\(index + 1)")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(.white)
                            .frame(width: 24, height: 24)
                            .background(Theme.accent)
                            .clipShape(Circle())
                            .padding(.top, 10)
                        inputBox {
                            TextField(
                                index == 0 ? "第一步做什么" : "接着做什么",
                                text: Binding(
                                    get: { index < draft.steps.count ? draft.steps[index] : "" },
                                    set: { if index < draft.steps.count { draft.steps[index] = $0 } }
                                ),
                                axis: .vertical
                            )
                            .lineLimit(2...6)
                        }
                        if draft.steps.count > 1 {
                            Button {
                                draft.steps.remove(at: index)
                            } label: {
                                Image(systemName: "minus.circle")
                                    .foregroundStyle(Theme.muted)
                            }
                            .padding(.top, 12)
                        }
                    }
                }
            }
            addRowButton(title: "添加步骤") {
                draft.steps.append("")
            }
        }
    }

    private var notesSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("备注")
            TextEditor(text: $draft.notes)
                .font(.system(size: 15))
                .scrollContentBackground(.hidden)
                .frame(minHeight: 110)
                .padding(10)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
        }
    }

    @ViewBuilder
    private func inputBox<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        content()
            .font(.system(size: 15))
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
    }

    private func addRowButton(title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: "plus.circle")
                Text(title)
            }
            .font(.system(size: 14, weight: .medium))
            .foregroundStyle(Theme.accent)
            .frame(maxWidth: .infinity)
            .frame(height: 42)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(Theme.line, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
            )
        }
        .buttonStyle(.plain)
    }

    private func save() {
        if saving { return }
        errorText = ""
        saving = true
        statusText = "保存中…"
        Task { @MainActor in
            do {
                var ids = draft.imageIds
                let photos = draft.newPhotos
                for (index, photo) in photos.enumerated() {
                    statusText = "正在上传照片 \(index + 1)/\(photos.count)…"
                    let url = try await APIClient.shared.uploadPhotoPair(image: photo.image)
                    ids.append(url)
                }

                let id = draft.existingId.isEmpty ? UUID().uuidString : draft.existingId
                let ingredients = draft.ingredients
                    .map {
                        Ingredient(
                            name: $0.name.trimmingCharacters(in: .whitespacesAndNewlines),
                            amount: $0.amount.trimmingCharacters(in: .whitespacesAndNewlines)
                        )
                    }
                    .filter { !$0.name.isEmpty }
                let steps = draft.steps
                    .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                    .filter { !$0.isEmpty }
                var tags: [String] = []
                for tag in draft.tags {
                    let value = tag.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !value.isEmpty, !tags.contains(value) { tags.append(value) }
                }
                let title = draft.title.trimmingCharacters(in: .whitespacesAndNewlines)
                let request = SaveRecipeRequest(
                    id: id,
                    title: title.isEmpty ? "未命名菜谱" : title,
                    ingredients: ingredients,
                    steps: steps,
                    tags: tags,
                    notes: draft.notes,
                    servings: draft.servings.trimmingCharacters(in: .whitespacesAndNewlines),
                    time: draft.time.trimmingCharacters(in: .whitespacesAndNewlines),
                    imageIds: ids,
                    createdAt: draft.createdAt,
                    authorId: draft.authorId,
                    authorName: draft.authorName,
                    fromId: draft.fromId,
                    fromName: draft.fromName
                )
                statusText = "保存中…"
                _ = try await APIClient.shared.saveRecipe(request)
                let needsAiCover = ids.isEmpty && draft.existingAiCover.isEmpty
                saving = false
                onSaved()
                dismiss()
                if needsAiCover {
                    let recipeId = id
                    Task {
                        _ = try? await APIClient.shared.requestAiCover(recipeId: recipeId)
                    }
                }
            } catch let error as APIClient.APIError {
                errorText = error.message
                saving = false
            } catch {
                errorText = "保存失败，稍后再试"
                saving = false
            }
        }
    }
}
