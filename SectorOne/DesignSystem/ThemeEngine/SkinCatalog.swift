import SwiftUI

/// Les quatre skins. Chacun définit sa palette (jour + nuit), sa typographie,
/// ses effets, ses ressources et certaines dispositions.
enum SkinCatalog {
    static let all: [AppTheme] = [neonAviation, obsidianGold, holographicHUD, titaniumGlass]

    static func theme(_ id: SkinID) -> AppTheme { all.first { $0.id == id } ?? neonAviation }

    // MARK: 01 — NEON AVIATION
    static let neonAviation = AppTheme(
        id: .neonAviation,
        name: "Neon Aviation",
        tagline: "Piste au crépuscule, bleu électrique, balisage orange",
        palette: ThemePalette(
            backgroundTop: ColorPair(0xE8F0FC, 0x050B16),
            backgroundBottom: ColorPair(0xF6F9FD, 0x0B1830),
            backgroundSecondary: ColorPair(0xE6EDF7, 0x0E1C33),
            card: ColorPair(0xFFFFFF, 0x0F1D35),
            cardElevated: ColorPair(0xFFFFFF, 0x152742),
            border: ColorPair(0xD5E0EE, 0x1E3A63),
            strong: ColorPair(0x0F2747, 0xF1F5F9),
            accent: ColorPair(0x2563EB, 0x3B82F6),
            secondary: ColorPair(0x0891B2, 0x22D3EE),
            textPrimary: ColorPair(0x14213A, 0xF1F5F9),
            textSecondary: ColorPair(0x5B6B84, 0x93A9C6),
            brand: ColorPair(0xEA580C, 0xFB923C),
            brandMetal: ColorPair(0x94A3B8, 0xCBD5E1),
            glassStroke: ColorPair(0xFFFFFF, 0x3B6FB6),
            chartSeries: ColorPair(0x2563EB, 0x3B82F6),
            chartTrack: ColorPair(0xE2E8F0, 0x1E3354),
            glowPrimary: ColorPair(0x3B82F6, 0x3B9BFF),
            glowSecondary: ColorPair(0xF97316, 0xFF8A2B),
            horizon: ColorPair(0xFDBA74, 0xF97316)),
        typography: ThemeTypography(titleDesign: .standard, numberDesign: .rounded, labelDesign: .standard,
                                    titleWeight: .bold, sectionTracking: 0.8, uppercaseSections: true),
        effects: ThemeEffects(cardStyle: .neonOutline, cornerRadius: 18, borderWidth: 1.2, glowRadius: 14, glowOpacity: 0.45,
                              cardOpacity: 0.82, usesMaterial: true, background: .runwayDusk, ambient: .runwayLights, micHalo: .neonRing),
        assets: ThemeAssets(iconRendering: .outlineGlow, showsRunway: true, showsRadar: false, showsTechGrid: false),
        layout: ThemeLayout(phoneHeader: .runwayHero, sidebarSelection: .glowPill, bentoSpacing: 14, phoneModuleColumns: 3, kpiStyleCompact: true))

    // MARK: 02 — OBSIDIAN GOLD
    static let obsidianGold = AppTheme(
        id: .obsidianGold,
        name: "Obsidian Gold",
        tagline: "Noir profond, ambre et or métallique, ambiance cinéma",
        palette: ThemePalette(
            backgroundTop: ColorPair(0xFBF4EA, 0x050403),
            backgroundBottom: ColorPair(0xF4E8D8, 0x120C06),
            backgroundSecondary: ColorPair(0xF3E7D6, 0x15100A),
            card: ColorPair(0xFFFBF5, 0x120E0A),
            cardElevated: ColorPair(0xFFFFFF, 0x1B140D),
            border: ColorPair(0xE9D5B5, 0x3A2A16),
            strong: ColorPair(0x3B2410, 0xFDF4E3),
            accent: ColorPair(0xB45309, 0xF59E0B),
            secondary: ColorPair(0x1D4ED8, 0x3B82F6),
            textPrimary: ColorPair(0x2A1D10, 0xF8EEDD),
            textSecondary: ColorPair(0x7C6650, 0xB8A288),
            brand: ColorPair(0xC2410C, 0xFB923C),
            brandMetal: ColorPair(0xB7791F, 0xF6C66B),
            glassStroke: ColorPair(0xF2D4A0, 0x7A5520),
            chartSeries: ColorPair(0x1D4ED8, 0x3B82F6),
            chartTrack: ColorPair(0xEADCC6, 0x2B2014),
            glowPrimary: ColorPair(0xD97706, 0xF59E0B),
            glowSecondary: ColorPair(0x2563EB, 0x3B82F6),
            horizon: ColorPair(0xFBBF24, 0xF97316)),
        typography: ThemeTypography(titleDesign: .serif, numberDesign: .standard, labelDesign: .standard,
                                    titleWeight: .semibold, sectionTracking: 1.6, uppercaseSections: true),
        effects: ThemeEffects(cardStyle: .metallicGold, cornerRadius: 16, borderWidth: 1, glowRadius: 18, glowOpacity: 0.35,
                              cardOpacity: 0.9, usesMaterial: false, background: .obsidianCinema, ambient: .warmShimmer, micHalo: .goldRing),
        assets: ThemeAssets(iconRendering: .gilded3D, showsRunway: false, showsRadar: false, showsTechGrid: false),
        layout: ThemeLayout(phoneHeader: .cinematicBadges, sidebarSelection: .goldPill, bentoSpacing: 16, phoneModuleColumns: 3, kpiStyleCompact: false))

