import SwiftUI
import UIKit

private struct PrivacyActivityShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

struct PrivacyAndAboutSheet: View {
    var repository: IntraRepository? = nil

    @Environment(\.dismiss) private var dismiss
    @AppStorage("intra_color_scheme") private var colorSchemePref: String = IntraThemePreference.system.rawValue

    @State private var isExporting = false
    @State private var isDeleting = false
    @State private var showDeleteConfirm = false
    @State private var statusMessage: String?
    @State private var statusIsError = false
    @State private var exportShareURL: URL?
    @State private var showExportShareSheet = false

    private var isAuthenticated: Bool {
        repository?.currentSession != nil
    }

    var body: some View {
        NavigationStack {
            List {
                Section("Оформление") {
                    Picker("Тема интерфейса", selection: $colorSchemePref) {
                        ForEach(IntraThemePreference.allCases) { pref in
                            Text(pref.label).tag(pref.rawValue)
                        }
                    }
                    .pickerStyle(.segmented)
                }

                Section("Политика конфиденциальности (152-ФЗ)") {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Оператор и назначение")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(IntraColors.textPrimary)
                            .accessibilityIdentifier("privacy_policy_section")
                        Text("Приложение IntraService Mobile предназначено для корпоративного сопровождения выездных сервисных заявок ООО «ЛантаСервис» в системе IntraService (\(IntraConfig.serverDisplayHost)).")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)

                        Text("Состав обрабатываемых данных")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(IntraColors.textPrimary)
                            .padding(.top, 4)
                        Text("1. Учётные данные и токены сессии (хранятся в Keychain с защитой kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly только при включённой опции «Запомнить меня»).\n2. Координаты геолокации и адрес объекта при открытии и закрытии заявки (для подтверждения прибытия инженера и отображения маршрута в Отделе менеджера).\n3. Фотографии документов (АВР, тест-лист, лист конфигурации) и распознанные счётчики/серийные номера.\n4. Техническая диагностика ошибок и телеметрия для расследования сбоев синхронизации.")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)

                        Text("Сроки хранения, экспорт и удаление (ст. 14, 21 152-ФЗ)")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(IntraColors.textPrimary)
                            .padding(.top, 4)
                        Text("Локальные кэши заявок и завершённых работ хранятся 30 дней с автоматической очисткой и исключены из резервных копий iCloud. Временные фото вложений удаляются сразу после отправки или через 7 дней. При выходе из аккаунта очищаются сессия, ключи уведомлений и кэши. Самостоятельный экспорт (GET /api/privacy/export) и удаление данных (DELETE /api/privacy/data) доступны в авторизованной сессии на портале \(IntraConfig.defaultPortalBaseURL).")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)

                        if isAuthenticated {
                            VStack(alignment: .leading, spacing: 8) {
                                Divider()
                                    .padding(.vertical, 2)
                                Button {
                                    exportMyData()
                                } label: {
                                    HStack(spacing: 8) {
                                        if isExporting {
                                            ProgressView()
                                                .controlSize(.small)
                                        } else {
                                            Image(systemName: "square.and.arrow.up")
                                        }
                                        Text(isExporting ? "Выгрузка данных..." : "Выгрузить мои данные (JSON)")
                                            .font(.caption.weight(.semibold))
                                    }
                                    .frame(maxWidth: .infinity, minHeight: 36)
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(IntraColors.brandPrimary)
                                .disabled(isExporting || isDeleting)
                                .accessibilityIdentifier("privacy_export_button")

                                Button(role: .destructive) {
                                    showDeleteConfirm = true
                                } label: {
                                    HStack(spacing: 8) {
                                        if isDeleting {
                                            ProgressView()
                                                .controlSize(.small)
                                        } else {
                                            Image(systemName: "trash")
                                        }
                                        Text(isDeleting ? "Удаление данных..." : "Удалить мои данные на портале")
                                            .font(.caption.weight(.semibold))
                                    }
                                    .frame(maxWidth: .infinity, minHeight: 36)
                                }
                                .buttonStyle(.bordered)
                                .disabled(isExporting || isDeleting)
                                .accessibilityIdentifier("privacy_delete_button")
                            }
                        }

                        if let statusMessage {
                            Text(statusMessage)
                                .font(.caption.weight(.medium))
                                .foregroundColor(statusIsError ? IntraColors.errorRed : IntraColors.emeraldDeep)
                                .padding(8)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(statusIsError ? IntraColors.errorTint : IntraColors.emeraldTint)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                    }
                    .padding(.vertical, 4)
                }

                Section("Сторонние компоненты и картографические лицензии") {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Leaflet (BSD-2-Clause License)")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(IntraColors.textPrimary)
                        Text("Copyright (c) 2010-2024 Vladimir Agafonkin, CloudMade. Используется для интерактивной карты инженеров и маршрутов.")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)

                        Divider()

                        Text("Картографические данные и геокодирование")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(IntraColors.textPrimary)
                        Text("- OpenStreetMap contributors (ODbL)\n- CARTO Basemaps\n- Яндекс Карты (tile attribution)\n- Apple CoreLocation / CLGeocoder / Vision")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                    }
                    .padding(.vertical, 4)
                }

                Section("Версия приложения") {
                    HStack {
                        Text("IntraService Mobile")
                            .font(.subheadline)
                        Spacer()
                        Text("Версия \(IntraConfig.appVersion)")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(IntraColors.textSecondary)
                    }
                }
            }
            .navigationTitle("Сведения и 152-ФЗ")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Готово") { dismiss() }
                        .accessibilityIdentifier("privacy_done_button")
                }
            }
            .alert("Удалить данные на портале?", isPresented: $showDeleteConfirm) {
                Button("Удалить", role: .destructive) {
                    deleteMyData()
                }
                Button("Отмена", role: .cancel) {}
            } message: {
                Text("Будут удалены ваша история координат, диагностические логи и кэш заявок на сервере портала.")
            }
            .sheet(isPresented: $showExportShareSheet) {
                if let url = exportShareURL {
                    PrivacyActivityShareSheet(items: [url])
                }
            }
        }
    }

    private func exportMyData() {
        guard let repository else { return }
        isExporting = true
        statusMessage = nil
        statusIsError = false
        Task {
            do {
                let auth = try await repository.ensurePortalSessionToken()
                let data = try await repository.portalClient.exportPrivacyData(baseUrl: auth.baseUrl, token: auth.token)
                let rawLogin = repository.currentSession?.login ?? "user"
                let safeLogin = rawLogin
                    .map { ($0.isLetter || $0.isNumber || $0 == "_" || $0 == "-") ? String($0) : "_" }
                    .joined()
                let fileName = "intraservice-privacy-\(safeLogin.isEmpty ? "user" : safeLogin).json"
                let fileUrl = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
                try data.write(to: fileUrl, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                await MainActor.run {
                    isExporting = false
                    exportShareURL = fileUrl
                    showExportShareSheet = true
                    statusIsError = false
                    statusMessage = "Выгрузка сформирована (\(fileName))."
                }
            } catch {
                await MainActor.run {
                    isExporting = false
                    statusIsError = true
                    statusMessage = "Ошибка экспорта: \(error.localizedDescription)"
                }
            }
        }
    }

    private func deleteMyData() {
        guard let repository else { return }
        isDeleting = true
        statusMessage = nil
        statusIsError = false
        Task {
            do {
                let auth = try await repository.ensurePortalSessionToken()
                let res = try await repository.portalClient.deletePrivacyData(
                    baseUrl: auth.baseUrl,
                    token: auth.token,
                    scrubProfile: false
                )
                await MainActor.run {
                    isDeleting = false
                    statusIsError = false
                    statusMessage = "Удалено записей: гео=\(res.geoDeleted), логи=\(res.logsDeleted), заявки=\(res.ticketsDeleted)."
                }
            } catch {
                await MainActor.run {
                    isDeleting = false
                    statusIsError = true
                    statusMessage = "Ошибка удаления: \(error.localizedDescription)"
                }
            }
        }
    }
}
