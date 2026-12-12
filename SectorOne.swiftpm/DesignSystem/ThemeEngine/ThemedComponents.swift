import SwiftUI

// Composants dont le RENDU change selon le skin (et non seulement la couleur) :
// cartes, fonds cinématiques, micro, icônes, logo, sélection de navigation.
// Tous respectent Réduire les animations / Réduire la transparence et les réglages du Studio.

// MARK: - Effets communs

enum ThemeFX {
    /// Facteur de halo : intensité (Studio) × atténuation en mode jour.
    static func glowFactor(_ scheme: ColorScheme) -> Double {
        ThemeManager.shared.glowIntensity * (scheme == .dark ? 1 : 0.45)
    }

    static func animationsAllowed(reduceMotion: Bool) -> Bool {
        ThemeManager.shared.animationsEnabled && !reduceMotion
    }
}

// MARK: - Carte

struct CardModifier: ViewModifier {
    var padding: CGFloat = DS.Spacing.l
    var glow: Color? = nil
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        let tm = ThemeManager.shared
        let fx = tm.theme.effects
        let pal = tm.palette
        let shape = RoundedRectangle(cornerRadius: fx.cornerRadius, style: .continuous)
        // transparence 0 → carte opaque ; 1 → opacité minimale prévue par le skin.
        let opacity = reduceTransparency ? 1 : 1 - (1 - fx.cardOpacity) * tm.transparency
        let factor = ThemeFX.glowFactor(scheme)
        let glowColor = glow ?? pal.glowPrimary

        return content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                ZStack {
                    if fx.usesMaterial && !reduceTransparency && opacity < 1 {
                        shape.fill(.ultraThinMaterial)
                    }
                    shape.fill(pal.card.opacity(opacity))
                    switch fx.cardStyle {
                    case .metallicGold:
                        shape.fill(LinearGradient(colors: [pal.brandMetal.opacity(0.10), .clear, pal.brand.opacity(0.05)],
                                                  startPoint: .top, endPoint: .bottom))
                    case .frostedGlass:
                        shape.fill(LinearGradient(colors: [.white.opacity(scheme == .dark ? 0.10 : 0.55), .clear],
                                                  startPoint: .top, endPoint: .center))
                    case .hudBracket:
                        HUDScanlines().clipShape(shape).opacity(0.5)
                    case .neonOutline:
                        EmptyView()
                    }
                }
            }
            .overlay {
                switch fx.cardStyle {
                case .neonOutline:
                    shape.strokeBorder(LinearGradient(colors: [glowColor.opacity(0.9), pal.glowSecondary.opacity(0.55), glowColor.opacity(0.25)],
                                                      startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: fx.borderWidth)
                case .metallicGold:
                    shape.strokeBorder(LinearGradient(colors: [pal.brandMetal, pal.brandMetal.opacity(0.15), pal.brandMetal.opacity(0.7)],
                                                      startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: fx.borderWidth)
                case .hudBracket:
                    ZStack {
                        shape.strokeBorder(pal.border.opacity(0.9), lineWidth: fx.borderWidth)
                        CornerBrackets(length: 12).stroke(glowColor, lineWidth: 2)
                    }
                case .frostedGlass:
                    shape.strokeBorder(LinearGradient(colors: [pal.glassStroke.opacity(0.9), pal.glassStroke.opacity(0.1)],
                                                      startPoint: .top, endPoint: .bottom), lineWidth: fx.borderWidth)
                }
            }
            .shadow(color: glowColor.opacity(fx.glowOpacity * factor), radius: fx.glowRadius * max(factor, 0.2))
            .shadow(color: .black.opacity(scheme == .dark ? 0.35 : 0.06), radius: 10, y: 6)
    }
}

extension View {
    func card(padding: CGFloat = DS.Spacing.l, glow: Color? = nil) -> some View { modifier(CardModifier(padding: padding, glow: glow)) }
    func screenBackground() -> some View { background(AppBackground().ignoresSafeArea()) }
}

/// Coins en équerre des panneaux HUD.
struct CornerBrackets: Shape {
    var length: CGFloat
    func path(in r: CGRect) -> Path {
        var p = Path()
        let l = min(length, r.width / 4, r.height / 4)
        let corners: [(CGFloat, CGFloat, CGFloat, CGFloat)] = [(r.minX, r.minY, 1, 1), (r.maxX, r.minY, -1, 1), (r.minX, r.maxY, 1, -1), (r.maxX, r.maxY, -1, -1)]
        for (x, y, dx, dy) in corners {
            p.move(to: CGPoint(x: x + dx * l, y: y))
            p.addLine(to: CGPoint(x: x, y: y))
            p.addLine(to: CGPoint(x: x, y: y + dy * l))
        }
        return p
    }
}

