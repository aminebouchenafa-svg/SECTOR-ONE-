import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

// Moteur de thèmes SECTOR ONE — couche de PRÉSENTATION uniquement.
// Un skin ne lit ni n'écrit jamais de données métier : changer de skin
// ne peut ni modifier ni supprimer dossiers, tâches, mémos, notes ou historiques.
// Ajouter un skin = une nouvelle `AppTheme` dans `SkinCatalog` (+ ses ressources).

enum SkinID: String, CaseIterable, Identifiable, Codable {
    case neonAviation, obsidianGold, holographicHUD, titaniumGlass
    var id: String { rawValue }
}

/// Couleur définie pour le jour et la nuit.
struct ColorPair {
    let light: UInt32
    let dark: UInt32
    var color: Color { Color.dynamic(light: light, dark: dark) }
    init(_ light: UInt32, _ dark: UInt32) { self.light = light; self.dark = dark }
    init(_ both: UInt32) { self.light = both; self.dark = both }
}

/// Palette d'un skin. Les couleurs FONCTIONNELLES des statuts ne sont pas ici :
/// elles sont communes à tous les skins (DS.Palette.urgent, .done…) pour garder leur sens.
struct ThemePalette {
    var backgroundTop: ColorPair
    var backgroundBottom: ColorPair
    var backgroundSecondary: ColorPair
    var card: ColorPair
    var cardElevated: ColorPair
    var border: ColorPair
    var strong: ColorPair          // titres forts / « navy »
    var accent: ColorPair          // couleur principale d'interaction
    var secondary: ColorPair       // cyan / bleu secondaire
    var textPrimary: ColorPair
    var textSecondary: ColorPair
    var brand: ColorPair           // orange / ambre de marque (micro, sélection)
    var brandMetal: ColorPair      // or / titane
    var glassStroke: ColorPair
    var chartSeries: ColorPair     // série unique des graphiques (validée)
    var chartTrack: ColorPair
    var glowPrimary: ColorPair     // halo des bordures lumineuses
    var glowSecondary: ColorPair
    var horizon: ColorPair         // halo d'horizon des fonds cinématiques
}

enum ThemeFontDesign: String { case standard, rounded, monospaced, serif
    var design: Font.Design {
        switch self { case .standard: return .default; case .rounded: return .rounded; case .monospaced: return .monospaced; case .serif: return .serif }
    }
}

struct ThemeTypography {
    var titleDesign: ThemeFontDesign
    var numberDesign: ThemeFontDesign
    var labelDesign: ThemeFontDesign
    var titleWeight: Font.Weight
    var sectionTracking: CGFloat
    var uppercaseSections: Bool
}

enum CardStyle { case neonOutline, metallicGold, hudBracket, frostedGlass }
enum BackgroundStyle { case runwayDusk, obsidianCinema, hudGrid, titaniumLayers }
enum MicHaloStyle { case neonRing, goldRing, hudTicks, glassRing }
enum IconRendering { case outlineGlow, gilded3D, hudFramed, glassHierarchical }
enum AmbientAnimation { case runwayLights, warmShimmer, radarSweep, floatingLayers }
enum PhoneHeaderStyle { case runwayHero, cinematicBadges, hudRadar, glassBanner }
enum SidebarSelectionStyle { case glowPill, goldPill, bracket, glassPill }
/// Navigation iPhone : barre inférieure ou rail vertical (référence Holographic HUD).
enum PhoneNavigationStyle { case bottomBar, sideRail }
/// Disposition Bento par défaut propre au skin.
enum BentoPreset { case runway, cinema, cockpit, gallery }
enum TextureBlend { case overlay, softLight, screen, multiply
    var mode: BlendMode {
        switch self { case .overlay: return .overlay; case .softLight: return .softLight; case .screen: return .screen; case .multiply: return .multiply }
    }
}

struct ThemeEffects {
    var cardStyle: CardStyle
    var cornerRadius: CGFloat
    var borderWidth: CGFloat
    /// Halo de base (multiplié par le réglage d'intensité lumineuse 0–100 %).
    var glowRadius: CGFloat
    var glowOpacity: Double
    /// Opacité de base des cartes (modulée par le réglage de transparence).
    var cardOpacity: Double
    var usesMaterial: Bool
    var background: BackgroundStyle
    var ambient: AmbientAnimation
    var micHalo: MicHaloStyle
}

