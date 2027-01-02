import os
import SwiftUI
import UIKit

enum IntraThemePreference: String, CaseIterable, Identifiable {
    case system = "system"
    case light = "light"
    case dark = "dark"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .system: return "Системная"
        case .light: return "Светлая"
        case .dark: return "Тёмная"
        }
    }

    var colorScheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }
}

enum StormHyperionTheme: String, CaseIterable, Identifiable, Sendable {
    case t01 = "t01"
    case t02 = "t02"
    case t03 = "t03"
    case t04 = "t04"
    case t05 = "t05"
    case t06 = "t06"
    case t07 = "t07"
    case t08 = "t08"
    case t09 = "t09"
    case t10 = "t10"
    case t11 = "t11"
    case t12 = "t12"
    case t13 = "t13"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .t01: return "STORM DAY"
        case .t02: return "STORM NIGHT"
        case .t03: return "STORM MIDNIGHT"
        case .t04: return "STORM DREAM"
        case .t05: return "STORM ELEMENTS"
        case .t06: return "STORM GOTHIC"
        case .t07: return "STORM ENERGY"
        case .t08: return "STORM BLADE"
        case .t09: return "STORM ELECTRO"
        case .t10: return "STORM FANTASY"
        case .t11: return "STORM CYBERPUNK 2077"
        case .t12: return "STORM WARHAMMER 40K"
        case .t13: return "STORM CITY"
        }
    }

    var isDark: Bool {
        switch self {
        case .t01, .t04, .t05, .t13:
            return false
        case .t02, .t03, .t06, .t07, .t08, .t09, .t10, .t11, .t12:
            return true
        }
    }

    var colorScheme: ColorScheme {
        isDark ? .dark : .light
    }

    var swatchHex: UInt32 {
        switch self {
        case .t01: return 0xFFFFFF
        case .t02: return 0x0D1016
        case .t03: return 0x18163E
        case .t04: return 0xDCC6FA
        case .t05: return 0xE4E1D5
        case .t06: return 0x21172B
        case .t07: return 0x15273E
        case .t08: return 0x1F252D
        case .t09: return 0x102D47
        case .t10: return 0x251C45
        case .t11: return 0xFCEE0A
        case .t12: return 0xD4AF37
        case .t13: return 0xB9C3D1
        }
    }

    var bgHex: UInt32 {
        switch self {
        case .t01: return 0xF8FAFD
        case .t02: return 0x06070A
        case .t03: return 0x0A091C
        case .t04: return 0xE4D2FC
        case .t05: return 0xEFEDE4
        case .t06: return 0x100B14
        case .t07: return 0x09121E
        case .t08: return 0x0F1216
        case .t09: return 0x061522
        case .t10: return 0x130E24
        case .t11: return 0x08070C
        case .t12: return 0x0B0908
        case .t13: return 0xB9C3D1
        }
    }

    var bg2Hex: UInt32 {
        switch self {
        case .t01: return 0xEDF2F8
        case .t02: return 0x0D1016
        case .t03: return 0x121030
        case .t04: return 0xD6BCF9
        case .t05: return 0xE4E1D5
        case .t06: return 0x1A1221
        case .t07: return 0x101E30
        case .t08: return 0x181C22
        case .t09: return 0x0B2236
        case .t10: return 0x1D1636
        case .t11: return 0x14080E
        case .t12: return 0x16100E
        case .t13: return 0xA8B4C5
        }
    }

    var surfaceHex: UInt32 {
        switch self {
        case .t01: return 0xFFFFFF
        case .t02: return 0x12161F
        case .t03: return 0x18163E
        case .t04: return 0xF7EEFF
        case .t05: return 0xFCFBF7
        case .t06: return 0x21172B
        case .t07: return 0x15273E
        case .t08: return 0x1F252D
        case .t09: return 0x102D47
        case .t10: return 0x251C45
        case .t11: return 0x1D0C14
        case .t12: return 0x1F1613
        case .t13: return 0xD3DCE7
        }
    }

    var surfaceMutedHex: UInt32 {
        switch self {
        case .t01: return 0xF1F5FB
        case .t02: return 0x1B212E
        case .t03: return 0x221F54
        case .t04: return 0xECDCFB
        case .t05: return 0xEDEAE0
        case .t06: return 0x2D1F3A
        case .t07: return 0x1D3554
        case .t08: return 0x29313B
        case .t09: return 0x173D5E
        case .t10: return 0x31255A
        case .t11: return 0x28101B
        case .t12: return 0x2B1D19
        case .t13: return 0xC6D1DF
        }
    }

    var elevatedHex: UInt32 {
        switch self {
        case .t01: return 0xE6EDF7
        case .t02: return 0x242C3D
        case .t03: return 0x2D296B
        case .t04: return 0xE0C8F8
        case .t05: return 0xE3DFD2
        case .t06: return 0x39284A
        case .t07: return 0x26456C
        case .t08: return 0x343E4B
        case .t09: return 0x1F4F78
        case .t10: return 0x3E3070
        case .t11: return 0x361524
        case .t12: return 0x382520
        case .t13: return 0xB8C5D6
        }
    }

    var borderHex: UInt32 {
        switch self {
        case .t01: return 0xCBD5E1
        case .t02: return 0x334155
        case .t03: return 0x433E8C
        case .t04: return 0x9F7AEA
        case .t05: return 0x9CA38F
        case .t06: return 0x5B3D78
        case .t07: return 0x2E6299
        case .t08: return 0x475569
        case .t09: return 0x227A9E
        case .t10: return 0x8F7645
        case .t11: return 0x00F0FF
        case .t12: return 0xD4AF37
        case .t13: return 0x475569
        }
    }

    var textPrimaryHex: UInt32 {
        isDark ? 0xFFFFFF : 0x000000
    }

    var textSecondaryHex: UInt32 {
        isDark ? 0xE2E8F0 : 0x1E293B
    }

    var textTertiaryHex: UInt32 {
        isDark ? 0xCBD5E1 : 0x334155
    }
}

