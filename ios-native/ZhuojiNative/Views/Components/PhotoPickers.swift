import SwiftUI
import UIKit
import PhotosUI

/// 原生相机：给拍照识别、配料表反推、菜谱照片用。
struct CameraPicker: UIViewControllerRepresentable {
    @Binding var isPresented: Bool
    let onPicked: (UIImage) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera : .photoLibrary
        picker.delegate = context.coordinator
        picker.allowsEditing = false
        return picker
    }

    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker

        init(_ parent: CameraPicker) {
            self.parent = parent
        }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let picked = info[.originalImage] as? UIImage {
                parent.onPicked(picked)
            }
            parent.isPresented = false
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.isPresented = false
        }
    }
}

/// 把 PhotosPicker 选中的多张图片依次读成 UIImage。
@MainActor
func loadPickerImages(_ items: [PhotosPickerItem], limit: Int) async -> [UIImage] {
    var out: [UIImage] = []
    for item in items {
        if out.count >= limit { break }
        if let data = try? await item.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            out.append(image)
        }
    }
    return out
}