    // MARK: 03 — HOLOGRAPHIC HUD
    static let holographicHUD = AppTheme(
        id: .holographicHUD,
        name: "Holographic HUD",
        tagline: "Cockpit futuriste, grilles techniques, radar",
        palette: ThemePalette(
            backgroundTop: ColorPair(0xE6F2FA, 0x020814),
            backgroundBottom: ColorPair(0xF1F8FC, 0x061628),
            backgroundSecondary: ColorPair(0xDCEBF5, 0x07182C),
            card: ColorPair(0xF7FBFE, 0x06152A),
            cardElevated: ColorPair(0xFFFFFF, 0x0A1E38),
            border: ColorPair(0x9CC9E6, 0x15507E),
            strong: ColorPair(0x08345A, 0xD9F3FF),
            accent: ColorPair(0x0369A1, 0x38BDF8),
            secondary: ColorPair(0x0E7490, 0x22D3EE),
            textPrimary: ColorPair(0x0B2540, 0xE0F4FF),
            textSecondary: ColorPair(0x4A6A85, 0x7FB2D4),
            brand: ColorPair(0xEA580C, 0xFB923C),
            brandMetal: ColorPair(0x64748B, 0x94A3B8),
            glassStroke: ColorPair(0x7DD3FC, 0x22D3EE),
            chartSeries: ColorPair(0x0369A1, 0x0EA5E9),
            chartTrack: ColorPair(0xD6E6F2, 0x0D2A45),
            glowPrimary: ColorPair(0x0EA5E9, 0x22D3EE),
            glowSecondary: ColorPair(0xF97316, 0xFB923C),
            horizon: ColorPair(0x7DD3FC, 0x0EA5E9)),
        typography: ThemeTypography(titleDesign: .standard, numberDesign: .monospaced, labelDesign: .monospaced,
                                    titleWeight: .semibold, sectionTracking: 2.0, uppercaseSections: true),
        effects: ThemeEffects(cardStyle: .hudBracket, cornerRadius: 8, borderWidth: 1, glowRadius: 10, glowOpacity: 0.5,
                              cardOpacity: 0.78, usesMaterial: true, background: .hudGrid, ambient: .radarSweep, micHalo: .hudTicks),
        assets: ThemeAssets(iconRendering: .hudFramed, showsRunway: false, showsRadar: true, showsTechGrid: true),
        layout: ThemeLayout(phoneHeader: .hudRadar, sidebarSelection: .bracket, bentoSpacing: 10, phoneModuleColumns: 3, kpiStyleCompact: true))

    // MARK: 04 — TITANIUM GLASS
    static let titaniumGlass = AppTheme(
        id: .titaniumGlass,
        name: "Titanium Glass",
        tagline: "Verre multicouche, reflets titane, profondeur",
        palette: ThemePalette(
            backgroundTop: ColorPair(0xDCE8F6, 0x0A1424),
            backgroundBottom: ColorPair(0xF3F6FA, 0x16233A),
            backgroundSecondary: ColorPair(0xE8EEF6, 0x152238),
            card: ColorPair(0xFFFFFF, 0x1B2A44),
            cardElevated: ColorPair(0xFFFFFF, 0x22345A),
            border: ColorPair(0xFFFFFF, 0x50627F),
            strong: ColorPair(0x13294B, 0xF8FAFC),
            accent: ColorPair(0x2563EB, 0x60A5FA),
            secondary: ColorPair(0x0891B2, 0x67E8F9),
            textPrimary: ColorPair(0x13203A, 0xF1F5F9),
            textSecondary: ColorPair(0x55657F, 0xA7B4C8),
            brand: ColorPair(0xEA580C, 0xFB923C),
            brandMetal: ColorPair(0x8A94A6, 0xD4DAE3),
            glassStroke: ColorPair(0xFFFFFF, 0xC7D2E0),
            chartSeries: ColorPair(0x2563EB, 0x3B82F6),
            chartTrack: ColorPair(0xE2E8F0, 0x2B3D5C),
            glowPrimary: ColorPair(0x93C5FD, 0x60A5FA),
            glowSecondary: ColorPair(0xFDBA74, 0xFB923C),
            horizon: ColorPair(0xFED7AA, 0xF97316)),
        typography: ThemeTypography(titleDesign: .standard, numberDesign: .rounded, labelDesign: .standard,
                                    titleWeight: .semibold, sectionTracking: 0.4, uppercaseSections: false),
        effects: ThemeEffects(cardStyle: .frostedGlass, cornerRadius: 22, borderWidth: 1, glowRadius: 20, glowOpacity: 0.25,
                              cardOpacity: 0.55, usesMaterial: true, background: .titaniumLayers, ambient: .floatingLayers, micHalo: .glassRing),
        assets: ThemeAssets(iconRendering: .glassHierarchical, showsRunway: false, showsRadar: false, showsTechGrid: false),
        layout: ThemeLayout(phoneHeader: .glassBanner, sidebarSelection: .glassPill, bentoSpacing: 16, phoneModuleColumns: 3, kpiStyleCompact: false))
}
