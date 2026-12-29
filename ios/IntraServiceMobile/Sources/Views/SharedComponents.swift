import SwiftUI
import UIKit

enum GeoWarningPresentation {
    case recoveryOverlay
    case inlineBanner
    case compactBar
}

struct GeoStatusWarningBanner: View {
    @ObservedObject var locationService: LocationService
    var presentation: GeoWarningPresentation = .inlineBanner
    var onContinueReadOnly: (() -> Void)? = nil

    private var isServiceDisabled: Bool {
        locationService.accessStatus == .serviceDisabled
    }

    private var isNotDetermined: Bool {
        locationService.accessStatus == .notDetermined
    }

    var body: some View {
        switch presentation {
        case .recoveryOverlay:
            VStack(spacing: 12) {
                Image(systemName: "location.slash.fill")
                    .font(.largeTitle)
                    .foregroundColor(IntraColors.warningAmber)
                Text(isServiceDisabled ? "Геолокация отключена" : "Требуется доступ к GPS")
                    .font(.headline.bold())
                    .foregroundColor(IntraColors.textPrimary)
                Text("Черновик заявки и снятые фото сохранены. Включите геолокацию, чтобы продолжить отправку, или откройте заявки только для просмотра.")
                    .font(.subheadline)
                    .foregroundColor(IntraColors.textSecondary)
                    .multilineTextAlignment(.center)
                HStack(spacing: 10) {
                    Button("Проверить") {
                        locationService.refreshAccessStatus()
                    }
                    .buttonStyle(.bordered)
                    .frame(minHeight: 44)
                    Button("Настройки") {
                        openDeviceSettings()
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(IntraColors.brandPrimary)
                    .frame(minHeight: 44)
                }
                if let onContinueReadOnly {
                    Button("Продолжить в режиме просмотра") {
                        onContinueReadOnly()
                    }
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textSecondary)
                    .frame(minHeight: 44)
                }
            }
            .padding(20)
            .background(IntraColors.surfaceWhite)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(IntraColors.subtleBorder, lineWidth: 1)
            )
            .shadow(color: Color.black.opacity(0.22), radius: 14, y: 6)
            .padding(24)

        case .inlineBanner:
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "location.slash.fill")
                        .font(.subheadline)
                        .foregroundColor(IntraColors.warningAmber)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(isServiceDisabled ? "Геолокация на телефоне отключена" : "Требуется доступ к геолокации")
                            .font(.subheadline.bold())
                            .foregroundColor(IntraColors.textPrimary)
                        Text("Без геолокации доступен только просмотр заявок. Для отправки ремонта или перевода в СПВ потребуется включить GPS.")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                    }
                    Spacer(minLength: 4)
                }
                Button {
                    triggerAction()
                } label: {
                    Text(isNotDetermined ? "Разрешить геолокацию" : "Открыть настройки")
                        .font(.caption.bold())
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.borderedProminent)
                .tint(IntraColors.warningAmber)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(IntraColors.warningTint)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(IntraColors.warningAmber.opacity(0.45), lineWidth: 1)
            )

        case .compactBar:
            HStack(spacing: 8) {
                Image(systemName: "location.slash.fill")
                    .font(.caption)
                    .foregroundColor(IntraColors.warningAmber)
                Text("Режим просмотра: для отправки ремонта или СПВ включите GPS.")
                    .font(.caption2.bold())
                    .foregroundColor(IntraColors.textPrimary)
                Spacer()
                Button {
                    triggerAction()
                } label: {
                    Text(isNotDetermined ? "Разрешить" : "Настройки")
                        .font(.caption2.bold())
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.bordered)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(IntraColors.warningTint)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(IntraColors.warningAmber.opacity(0.45), lineWidth: 1)
            )
        }
    }

    private func triggerAction() {
        if isNotDetermined {
            locationService.requestAuthorization()
        } else {
            openDeviceSettings()
        }
    }

    private func openDeviceSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) {
            UIApplication.shared.open(url)
        }
    }
}

struct DateQuickFilterBar: View {
    @Binding var selectedDate: String
    let onSelect: () -> Void

    private static let ruDateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ru_RU")
        f.dateFormat = "dd.MM.yyyy"
        return f
    }()

    static func formatRuDate(_ date: Date) -> String {
        ruDateFormatter.string(from: date)
    }

    var body: some View {
        let todayStr = Self.formatRuDate(Date())
        let yesterdayStr = Self.formatRuDate(Date(timeIntervalSinceNow: -86_400))

        HStack(spacing: 6) {
            dateChip("Сегодня", active: selectedDate == todayStr) {
                selectedDate = todayStr
                onSelect()
            }
            dateChip("Вчера", active: selectedDate == yesterdayStr) {
                selectedDate = yesterdayStr
                onSelect()
            }
            dateChip("Все даты", active: selectedDate.isEmpty) {
                selectedDate = ""
                onSelect()
            }
            Spacer()
        }
    }

    private func dateChip(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.caption2.bold())
                .lineLimit(1)
                .fixedSize(horizontal: true, vertical: false)
                .foregroundColor(active ? IntraColors.textPrimary : IntraColors.textSecondary)
                .padding(.horizontal, 9)
                .padding(.vertical, 5)
                .background(active ? IntraColors.brandPrimary.opacity(0.14) : IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .stroke(active ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: active ? 1.5 : 1)
                )
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

