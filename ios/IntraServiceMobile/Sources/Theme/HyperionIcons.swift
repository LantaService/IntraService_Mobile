import SwiftUI

enum StormIconPack: String, CaseIterable, Identifiable, Sendable {
    case minimal = "minimal"
    case studio3d = "studio_3d"
    case neoEnamel = "neo_enamel"
    case vectorInk = "vector_ink"
    case duotonePro = "duotone_pro"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .minimal: return "Минимал"
        case .studio3d: return "Объём 3D"
        case .neoEnamel: return "Нео-эмаль"
        case .vectorInk: return "Вектор"
        case .duotonePro: return "Дуотон Про"
        }
    }
}

enum HyperionIconKind: String, CaseIterable, Identifiable, Sendable {
    case users
    case map
    case chart
    case history
    case logs
    case work
    case completed
    case pending
    case observer
    case archive
    case overdue
    case settings
    case refresh
    case logout
    case roleSwitch
    case calendar

    var id: String { rawValue }
}

struct HyperionIconPalette: Sendable {
    let primaryHex: UInt32
    let secondaryHex: UInt32
    let accentHex: UInt32

    var primary: Color { Color(hex: primaryHex) }
    var secondary: Color { Color(hex: secondaryHex) }
    var accent: Color { Color(hex: accentHex) }
}

