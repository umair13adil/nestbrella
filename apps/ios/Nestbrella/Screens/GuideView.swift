import NestVault
import SwiftUI

/// A short guide from `content/guides`, bundled so it opens without a signal.
struct Guide: Decodable, Identifiable {
    struct Source: Decodable { var title: String; var url: String }
    struct Part: Decodable { var title: String; var points: [String] }
    var id: String
    var title: String
    var summary: String
    var reviewed: Bool
    var checkedOn: IsoDate
    var sources: [Source]
    var sections: [Part]

    static let all: [Guide] = (Bundle.main.urls(forResourcesWithExtension: "json", subdirectory: "guides/en") ?? [])
        .compactMap { try? JSONDecoder().decode(Guide.self, from: Data(contentsOf: $0)) }
        .sorted { $0.title < $1.title }
}

struct GuideView: View {
    var guide: Guide
    var body: some View {
        Page(title: guide.title, subtitle: guide.summary) {
            ForEach(guide.sections, id: \.title) { part in
                Card {
                    SectionTitle(part.title)
                    ForEach(part.points, id: \.self) { point in
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Circle().frame(width: 6, height: 6).accessibilityHidden(true)
                            Text(point)
                        }
                    }
                }
            }
            Text("Checked against its sources on \(dateText(guide.checkedOn)).\(guide.reviewed ? "" : " No expert has reviewed it yet.")")
                .foregroundStyle(Color.slate)
            ForEach(guide.sources, id: \.url) { source in
                if let url = URL(string: source.url) { Link(source.title, destination: url).foregroundStyle(Color.dusk).frame(minHeight: 44) }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}
