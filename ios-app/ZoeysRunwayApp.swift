import SwiftUI

@main
struct ZoeysSparkleStudioApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .ignoresSafeArea()
                .statusBarHidden(true)
        }
    }
}

struct ContentView: View {
    @State private var toastMessage: String?

    var body: some View {
        ZStack {
            WebGameView { msg in
                withAnimation(.spring()) { toastMessage = msg }
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.4) {
                    withAnimation { toastMessage = nil }
                }
            }
            if let toastMessage {
                VStack {
                    Text(toastMessage)
                        .font(.system(size: 16, weight: .heavy, design: .rounded))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 10)
                        .background(Capsule().fill(Color(red: 0.35, green: 0.09, blue: 0.6)))
                        .shadow(radius: 10)
                        .padding(.top, 24)
                    Spacer()
                }
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
    }
}