struct AppUpdateNoticeBanner: View {
    let update: AppUpdateInfo
    let onOpenSettings: () -> Void

    var body: some View {
        Button(action: onOpenSettings) {
            HStack(spacing: 8) {
                HyperionIconWell(icon: .refresh, size: 28, glyphSize: 16, accentColor: IntraColors.brandPrimary)
                VStack(alignment: .leading, spacing: 1) {
                    Text("Доступно обновление \(update.latestVersion)")
                        .font(.caption.bold())
                        .foregroundColor(IntraColors.textPrimary)
                    Text("Нажмите, чтобы посмотреть список изменений и скачать")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption2.bold())
                    .foregroundColor(IntraColors.textSecondary)
            }
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(IntraColors.brandPrimary.opacity(0.12))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(IntraColors.brandPrimary, lineWidth: 1.5)
            )
        }
        .buttonStyle(.plain)
    }
}

enum ManagerStatsPreset: String, CaseIterable, Identifiable, Sendable {
    case today = "today"
    case yesterday = "yesterday"
    case yesterdayToday = "yesterday_today"
    case sevenDays = "7d"
    case thirtyDays = "30d"
    case custom = "custom"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .today: return "Сегодня"
        case .yesterday: return "Вчера"
        case .yesterdayToday: return "Вчера и Сегодня"
        case .sevenDays: return "7 дней"
        case .thirtyDays: return "30 дней"
        case .custom: return "Свой период"
        }
    }
}

struct ManagerPeriodFilterBar: View {
    @Binding var preset: ManagerStatsPreset
    @Binding var singleDay: Date
    @Binding var useSingleDayStepper: Bool
    @Binding var customFrom: Date
    @Binding var customTo: Date
    var showApplyButton: Bool = true
    let onApply: () -> Void