struct ThemeAssets {
    var iconRendering: IconRendering
    /// Image de logo commune (identique pour tous les skins, seul l'éclairage change).
    var logoImageName: String = "BrandLogo"
    var showsRunway: Bool
    var showsRadar: Bool
    var showsTechGrid: Bool
    /// Texture (ressource séparée, raccordable) posée en mosaïque sur le fond.
    var textureName: String
    var textureOpacity: Double
    var textureBlend: TextureBlend
}

struct ThemeLayout {
    var phoneHeader: PhoneHeaderStyle
    var sidebarSelection: SidebarSelectionStyle
    var bentoSpacing: CGFloat
    var phoneModuleColumns: Int
    var kpiStyleCompact: Bool
    var phoneNavigation: PhoneNavigationStyle
    var bentoPreset: BentoPreset
}

struct AppTheme: Identifiable {
    let id: SkinID
    let name: String
    let tagline: String
    let palette: ThemePalette
    let typography: ThemeTypography
    let effects: ThemeEffects
    let assets: ThemeAssets
    let layout: ThemeLayout
}

/// Modules de l'application, avec un symbole par module (rendu selon le skin).
enum AppModule: String, CaseIterable, Identifiable, Codable {
    case home, briefing, memos, notes, cases, simulator, lineTraining, plTraining, evaluationFlights, lineChecks,
         groundCourses, personnel, agenda, tasks, reminders, projects, reports, documentation, assistant, inbox, search, settings
    var id: String { rawValue }

    var title: String {
        switch self {
        case .home: return "Accueil"
        case .briefing: return "Morning Briefing"
        case .memos: return "Mémos vocaux"
        case .notes: return "Notes"
        case .cases: return "Dossiers"
        case .simulator: return "Simulateur"
        case .lineTraining: return "Instruction en ligne"
        case .plTraining: return "Instruction PL"
        case .evaluationFlights: return "Vols d'évaluation"
        case .lineChecks: return "Line Checks"
        case .groundCourses: return "Cours au sol"
        case .personnel: return "Personnel"
        case .agenda: return "Agenda"
        case .tasks: return "Tâches"
        case .reminders: return "Relances"
        case .projects: return "Projets"
        case .reports: return "Rapports"
        case .documentation: return "Documentation"
        case .assistant: return "Assistant IA"
        case .inbox: return "Boîte de réception"
        case .search: return "Recherche"
        case .settings: return "Paramètres"
        }
    }

    var symbol: String {
        switch self {
        case .home: return "house"
        case .briefing: return "sunrise"
        case .memos: return "waveform"
        case .notes: return "note.text"
        case .cases: return "folder"
        case .simulator: return "gauge.with.dots.needle.67percent"
        case .lineTraining: return "airplane.departure"
        case .plTraining: return "person.badge.shield.checkmark"
        case .evaluationFlights: return "checklist.checked"
        case .lineChecks: return "checkmark.seal"
        case .groundCourses: return "graduationcap"
        case .personnel: return "person.2"
        case .agenda: return "calendar"
        case .tasks: return "checklist"
        case .reminders: return "bell"
        case .projects: return "hammer"
        case .reports: return "chart.bar"
        case .documentation: return "book.closed"
        case .assistant: return "sparkles"
        case .inbox: return "tray.full"
        case .search: return "magnifyingglass"
        case .settings: return "gearshape"
        }
    }

    /// Catégorie métier correspondante, quand le module est une vue filtrée des dossiers.
    var categoryCode: String? {
        switch self {
        case .simulator: return "SIMULATEUR"
        case .lineTraining: return "INSTRUCTION_LIGNE"
        case .plTraining: return "INSTRUCTION_PL"
        case .evaluationFlights: return "VOLS_EVALUATION"
        case .lineChecks: return "LINE_CHECKS"
        case .groundCourses: return "COURS_SOL"
        case .projects: return "PROJETS"
        case .documentation: return "DOCUMENTATION"
        default: return nil
        }
    }
}
