import SwiftUI
#if canImport(UIKit)
import UIKit
#endif
import SectorOneCore

/// Design system SECTOR ONE (voir DESIGN_SYSTEM.md).
/// Les couleurs de marque et de surface proviennent du skin actif (`ThemeManager`) ;
/// les couleurs FONCTIONNELLES (statuts) sont communes à tous les skins.
enum DS {
    private static var p: ResolvedPalette { ThemeManager.shared.palette }

    // MARK: Couleurs du skin actif (jour/nuit)
    enum Palette {
        static var background: Color { p.backgroundTop }
        static var backgroundSecondary: Color { p.backgroundSecondary }
        static var card: Color { p.card }
        static var cardElevated: Color { p.cardElevated }
        static var border: Color { p.border }
        static var navy: Color { p.strong }
        static var accent: Color { p.accent }
        static var cyan: Color { p.secondary }
        static var textPrimary: Color { p.textPrimary }
        static var textSecondary: Color { p.textSecondary }

        // Identité : l'orange/ambre de marque est réservé au micro, à la sélection et aux KPI « Priorités » —
        // jamais aux séries de graphiques.
        static var brandOrange: Color { p.brand }
        static var brandGold: Color { p.brandMetal }
        static var glassStroke: Color { p.glassStroke }
        static var chartSeries: Color { p.chartSeries } // validée par skin (contraste, bande de luminosité)
        static var chartTrack: Color { p.chartTrack }
        static var glowPrimary: Color { p.glowPrimary }
        static var glowSecondary: Color { p.glowSecondary }

        static var backgroundTop: Color { p.backgroundTop }
        static var backgroundBottom: Color { p.backgroundBottom }
        static var horizonGlow: Color { p.horizon }

        // Couleurs fonctionnelles (§5) — identiques dans tous les skins, toujours avec icône ou libellé.
        static let urgent = Color.dynamic(light: 0xDC2626, dark: 0xF87171)
        static let soon = Color.dynamic(light: 0xEA580C, dark: 0xFB923C)
        static let waiting = Color.dynamic(light: 0xCA8A04, dark: 0xFACC15)
        static let scheduled = Color.dynamic(light: 0x2563EB, dark: 0x60A5FA)
        static let done = Color.dynamic(light: 0x16A34A, dark: 0x4ADE80)
        static let training = Color.dynamic(light: 0x7C3AED, dark: 0xA78BFA)
        static let archived = Color.dynamic(light: 0x94A3B8, dark: 0x64748B)
    }

    // MARK: Espacements, rayons
    enum Spacing {
        static let xs: CGFloat = 4
        static let s: CGFloat = 8
        static let m: CGFloat = 12
        static let l: CGFloat = 16
        static let xl: CGFloat = 24
        static let xxl: CGFloat = 32
    }
    enum Radius {
        static let s: CGFloat = 8
        static let m: CGFloat = 12
        /// Rayon des cartes : propre à chaque skin.
        static var l: CGFloat { ThemeManager.shared.theme.effects.cornerRadius }
        static let pill: CGFloat = 999
    }

    // MARK: Typographie (SF Pro, Dynamic Type ; « design » selon le skin)
    enum Typography {
        private static var t: ThemeTypography { ThemeManager.shared.theme.typography }
        static var largeTitle: Font { .system(.largeTitle, design: t.titleDesign.design).weight(t.titleWeight) }
        static var title: Font { .system(.title2, design: t.titleDesign.design).weight(.semibold) }
        static var headline: Font { .system(.headline, design: t.titleDesign.design) }
        static let body = Font.system(.body)
        static var caption: Font { .system(.caption, design: t.labelDesign.design).weight(.medium) }
        static let mono = Font.system(.body, design: .monospaced)
        static var metric: Font { .system(.title, design: t.numberDesign.design).weight(.bold) }
        static var sectionLabel: Font { .system(.footnote, design: t.labelDesign.design).weight(.semibold) }
        static var sectionTracking: CGFloat { t.sectionTracking }
        static var uppercaseSections: Bool { t.uppercaseSections }
    }
}