struct HUDScanlines: View {
    var body: some View {
        Canvas { ctx, size in
            var y: CGFloat = 0
            while y < size.height {
                ctx.fill(Path(CGRect(x: 0, y: y, width: size.width, height: 1)), with: .color(DS.Palette.cyan.opacity(0.05)))
                y += 4
            }
        }
        .allowsHitTesting(false)
    }
}

// MARK: - Fonds cinématiques

/// Fond d'écran du skin actif. Sans « arrière-plans cinématiques », un simple dégradé.
struct AppBackground: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let tm = ThemeManager.shared
        let pal = tm.palette
        ZStack {
            LinearGradient(colors: [pal.backgroundTop, pal.backgroundBottom], startPoint: .top, endPoint: .bottom)
            if tm.cinematicBackgrounds {
                switch tm.theme.effects.background {
                case .runwayDusk: RunwayDuskBackground(animated: ThemeFX.animationsAllowed(reduceMotion: reduceMotion))
                case .obsidianCinema: ObsidianBackground(animated: ThemeFX.animationsAllowed(reduceMotion: reduceMotion))
                case .hudGrid: HUDGridBackground(animated: ThemeFX.animationsAllowed(reduceMotion: reduceMotion))
                case .titaniumLayers: TitaniumBackground(animated: ThemeFX.animationsAllowed(reduceMotion: reduceMotion))
                }
                ThemeTexture()
            }
        }
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }
}

struct RunwayDuskBackground: View {
    var animated: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pal = ThemeManager.shared.palette
        let factor = ThemeFX.glowFactor(scheme)
        TimelineView(.animation(minimumInterval: 1.0 / 6, paused: !animated)) { tl in
            let t = tl.date.timeIntervalSinceReferenceDate
            Canvas { ctx, size in
                let w = size.width, h = size.height
                let horizonY = h * 0.72
                // Halo d'horizon
                ctx.fill(Path(ellipseIn: CGRect(x: w * 0.1, y: horizonY - h * 0.12, width: w * 0.8, height: h * 0.24)),
                         with: .radialGradient(Gradient(colors: [pal.horizon.opacity(0.35 * factor + 0.05), .clear]),
                                               center: CGPoint(x: w / 2, y: horizonY), startRadius: 0, endRadius: w * 0.45))
                // Relief
                var hills = Path()
                hills.move(to: CGPoint(x: 0, y: horizonY))
                hills.addCurve(to: CGPoint(x: w * 0.4, y: horizonY), control1: CGPoint(x: w * 0.12, y: horizonY - 22), control2: CGPoint(x: w * 0.25, y: horizonY - 8))
                hills.addCurve(to: CGPoint(x: w, y: horizonY), control1: CGPoint(x: w * 0.7, y: horizonY - 26), control2: CGPoint(x: w * 0.85, y: horizonY - 6))
                hills.addLine(to: CGPoint(x: w, y: horizonY + 1)); hills.addLine(to: CGPoint(x: 0, y: horizonY + 1))
                ctx.fill(hills, with: .color(pal.backgroundBottom.opacity(0.8)))
                // Piste et feux de bord (scintillement discret si animé)
                for i in 0..<14 {
                    let k = CGFloat(i) / 13
                    let y = horizonY + (h - horizonY) * pow(k, 1.6)
                    let spread = 0.01 + 0.42 * pow(k, 1.6)
                    let r = 1 + 3.5 * k
                    let pulse = animated ? 0.65 + 0.35 * sin(t * 2 + Double(i) * 0.6) : 1
                    let c = pal.brand.opacity((0.35 + 0.6 * factor) * pulse)
                    ctx.fill(Path(ellipseIn: CGRect(x: w * (0.5 - spread) - r, y: y - r, width: r * 2, height: r * 2)), with: .color(c))
                    ctx.fill(Path(ellipseIn: CGRect(x: w * (0.5 + spread) - r, y: y - r, width: r * 2, height: r * 2)), with: .color(c))
                }
                var axis = Path()
                axis.move(to: CGPoint(x: w / 2, y: horizonY + 6)); axis.addLine(to: CGPoint(x: w / 2, y: h))
                ctx.stroke(axis, with: .color(.white.opacity(0.12)), style: StrokeStyle(lineWidth: 2, dash: [10, 14]))
            }
        }
    }
}

