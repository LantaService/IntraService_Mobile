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
                Image(systemName: "arrow.down.circle.fill")
                    .font(.subheadline)
                    .foregroundColor(IntraColors.brandPrimary)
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
            .background(IntraColors.brandPrimary.opacity(0.14))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(IntraColors.brandPrimary, lineWidth: 1.5)
            )
        }
        .buttonStyle(.plain)
    }
}