    private static let ruDayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ru_RU")
        f.dateFormat = "dd.MM.yyyy"
        return f
    }()

    private static let isoDayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func formatIsoDay(_ date: Date) -> String {
        isoDayFormatter.string(from: date)
    }

    static func formatRuDay(_ date: Date) -> String {
        ruDayFormatter.string(from: date)
    }

    var body: some View {
        let columns = [
            GridItem(.flexible(), spacing: 5),
            GridItem(.flexible(), spacing: 5),
            GridItem(.flexible(), spacing: 5)
        ]
        VStack(alignment: .leading, spacing: 6) {
            LazyVGrid(columns: columns, spacing: 5) {
                ForEach(ManagerStatsPreset.allCases) { item in
                    let active = (!useSingleDayStepper && preset == item)
                    Button {
                        useSingleDayStepper = false
                        preset = item
                        if item == .today {
                            singleDay = Date()
                        } else if item == .yesterday {
                            singleDay = Calendar.current.date(byAdding: .day, value: -1, to: Date()) ?? Date()
                        }
                        if item != .custom {
                            onApply()
                        }
                    } label: {
                        Text(item.label)
                            .font(.caption2.bold())
                            .lineLimit(1)
                            .minimumScaleFactor(0.72)
                            .padding(.horizontal, 4)
                            .frame(maxWidth: .infinity, minHeight: 34)
                            .foregroundColor(active ? IntraColors.textPrimary : IntraColors.textSecondary)
                            .background(active ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 6, style: .continuous)
                                    .stroke(active ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: active ? 1.5 : 1)
                            )
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }

            if preset == .custom {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text("С")
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textSecondary)
                            DatePicker("С", selection: $customFrom, in: ...customTo, displayedComponents: .date)
                                .labelsHidden()
                                .datePickerStyle(.compact)
                                .environment(\.locale, Locale(identifier: "ru_RU"))
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)

                        VStack(alignment: .leading, spacing: 3) {
                            Text("По")
                                .font(.caption2.bold())
                                .foregroundColor(IntraColors.textSecondary)
                            DatePicker("По", selection: $customTo, in: customFrom...Date(), displayedComponents: .date)
                                .labelsHidden()
                                .datePickerStyle(.compact)
                                .environment(\.locale, Locale(identifier: "ru_RU"))
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    if showApplyButton {
                        Button {
                            useSingleDayStepper = false
                            onApply()
                        } label: {
                            Text("Показать")
                                .font(.caption.bold())
                                .foregroundColor(.white)
                                .frame(maxWidth: .infinity, minHeight: 36)
                                .background(IntraColors.buttonGradient)
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }
                }
            } else if useSingleDayStepper || preset == .today || preset == .yesterday {
                HStack(spacing: 6) {
                    Button {
                        singleDay = Calendar.current.date(byAdding: .day, value: -1, to: singleDay) ?? singleDay
                        useSingleDayStepper = true
                        onApply()
                    } label: {
                        Image(systemName: "chevron.left")
                            .font(.caption.bold())
                            .foregroundColor(IntraColors.textPrimary)
                            .frame(width: 34, height: 34)
                            .background(IntraColors.surfaceMuted)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Предыдущий день")

                    HStack(spacing: 6) {
                        HyperionIcon(icon: .calendar, size: 15)
                        DatePicker(
                            "День",
                            selection: Binding(
                                get: { singleDay },
                                set: { newVal in
                                    singleDay = newVal
                                    useSingleDayStepper = true
                                    onApply()
                                }
                            ),
                            in: ...Date(),
                            displayedComponents: .date
                        )
                        .labelsHidden()
                        .datePickerStyle(.compact)
                        .environment(\.locale, Locale(identifier: "ru_RU"))
                    }
                    .frame(maxWidth: .infinity, minHeight: 34)
                    .padding(.horizontal, 8)
                    .background(useSingleDayStepper ? IntraColors.activeSelectionFill : IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .stroke(useSingleDayStepper ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: useSingleDayStepper ? 1.5 : 1)
                    )

                    Button {
                        let next = Calendar.current.date(byAdding: .day, value: 1, to: singleDay) ?? singleDay
                        if next <= Date() {
                            singleDay = next
                            useSingleDayStepper = true
                            onApply()
                        }
                    } label: {
                        Image(systemName: "chevron.right")
                            .font(.caption.bold())
                            .foregroundColor(Calendar.current.isDateInToday(singleDay) ? IntraColors.textTertiary : IntraColors.textPrimary)
                            .frame(width: 34, height: 34)
                            .background(IntraColors.surfaceMuted)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                    }
                    .buttonStyle(.plain)
                    .disabled(Calendar.current.isDateInToday(singleDay))
                    .accessibilityLabel("Следующий день")
                }
            }
        }
    }
}

struct IntraFlowLayout: Layout {
    var spacing: CGFloat = 5
    var lineSpacing: CGFloat = 5
    var alignment: HorizontalAlignment = .leading

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var currentX: CGFloat = 0
        var currentY: CGFloat = 0
        var lineHeight: CGFloat = 0
        var maxUsedWidth: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if currentX > 0 && currentX + size.width > maxWidth {
                currentX = 0
                currentY += lineHeight + lineSpacing
                lineHeight = 0
            }
            maxUsedWidth = max(maxUsedWidth, currentX + size.width)
            currentX += size.width + spacing
            lineHeight = max(lineHeight, size.height)
        }
        return CGSize(
            width: maxWidth.isFinite ? maxWidth : maxUsedWidth,
            height: currentY + lineHeight
        )
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var rows: [[(subview: LayoutSubview, size: CGSize)]] = []
        var currentRow: [(subview: LayoutSubview, size: CGSize)] = []
        var currentWidth: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            let nextWidth = currentRow.isEmpty ? size.width : currentWidth + spacing + size.width
            if !currentRow.isEmpty && nextWidth > bounds.width {
                rows.append(currentRow)
                currentRow = [(subview, size)]
                currentWidth = size.width
            } else {
                currentRow.append((subview, size))
                currentWidth = nextWidth
            }
        }
        if !currentRow.isEmpty {
            rows.append(currentRow)
        }

        var currentY = bounds.minY
        for row in rows {
            let rowWidth = row.reduce(CGFloat(0)) { $0 + $1.size.width } + spacing * CGFloat(max(0, row.count - 1))
            let rowHeight = row.map(\.size.height).max() ?? 0
            let startX: CGFloat
            if alignment == .center {
                startX = bounds.minX + max(0, (bounds.width - rowWidth) / 2.0)
            } else if alignment == .trailing {
                startX = bounds.maxX - rowWidth
            } else {
                startX = bounds.minX
            }
            var currentX = startX
            for item in row {
                let itemY = currentY + (rowHeight - item.size.height) / 2.0
                item.subview.place(
                    at: CGPoint(x: currentX, y: itemY),
                    anchor: .topLeading,
                    proposal: ProposedViewSize(item.size)
                )
                currentX += item.size.width + spacing
            }
            currentY += rowHeight + lineSpacing
        }
    }
}
