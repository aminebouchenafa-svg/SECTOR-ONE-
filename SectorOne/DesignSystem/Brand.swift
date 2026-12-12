import SwiftUI
import SectorOneCore

// Éléments d'identité inspirés des images de référence (§5) : logo « S » en
// ruban bleu/orange avec onde vocale et avion, épaulette de commandant,
// tuiles KPI vitrées, barre d'onglets à micro central surélevé.
// Volontairement dessinés en SwiftUI (vectoriel, jour/nuit, aucune image importée).

/// Logo SECTOR ONE : ruban en « S », onde vocale au centre, avion en sortie de virage.
struct SectorOneLogo: View {
    var size: CGFloat = 72
    var showsWordmark = false

    var body: some View {
        VStack(spacing: size * 0.08) {
            ZStack {
                SRibbon()
                    .stroke(LinearGradient(colors: [DS.Palette.accent, Color(rgb: 0xCBD5E1), DS.Palette.brandOrange],
                                           startPoint: .topTrailing, endPoint: .bottomLeading),
                            style: StrokeStyle(lineWidth: size * 0.11, lineCap: .round, lineJoin: .round))
                    .shadow(color: DS.Palette.accent.opacity(0.45), radius: size * 0.08)
                HStack(spacing: size * 0.025) {
                    ForEach([0.25, 0.5, 0.9, 0.55, 0.3], id: \.self) { h in
                        Capsule().fill(DS.Palette.cyan).frame(width: size * 0.03, height: size * 0.22 * h)
                    }
                }
                Image(systemName: "airplane")
                    .font(.system(size: size * 0.2, weight: .bold))
                    .foregroundStyle(DS.Palette.textPrimary)
                    .rotationEffect(.degrees(-28))
                    .offset(x: size * 0.4, y: -size * 0.36)
            }
            .frame(width: size, height: size)
            if showsWordmark {
                Text("SECTOR ONE")
                    .font(.system(size: size * 0.2, weight: .heavy, design: .default))
                    .tracking(size * 0.02)
                    .foregroundStyle(DS.Palette.navy)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("SECTOR ONE")
    }
}

struct SRibbon: Shape {
    func path(in r: CGRect) -> Path {
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + x * r.width, y: r.minY + y * r.height) }
        var path = Path()
        path.move(to: p(0.80, 0.20))
        path.addCurve(to: p(0.28, 0.35), control1: p(0.60, 0.04), control2: p(0.18, 0.12))
        path.addCurve(to: p(0.74, 0.66), control1: p(0.36, 0.50), control2: p(0.72, 0.47))
        path.addCurve(to: p(0.18, 0.80), control1: p(0.78, 0.90), control2: p(0.36, 0.97))
        return path
    }
}

/// Épaulette de commandant (4 galons dorés), utilisée dans l'en-tête d'accueil.
struct Epaulette: View {
    var stripes = 4
    var body: some View {
        VStack(spacing: 3) {
            ForEach(0..<stripes, id: \.self) { _ in
                RoundedRectangle(cornerRadius: 1.5)
                    .fill(LinearGradient(colors: [DS.Palette.brandGold, Color(rgb: 0xB45309)], startPoint: .top, endPoint: .bottom))
                    .frame(width: 26, height: 4)
            }
        }
        .padding(8)
        .background(Color(rgb: 0x0B1220), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
        .accessibilityHidden(true)
    }
}

/// Tuile KPI des références : icône colorée, libellé, grand chiffre.
struct KPITile: View {
    let icon: String
    let label: String
    let value: Int
    let color: Color

    var body: some View {
        HStack(spacing: DS.Spacing.m) {
            Image(systemName: icon)
                .font(.title2.weight(.semibold))
                .foregroundStyle(color)
                .frame(width: 40, height: 40)
                .background(color.opacity(0.14), in: RoundedRectangle(cornerRadius: DS.Radius.m, style: .continuous))
            VStack(alignment: .leading, spacing: 0) {
                Text(label).font(.subheadline.weight(.medium)).foregroundStyle(DS.Palette.textPrimary).lineLimit(1)
                Text("\(value)").font(.system(.title, design: .rounded).weight(.bold)).foregroundStyle(color).monospacedDigit()
            }
            Spacer(minLength: 0)
        }
        .card(padding: DS.Spacing.m, glow: color)
        .accessibilityElement(children: .combine)
    }
}

/// Tuile de module (grille d'icônes des références iPhone).
struct ModuleTile: View {
    let icon: String
    let title: String
    let color: Color
    var badge: Int = 0