enum StormHyperionAccent: String, CaseIterable, Identifiable, Sendable {
    case electricBlue = "electric_blue"
    case violet = "violet"
    case emerald = "emerald"
    case cyan = "cyan"
    case amber = "amber"
    case coral = "coral"
    case crimson = "crimson"
    case rose = "rose"
    case indigo = "indigo"
    case teal = "teal"
    case lime = "lime"
    case ochre = "ochre"
    case slate = "slate"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .electricBlue: return "Синий"
        case .violet: return "Фиолетовый"
        case .emerald: return "Изумрудный"
        case .cyan: return "Голубой"
        case .amber: return "Янтарный"
        case .coral: return "Оранжевый"
        case .crimson: return "Кармин"
        case .rose: return "Розовый"
        case .indigo: return "Индиго"
        case .teal: return "Бирюзовый"
        case .lime: return "Лайм"
        case .ochre: return "Малиновый"
        case .slate: return "Платиновый"
        }
    }

    var hex: UInt32 {
        switch self {
        case .electricBlue: return 0x1D4ED8
        case .violet: return 0x7C3AED
        case .emerald: return 0x047857
        case .cyan: return 0x155E75
        case .amber: return 0x92400E
        case .coral: return 0xB9380A
        case .crimson: return 0xB91C1C
        case .rose: return 0xBE123C
        case .indigo: return 0x4338CA
        case .teal: return 0x115E59
        case .lime: return 0x3F6212
        case .ochre: return 0xBE185D
        case .slate: return 0x334155
        }
    }

    var deepHex: UInt32 {
        switch self {
        case .electricBlue: return 0x1E40AF
        case .violet: return 0x6D28D9
        case .emerald: return 0x065F46
        case .cyan: return 0x164E63
        case .amber: return 0x78350F
        case .coral: return 0x9A3412
        case .crimson: return 0x991B1B
        case .rose: return 0x9F1239
        case .indigo: return 0x3730A3
        case .teal: return 0x134E4A
        case .lime: return 0x365314
        case .ochre: return 0x9D174D
        case .slate: return 0x1E293B
        }
    }

    var lightHex: UInt32 {
        switch self {
        case .electricBlue: return 0x2563EB
        case .violet: return 0x7C3AED
        case .emerald: return 0x05805B
        case .cyan: return 0x0E7490
        case .amber: return 0xB45309
        case .coral: return 0xC2410C
        case .crimson: return 0xDC2626
        case .rose: return 0xC81642
        case .indigo: return 0x4F46E5
        case .teal: return 0x0F766E
        case .lime: return 0x4D7C0F
        case .ochre: return 0xC41C63
        case .slate: return 0x475569
        }
    }

    var vividDarkSurfaceHex: UInt32 {
        switch self {
        case .electricBlue: return 0x60A5FA
        case .violet: return 0x8B5CF6
        case .emerald: return 0x34D399
        case .cyan: return 0x22D3EE
        case .amber: return 0xFBBF24
        case .coral: return 0xFB923C
        case .crimson: return 0xF87171
        case .rose: return 0xF43F5E
        case .indigo: return 0x818CF8
        case .teal: return 0x2DD4BF
        case .lime: return 0xA3E635
        case .ochre: return 0xEC4899
        case .slate: return 0xE2E8F0
        }
    }

    var color: Color { Color(hex: hex) }
    var deepColor: Color { Color(hex: deepHex) }
    var lightColor: Color { Color(hex: lightHex) }
    var vividDarkSurfaceColor: Color { Color(hex: vividDarkSurfaceHex) }

    static func relativeLuminance(hex: UInt32) -> Double {
        func linearize(_ channel: Double) -> Double {
            channel <= 0.03928 ? (channel / 12.92) : pow((channel + 0.055) / 1.055, 2.4)
        }
        let r = linearize(Double((hex >> 16) & 0xFF) / 255.0)
        let g = linearize(Double((hex >> 8) & 0xFF) / 255.0)
        let b = linearize(Double(hex & 0xFF) / 255.0)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    static func wcagContrastAgainstWhite(hex: UInt32) -> Double {
        let lum = relativeLuminance(hex: hex)
        return 1.05 / (lum + 0.05)
    }
}

