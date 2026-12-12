import SwiftUI

/// Studio d'apparence : quatre skins avec aperçus, prévisualisation avant application,
/// jour / nuit / automatique, intensité lumineuse, transparence, animations,
/// fonds cinématiques, skin distinct iPhone / iPad, restauration des réglages.
/// Couche de présentation uniquement : aucune donnée métier n'est touchée.
struct AppearanceStudioView: View {
    @State private var tm = ThemeManager.shared
    @State private var confirmReset = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        @Bindable var tm = tm
        Form {
            Section {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: DS.Spacing.m)], spacing: DS.Spacing.m) {
                    ForEach(SkinCatalog.all) { theme in
                        skinCard(theme)
                    }
                }
                .padding(.vertical, DS.Spacing.s)
            } header: {
                Text("Skins")
            } footer: {
                Text("Touchez un skin pour le prévisualiser dans toute l'application, puis appliquez-le ou annulez. Vos données ne sont jamais modifiées.")
            }

            Section("Skin par appareil") {
                Picker("iPhone", selection: $tm.phoneSkin) {
                    ForEach(SkinCatalog.all) { Text($0.name).tag($0.id) }
                }
                Picker("iPad et Mac", selection: $tm.padSkin) {
                    ForEach(SkinCatalog.all) { Text($0.name).tag($0.id) }
                }
                LabeledContent("Cet appareil", value: tm.isLargeDevice ? "iPad / Mac" : "iPhone")
            }

            Section("Mode") {
                Picker("Apparence", selection: $tm.appearance) {
                    ForEach(AppearanceMode.allCases) { Text($0.label).tag($0) }
                }
                .pickerStyle(.segmented)
            }

            Section {
                VStack(alignment: .leading) {
                    LabeledContent("Intensité lumineuse", value: "\(Int(tm.glowIntensity * 100)) %")
                    Slider(value: $tm.glowIntensity, in: 0...1, step: 0.05) { Text("Intensité lumineuse") }
                }
                VStack(alignment: .leading) {
                    LabeledContent("Transparence", value: "\(Int(tm.transparency * 100)) %")
                    Slider(value: $tm.transparency, in: 0...1, step: 0.05) { Text("Transparence") }
                }
                Toggle("Animations", isOn: $tm.animationsEnabled)
                Toggle("Arrière-plans cinématiques", isOn: $tm.cinematicBackgrounds)
            } header: {
                Text("Effets")
            } footer: {
                Text("« Réduire les animations » et « Réduire la transparence » du système sont toujours respectés. Désactiver les effets réduit la consommation d'énergie.")
            }

            Section {
                Button("Restaurer les réglages par défaut", role: .destructive) { confirmReset = true }
            }
        }
        .navigationTitle("Studio d'apparence")
        .confirmationDialog("Restaurer l'apparence par défaut ?", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Restaurer", role: .destructive) { tm.resetDefaults() }
        } message: {
            Text("Seule l'apparence est réinitialisée. Dossiers, tâches, mémos, notes et réglages métier ne sont pas touchés.")
        }
        .onDisappear { if tm.previewSkin != nil { tm.cancelPreview() } }
    }

    private func skinCard(_ theme: AppTheme) -> some View {
        let isApplied = tm.deviceSkin == theme.id && tm.previewSkin == nil
        let isPreviewed = tm.previewSkin == theme.id
        return Button {
            Haptics.tap()
            if isApplied { tm.cancelPreview() } else { tm.beginPreview(theme.id) }
        } label: {
            VStack(alignment: .leading, spacing: DS.Spacing.s) {
                ThemePreview(theme: theme, scheme: scheme)
                    .frame(height: 170)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .strokeBorder(isApplied || isPreviewed ? DS.Palette.brandOrange : DS.Palette.border, lineWidth: isApplied || isPreviewed ? 2.5 : 1))
                HStack {
                    Text(theme.name).font(.subheadline.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary)
                    Spacer()
                    if isApplied { Label("Actif", systemImage: "checkmark.circle.fill").labelStyle(.iconOnly).foregroundStyle(DS.Palette.done) }
                    if isPreviewed { Label("Aperçu", systemImage: "eye").labelStyle(.iconOnly).foregroundStyle(DS.Palette.brandOrange) }
                }
                Text(theme.tagline).font(.caption).foregroundStyle(DS.Palette.textSecondary).lineLimit(2)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(theme.name)\(isApplied ? ", actif" : "")\(isPreviewed ? ", en aperçu" : "")")
    }
}

/// Bandeau d'aperçu affiché partout pendant une prévisualisation.
struct ThemePreviewBanner: View {
    @State private var tm = ThemeManager.shared

    var body: some View {
        if let id = tm.previewSkin {
            HStack(spacing: DS.Spacing.m) {
                Image(systemName: "eye").foregroundStyle(DS.Palette.brandOrange)
                Text("Aperçu : \(SkinCatalog.theme(id).name)").font(.subheadline.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary)
                Spacer()
                Button("Annuler") { tm.cancelPreview() }.buttonStyle(.bordered)
                Button("Appliquer") { tm.applyPreview(); Haptics.success() }.buttonStyle(.borderedProminent)
            }
            .padding(DS.Spacing.m)
            .background(.regularMaterial, in: Capsule())
            .padding(.horizontal)
            .transition(.move(edge: .top).combined(with: .opacity))
        }
    }
}