struct ObsidianBackground: View {
    var animated: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pal = ThemeManager.shared.palette
        let factor = ThemeFX.glowFactor(scheme)
        TimelineView(.animation(minimumInterval: 1.0 / 10, paused: !animated)) { tl in
            let phase = animated ? (sin(tl.date.timeIntervalSinceReferenceDate / 6) + 1) / 2 : 0.5
            ZStack {
                RadialGradient(colors: [pal.horizon.opacity(0.28 * factor + 0.04), .clear], center: .bottomLeading, startRadius: 10, endRadius: 520)
                RadialGradient(colors: [pal.brandMetal.opacity(0.22 * factor + 0.03), .clear], center: .topTrailing, startRadius: 10, endRadius: 480)
                // Trait de lumière chaud qui glisse lentement (effet cinéma).
                LinearGradient(colors: [.clear, pal.brandMetal.opacity(0.10 * factor), .clear],
                               startPoint: UnitPoint(x: phase - 0.3, y: 0), endPoint: UnitPoint(x: phase + 0.3, y: 1))
                    .blendMode(.screen)
            }
        }
    }
}

struct HUDGridBackground: View {
    var animated: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pal = ThemeManager.shared.palette
        let factor = ThemeFX.glowFactor(scheme)
        TimelineView(.animation(minimumInterval: 1.0 / 12, paused: !animated)) { tl in
            let angle = animated ? Angle(degrees: (tl.date.timeIntervalSinceReferenceDate * 40).truncatingRemainder(dividingBy: 360)) : .degrees(30)
            ZStack {
                Canvas { ctx, size in
                    let step: CGFloat = 32
                    var grid = Path()
                    var x: CGFloat = 0
                    while x < size.width { grid.move(to: CGPoint(x: x, y: 0)); grid.addLine(to: CGPoint(x: x, y: size.height)); x += step }
                    var y: CGFloat = 0
                    while y < size.height { grid.move(to: CGPoint(x: 0, y: y)); grid.addLine(to: CGPoint(x: size.width, y: y)); y += step }
                    ctx.stroke(grid, with: .color(pal.secondary.opacity(0.05 + 0.03 * factor)), lineWidth: 0.5)
                    // Cercles radar
                    let c = CGPoint(x: size.width * 0.82, y: size.height * 0.14)
                    for i in 1...4 {
                        let r = CGFloat(i) * 46
                        ctx.stroke(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)),
                                   with: .color(pal.secondary.opacity(0.10 + 0.08 * factor)), lineWidth: 1)
                    }
                    var cross = Path()
                    cross.move(to: CGPoint(x: c.x - 190, y: c.y)); cross.addLine(to: CGPoint(x: c.x + 190, y: c.y))
                    cross.move(to: CGPoint(x: c.x, y: c.y - 190)); cross.addLine(to: CGPoint(x: c.x, y: c.y + 190))
                    ctx.stroke(cross, with: .color(pal.secondary.opacity(0.12)), lineWidth: 0.5)
                }
                GeometryReader { geo in
                    let c = CGPoint(x: geo.size.width * 0.82, y: geo.size.height * 0.14)
                    Circle()
                        .fill(AngularGradient(colors: [pal.secondary.opacity(0.22 * factor), .clear, .clear], center: .center, angle: angle))
                        .frame(width: 368, height: 368)
                        .position(c)
                }
            }
        }
    }
}

struct TitaniumBackground: View {
    var animated: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pal = ThemeManager.shared.palette
        TimelineView(.animation(minimumInterval: 1.0 / 15, paused: !animated)) { tl in
            let t = animated ? tl.date.timeIntervalSinceReferenceDate / 8 : 0
            GeometryReader { geo in
                let w = geo.size.width, h = geo.size.height
                ZStack {
                    Circle().fill(pal.accent.opacity(scheme == .dark ? 0.35 : 0.22)).frame(width: w * 0.8)
                        .position(x: w * (0.2 + 0.05 * sin(t)), y: h * 0.15)
                    Circle().fill(pal.brandMetal.opacity(0.30)).frame(width: w * 0.7)
                        .position(x: w * (0.85 + 0.04 * cos(t)), y: h * 0.45)
                    Circle().fill(pal.horizon.opacity(scheme == .dark ? 0.22 : 0.28)).frame(width: w * 0.6)
                        .position(x: w * 0.35, y: h * (0.9 + 0.03 * sin(t * 1.3)))
                }
                .blur(radius: 70)
            }
        }
    }
}

