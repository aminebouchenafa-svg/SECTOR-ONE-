import SwiftUI

/// Nombre de colonnes occupées par une carte de la grille Bento.
struct BentoSpan: LayoutValueKey {
    static let defaultValue = 1
}

extension View {
    func bentoSpan(_ span: Int) -> some View { layoutValue(key: BentoSpan.self, value: span) }
}

/// Grille Bento : remplit les rangées de gauche à droite ; chaque carte occupe 1 à N colonnes ;
/// toutes les cartes d'une même rangée prennent la hauteur de la plus haute.
struct BentoLayout: Layout {
    var columns: Int
    var spacing: CGFloat

    struct Row { var indices: [Int] = []; var used = 0; var height: CGFloat = 0 }

    private func columnWidth(_ width: CGFloat) -> CGFloat {
        max(0, (width - spacing * CGFloat(columns - 1)) / CGFloat(columns))
    }

    private func itemWidth(span: Int, colWidth: CGFloat) -> CGFloat {
        CGFloat(span) * colWidth + CGFloat(span - 1) * spacing
    }

    private func rows(for subviews: Subviews, width: CGFloat) -> [Row] {
        let colWidth = columnWidth(width)
        var rows: [Row] = []
        var current = Row()
        for (i, view) in subviews.enumerated() {
            let span = min(max(view[BentoSpan.self], 1), columns)
            if current.used + span > columns, !current.indices.isEmpty {
                rows.append(current)
                current = Row()
            }
            let h = view.sizeThatFits(ProposedViewSize(width: itemWidth(span: span, colWidth: colWidth), height: nil)).height
            current.indices.append(i)
            current.used += span
            current.height = max(current.height, h)
        }
        if !current.indices.isEmpty { rows.append(current) }
        return rows
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? 1000
        let r = rows(for: subviews, width: width)
        let height = r.reduce(0) { $0 + $1.height } + spacing * CGFloat(max(r.count - 1, 0))
        return CGSize(width: width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let colWidth = columnWidth(bounds.width)
        var y = bounds.minY
        for row in rows(for: subviews, width: bounds.width) {
            var x = bounds.minX
            for i in row.indices {
                let span = min(max(subviews[i][BentoSpan.self], 1), columns)
                let w = itemWidth(span: span, colWidth: colWidth)
                subviews[i].place(at: CGPoint(x: x, y: y), anchor: .topLeading, proposal: ProposedViewSize(width: w, height: row.height))
                x += w + spacing
            }
            y += row.height + spacing
        }
    }
}
