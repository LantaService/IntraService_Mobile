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

enum IntraColors {
    static let brandBlueDeep = Color(lightHex: 0x1A6FB5, darkHex: 0x165E9A)
    static let brandBlueMid = Color(lightHex: 0x2894D1, darkHex: 0x227FB8)
    static let brandCyan = Color(lightHex: 0x38B3DF, darkHex: 0x309BC4)
    static let brandPrimary = Color(lightHex: 0x1E7EC8, darkHex: 0x4EA6EA)
    static let subtleBorder = Color(lightHex: 0xDCE7F2, darkHex: 0x2A3B4D)

    static let emeraldSuccess = Color(lightHex: 0x1FA866, darkHex: 0x2AC27A)
    static let emeraldDeep = Color(lightHex: 0x137C49, darkHex: 0x4AD894)
    static let emeraldTint = Color(lightHex: 0xE7F8EF, darkHex: 0x133325)

    static let skyTint = Color(lightHex: 0xE7F3FD, darkHex: 0x162E45)
    static let skyText = Color(lightHex: 0x16619C, darkHex: 0x7BC1F9)

    static let warningAmber = Color(lightHex: 0xD97706, darkHex: 0xF59E0B)
    static let warningTint = Color(lightHex: 0xFEF3C7, darkHex: 0x3A2A10)

    static let errorRed = Color(lightHex: 0xE5484D, darkHex: 0xF87171)
    static let errorTint = Color(lightHex: 0xFDECEC, darkHex: 0x3C181C)

    static let backgroundIce = Color(lightHex: 0xF3F7FB, darkHex: 0x0F1722)
    static let surfaceWhite = Color(lightHex: 0xFFFFFF, darkHex: 0x182330)
    static let surfaceMuted = Color(lightHex: 0xF8FBFE, darkHex: 0x1F2D3D)

    static let textPrimary = Color(lightHex: 0x152536, darkHex: 0xEEF4FA)
    static let textSecondary = Color(lightHex: 0x52687D, darkHex: 0xA8B9CB)
    static let textTertiary = Color(lightHex: 0x7D92A6, darkHex: 0x7F93A8)

    static let headerGradient = LinearGradient(
        colors: [brandBlueDeep, brandBlueMid, brandCyan],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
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
    var cornerRadius: CGFloat = 20

    func body(content: Content) -> some View {
        content
            .padding(16)
            .background(IntraColors.surfaceWhite)
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(borderColor, lineWidth: 1)
            )
    }
}

extension View {
    func intraCard(borderColor: Color = IntraColors.subtleBorder, cornerRadius: CGFloat = 20) -> some View {
        modifier(IntraCardModifier(borderColor: borderColor, cornerRadius: cornerRadius))
    }
}

struct IntraPill: View {
    let text: String
    var fg: Color = IntraColors.skyText
    var bg: Color = IntraColors.skyTint

    var body: some View {
        Text(text)
            .font(.caption2.weight(.semibold))
            .lineLimit(1)
            .fixedSize(horizontal: true, vertical: false)
            .foregroundColor(fg)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(bg)
            .clipShape(Capsule())
    }
}