/// Miniature autonome d'un skin (n'utilise pas le skin actif) : fond, logo, indicateurs, cartes, micro.
struct ThemePreview: View {
    let theme: AppTheme
    let scheme: ColorScheme

    private func c(_ pair: ColorPair) -> Color { Color(rgb: scheme == .dark ? pair.dark : pair.light) }

    var body: some View {
        let p = theme.palette
        let fx = theme.effects
        GeometryReader { geo in
            let w = geo.size.width
            ZStack {
                LinearGradient(colors: [c(p.backgroundTop), c(p.backgroundBottom)], startPoint: .top, endPoint: .bottom)
                decoration(w: w, h: geo.size.height)
                VStack(spacing: 8) {
                    Image("BrandLogo").resizable().frame(width: 34, height: 34)
                        .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                        .shadow(color: c(p.glowPrimary).opacity(0.7), radius: 6)
                    HStack(spacing: 5) {
                        ForEach(0..<3, id: \.self) { i in
                            RoundedRectangle(cornerRadius: min(fx.cornerRadius, 10) / 2)
                                .fill(c(p.card).opacity(fx.cardOpacity))
                                .overlay(RoundedRectangle(cornerRadius: min(fx.cornerRadius, 10) / 2)
                                    .strokeBorder(i == 0 ? c(p.brand) : c(p.glowPrimary), lineWidth: 1))
                                .frame(height: 18)
                                .overlay(Capsule().fill(i == 0 ? c(p.brand) : c(p.secondary)).frame(width: 12, height: 3))
                        }
                    }
                    ForEach(0..<2, id: \.self) { _ in
                        RoundedRectangle(cornerRadius: min(fx.cornerRadius, 12) / 1.5)
                            .fill(c(p.card).opacity(fx.cardOpacity))
                            .overlay(RoundedRectangle(cornerRadius: min(fx.cornerRadius, 12) / 1.5)
                                .strokeBorder(fx.cardStyle == .metallicGold ? c(p.brandMetal) : c(p.border), lineWidth: 1))
                            .overlay(alignment: .leading) {
                                VStack(alignment: .leading, spacing: 3) {
                                    Capsule().fill(c(p.textPrimary).opacity(0.8)).frame(width: w * 0.35, height: 3)
                                    Capsule().fill(c(p.chartSeries)).frame(width: w * 0.5, height: 3)
                                }
                                .padding(.leading, 8)
                            }
                            .frame(height: 24)
                    }
                    Circle()
                        .fill(RadialGradient(colors: [Color(rgb: 0xFCD34D), c(p.brand)], center: .topLeading, startRadius: 1, endRadius: 18))
                        .frame(width: 22, height: 22)
                        .overlay(Image(systemName: "mic.fill").font(.system(size: 9, weight: .bold)).foregroundStyle(.white))
                        .overlay(Circle().strokeBorder(fx.micHalo == .goldRing ? c(p.brandMetal) : c(p.glowPrimary), lineWidth: 1.5).frame(width: 28, height: 28))
                }
                .padding(10)
            }
        }
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private func decoration(w: CGFloat, h: CGFloat) -> some View {
        let p = theme.palette
        switch theme.effects.background {
        case .runwayDusk:
            RadialGradient(colors: [c(p.horizon).opacity(0.5), .clear], center: .bottom, startRadius: 2, endRadius: h * 0.6)
        case .obsidianCinema:
            RadialGradient(colors: [c(p.brandMetal).opacity(0.35), .clear], center: .topTrailing, startRadius: 2, endRadius: w)
        case .hudGrid:
            Canvas { ctx, size in
                var grid = Path()
                var x: CGFloat = 0
                while x < size.width { grid.move(to: CGPoint(x: x, y: 0)); grid.addLine(to: CGPoint(x: x, y: size.height)); x += 12 }
                var y: CGFloat = 0
                while y < size.height { grid.move(to: CGPoint(x: 0, y: y)); grid.addLine(to: CGPoint(x: size.width, y: y)); y += 12 }
                ctx.stroke(grid, with: .color(c(p.secondary).opacity(0.12)), lineWidth: 0.5)
                for r in [20.0, 36.0, 52.0] {
                    ctx.stroke(Path(ellipseIn: CGRect(x: size.width * 0.8 - r, y: size.height * 0.15 - r, width: r * 2, height: r * 2)),
                               with: .color(c(p.secondary).opacity(0.3)), lineWidth: 0.8)
                }
            }
        case .titaniumLayers:
            ZStack {
                Circle().fill(c(p.accent).opacity(0.35)).frame(width: w * 0.8).offset(x: -w * 0.3, y: -h * 0.3)
                Circle().fill(c(p.horizon).opacity(0.3)).frame(width: w * 0.7).offset(x: w * 0.3, y: h * 0.35)
            }
            .blur(radius: 20)
        }
    }
}