enum StormNavigationStructure: String, CaseIterable, Identifiable, Sendable {
    case s1 = "s1"
    case s2 = "s2"
    case s3 = "s3"
    case s4 = "s4"
    case s5 = "s5"

    static let defaultStructure: StormNavigationStructure = .s1

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .s1: return "Боковая панель"
        case .s2: return "Верхняя панель"
        case .s3: return "Нижний док"
        case .s4: return "Двойная панель"
        case .s5: return "Плавающий остров"
        }
    }

    static func from(rawValue: String?) -> StormNavigationStructure {
        guard let normalized = rawValue?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased(),
              !normalized.isEmpty,
              let direct = StormNavigationStructure(rawValue: normalized) else {
            return defaultStructure
        }
        return direct
    }
}

enum IntraTypography {
    static let familyName = "Century Gothic"

    static func font(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        let candidates: [String]
        switch weight {
        case .bold, .heavy, .black, .semibold:
            candidates = ["CenturyGothic-Bold", "Century Gothic Bold", "Century Gothic"]
        default:
            candidates = ["CenturyGothic", "Century Gothic"]
        }
        for name in candidates {
            if UIFont(name: name, size: size) != nil {
                return .custom(name, size: size)
            }
        }
        return .system(size: size, weight: weight)
    }
}

enum IntraThemeStorage {
    static let themeKey = "intra_storm_theme"
    static let accentKey = "intra_storm_accent"
    static let iconPackKey = "intra_storm_icon_pack"
    static let structureKey = "intra_storm_structure"
    static let legacySchemeKey = "intra_color_scheme"

