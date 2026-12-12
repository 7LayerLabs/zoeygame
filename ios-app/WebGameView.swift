import SwiftUI
import WebKit
import AVFoundation
import Photos
import UIKit

/// Native SwiftUI wrapper for Zoey’s Sparkle Studio v3:
/// - Offline bundled web game (zero Safari chrome, no accidental swipe-back!)
/// - Native CoreHaptics / UIImpactFeedbackGenerator on makeup & score taps
/// - Native AVSpeechSynthesizer voice narration
/// - 1-tap Save Magazine Cover directly to iOS Camera Roll (Photos)
struct WebGameView: UIViewRepresentable {
    var onToast: (String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onToast: onToast)
    }

    func makeUIView(context: Context) -> WKWebView {
        let contentController = WKUserContentController()
        contentController.add(context.coordinator, name: "haptics")
        contentController.add(context.coordinator, name: "savePhoto")
        contentController.add(context.coordinator, name: "speech")

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let webView = WKWebView(frame: .zero, configuration: config)
        // The game handles the notch and home indicator with CSS safe areas.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.allowsBackForwardNavigationGestures = false
        webView.isOpaque = false
        webView.backgroundColor = .clear

        // Load bundled index.html from the "web" folder reference inside Xcode bundle
        if let indexURL = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") {
            webView.loadFileURL(indexURL, allowingReadAccessTo: indexURL.deletingLastPathComponent())
        }
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKScriptMessageHandler {
        private let onToast: (String) -> Void
        private let synthesizer = AVSpeechSynthesizer()

        init(onToast: @escaping (String) -> Void) {
            self.onToast = onToast
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            switch message.name {
            case "haptics":
                let style = message.body as? String ?? "light"
                let feedbackStyle: UIImpactFeedbackGenerator.FeedbackStyle =
                    style == "heavy" ? .heavy : (style == "medium" ? .medium : .light)
                let gen = UIImpactFeedbackGenerator(style: feedbackStyle)
                gen.prepare()
                gen.impactOccurred()

            case "speech":
                guard let raw = message.body as? String, !raw.isEmpty else { return }
                let text = raw
                    .replacingOccurrences(of: "Zoey's", with: "Zoh-ee's", options: .caseInsensitive)
                    .replacingOccurrences(of: "Zoey", with: "Zoh-ee", options: .caseInsensitive)
                synthesizer.stopSpeaking(at: .immediate)
                let utterance = AVSpeechUtterance(string: text)
                utterance.voice = AVSpeechSynthesisVoice(language: "en-US")
                utterance.pitchMultiplier = 1.08
                utterance.rate = 0.50
                synthesizer.speak(utterance)

            case "savePhoto":
                guard let dataUrl = message.body as? String,
                      let commaIdx = dataUrl.firstIndex(of: ","),
                      let data = Data(base64Encoded: String(dataUrl[dataUrl.index(after: commaIdx)...])),
                      let image = UIImage(data: data) else { return }

                PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
                    guard status == .authorized || status == .limited else {
                        DispatchQueue.main.async { self.onToast("Allow Photos access in Settings") }
                        return
                    }
                    PHPhotoLibrary.shared().performChanges({
                        PHAssetChangeRequest.creationRequestForAsset(from: image)
                    }) { success, _ in
                        DispatchQueue.main.async {
                            self.onToast(success ? "📸 Saved Zoey's Cover to Photos!" : "Could not save photo")
                        }
                    }
                }

            default:
                break
            }
        }
    }
}