/// Texture du skin (ressource graphique séparée), posée en mosaïque.
struct ThemeTexture: View {
    var body: some View {
        let assets = ThemeManager.shared.theme.assets
        Image(assets.textureName)
            .resizable(resizingMode: .tile)
            .blendMode(assets.textureBlend.mode)
            .opacity(assets.textureOpacity)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

// MARK: - Pointeur (iPad / Mac)

extension View {
    /// Retour visuel au survol du trackpad ou de la souris (iPad, Mac Catalyst).
    func pointerHover(_ lift: Bool = false) -> some View {
        #if os(iOS)
        return self.contentShape(.hoverEffect, RoundedRectangle(cornerRadius: DS.Radius.l, style: .continuous))
            .hoverEffect(lift ? .lift : .highlight)
        #else
        return self
        #endif
    }
}

// MARK: - Logo (image fournie, identique dans les quatre skins)

/// Logo SECTOR ONE : l'image fournie, sans inscription. Seul l'éclairage (halo) suit le skin.
struct SectorOneLogo: View {
    var size: CGFloat = 72
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pal = ThemeManager.shared.palette
        let factor = ThemeFX.glowFactor(scheme)
        Image(ThemeManager.shared.theme.assets.logoImageName)
            .resizable()
            .interpolation(.high)
            .aspectRatio(1, contentMode: .fit)
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.2, style: .continuous))
            .shadow(color: pal.glowPrimary.opacity(0.55 * factor), radius: size * 0.12 * max(factor, 0.2))
            .shadow(color: pal.glowSecondary.opacity(0.35 * factor), radius: size * 0.06, y: size * 0.04)
            .accessibilityLabel("SECTOR ONE")
    }
}

// MARK: - Micro (identité forte constante : cœur orange, halo selon le skin)

struct MicButton: View {
    var size: CGFloat = 64
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pal = ThemeManager.shared.palette
        let factor = ThemeFX.glowFactor(scheme)
        Button {
            Haptics.tap()
            action()
        } label: {
            ZStack {
                halo(pal: pal, factor: factor)
                Circle()
                    .fill(RadialGradient(colors: [Color(rgb: 0xFCD34D), pal.brand, Color(rgb: 0x9A3412)],
                                         center: .topLeading, startRadius: 2, endRadius: size))
                    .shadow(color: pal.brand.opacity(0.35 + 0.3 * factor), radius: 6 + 10 * factor, y: 3)
                    .frame(width: size, height: size)
                Image(systemName: "mic.fill")
                    .font(.system(size: size * 0.38, weight: .semibold))
                    .foregroundStyle(.white)
            }
            .frame(width: size * 1.3, height: size * 1.3)
            .contentShape(Circle())
        }
        .buttonStyle(.plain)
        #if os(iOS)
        .hoverEffect(.lift)
        #endif
        .accessibilityLabel("Nouveau mémo vocal")
        .accessibilityHint("Démarre immédiatement un enregistrement")
    }

    @ViewBuilder
    private func halo(pal: ResolvedPalette, factor: Double) -> some View {
        let d = size * 1.24
        switch ThemeManager.shared.theme.effects.micHalo {
        case .neonRing:
            Circle().strokeBorder(pal.glowPrimary.opacity(0.8), lineWidth: 2.5).frame(width: d, height: d)
                .shadow(color: pal.glowPrimary.opacity(0.7 * factor), radius: 12 * factor)
        case .goldRing:
            Circle().strokeBorder(AngularGradient(colors: [pal.brandMetal, pal.brand.opacity(0.4), pal.brandMetal], center: .center), lineWidth: 3)
                .frame(width: d, height: d)
                .shadow(color: pal.brandMetal.opacity(0.5 * factor), radius: 10 * factor)
        case .hudTicks:
            ZStack {
                ForEach(0..<36, id: \.self) { i in
                    Rectangle().fill(pal.secondary.opacity(i % 3 == 0 ? 0.9 : 0.45))
                        .frame(width: 1.5, height: i % 3 == 0 ? 7 : 4)
                        .offset(y: -d / 2)
                        .rotationEffect(.degrees(Double(i) * 10))
                }
                Circle().stroke(pal.secondary.opacity(0.35), lineWidth: 1).frame(width: d * 0.9, height: d * 0.9)
            }
            .frame(width: d, height: d)
        case .glassRing:
            Circle().fill(.ultraThinMaterial).frame(width: d, height: d)
                .overlay(Circle().strokeBorder(pal.glassStroke.opacity(0.8), lineWidth: 1))
                .shadow(color: pal.glowPrimary.opacity(0.35 * factor), radius: 14 * factor)
        }
    }
}

