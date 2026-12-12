import SwiftUI
import Observation

/// Palette résolue en `Color` (mise en cache à chaque changement de skin).
struct ResolvedPalette {
    let backgroundTop, backgroundBottom, backgroundSecondary, card, cardElevated, border, strong, accent, secondary,
        textPrimary, textSecondary, brand, brandMetal, glassStroke, chartSeries, chartTrack, glowPrimary, glowSecondary, horizon: Color

    init(_ p: ThemePalette) {
        backgroundTop = p.backgroundTop.color; backgroundBottom = p.backgroundBottom.color
        backgroundSecondary = p.backgroundSecondary.color; card = p.card.color; cardElevated = p.cardElevated.color
        border = p.border.color; strong = p.strong.color; accent = p.accent.color; secondary = p.secondary.color
        textPrimary = p.textPrimary.color; textSecondary = p.textSecondary.color; brand = p.brand.color
        brandMetal = p.brandMetal.color; glassStroke = p.glassStroke.color; chartSeries = p.chartSeries.color
        chartTrack = p.chartTrack.color; glowPrimary = p.glowPrimary.color; glowSecondary = p.glowSecondary.color
        horizon = p.horizon.color
    }
}

enum AppearanceMode: String, CaseIterable, Identifiable {
    case system, light, dark
    var id: String { rawValue }
    var label: String {
        switch self { case .system: return "Automatique"; case .light: return "Jour"; case .dark: return "Nuit" }
    }
    var colorScheme: ColorScheme? {
        switch self { case .system: return nil; case .light: return .light; case .dark: return .dark }
    }
}

/// Gestionnaire de thèmes : skin actif (distinct sur iPhone et iPad/Mac), mode jour/nuit,
/// intensité lumineuse, transparence, animations, fonds cinématiques. Préférences mémorisées.
///
/// Toutes les vues lisent les couleurs via `DS.Palette`, qui lit ce gestionnaire :
/// grâce à l'observation SwiftUI, chaque écran se redessine au changement de skin,
/// sans recharger les données ni réinitialiser la navigation.
@Observable
final class ThemeManager {
    static let shared = ThemeManager()
    private let defaults = UserDefaults.standard

    /// Défini au lancement (iPad et Mac = « grand écran »).
    var isLargeDevice = false { didSet { refresh() } }

    var phoneSkin: SkinID { didSet { save("theme.phoneSkin", phoneSkin.rawValue); refresh() } }
    var padSkin: SkinID { didSet { save("theme.padSkin", padSkin.rawValue); refresh() } }
    var appearance: AppearanceMode { didSet { save("theme.appearance", appearance.rawValue) } }
    /// 0…1 — multiplie l'opacité et le rayon des halos lumineux.
    var glowIntensity: Double { didSet { save("theme.glow", glowIntensity) } }
    /// 0…1 — 0 = cartes opaques, 1 = transparence maximale du skin.
    var transparency: Double { didSet { save("theme.transparency", transparency) } }
    var animationsEnabled: Bool { didSet { save("theme.animations", animationsEnabled) } }
    var cinematicBackgrounds: Bool { didSet { save("theme.cinematic", cinematicBackgrounds) } }

    /// Aperçu temporaire (Studio d'apparence) : prioritaire tant qu'il n'est ni appliqué ni annulé.
    var previewSkin: SkinID? { didSet { refresh() } }

    private(set) var theme: AppTheme
    private(set) var palette: ResolvedPalette

    var deviceSkin: SkinID { isLargeDevice ? padSkin : phoneSkin }

    private init() {
        let d = UserDefaults.standard
        phoneSkin = SkinID(rawValue: d.string(forKey: "theme.phoneSkin") ?? "") ?? .neonAviation
        padSkin = SkinID(rawValue: d.string(forKey: "theme.padSkin") ?? "") ?? .neonAviation
        // Reprise de l'ancien réglage d'apparence s'il existe.
        appearance = AppearanceMode(rawValue: d.string(forKey: "theme.appearance") ?? d.string(forKey: "appearance") ?? "") ?? .system
        glowIntensity = d.object(forKey: "theme.glow") as? Double ?? 0.7
        transparency = d.object(forKey: "theme.transparency") as? Double ?? 0.7
        animationsEnabled = d.object(forKey: "theme.animations") as? Bool ?? true
        cinematicBackgrounds = d.object(forKey: "theme.cinematic") as? Bool ?? true
        let initial = SkinCatalog.theme(.neonAviation)
        theme = initial
        palette = ResolvedPalette(initial.palette)
        refresh()
    }

    private func refresh() {
        let id = previewSkin ?? deviceSkin
        if id != theme.id { apply(id) }
    }

    private func apply(_ id: SkinID) {
        let t = SkinCatalog.theme(id)
        theme = t
        palette = ResolvedPalette(t.palette)
    }

    private func save(_ key: String, _ value: Any) { defaults.set(value, forKey: key) }

    /// Sélectionne un skin pour l'appareil courant (iPhone ou iPad/Mac).
    func select(_ id: SkinID) {
        previewSkin = nil
        if isLargeDevice { padSkin = id } else { phoneSkin = id }
    }

    func beginPreview(_ id: SkinID) { previewSkin = id }
    func applyPreview() { if let p = previewSkin { select(p) } }
    func cancelPreview() { previewSkin = nil }

    /// Restaure les réglages d'apparence par défaut. N'affecte aucune donnée métier.
    func resetDefaults() {
        previewSkin = nil
        phoneSkin = .neonAviation
        padSkin = .neonAviation
        appearance = .system
        glowIntensity = 0.7
        transparency = 0.7
        animationsEnabled = true
        cinematicBackgrounds = true
    }
}

/// Applique le thème à la racine : schéma de couleurs, teinte, environnement.
struct ThemeProvider: ViewModifier {
    @State private var manager = ThemeManager.shared

    func body(content: Content) -> some View {
        content
            .environment(manager)
            .preferredColorScheme(manager.appearance.colorScheme)
            .tint(manager.palette.accent)
            .animation(manager.animationsEnabled ? .easeInOut(duration: 0.35) : nil, value: manager.theme.id)
    }
}

extension View {
    func themeProvider() -> some View { modifier(ThemeProvider()) }
}

/// Classe de disposition selon la taille de la fenêtre (iPhone, iPad portrait/paysage, Mac, fenêtres redimensionnées).
enum AdaptiveLayoutClass: Equatable {
    case phone, padPortrait, padLandscape, wide

    var bentoColumns: Int {
        switch self { case .phone: return 1; case .padPortrait: return 2; case .padLandscape: return 3; case .wide: return 4 }
    }
    /// Le panneau contextuel droit est affiché par défaut à partir du paysage.
    var showsContextPanelByDefault: Bool { self == .padLandscape || self == .wide }
}

enum AdaptiveLayoutManager {
    static func layoutClass(width: CGFloat, horizontalSizeClass: UserInterfaceSizeClass?) -> AdaptiveLayoutClass {
        if horizontalSizeClass == .compact || width < 600 { return .phone }
        if width < 900 { return .padPortrait }
        if width < 1300 { return .padLandscape }
        return .wide
    }
}
