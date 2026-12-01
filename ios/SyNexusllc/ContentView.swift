import SwiftUI

struct ContentView: View {
    var body: some View {
        NavigationStack {
            VStack(spacing: 20) {
                Text("SyNexus")
                    .font(.largeTitle.bold())
                Text("Next Level, Pantheon, and the complimentary trial stay on your SyNexus account. Checkout is not offered in this app.")
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
            }
            .padding()
            .navigationTitle("SyNexus")
        }
    }
}
