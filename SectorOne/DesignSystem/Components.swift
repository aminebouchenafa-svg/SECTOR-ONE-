import SwiftUI
import SectorOneCore

// Composants réutilisables du design system.

struct CardModifier: ViewModifier {
    var padding: CGFloat = DS.Spacing.l
    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(DS.Palette.card, in: RoundedRectangle(cornerRadius: DS.Radius.l, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: DS.Radius.l, style: .continuous).strokeBorder(DS.Palette.border, lineWidth: 1))
    }
}

extension View {
    func card(padding: CGFloat = DS.Spacing.l) -> some View { modifier(CardModifier(padding: padding)) }

    /// Fond d'écran standard.
    func screenBackground() -> some View {
        background(DS.Palette.background.ignoresSafeArea())
    }
}

/// Badge de statut : icône + libellé + couleur (jamais la couleur seule).
struct StatusBadge: View {
    let style: StatusStyle
    var compact = false

    var body: some View {
        Label {
            if !compact { Text(style.label) }
        } icon: {
            Image(systemName: style.icon)
        }
        .font(DS.Typography.caption)
        .foregroundStyle(style.color)
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(style.color.opacity(0.14), in: Capsule())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(style.label)
    }
}

struct CategoryChip: View {
    let category: TrainingCategory?
    var body: some View {
        let color = category?.color ?? DS.Palette.archived
        Label(category?.name ?? "Sans catégorie", systemImage: category?.icon ?? "folder")
            .font(DS.Typography.caption)
            .lineLimit(1)
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(color.opacity(0.14), in: Capsule())
    }
}

struct OriginBadge: View {
    let origin: ItemOrigin
    var body: some View {
        if origin == .suggested {
            Label("Suggestion", systemImage: "sparkles")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(DS.Palette.training)
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .background(DS.Palette.training.opacity(0.12), in: Capsule())
                .accessibilityLabel("Action suggérée, non dictée")
        } else {
            Label("Dicté", systemImage: "mic.fill")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(DS.Palette.textSecondary)
                .accessibilityLabel("Action dictée")
        }
    }
}

struct OverdueBadge: View {
    var body: some View {
        Label("En retard", systemImage: "clock.badge.exclamationmark")
            .font(DS.Typography.caption)
            .foregroundStyle(DS.Palette.urgent)
    }
}

struct DemoBadge: View {
    var body: some View {
        Text("DÉMO")
            .font(.caption2.weight(.heavy))
            .foregroundStyle(DS.Palette.soon)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .overlay(Capsule().strokeBorder(DS.Palette.soon, lineWidth: 1))
            .accessibilityLabel("Donnée fictive de démonstration")
    }
}

struct SectionHeader: View {
    let title: String
    var icon: String?
    var trailing: AnyView?

    init(_ title: String, icon: String? = nil, trailing: AnyView? = nil) {
        self.title = title
        self.icon = icon
        self.trailing = trailing
    }

    var body: some View {
        HStack(spacing: DS.Spacing.s) {
            if let icon { Image(systemName: icon).foregroundStyle(DS.Palette.accent) }
            Text(title.uppercased())
                .font(DS.Typography.sectionLabel)
                .tracking(0.8)
                .foregroundStyle(DS.Palette.textSecondary)
            Spacer()
            trailing
        }
        .accessibilityAddTraits(.isHeader)
    }
}

struct EmptyStateView: View {
    let icon: String
    let title: String
    let message: String
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        VStack(spacing: DS.Spacing.m) {
            Image(systemName: icon)
                .font(.system(size: 40, weight: .light))
                .foregroundStyle(DS.Palette.accent.opacity(0.8))
            Text(title).font(DS.Typography.headline).foregroundStyle(DS.Palette.textPrimary)
            Text(message).font(.subheadline).foregroundStyle(DS.Palette.textSecondary).multilineTextAlignment(.center)
            if let actionTitle, let action {
                Button(actionTitle, action: action).buttonStyle(.borderedProminent).padding(.top, DS.Spacing.s)
            }
        }
        .padding(DS.Spacing.xxl)
        .frame(maxWidth: .infinity)
    }
}

struct StatTile: View {
    let value: String
    let label: String
    let icon: String
    let color: Color

    var body: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            Image(systemName: icon).font(.headline).foregroundStyle(color)
            Text(value).font(DS.Typography.metric).foregroundStyle(DS.Palette.textPrimary).monospacedDigit()
            Text(label).font(.caption).foregroundStyle(DS.Palette.textSecondary).lineLimit(2)
        }
        .card(padding: DS.Spacing.m)
        .accessibilityElement(children: .combine)
    }
}

struct ProgressBarView: View {
    let completed: Int
    let total: Int
    var color: Color = DS.Palette.training

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text("Progression déclarée").font(.caption).foregroundStyle(DS.Palette.textSecondary)
                Spacer()
                Text("\(completed)/\(total)").font(.caption.weight(.semibold)).monospacedDigit()
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(DS.Palette.border)
                    Capsule().fill(color).frame(width: total > 0 ? geo.size.width * CGFloat(completed) / CGFloat(total) : 0)
                }
            }
            .frame(height: 8)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Progression \(completed) sur \(total)")
    }
}

/// Bouton microphone principal.
struct MicButton: View {
    var size: CGFloat = 64
    let action: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Button {
            Haptics.tap()
            action()
        } label: {
            ZStack {
                Circle()
                    .fill(LinearGradient(colors: [DS.Palette.accent, DS.Palette.cyan], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .shadow(color: DS.Palette.accent.opacity(0.35), radius: 12, y: 6)
                Image(systemName: "mic.fill")
                    .font(.system(size: size * 0.38, weight: .semibold))
                    .foregroundStyle(.white)
            }
            .frame(width: size, height: size)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Nouveau mémo vocal")
        .accessibilityHint("Démarre immédiatement un enregistrement")
    }
}

/// Forme d'onde animée à partir des niveaux d'entrée.
struct WaveformView: View {
    let levels: [Float]
    var color: Color = DS.Palette.cyan

    var body: some View {
        HStack(alignment: .center, spacing: 3) {
            ForEach(Array(levels.enumerated()), id: \.offset) { _, level in
                Capsule()
                    .fill(color.opacity(0.4 + Double(level) * 0.6))
                    .frame(width: 4, height: max(4, CGFloat(level) * 64))
            }
        }
        .frame(height: 72)
        .animation(.easeOut(duration: 0.15), value: levels)
        .accessibilityHidden(true)
    }
}

struct InfoBanner: View {
    let icon: String
    let text: String
    var color: Color = DS.Palette.waiting

    var body: some View {
        HStack(alignment: .top, spacing: DS.Spacing.s) {
            Image(systemName: icon).foregroundStyle(color)
            Text(text).font(.footnote).foregroundStyle(DS.Palette.textPrimary)
            Spacer(minLength: 0)
        }
        .padding(DS.Spacing.m)
        .background(color.opacity(0.12), in: RoundedRectangle(cornerRadius: DS.Radius.m, style: .continuous))
    }
}

extension Date {
    var shortFrench: String { formatted(.dateTime.day().month(.abbreviated).locale(Locale(identifier: "fr_FR"))) }
    var dayTimeFrench: String { formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).hour().minute().locale(Locale(identifier: "fr_FR"))) }
    var longFrench: String { formatted(.dateTime.weekday(.wide).day().month(.wide).year().locale(Locale(identifier: "fr_FR"))) }
}

extension TimeInterval {
    var clockString: String {
        let total = Int(self)
        return String(format: "%02d:%02d", total / 60, total % 60)
    }
}