    static func resolveTheme(
        storedTheme: String?,
        legacyColorScheme: String?,
        systemIsDark: Bool
    ) -> StormHyperionTheme {
        if let raw = storedTheme?.trimmingCharacters(in: .whitespacesAndNewlines),
           let direct = StormHyperionTheme(rawValue: raw) {
            return direct
        }
        if let legacy = legacyColorScheme?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
            switch legacy {
            case "light":
                return .t01
            case "dark":
                return .t02
            case "system":
                return systemIsDark ? .t02 : .t01
            default:
                break
            }
        }
        return .t03
    }

    static func resolveAccent(storedAccent: String?) -> StormHyperionAccent {
        if let raw = storedAccent?.trimmingCharacters(in: .whitespacesAndNewlines),
           let direct = StormHyperionAccent(rawValue: raw) {
            return direct
        }
        return .violet
    }

    static func resolveIconPack(storedPack: String?) -> StormIconPack {
        StormIconPack.from(rawValue: storedPack)
    }

    static func resolveStructure(storedStructure: String?) -> StormNavigationStructure {
        StormNavigationStructure.from(rawValue: storedStructure)
    }
}

final class IntraThemeRuntimeStore: @unchecked Sendable {
    static let shared = IntraThemeRuntimeStore()

    private struct State: Sendable {
        var theme: StormHyperionTheme
        var accent: StormHyperionAccent
        var iconPack: StormIconPack
        var structure: StormNavigationStructure
    }

    private let lock: OSAllocatedUnfairLock<State>

    private init() {
        let defaults = UserDefaults.standard
        let storedTheme = defaults.string(forKey: IntraThemeStorage.themeKey)
        let legacy = defaults.string(forKey: IntraThemeStorage.legacySchemeKey)
        let systemDark = UITraitCollection.current.userInterfaceStyle == .dark
        let resolvedTheme = IntraThemeStorage.resolveTheme(
            storedTheme: storedTheme,
            legacyColorScheme: legacy,
            systemIsDark: systemDark
        )
        let resolvedAccent = IntraThemeStorage.resolveAccent(
            storedAccent: defaults.string(forKey: IntraThemeStorage.accentKey)
        )
        let resolvedPack = IntraThemeStorage.resolveIconPack(
            storedPack: defaults.string(forKey: IntraThemeStorage.iconPackKey)
        )
        let resolvedStructure = IntraThemeStorage.resolveStructure(
            storedStructure: defaults.string(forKey: IntraThemeStorage.structureKey)
        )
        self.lock = OSAllocatedUnfairLock(
            initialState: State(
                theme: resolvedTheme,
                accent: resolvedAccent,
                iconPack: resolvedPack,
                structure: resolvedStructure
            )
        )
    }

    var currentTheme: StormHyperionTheme {
        lock.withLock { $0.theme }
    }

    var currentAccent: StormHyperionAccent {
        lock.withLock { $0.accent }
    }

    var currentIconPack: StormIconPack {
        lock.withLock { $0.iconPack }
    }

    var currentStructure: StormNavigationStructure {
        lock.withLock { $0.structure }
    }

    func update(
        theme: StormHyperionTheme,
        accent: StormHyperionAccent,
        iconPack: StormIconPack? = nil,
        structure: StormNavigationStructure? = nil
    ) {
        lock.withLock { state in
            state.theme = theme
            state.accent = accent
            if let iconPack {
                state.iconPack = iconPack
            }
            if let structure {
                state.structure = structure
            }
        }
    }
}

@MainActor
final class IntraThemeManager: ObservableObject {
    static let shared = IntraThemeManager()

    @Published private(set) var activeTheme: StormHyperionTheme
    @Published private(set) var activeAccent: StormHyperionAccent
    @Published private(set) var activeIconPack: StormIconPack
    @Published private(set) var activeStructure: StormNavigationStructure

    private init() {
        let runtime = IntraThemeRuntimeStore.shared
        self.activeTheme = runtime.currentTheme
        self.activeAccent = runtime.currentAccent
        self.activeIconPack = runtime.currentIconPack
        self.activeStructure = runtime.currentStructure
    }