    var body: some View {
        VStack(spacing: DS.Spacing.s) {
            Image(systemName: icon)
                .font(.system(size: 28, weight: .regular))
                .foregroundStyle(LinearGradient(colors: [color, color.opacity(0.7)], startPoint: .top, endPoint: .bottom))
                .frame(height: 34)
            Text(title).font(.caption.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, minHeight: 74)
        .card(padding: DS.Spacing.s, glow: color)
        .overlay(alignment: .topTrailing) {
            if badge > 0 {
                Text("\(badge)")
                    .font(.caption2.weight(.bold)).foregroundStyle(.white)
                    .padding(.horizontal, 6).padding(.vertical, 2)
                    .background(DS.Palette.brandOrange, in: Capsule())
                    .offset(x: -6, y: 6)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(badge > 0 ? "\(title), \(badge)" : title)
    }
}

/// Bandeau d'horizon (piste balisée au lever du jour), dessiné et compact.
struct RunwayHorizon: View {
    var height: CGFloat = 90
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            ZStack {
                LinearGradient(colors: [Color(rgb: 0x0B1730), Color(rgb: 0x16305A), DS.Palette.horizonGlow.opacity(0.85)],
                               startPoint: .top, endPoint: .bottom)
                // Piste en perspective
                Path { p in
                    p.move(to: CGPoint(x: w * 0.47, y: h * 0.62))
                    p.addLine(to: CGPoint(x: w * 0.53, y: h * 0.62))
                    p.addLine(to: CGPoint(x: w * 0.78, y: h))
                    p.addLine(to: CGPoint(x: w * 0.22, y: h))
                    p.closeSubpath()
                }
                .fill(Color(rgb: 0x0F172A).opacity(0.85))
                // Feux de bord de piste
                ForEach(0..<7, id: \.self) { i in
                    let t = CGFloat(i) / 6
                    let y = h * (0.64 + 0.36 * t)
                    let spread = 0.03 + 0.25 * t
                    Circle().fill(DS.Palette.brandGold).frame(width: 2 + 3 * t, height: 2 + 3 * t)
                        .position(x: w * (0.5 - spread), y: y)
                    Circle().fill(DS.Palette.brandGold).frame(width: 2 + 3 * t, height: 2 + 3 * t)
                        .position(x: w * (0.5 + spread), y: y)
                }
                Rectangle().fill(.white.opacity(0.75)).frame(width: 2, height: h * 0.3).position(x: w * 0.5, y: h * 0.84)
            }
        }
        .frame(height: height)
        .clipShape(RoundedRectangle(cornerRadius: DS.Radius.l, style: .continuous))
        .accessibilityHidden(true)
    }
}

/// Barre d'onglets iPhone sur mesure : quatre onglets et micro central surélevé.
struct SectorTabBar: View {
    @Binding var selection: AppState.Tab
    let onMic: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            item(.dashboard, "house", "Accueil")
            item(.cases, "folder", "Dossiers")
            MicButton(size: 58, action: onMic)
                .offset(y: -18)
                .frame(maxWidth: .infinity)
            item(.agenda, "calendar", "Agenda")
            item(.tasks, "checklist", "Tâches")
        }
        .padding(.horizontal, DS.Spacing.s)
        .padding(.top, DS.Spacing.s)
        .padding(.bottom, DS.Spacing.xs)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 28, style: .continuous)
            .strokeBorder(LinearGradient(colors: [DS.Palette.accent.opacity(0.6), DS.Palette.brandOrange.opacity(0.4)],
                                         startPoint: .leading, endPoint: .trailing), lineWidth: 1))
        .shadow(color: DS.Palette.accent.opacity(0.25), radius: 16, y: 4)
        .padding(.horizontal, DS.Spacing.m)
    }

    private func item(_ tab: AppState.Tab, _ icon: String, _ label: String) -> some View {
        let selected = selection == tab
        return Button {
            Haptics.tap()
            selection = tab
        } label: {
            VStack(spacing: 3) {
                Image(systemName: icon).font(.system(size: 20, weight: selected ? .semibold : .regular))
                Text(label).font(.caption2.weight(selected ? .semibold : .regular))
                Capsule().fill(selected ? DS.Palette.brandOrange : .clear).frame(width: 22, height: 3)
            }
            .foregroundStyle(selected ? DS.Palette.brandOrange : DS.Palette.textSecondary)
            .frame(maxWidth: .infinity, minHeight: 50)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// Barre d'actions rapides iPad / Mac (bas de l'accueil), micro au centre.
struct QuickActionBar: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        HStack(spacing: DS.Spacing.l) {
            action("square.and.pencil", "Nouvelle note") { appState.showNewNote = true }
            action("magnifyingglass", "Rechercher") { appState.showSearch = true }
            MicButton(size: 62) { appState.startRecording() }
            action("checklist", "Nouvelle tâche") { appState.showNewTask = true }
            action("folder.badge.plus", "Nouveau dossier") { appState.showNewCase = true }
        }
        .padding(.horizontal, DS.Spacing.xl)
        .padding(.vertical, DS.Spacing.s)
        .background(.ultraThinMaterial, in: Capsule())
        .overlay(Capsule().strokeBorder(DS.Palette.glassStroke.opacity(0.5), lineWidth: 1))
        .shadow(color: .black.opacity(0.18), radius: 16, y: 6)
    }

    private func action(_ icon: String, _ label: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            VStack(spacing: 4) {
                Image(systemName: icon).font(.title3)
                Text(label).font(.caption2.weight(.medium))
            }
            .foregroundStyle(DS.Palette.textPrimary)
            .frame(minWidth: 72, minHeight: 44)
        }
        .buttonStyle(.plain)
    }
}