enum HyperionIconColors {
    static func palette(for kind: HyperionIconKind, isDark: Bool, onHeader: Bool = false) -> HyperionIconPalette {
        if onHeader {
            switch kind {
            case .users: return HyperionIconPalette(primaryHex: 0xE0F2FE, secondaryHex: 0x7DD3FC, accentHex: 0xFFFFFF)
            case .map: return HyperionIconPalette(primaryHex: 0x99F6E4, secondaryHex: 0x34D399, accentHex: 0xFFFFFF)
            case .chart: return HyperionIconPalette(primaryHex: 0xFDE68A, secondaryHex: 0x67E8F9, accentHex: 0xFFFFFF)
            case .history: return HyperionIconPalette(primaryHex: 0xBAE6FD, secondaryHex: 0xDDD6FE, accentHex: 0xFFFFFF)
            case .logs: return HyperionIconPalette(primaryHex: 0xDDD6FE, secondaryHex: 0xBEF264, accentHex: 0xFFFFFF)
            case .work: return HyperionIconPalette(primaryHex: 0xBAE6FD, secondaryHex: 0xFDE68A, accentHex: 0xFFFFFF)
            case .completed: return HyperionIconPalette(primaryHex: 0x6EE7B7, secondaryHex: 0x5EEAD4, accentHex: 0xFFFFFF)
            case .pending: return HyperionIconPalette(primaryHex: 0xFDE68A, secondaryHex: 0xFDBA74, accentHex: 0xFFFFFF)
            case .observer: return HyperionIconPalette(primaryHex: 0xC7D2FE, secondaryHex: 0x5EEAD4, accentHex: 0xFFFFFF)
            case .archive: return HyperionIconPalette(primaryHex: 0xDDD6FE, secondaryHex: 0x99F6E4, accentHex: 0xFFFFFF)
            case .overdue: return HyperionIconPalette(primaryHex: 0xFECDD3, secondaryHex: 0xFDE68A, accentHex: 0xFFFFFF)
            case .settings: return HyperionIconPalette(primaryHex: 0xE0E7FF, secondaryHex: 0x67E8F9, accentHex: 0xFFFFFF)
            case .refresh: return HyperionIconPalette(primaryHex: 0xA5F3FC, secondaryHex: 0xBAE6FD, accentHex: 0xFFFFFF)
            case .logout: return HyperionIconPalette(primaryHex: 0xFECACA, secondaryHex: 0xFDBA74, accentHex: 0xFFFFFF)
            case .roleSwitch: return HyperionIconPalette(primaryHex: 0x99F6E4, secondaryHex: 0xBAE6FD, accentHex: 0xFFFFFF)
            case .calendar: return HyperionIconPalette(primaryHex: 0xFDE68A, secondaryHex: 0xBAE6FD, accentHex: 0xFFFFFF)
            }
        }

        if isDark {
            switch kind {
            case .users: return HyperionIconPalette(primaryHex: 0x38BDF8, secondaryHex: 0x818CF8, accentHex: 0x22D3EE)
            case .map: return HyperionIconPalette(primaryHex: 0x2DD4BF, secondaryHex: 0x34D399, accentHex: 0x38BDF8)
            case .chart: return HyperionIconPalette(primaryHex: 0x818CF8, secondaryHex: 0x22D3EE, accentHex: 0x34D399)
            case .history: return HyperionIconPalette(primaryHex: 0x38BDF8, secondaryHex: 0xA78BFA, accentHex: 0x22D3EE)
            case .logs: return HyperionIconPalette(primaryHex: 0xA78BFA, secondaryHex: 0xA3E635, accentHex: 0x38BDF8)
            case .work: return HyperionIconPalette(primaryHex: 0x38BDF8, secondaryHex: 0x818CF8, accentHex: 0xFBBF24)
            case .completed: return HyperionIconPalette(primaryHex: 0x34D399, secondaryHex: 0x2DD4BF, accentHex: 0xFFFFFF)
            case .pending: return HyperionIconPalette(primaryHex: 0xFBBF24, secondaryHex: 0xFB923C, accentHex: 0x38BDF8)
            case .observer: return HyperionIconPalette(primaryHex: 0x818CF8, secondaryHex: 0x2DD4BF, accentHex: 0x38BDF8)
            case .archive: return HyperionIconPalette(primaryHex: 0xA78BFA, secondaryHex: 0x2DD4BF, accentHex: 0x38BDF8)
            case .overdue: return HyperionIconPalette(primaryHex: 0xFB7185, secondaryHex: 0xFBBF24, accentHex: 0xFFFFFF)
            case .settings: return HyperionIconPalette(primaryHex: 0x818CF8, secondaryHex: 0x22D3EE, accentHex: 0x38BDF8)
            case .refresh: return HyperionIconPalette(primaryHex: 0x22D3EE, secondaryHex: 0x38BDF8, accentHex: 0x34D399)
            case .logout: return HyperionIconPalette(primaryHex: 0xFB7185, secondaryHex: 0xFB923C, accentHex: 0xFBBF24)
            case .roleSwitch: return HyperionIconPalette(primaryHex: 0x2DD4BF, secondaryHex: 0x38BDF8, accentHex: 0x34D399)
            case .calendar: return HyperionIconPalette(primaryHex: 0xFBBF24, secondaryHex: 0x38BDF8, accentHex: 0x818CF8)
            }
        }

        switch kind {
        case .users: return HyperionIconPalette(primaryHex: 0x0284C7, secondaryHex: 0x4338CA, accentHex: 0x0891B2)
        case .map: return HyperionIconPalette(primaryHex: 0x0F766E, secondaryHex: 0x059669, accentHex: 0x0284C7)
        case .chart: return HyperionIconPalette(primaryHex: 0x4338CA, secondaryHex: 0x0891B2, accentHex: 0x059669)
        case .history: return HyperionIconPalette(primaryHex: 0x0284C7, secondaryHex: 0x6D28D9, accentHex: 0x0891B2)
        case .logs: return HyperionIconPalette(primaryHex: 0x6D28D9, secondaryHex: 0x4D7C0F, accentHex: 0x0284C7)
        case .work: return HyperionIconPalette(primaryHex: 0x0284C7, secondaryHex: 0x4338CA, accentHex: 0xB45309)
        case .completed: return HyperionIconPalette(primaryHex: 0x059669, secondaryHex: 0x0F766E, accentHex: 0xFFFFFF)
        case .pending: return HyperionIconPalette(primaryHex: 0xB45309, secondaryHex: 0xC2410C, accentHex: 0x0284C7)
        case .observer: return HyperionIconPalette(primaryHex: 0x4338CA, secondaryHex: 0x0F766E, accentHex: 0x0284C7)
        case .archive: return HyperionIconPalette(primaryHex: 0x6D28D9, secondaryHex: 0x0F766E, accentHex: 0x0284C7)
        case .overdue: return HyperionIconPalette(primaryHex: 0xBE123C, secondaryHex: 0xB45309, accentHex: 0xFFFFFF)
        case .settings: return HyperionIconPalette(primaryHex: 0x4338CA, secondaryHex: 0x0891B2, accentHex: 0x0284C7)
        case .refresh: return HyperionIconPalette(primaryHex: 0x0891B2, secondaryHex: 0x0284C7, accentHex: 0x059669)
        case .logout: return HyperionIconPalette(primaryHex: 0xBE123C, secondaryHex: 0xC2410C, accentHex: 0xB45309)
        case .roleSwitch: return HyperionIconPalette(primaryHex: 0x0F766E, secondaryHex: 0x0284C7, accentHex: 0x059669)
        case .calendar: return HyperionIconPalette(primaryHex: 0xB45309, secondaryHex: 0x0284C7, accentHex: 0x4338CA)
        }
    }
}

struct HyperionIcon: View {
    let icon: HyperionIconKind
    var pack: StormIconPack? = nil
    var isDark: Bool? = nil
    var size: CGFloat = 18
    var onHeader: Bool = false

    @ObservedObject private var themeManager = IntraThemeManager.shared