extension Color {
    init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        let v = UInt64(s, radix: 16) ?? 0x3B82F6
        self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }

    init(rgb: UInt32) {
        self.init(red: Double((rgb >> 16) & 0xFF) / 255, green: Double((rgb >> 8) & 0xFF) / 255, blue: Double(rgb & 0xFF) / 255)
    }

    static func dynamic(light: UInt32, dark: UInt32) -> Color {
        #if canImport(UIKit)
        return Color(UIColor { trait in
            let v = trait.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat((v >> 16) & 0xFF) / 255, green: CGFloat((v >> 8) & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: 1)
        })
        #else
        return Color(rgb: light)
        #endif
    }
}

// MARK: - Styles sémantiques des statuts (couleur + icône + libellé)

struct StatusStyle {
    let label: String
    let icon: String
    let color: Color
}

extension CaseStatus {
    var style: StatusStyle {
        switch self {
        case .draft: return StatusStyle(label: label, icon: "pencil.circle", color: DS.Palette.archived)
        case .toProcess: return StatusStyle(label: label, icon: "tray", color: DS.Palette.textSecondary)
        case .todo: return StatusStyle(label: label, icon: "circle", color: DS.Palette.accent)
        case .scheduled: return StatusStyle(label: label, icon: "calendar", color: DS.Palette.scheduled)
        case .inProgress: return StatusStyle(label: label, icon: "arrow.triangle.2.circlepath", color: DS.Palette.training)
        case .waitingResponse, .waitingConfirmation, .waitingValidation:
            return StatusStyle(label: label, icon: "hourglass", color: DS.Palette.waiting)
        case .toFollowUp: return StatusStyle(label: label, icon: "arrowshape.turn.up.right", color: DS.Palette.soon)
        case .toReschedule: return StatusStyle(label: label, icon: "calendar.badge.exclamationmark", color: DS.Palette.soon)
        case .blocked: return StatusStyle(label: label, icon: "nosign", color: DS.Palette.urgent)
        case .done: return StatusStyle(label: label, icon: "checkmark.circle.fill", color: DS.Palette.done)
        case .cancelled: return StatusStyle(label: label, icon: "xmark.circle", color: DS.Palette.archived)
        case .archived: return StatusStyle(label: label, icon: "archivebox", color: DS.Palette.archived)
        }
    }
}

extension TaskStatus {
    var style: StatusStyle {
        switch self {
        case .todo: return StatusStyle(label: label, icon: "circle", color: DS.Palette.accent)
        case .inProgress: return StatusStyle(label: label, icon: "circle.lefthalf.filled", color: DS.Palette.training)
        case .waiting: return StatusStyle(label: label, icon: "hourglass", color: DS.Palette.waiting)
        case .done: return StatusStyle(label: label, icon: "checkmark.circle.fill", color: DS.Palette.done)
        case .cancelled: return StatusStyle(label: label, icon: "xmark.circle", color: DS.Palette.archived)
        }
    }
}

extension Priority {
    var style: StatusStyle {
        switch self {
        case .critical: return StatusStyle(label: label, icon: "exclamationmark.3", color: DS.Palette.urgent)
        case .high: return StatusStyle(label: label, icon: "exclamationmark.2", color: DS.Palette.soon)
        case .normal: return StatusStyle(label: label, icon: "minus", color: DS.Palette.textSecondary)
        case .low: return StatusStyle(label: label, icon: "arrow.down", color: DS.Palette.archived)
        }
    }
}

extension MemoProcessingStatus {
    var style: StatusStyle {
        switch self {
        case .recorded, .pendingTranscription: return StatusStyle(label: label, icon: "waveform", color: DS.Palette.waiting)
        case .transcribing, .analyzing: return StatusStyle(label: label, icon: "sparkles", color: DS.Palette.accent)
        case .transcribed: return StatusStyle(label: label, icon: "text.alignleft", color: DS.Palette.scheduled)
        case .pendingAnalysis: return StatusStyle(label: label, icon: "icloud.slash", color: DS.Palette.waiting)
        case .awaitingValidation: return StatusStyle(label: label, icon: "checkmark.rectangle.stack", color: DS.Palette.soon)
        case .validated: return StatusStyle(label: label, icon: "checkmark.circle.fill", color: DS.Palette.done)
        case .keptWithoutAnalysis: return StatusStyle(label: label, icon: "archivebox", color: DS.Palette.archived)
        case .transcriptionFailed, .analysisFailed: return StatusStyle(label: label, icon: "exclamationmark.triangle", color: DS.Palette.urgent)
        }
    }
}

extension TrainingCategory {
    var color: Color { Color(hex: colorHex) }
}
