import Foundation
import Capacitor
import UIKit

@objc(ZhuojiSafeAreaPlugin)
public class ZhuojiSafeAreaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZhuojiSafeAreaPlugin"
    public let jsName = "ZhuojiSafeArea"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getInsets", returnType: CAPPluginReturnPromise)
    ]

    @objc func getInsets(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var top: CGFloat = 0
            var bottom: CGFloat = 0
            var left: CGFloat = 0
            var right: CGFloat = 0
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            let windows = scenes.flatMap { $0.windows }
            if let window = windows.first(where: { $0.isKeyWindow }) ?? windows.first {
                let insets = window.safeAreaInsets
                top = insets.top
                bottom = insets.bottom
                left = insets.left
                right = insets.right
            }
            call.resolve([
                "top": Double(top),
                "bottom": Double(bottom),
                "left": Double(left),
                "right": Double(right)
            ])
        }
    }
}