    func syncFromPreferences(
        storedTheme: String,
        storedAccent: String,
        legacyColorScheme: String,
        systemIsDark: Bool,
        storedIconPack: String? = nil,
        storedStructure: String? = nil
    ) {
        let theme = IntraThemeStorage.resolveTheme(
            storedTheme: storedTheme.isEmpty ? nil : storedTheme,
            legacyColorScheme: legacyColorScheme.isEmpty ? nil : legacyColorScheme,
            systemIsDark: systemIsDark
        )
        let accent = IntraThemeStorage.resolveAccent(storedAccent: storedAccent.isEmpty ? nil : storedAccent)
        let resolvedPack = IntraThemeStorage.resolveIconPack(
            storedPack: storedIconPack ?? UserDefaults.standard.string(forKey: IntraThemeStorage.iconPackKey)
        )
        let resolvedStructure = IntraThemeStorage.resolveStructure(
            storedStructure: storedStructure ?? UserDefaults.standard.string(forKey: IntraThemeStorage.structureKey)
        )
        IntraThemeRuntimeStore.shared.update(
            theme: theme,
            accent: accent,
            iconPack: resolvedPack,
            structure: resolvedStructure
        )
        if activeTheme != theme { activeTheme = theme }
        if activeAccent != accent { activeAccent = accent }
        if activeIconPack != resolvedPack { activeIconPack = resolvedPack }
        if activeStructure != resolvedStructure { activeStructure = resolvedStructure }
    }

    func setTheme(_ theme: StormHyperionTheme) {
        UserDefaults.standard.set(theme.rawValue, forKey: IntraThemeStorage.themeKey)
        UserDefaults.standard.set(theme.isDark ? IntraThemePreference.dark.rawValue : IntraThemePreference.light.rawValue, forKey: IntraThemeStorage.legacySchemeKey)
        IntraThemeRuntimeStore.shared.update(
            theme: theme,
            accent: activeAccent,
            iconPack: activeIconPack,
            structure: activeStructure
        )
        activeTheme = theme
    }

    func setAccent(_ accent: StormHyperionAccent) {
        UserDefaults.standard.set(accent.rawValue, forKey: IntraThemeStorage.accentKey)
        IntraThemeRuntimeStore.shared.update(
            theme: activeTheme,
            accent: accent,
            iconPack: activeIconPack,
            structure: activeStructure
        )
        activeAccent = accent
    }

    func setIconPack(_ pack: StormIconPack) {
        UserDefaults.standard.set(pack.rawValue, forKey: IntraThemeStorage.iconPackKey)
        IntraThemeRuntimeStore.shared.update(
            theme: activeTheme,
            accent: activeAccent,
            iconPack: pack,
            structure: activeStructure
        )
        activeIconPack = pack
    }

    func setStructure(_ structure: StormNavigationStructure) {
        UserDefaults.standard.set(structure.rawValue, forKey: IntraThemeStorage.structureKey)
        IntraThemeRuntimeStore.shared.update(
            theme: activeTheme,
            accent: activeAccent,
            iconPack: activeIconPack,
            structure: structure
        )
        activeStructure = structure
    }
}

enum IntraColors {
    private static var theme: StormHyperionTheme { IntraThemeRuntimeStore.shared.currentTheme }
    private static var accent: StormHyperionAccent { IntraThemeRuntimeStore.shared.currentAccent }

    static var brandBlueDeep: Color { accent.deepColor }
    static var brandBlueMid: Color { accent.color }
    static var brandCyan: Color { accent.lightColor }
    static var brandPrimary: Color { accent.color }
    static var brandText: Color { theme.isDark ? accent.vividDarkSurfaceColor : accent.color }
    static var subtleBorder: Color { Color(hex: theme.borderHex) }

    static var emeraldSuccess: Color { Color(hex: theme.isDark ? 0x059669 : 0x047857) }
    static var emeraldDeep: Color { Color(hex: theme.isDark ? 0x34D399 : 0x047857) }
    static var emeraldTint: Color { Color(hex: theme.isDark ? 0x064E3B : 0xD1FAE5) }

    static var skyTint: Color { (theme.isDark ? accent.vividDarkSurfaceColor : accent.color).opacity(theme.isDark ? 0.16 : 0.12) }
    static var skyText: Color { Color(hex: theme.textPrimaryHex) }

    static var warningAmber: Color { Color(hex: theme.isDark ? 0xFBBF24 : 0xB45309) }
    static var warningTint: Color { Color(hex: theme.isDark ? 0x452A0A : 0xFEF3C7) }