// MARK: - Icônes thématisées

struct ThemedIcon: View {
    let symbol: String
    var color: Color = DS.Palette.accent
    var size: CGFloat = 26
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pal = ThemeManager.shared.palette
        let factor = ThemeFX.glowFactor(scheme)
        switch ThemeManager.shared.theme.assets.iconRendering {
        case .outlineGlow:
            Image(systemName: symbol)
                .font(.system(size: size, weight: .regular))
                .foregroundStyle(color)
                .shadow(color: color.opacity(0.7 * factor), radius: 6 * factor)
        case .gilded3D:
            Image(systemName: symbol)
                .symbolVariant(.fill)
                .font(.system(size: size, weight: .semibold))
                .foregroundStyle(LinearGradient(colors: [Color(rgb: 0xFDE68A), pal.brandMetal, Color(rgb: 0x92400E)],
                                                startPoint: .top, endPoint: .bottom))
                .shadow(color: .black.opacity(0.5), radius: 1, x: 1, y: 2)
                .shadow(color: pal.brandMetal.opacity(0.45 * factor), radius: 8 * factor)
        case .hudFramed:
            Image(systemName: symbol)
                .font(.system(size: size * 0.85, weight: .light))
                .foregroundStyle(color)
                .padding(size * 0.3)
                .overlay(CornerBrackets(length: size * 0.35).stroke(pal.secondary.opacity(0.8), lineWidth: 1.5))
                .shadow(color: pal.secondary.opacity(0.5 * factor), radius: 5 * factor)
        case .glassHierarchical:
            Image(systemName: symbol)
                .symbolRenderingMode(.hierarchical)
                .font(.system(size: size * 0.9, weight: .medium))
                .foregroundStyle(color)
                .padding(size * 0.3)
                .background(.ultraThinMaterial, in: Circle())
                .overlay(Circle().strokeBorder(pal.glassStroke.opacity(0.7), lineWidth: 0.8))
        }
    }
}

// MARK: - Sélection dans la navigation latérale

struct SidebarSelectionBackground: View {
    let selected: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pal = ThemeManager.shared.palette
        let factor = ThemeFX.glowFactor(scheme)
        let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
        if selected {
            switch ThemeManager.shared.theme.layout.sidebarSelection {
            case .glowPill:
                shape.fill(LinearGradient(colors: [pal.brand.opacity(0.85), pal.brand.opacity(0.45)], startPoint: .leading, endPoint: .trailing))
                    .overlay(shape.strokeBorder(pal.brand, lineWidth: 1))
                    .shadow(color: pal.brand.opacity(0.6 * factor), radius: 10 * factor)
            case .goldPill:
                shape.fill(LinearGradient(colors: [pal.brandMetal.opacity(0.9), pal.brand.opacity(0.7)], startPoint: .leading, endPoint: .trailing))
                    .shadow(color: pal.brandMetal.opacity(0.5 * factor), radius: 10 * factor)
            case .bracket:
                ZStack {
                    shape.fill(pal.secondary.opacity(0.12))
                    CornerBrackets(length: 8).stroke(pal.brand, lineWidth: 2)
                }
            case .glassPill:
                shape.fill(.ultraThinMaterial)
                    .overlay(shape.fill(pal.brand.opacity(0.25)))
                    .overlay(shape.strokeBorder(pal.glassStroke.opacity(0.8), lineWidth: 1))
            }
        } else {
            Color.clear
        }
    }

    /// Couleur du texte de l'élément sélectionné selon le skin.
    static var selectedForeground: Color {
        switch ThemeManager.shared.theme.layout.sidebarSelection {
        case .glowPill, .goldPill: return .white
        case .bracket, .glassPill: return DS.Palette.textPrimary
        }
    }
}
