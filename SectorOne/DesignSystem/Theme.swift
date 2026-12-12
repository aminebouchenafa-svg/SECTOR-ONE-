import SwiftUI
#if canImport(UIKit)
import UIKit
#endif
import SectorOneCore

/// Design system SECTOR ONE (voir DESIGN_SYSTEM.md).
/// Deux thèmes : « Midnight Aviation » (nuit) et « Executive Light » (jour).
enum DS {
    // MARK: Couleurs (dynamiques jour/nuit)
    enum Palette {
        static let background = Color.dynamic(light: 0xF4F6FA, dark: 0x080F19)
        static let backgroundSecondary = Color.dynamic(light: 0xEDF1F7, dark: 0x101C2C)
        static let card = Color.dynamic(light: 0xFFFFFF, dark: 0x152338)
        static let cardElevated = Color.dynamic(light: 0xFFFFFF, dark: 0x1A2B43)
        static let border = Color.dynamic(light: 0xE2E8F0, dark: 0x24364D)
        static let navy = Color.dynamic(light: 0x142B49, dark: 0xF1F5F9)
        static let accent = Color.dynamic(light: 0x2563EB, dark: 0x3B82F6)
        static let cyan = Color.dynamic(light: 0x0891B2, dark: 0x22D3EE)
        static let textPrimary = Color.dynamic(light: 0x172033, dark: 0xF1F5F9)
        static let textSecondary = Color.dynamic(light: 0x64748B, dark: 0x94A3B8)

        // Identité visuelle (images de référence) : bleu « cockpit » + orange « balisage ».
        // L'orange est réservé à la marque, au micro et à la sélection — jamais aux séries de graphiques.
        static let brandOrange = Color.dynamic(light: 0xEA580C, dark: 0xFB923C)
        static let brandGold = Color.dynamic(light: 0xD97706, dark: 0xFBBF24)
        static let glassStroke = Color.dynamic(light: 0xFFFFFF, dark: 0x3B5578)
        static let chartSeries = Color.dynamic(light: 0x2563EB, dark: 0x3B82F6) // validé (contraste, bande de luminosité)
        static let chartTrack = Color.dynamic(light: 0xE2E8F0, dark: 0x24364D)

        /// Fond d'écran : ciel de nuit avec halo d'horizon (nuit), ciel clair (jour).
        static let backgroundTop = Color.dynamic(light: 0xEAF1FB, dark: 0x060B14)
        static let backgroundBottom = Color.dynamic(light: 0xF7F9FC, dark: 0x0C1A2E)
        static let horizonGlow = Color.dynamic(light: 0xFDBA74, dark: 0xF97316)

        // Couleurs fonctionnelles (§5) — toujours accompagnées d'une icône ou d'un libellé.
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
        static let l: CGFloat = 18
        static let pill: CGFloat = 999
    }

    // MARK: Typographie (SF Pro, compatible Dynamic Type)
    enum Typography {
        static let largeTitle = Font.system(.largeTitle, design: .default).weight(.bold)
        static let title = Font.system(.title2, design: .default).weight(.semibold)
        static let headline = Font.system(.headline, design: .default)
        static let body = Font.system(.body)
        static let caption = Font.system(.caption).weight(.medium)
        static let mono = Font.system(.body, design: .monospaced)
        static let metric = Font.system(.title, design: .rounded).weight(.bold)
        static let sectionLabel = Font.system(.footnote, design: .default).weight(.semibold)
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