    static var errorRed: Color { Color(hex: theme.isDark ? 0xFB7185 : 0xDC2626) }
    static var errorTint: Color { Color(hex: theme.isDark ? 0x451218 : 0xFEE2E2) }

    static var backgroundIce: Color { Color(hex: theme.bgHex) }
    static var backgroundElevated: Color { Color(hex: theme.bg2Hex) }
    static var surfaceWhite: Color { Color(hex: theme.surfaceHex) }
    static var surfaceMuted: Color { Color(hex: theme.surfaceMutedHex) }
    static var surfaceHover: Color { Color(hex: theme.elevatedHex) }

    static var textPrimary: Color { Color(hex: theme.textPrimaryHex) }
    static var textSecondary: Color { Color(hex: theme.textSecondaryHex) }
    static var textTertiary: Color { Color(hex: theme.textTertiaryHex) }

    static var headerGradient: LinearGradient {
        LinearGradient(
            colors: [brandBlueDeep, brandBlueMid, brandCyan],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }

    static var buttonGradient: LinearGradient {
        LinearGradient(
            colors: [brandBlueDeep, brandBlueMid],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }

    static var activeSelectionFill: Color {
        (theme.isDark ? accent.vividDarkSurfaceColor : brandPrimary).opacity(0.12)
    }
}

extension Color {
    init(hex: UInt32) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b)
    }

    init(lightHex: UInt32, darkHex: UInt32) {
        self.init(uiColor: UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? darkHex : lightHex
            let r = CGFloat((hex >> 16) & 0xFF) / 255.0
            let g = CGFloat((hex >> 8) & 0xFF) / 255.0
            let b = CGFloat(hex & 0xFF) / 255.0
            return UIColor(red: r, green: g, blue: b, alpha: 1.0)
        })
    }
}

struct IntraCardModifier: ViewModifier {
    var borderColor: Color = IntraColors.subtleBorder
    var cornerRadius: CGFloat = 8

    func body(content: Content) -> some View {
        let safeRadius = min(8, max(0, cornerRadius))
        return content
            .padding(14)
            .background(IntraColors.surfaceWhite)
            .clipShape(RoundedRectangle(cornerRadius: safeRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: safeRadius, style: .continuous)
                    .stroke(borderColor, lineWidth: 1)
            )
    }
}

extension View {
    func intraCard(borderColor: Color = IntraColors.subtleBorder, cornerRadius: CGFloat = 8) -> some View {
        modifier(IntraCardModifier(borderColor: borderColor, cornerRadius: min(8, cornerRadius)))
    }
}

struct StormOpticalDotGridView: View {
    var isDark: Bool? = nil
    var spacing: CGFloat = 22
    var dotRadius: CGFloat = 0.85

    @ObservedObject private var themeManager = IntraThemeManager.shared

    var body: some View {
        let resolvedDark = isDark ?? themeManager.activeTheme.isDark
        let dotColor = resolvedDark ? Color.white.opacity(0.085) : Color.black.opacity(0.065)
        let step = max(12, spacing)
        let radius = max(0.5, dotRadius)

        Canvas { ctx, size in
            var y: CGFloat = step * 0.5
            while y < size.height {
                var x: CGFloat = step * 0.5
                while x < size.width {
                    let rect = CGRect(
                        x: x - radius,
                        y: y - radius,
                        width: radius * 2,
                        height: radius * 2
                    )
                    ctx.fill(Path(ellipseIn: rect), with: .color(dotColor))
                    x += step
                }
                y += step
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

struct IntraPill: View {
    let text: String
    var fg: Color = IntraColors.textPrimary
    var bg: Color = IntraColors.skyTint
    var borderColor: Color? = nil

    var body: some View {
        Text(text)
            .font(.caption2.weight(.semibold))
            .lineLimit(1)
            .fixedSize(horizontal: true, vertical: false)
            .foregroundColor(fg)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(bg)
            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .stroke(borderColor ?? IntraColors.subtleBorder.opacity(0.6), lineWidth: 1)
            )
    }
}