    var body: some View {
        let resolvedDark = isDark ?? themeManager.activeTheme.isDark
        let resolvedPack = pack ?? themeManager.activeIconPack
        let pal = HyperionIconColors.palette(for: icon, isDark: resolvedDark, onHeader: onHeader)

        Canvas { ctx, canvasSize in
            let sx = canvasSize.width / 24.0
            let sy = canvasSize.height / 24.0
            ctx.scaleBy(x: sx, y: sy)

            let primary = pal.primary
            let secondary = pal.secondary
            let accent = pal.accent
            let secondaryAlpha: Double = {
                switch resolvedPack {
                case .minimal: return 0.76
                case .studio3d: return 0.92
                case .neoEnamel: return 0.96
                case .vectorInk: return 0.88
                case .duotonePro: return 0.52
                }
            }()
            let inkColor: Color = resolvedDark ? Color.white.opacity(0.85) : Color.black.opacity(0.75)

            func fillLayer(_ path: Path, _ color: Color, opacity: Double = 1.0) {
                ctx.fill(path, with: .color(color.opacity(opacity)))
                if resolvedPack == .vectorInk {
                    ctx.stroke(path, with: .color(inkColor), lineWidth: 0.7)
                } else if resolvedPack == .neoEnamel {
                    ctx.stroke(path, with: .color(secondary.opacity(0.55)), lineWidth: 0.55)
                } else if resolvedPack == .studio3d {
                    ctx.stroke(path, with: .color(Color.white.opacity(resolvedDark ? 0.22 : 0.32)), lineWidth: 0.45)
                }
            }

            func strokeLayer(_ path: Path, _ color: Color, width: CGFloat, opacity: Double = 1.0) {
                if resolvedPack == .vectorInk {
                    ctx.stroke(
                        path,
                        with: .color(inkColor.opacity(0.45)),
                        style: StrokeStyle(lineWidth: width + 0.9, lineCap: .round, lineJoin: .round)
                    )
                } else if resolvedPack == .neoEnamel {
                    ctx.stroke(
                        path,
                        with: .color(secondary.opacity(0.32)),
                        style: StrokeStyle(lineWidth: width + 0.65, lineCap: .round, lineJoin: .round)
                    )
                } else if resolvedPack == .studio3d {
                    ctx.stroke(
                        path,
                        with: .color(Color.white.opacity(resolvedDark ? 0.20 : 0.28)),
                        style: StrokeStyle(lineWidth: width + 0.55, lineCap: .round, lineJoin: .round)
                    )
                }
                ctx.stroke(
                    path,
                    with: .color(color.opacity(opacity)),
                    style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round)
                )
            }

            switch icon {
            case .users:
                var backHead = Path()
                backHead.addEllipse(in: CGRect(x: 13.5, y: 4.5, width: 5.5, height: 5.5))
                fillLayer(backHead, secondary, opacity: secondaryAlpha)

                var backBody = Path()
                backBody.addRoundedRect(in: CGRect(x: 12.2, y: 11.8, width: 9.2, height: 7.4), cornerSize: CGSize(width: 3.5, height: 3.5))
                fillLayer(backBody, secondary, opacity: secondaryAlpha * 0.9)

                var frontHead = Path()
                frontHead.addEllipse(in: CGRect(x: 5.2, y: 4.0, width: 6.4, height: 6.4))
                fillLayer(frontHead, primary)

                var frontBody = Path()
                frontBody.addRoundedRect(in: CGRect(x: 2.6, y: 12.2, width: 11.8, height: 8.2), cornerSize: CGSize(width: 4.0, height: 4.0))
                fillLayer(frontBody, primary)

                var badgeDot = Path()
                badgeDot.addEllipse(in: CGRect(x: 18.2, y: 3.2, width: 2.6, height: 2.6))
                fillLayer(badgeDot, accent)

            case .map:
                var leftFold = Path()
                leftFold.move(to: CGPoint(x: 2.8, y: 5.2))
                leftFold.addLine(to: CGPoint(x: 8.8, y: 3.2))
                leftFold.addLine(to: CGPoint(x: 8.8, y: 18.6))
                leftFold.addLine(to: CGPoint(x: 2.8, y: 20.8))
                leftFold.closeSubpath()
                fillLayer(leftFold, primary)

                var midFold = Path()
                midFold.move(to: CGPoint(x: 8.8, y: 3.2))
                midFold.addLine(to: CGPoint(x: 15.2, y: 5.4))
                midFold.addLine(to: CGPoint(x: 15.2, y: 20.8))
                midFold.addLine(to: CGPoint(x: 8.8, y: 18.6))
                midFold.closeSubpath()
                fillLayer(midFold, secondary, opacity: secondaryAlpha)

                var rightFold = Path()
                rightFold.move(to: CGPoint(x: 15.2, y: 5.4))
                rightFold.addLine(to: CGPoint(x: 21.2, y: 3.2))
                rightFold.addLine(to: CGPoint(x: 21.2, y: 18.6))
                rightFold.addLine(to: CGPoint(x: 15.2, y: 20.8))
                rightFold.closeSubpath()
                fillLayer(rightFold, primary)

                var pinDot = Path()
                pinDot.addEllipse(in: CGRect(x: 10.2, y: 7.4, width: 3.8, height: 3.8))
                fillLayer(pinDot, accent)

            case .chart:
                var bar1 = Path()
                bar1.addRoundedRect(in: CGRect(x: 3.2, y: 12.6, width: 4.2, height: 8.2), cornerSize: CGSize(width: 1.4, height: 1.4))
                fillLayer(bar1, secondary, opacity: secondaryAlpha)

                var bar2 = Path()
                bar2.addRoundedRect(in: CGRect(x: 9.8, y: 7.8, width: 4.2, height: 13.0), cornerSize: CGSize(width: 1.4, height: 1.4))
                fillLayer(bar2, primary)

                var bar3 = Path()
                bar3.addRoundedRect(in: CGRect(x: 16.4, y: 4.0, width: 4.4, height: 16.8), cornerSize: CGSize(width: 1.4, height: 1.4))
                fillLayer(bar3, accent)

                var trend = Path()
                trend.move(to: CGPoint(x: 3.6, y: 9.5))
                trend.addLine(to: CGPoint(x: 11.8, y: 5.4))
                trend.addLine(to: CGPoint(x: 19.6, y: 2.6))
                strokeLayer(trend, secondary, width: 1.8, opacity: secondaryAlpha)

            case .history:
                var arc = Path()
                arc.addArc(center: CGPoint(x: 12.4, y: 12.0), radius: 8.2, startAngle: .degrees(-150), endAngle: .degrees(145), clockwise: false)
                strokeLayer(arc, primary, width: 2.6)

                var arrow = Path()
                arrow.move(to: CGPoint(x: 3.0, y: 8.4))
                arrow.addLine(to: CGPoint(x: 7.2, y: 4.8))
                arrow.addLine(to: CGPoint(x: 7.8, y: 10.2))
                arrow.closeSubpath()
                fillLayer(arrow, accent)

                var hands = Path()
                hands.move(to: CGPoint(x: 12.4, y: 7.4))
                hands.addLine(to: CGPoint(x: 12.4, y: 12.2))
                hands.addLine(to: CGPoint(x: 16.0, y: 14.4))
                strokeLayer(hands, secondary, width: 2.2, opacity: secondaryAlpha)

            case .logs:
                var frame = Path()
                frame.addRoundedRect(in: CGRect(x: 2.4, y: 4.0, width: 19.2, height: 16.0), cornerSize: CGSize(width: 3.0, height: 3.0))
                fillLayer(frame, primary)

                var topBar = Path()
                topBar.addRoundedRect(in: CGRect(x: 2.4, y: 4.0, width: 19.2, height: 4.2), cornerSize: CGSize(width: 2.5, height: 2.5))
                fillLayer(topBar, accent, opacity: 0.9)

                var screen = Path()
                screen.addRoundedRect(in: CGRect(x: 4.2, y: 9.0, width: 15.6, height: 9.4), cornerSize: CGSize(width: 1.6, height: 1.6))
                fillLayer(screen, onHeader ? secondary : Color(hex: 0x1E1B4B), opacity: onHeader ? 0.28 * secondaryAlpha : 0.42)

                var prompt = Path()
                prompt.move(to: CGPoint(x: 6.2, y: 11.2))
                prompt.addLine(to: CGPoint(x: 9.6, y: 13.8))
                prompt.addLine(to: CGPoint(x: 6.2, y: 16.4))
                strokeLayer(prompt, onHeader ? Color(hex: 0x312E81) : (resolvedDark ? secondary : Color(hex: 0xBEF264)), width: 2.1)

                var line = Path()
                line.move(to: CGPoint(x: 11.8, y: 16.2))
                line.addLine(to: CGPoint(x: 17.6, y: 16.2))
                strokeLayer(line, onHeader ? Color(hex: 0x0F766E) : Color(hex: 0x67E8F9), width: 2.1)

            case .work:
                var wrench = Path()
                wrench.move(to: CGPoint(x: 21.6, y: 18.4))
                wrench.addLine(to: CGPoint(x: 13.4, y: 10.2))
                wrench.addCurve(to: CGPoint(x: 11.9, y: 3.7), control1: CGPoint(x: 14.2, y: 8.0), control2: CGPoint(x: 13.7, y: 5.5))
                wrench.addCurve(to: CGPoint(x: 5.0, y: 2.5), control1: CGPoint(x: 10.0, y: 1.8), control2: CGPoint(x: 7.2, y: 1.4))
                wrench.addLine(to: CGPoint(x: 9.0, y: 6.5))
                wrench.addLine(to: CGPoint(x: 6.5, y: 9.0))
                wrench.addLine(to: CGPoint(x: 2.5, y: 5.0))
                wrench.addCurve(to: CGPoint(x: 3.7, y: 11.9), control1: CGPoint(x: 1.4, y: 7.2), control2: CGPoint(x: 1.8, y: 10.0))
                wrench.addCurve(to: CGPoint(x: 10.2, y: 13.4), control1: CGPoint(x: 5.5, y: 13.7), control2: CGPoint(x: 8.0, y: 14.2))
                wrench.addLine(to: CGPoint(x: 18.4, y: 21.6))
                wrench.addCurve(to: CGPoint(x: 19.8, y: 21.6), control1: CGPoint(x: 18.8, y: 22.0), control2: CGPoint(x: 19.4, y: 22.0))
                wrench.addLine(to: CGPoint(x: 21.6, y: 19.8))
                wrench.addCurve(to: CGPoint(x: 21.6, y: 18.4), control1: CGPoint(x: 22.0, y: 19.4), control2: CGPoint(x: 22.0, y: 18.8))
                wrench.closeSubpath()
                fillLayer(wrench, primary)

                var grip = Path()
                grip.move(to: CGPoint(x: 12.6, y: 12.6))
                grip.addLine(to: CGPoint(x: 16.4, y: 16.4))
                strokeLayer(grip, secondary, width: 1.8, opacity: secondaryAlpha)

                var rivet = Path()
                rivet.addEllipse(in: CGRect(x: 17.4, y: 17.4, width: 2.8, height: 2.8))
                fillLayer(rivet, onHeader ? Color(hex: 0x1E3A8A) : accent)

            case .completed:
                var shield = Path()
                shield.addRoundedRect(in: CGRect(x: 3.2, y: 3.2, width: 17.6, height: 17.6), cornerSize: CGSize(width: 5.0, height: 5.0))
                fillLayer(shield, primary)

                var cornerHighlight = Path()
                cornerHighlight.addRoundedRect(in: CGRect(x: 4.6, y: 4.6, width: 14.8, height: 5.0), cornerSize: CGSize(width: 3.0, height: 3.0))
                fillLayer(cornerHighlight, secondary, opacity: 0.38 * secondaryAlpha)

                var check = Path()
                check.move(to: CGPoint(x: 7.4, y: 12.4))
                check.addLine(to: CGPoint(x: 10.6, y: 15.6))
                check.addLine(to: CGPoint(x: 16.8, y: 8.8))
                strokeLayer(check, onHeader ? Color(hex: 0x064E3B) : accent, width: 2.5)

            case .pending:
                var doc = Path()
                doc.move(to: CGPoint(x: 4.8, y: 2.8))
                doc.addLine(to: CGPoint(x: 14.6, y: 2.8))
                doc.addLine(to: CGPoint(x: 19.2, y: 7.4))
                doc.addLine(to: CGPoint(x: 19.2, y: 21.2))
                doc.addLine(to: CGPoint(x: 4.8, y: 21.2))
                doc.closeSubpath()
                fillLayer(doc, primary)

                var fold = Path()
                fold.move(to: CGPoint(x: 14.6, y: 2.8))
                fold.addLine(to: CGPoint(x: 19.2, y: 7.4))
                fold.addLine(to: CGPoint(x: 14.6, y: 7.4))
                fold.closeSubpath()
                fillLayer(fold, secondary, opacity: secondaryAlpha)

                let alertColor: Color = onHeader ? Color(hex: 0x78350F) : Color.white.opacity(0.96)
                var alertStem = Path()
                alertStem.addRoundedRect(in: CGRect(x: 10.8, y: 9.8, width: 2.4, height: 5.4), cornerSize: CGSize(width: 1.1, height: 1.1))
                fillLayer(alertStem, alertColor)

                var alertDot = Path()
                alertDot.addEllipse(in: CGRect(x: 10.7, y: 16.6, width: 2.6, height: 2.6))
                fillLayer(alertDot, alertColor)

            case .observer:
                var eyeOutline = Path()
                eyeOutline.move(to: CGPoint(x: 2.2, y: 12.0))
                eyeOutline.addQuadCurve(to: CGPoint(x: 21.8, y: 12.0), control: CGPoint(x: 12.0, y: 3.4))
                eyeOutline.addQuadCurve(to: CGPoint(x: 2.2, y: 12.0), control: CGPoint(x: 12.0, y: 20.6))
                eyeOutline.closeSubpath()
                fillLayer(eyeOutline, primary)

                var iris = Path()
                iris.addEllipse(in: CGRect(x: 8.2, y: 8.2, width: 7.6, height: 7.6))
                fillLayer(iris, Color.white.opacity(0.92))

                var pupil = Path()
                pupil.addEllipse(in: CGRect(x: 10.0, y: 10.0, width: 4.0, height: 4.0))
                fillLayer(pupil, secondary, opacity: secondaryAlpha)

            case .archive:
                var lid = Path()
                lid.addRoundedRect(in: CGRect(x: 2.6, y: 3.6, width: 18.8, height: 4.4), cornerSize: CGSize(width: 1.5, height: 1.5))
                fillLayer(lid, secondary, opacity: secondaryAlpha)

                var box = Path()
                box.addRoundedRect(in: CGRect(x: 3.8, y: 8.6, width: 16.4, height: 11.8), cornerSize: CGSize(width: 2.2, height: 2.2))
                fillLayer(box, primary)

                var downArrow = Path()
                downArrow.move(to: CGPoint(x: 12.0, y: 10.8))
                downArrow.addLine(to: CGPoint(x: 12.0, y: 16.8))
                downArrow.move(to: CGPoint(x: 8.8, y: 14.0))
                downArrow.addLine(to: CGPoint(x: 12.0, y: 17.2))
                downArrow.addLine(to: CGPoint(x: 15.2, y: 14.0))
                strokeLayer(downArrow, onHeader ? Color(hex: 0x4C1D95) : Color.white.opacity(0.96), width: 2.1)

            case .overdue:
                var triangle = Path()
                triangle.move(to: CGPoint(x: 12.0, y: 3.0))
                triangle.addLine(to: CGPoint(x: 21.4, y: 19.8))
                triangle.addLine(to: CGPoint(x: 2.6, y: 19.8))
                triangle.closeSubpath()
                fillLayer(triangle, primary)

                var innerHighlight = Path()
                innerHighlight.move(to: CGPoint(x: 12.0, y: 5.4))
                innerHighlight.addLine(to: CGPoint(x: 19.2, y: 18.4))
                innerHighlight.addLine(to: CGPoint(x: 4.8, y: 18.4))
                innerHighlight.closeSubpath()
                strokeLayer(innerHighlight, secondary, width: 1.0, opacity: 0.45 * secondaryAlpha)

                let markColor: Color = onHeader ? Color(hex: 0x881337) : accent
                var stem = Path()
                stem.addRoundedRect(in: CGRect(x: 10.8, y: 8.6, width: 2.4, height: 5.4), cornerSize: CGSize(width: 1.1, height: 1.1))
                fillLayer(stem, markColor)

                var dot = Path()
                dot.addEllipse(in: CGRect(x: 10.7, y: 15.6, width: 2.6, height: 2.6))
                fillLayer(dot, markColor)

            case .settings:
                var outerGear = Path()
                for idx in 0..<8 {
                    let angle = Double(idx) * (.pi / 4.0)
                    let cx = 12.0 + cos(angle) * 7.6
                    let cy = 12.0 + sin(angle) * 7.6
                    outerGear.addRoundedRect(in: CGRect(x: cx - 2.0, y: cy - 2.0, width: 4.0, height: 4.0), cornerSize: CGSize(width: 1.0, height: 1.0))
                }
                outerGear.addEllipse(in: CGRect(x: 5.2, y: 5.2, width: 13.6, height: 13.6))
                fillLayer(outerGear, primary)

                var hub = Path()
                hub.addEllipse(in: CGRect(x: 8.6, y: 8.6, width: 6.8, height: 6.8))
                fillLayer(hub, secondary, opacity: secondaryAlpha)

                var core = Path()
                core.addEllipse(in: CGRect(x: 10.4, y: 10.4, width: 3.2, height: 3.2))
                fillLayer(core, onHeader ? Color(hex: 0x0B4F9A) : Color.white.opacity(0.9))

            case .refresh:
                var arcTop = Path()
                arcTop.addArc(center: CGPoint(x: 12.0, y: 12.0), radius: 7.8, startAngle: .degrees(-150), endAngle: .degrees(20), clockwise: false)
                strokeLayer(arcTop, primary, width: 2.6)

                var arcBottom = Path()
                arcBottom.addArc(center: CGPoint(x: 12.0, y: 12.0), radius: 7.8, startAngle: .degrees(40), endAngle: .degrees(175), clockwise: false)
                strokeLayer(arcBottom, secondary, width: 2.6, opacity: secondaryAlpha)

                var head = Path()
                head.move(to: CGPoint(x: 19.8, y: 5.4))
                head.addLine(to: CGPoint(x: 20.6, y: 10.4))
                head.addLine(to: CGPoint(x: 15.6, y: 9.8))
                head.closeSubpath()
                fillLayer(head, accent)

                var centerDot = Path()
                centerDot.addEllipse(in: CGRect(x: 10.2, y: 10.2, width: 3.6, height: 3.6))
                fillLayer(centerDot, secondary, opacity: secondaryAlpha)

            case .logout:
                var door = Path()
                door.move(to: CGPoint(x: 12.2, y: 4.0))
                door.addLine(to: CGPoint(x: 4.6, y: 4.0))
                door.addLine(to: CGPoint(x: 4.6, y: 20.0))
                door.addLine(to: CGPoint(x: 12.2, y: 20.0))
                strokeLayer(door, primary, width: 2.5)

                var arrow = Path()
                arrow.move(to: CGPoint(x: 9.6, y: 12.0))
                arrow.addLine(to: CGPoint(x: 20.0, y: 12.0))
                arrow.move(to: CGPoint(x: 16.0, y: 8.0))
                arrow.addLine(to: CGPoint(x: 20.2, y: 12.0))
                arrow.addLine(to: CGPoint(x: 16.0, y: 16.0))
                strokeLayer(arrow, secondary, width: 2.5, opacity: secondaryAlpha)

            case .roleSwitch:
                var topArrow = Path()
                topArrow.move(to: CGPoint(x: 4.2, y: 8.6))
                topArrow.addLine(to: CGPoint(x: 19.4, y: 8.6))
                topArrow.move(to: CGPoint(x: 15.6, y: 4.8))
                topArrow.addLine(to: CGPoint(x: 19.6, y: 8.6))
                topArrow.addLine(to: CGPoint(x: 15.6, y: 12.4))
                strokeLayer(topArrow, primary, width: 2.4)

                var bottomArrow = Path()
                bottomArrow.move(to: CGPoint(x: 19.8, y: 15.6))
                bottomArrow.addLine(to: CGPoint(x: 4.6, y: 15.6))
                bottomArrow.move(to: CGPoint(x: 8.4, y: 11.8))
                bottomArrow.addLine(to: CGPoint(x: 4.4, y: 15.6))
                bottomArrow.addLine(to: CGPoint(x: 8.4, y: 19.4))
                strokeLayer(bottomArrow, secondary, width: 2.4, opacity: secondaryAlpha)

            case .calendar:
                var body = Path()
                body.addRoundedRect(in: CGRect(x: 3.0, y: 4.8, width: 18.0, height: 16.0), cornerSize: CGSize(width: 2.8, height: 2.8))
                fillLayer(body, secondary, opacity: 0.28 * secondaryAlpha)
                strokeLayer(body, secondary, width: 1.6)

                var header = Path()
                header.addRoundedRect(in: CGRect(x: 3.0, y: 4.8, width: 18.0, height: 5.0), cornerSize: CGSize(width: 2.6, height: 2.6))
                fillLayer(header, primary)

                var rings = Path()
                rings.move(to: CGPoint(x: 8.0, y: 2.8))
                rings.addLine(to: CGPoint(x: 8.0, y: 6.2))
                rings.move(to: CGPoint(x: 16.0, y: 2.8))
                rings.addLine(to: CGPoint(x: 16.0, y: 6.2))
                strokeLayer(rings, accent, width: 2.0)

                var cell1 = Path()
                cell1.addRoundedRect(in: CGRect(x: 6.2, y: 12.2, width: 3.2, height: 2.8), cornerSize: CGSize(width: 0.8, height: 0.8))
                cell1.addRoundedRect(in: CGRect(x: 10.6, y: 12.2, width: 3.2, height: 2.8), cornerSize: CGSize(width: 0.8, height: 0.8))
                cell1.addRoundedRect(in: CGRect(x: 6.2, y: 16.0, width: 3.2, height: 2.8), cornerSize: CGSize(width: 0.8, height: 0.8))
                fillLayer(cell1, secondary, opacity: secondaryAlpha)

                var activeCell = Path()
                activeCell.addRoundedRect(in: CGRect(x: 14.8, y: 12.2, width: 3.4, height: 3.0), cornerSize: CGSize(width: 0.9, height: 0.9))
                fillLayer(activeCell, primary)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

struct HyperionIconWell: View {
    let icon: HyperionIconKind
    var pack: StormIconPack? = nil
    var isDark: Bool? = nil
    var size: CGFloat = 30
    var glyphSize: CGFloat = 17
    var accentColor: Color? = nil

    @ObservedObject private var themeManager = IntraThemeManager.shared

    var body: some View {
        let resolvedDark = isDark ?? themeManager.activeTheme.isDark
        let resolvedPack = pack ?? themeManager.activeIconPack
        let pal = HyperionIconColors.palette(for: icon, isDark: resolvedDark, onHeader: false)
        let tint = accentColor ?? pal.primary

        HyperionIcon(
            icon: icon,
            pack: resolvedPack,
            isDark: resolvedDark,
            size: glyphSize,
            onHeader: false
        )
        .frame(width: size, height: size)
        .background(tint.opacity(0.12))
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .stroke(tint.opacity(0.32), lineWidth: 1)
        )
    }
}

enum HyperionUtilityIconKind: Sendable {
    case exportShare
    case spreadsheet
    case backArrow
    case versionTag
    case serverGlobe
}

struct HyperionUtilityIcon: View {
    let kind: HyperionUtilityIconKind
    var size: CGFloat = 15
    var onHeader: Bool = false

    @ObservedObject private var themeManager = IntraThemeManager.shared

    var body: some View {
        let isDark = themeManager.activeTheme.isDark
        let primary: Color = onHeader
            ? Color.white
            : (isDark ? Color(hex: 0x38BDF8) : Color(hex: 0x0284C7))
        let accent: Color = onHeader
            ? Color(hex: 0xBAE6FD)
            : (isDark ? Color(hex: 0x34D399) : Color(hex: 0x059669))

        Canvas { ctx, canvasSize in
            let sx = canvasSize.width / 24.0
            let sy = canvasSize.height / 24.0
            ctx.scaleBy(x: sx, y: sy)

            switch kind {
            case .exportShare:
                var tray = Path()
                tray.move(to: CGPoint(x: 4.0, y: 14.0))
                tray.addLine(to: CGPoint(x: 4.0, y: 19.5))
                tray.addLine(to: CGPoint(x: 20.0, y: 19.5))
                tray.addLine(to: CGPoint(x: 20.0, y: 14.0))
                ctx.stroke(tray, with: .color(primary), style: StrokeStyle(lineWidth: 2.3, lineCap: .round, lineJoin: .round))

                var arrow = Path()
                arrow.move(to: CGPoint(x: 12.0, y: 15.0))
                arrow.addLine(to: CGPoint(x: 12.0, y: 4.0))
                arrow.move(to: CGPoint(x: 7.5, y: 8.5))
                arrow.addLine(to: CGPoint(x: 12.0, y: 4.0))
                arrow.addLine(to: CGPoint(x: 16.5, y: 8.5))
                ctx.stroke(arrow, with: .color(accent), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round))

            case .spreadsheet:
                var frame = Path()
                frame.addRoundedRect(in: CGRect(x: 3.0, y: 3.5, width: 18.0, height: 17.0), cornerSize: CGSize(width: 2.5, height: 2.5))
                ctx.stroke(frame, with: .color(primary), style: StrokeStyle(lineWidth: 2.0, lineJoin: .round))

                var header = Path()
                header.addRoundedRect(in: CGRect(x: 3.0, y: 3.5, width: 18.0, height: 5.0), cornerSize: CGSize(width: 2.0, height: 2.0))
                ctx.fill(header, with: .color(accent.opacity(0.85)))

                var grid = Path()
                grid.move(to: CGPoint(x: 10.0, y: 8.5))
                grid.addLine(to: CGPoint(x: 10.0, y: 20.5))
                grid.move(to: CGPoint(x: 3.0, y: 14.5))
                grid.addLine(to: CGPoint(x: 21.0, y: 14.5))
                ctx.stroke(grid, with: .color(primary.opacity(0.78)), style: StrokeStyle(lineWidth: 1.6))

            case .backArrow:
                var path = Path()
                path.move(to: CGPoint(x: 19.0, y: 12.0))
                path.addLine(to: CGPoint(x: 5.0, y: 12.0))
                path.move(to: CGPoint(x: 10.5, y: 6.5))
                path.addLine(to: CGPoint(x: 5.0, y: 12.0))
                path.addLine(to: CGPoint(x: 10.5, y: 17.5))
                ctx.stroke(path, with: .color(primary), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round))

            case .versionTag:
                var badge = Path()
                badge.addRoundedRect(in: CGRect(x: 3.5, y: 4.5, width: 17.0, height: 15.0), cornerSize: CGSize(width: 3.2, height: 3.2))
                ctx.fill(badge, with: .color(primary.opacity(0.22)))
                ctx.stroke(badge, with: .color(primary), style: StrokeStyle(lineWidth: 1.9, lineJoin: .round))

                var stem = Path()
                stem.addRoundedRect(in: CGRect(x: 10.8, y: 10.8, width: 2.4, height: 5.2), cornerSize: CGSize(width: 1.0, height: 1.0))
                ctx.fill(stem, with: .color(primary))

                var dot = Path()
                dot.addEllipse(in: CGRect(x: 10.7, y: 7.4, width: 2.6, height: 2.6))
                ctx.fill(dot, with: .color(accent))

            case .serverGlobe:
                var outer = Path()
                outer.addEllipse(in: CGRect(x: 3.2, y: 3.2, width: 17.6, height: 17.6))
                ctx.stroke(outer, with: .color(primary), style: StrokeStyle(lineWidth: 1.9))

                var meridian = Path()
                meridian.addEllipse(in: CGRect(x: 8.2, y: 3.4, width: 7.6, height: 17.2))
                ctx.stroke(meridian, with: .color(accent.opacity(0.9)), style: StrokeStyle(lineWidth: 1.5))

                var equator = Path()
                equator.move(to: CGPoint(x: 3.6, y: 12.0))
                equator.addLine(to: CGPoint(x: 20.4, y: 12.0))
                ctx.stroke(equator, with: .color(primary.opacity(0.85)), style: StrokeStyle(lineWidth: 1.5))
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}
