import SwiftUI
import UIKit

enum IntraPartsFormatter {
    static func formatPartsCount(_ count: Int) -> String {
        let n = max(0, count)
        if n == 0 {
            return "Нет позиций"
        }
        let mod100 = n % 100
        let mod10 = n % 10
        if mod10 == 1 && mod100 != 11 {
            return "\(n) позиция"
        }
        if (2...4).contains(mod10) && !(12...14).contains(mod100) {
            return "\(n) позиции"
        }
        return "\(n) позиций"
    }
}

extension TaskDetailView {
    func postponeDeadlineCard() -> some View {
        Button {
            guard !isSaving else { return }
            postponeDeadline.toggle()
            actionError = nil
        } label: {
            HStack(spacing: 10) {
                Image(systemName: postponeDeadline ? "checkmark.square.fill" : "square")
                    .font(.title3.weight(.semibold))
                    .foregroundColor(IntraColors.warningAmber)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Перенос срока")
                        .font(.subheadline.bold())
                        .foregroundColor(IntraColors.textPrimary)
                    Text("Статус СПВ (требуется АВР)")
                        .font(.caption.weight(.semibold))
                        .foregroundColor(IntraColors.warningAmber)
                }
                Spacer()
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(postponeDeadline ? IntraColors.warningTint : IntraColors.surfaceWhite)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(postponeDeadline ? IntraColors.warningAmber : IntraColors.warningAmber.opacity(0.55), lineWidth: postponeDeadline ? 1.5 : 1)
            )
        }
        .buttonStyle(.plain)
        .disabled(isSaving)
    }

    func ticketInfoCard(_ d: TicketDetail) -> some View {
        let cf = d.customFieldsMeta
        let resolvedAddress = cf.fullAddress.isEmpty ? d.addressText : cf.fullAddress
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                isInfoExpanded.toggle()
            } label: {
                HStack {
                    Image(systemName: "info.circle.fill").foregroundColor(IntraColors.brandPrimary)
                    Text(isInfoExpanded ? "Информация о заявке" : (cf.clientName.isEmpty ? d.name : cf.clientName))
                        .font(.headline)
                        .foregroundColor(IntraColors.textPrimary)
                        .lineLimit(1)
                    Spacer()
                    Image(systemName: isInfoExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isInfoExpanded {
                Divider()
                kvRowAlways("Клиент", cf.clientName.isEmpty ? "Не указан" : cf.clientName)
                kvRowAlways(
                    "Срок",
                    d.deadlineText.isEmpty ? "Не указан" : d.deadlineText,
                    highlightRed: d.isOverdue && !d.isCurrentlyRepaired
                )
                if !resolvedAddress.isEmpty {
                    VStack(spacing: 6) {
                        HStack(alignment: .top, spacing: 10) {
                            Text("Адрес")
                                .font(.caption.weight(.bold))
                                .foregroundColor(IntraColors.textPrimary)
                                .frame(width: kvLabelWidth, alignment: .leading)
                            VStack(alignment: .leading, spacing: 6) {
                                Text(resolvedAddress)
                                    .font(.caption)
                                    .foregroundColor(IntraColors.textPrimary)
                                    .multilineTextAlignment(.leading)
                                Button("На карте") {
                                    let enc = resolvedAddress.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
                                    if let url = URL(string: "https://maps.apple.com/?q=\(enc)") {
                                        UIApplication.shared.open(url)
                                    }
                                }
                                .font(.caption.bold())
                                .buttonStyle(.bordered)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        Divider().opacity(0.45)
                    }
                } else {
                    kvRowAlways("Адрес", "Не указан")
                }
                printerModelPickerBlock(d)
                kvRowAlways("Серийный номер аппарата", cf.deviceSerial.isEmpty ? "Не указан" : cf.deviceSerial)
                kvRowAlways("Что сделать", cf.whatToDo.isEmpty ? "Не указано" : cf.whatToDo)
                kvRowAlways("Контактное лицо", cf.contactName.isEmpty ? "Не указано" : cf.contactName)
                if !cf.contactPhone.isEmpty {
                    HStack(alignment: .center, spacing: 10) {
                        Text("Телефон контактного лица")
                            .font(.caption.weight(.bold))
                            .foregroundColor(IntraColors.textPrimary)
                            .frame(width: kvLabelWidth, alignment: .leading)
                        Button {
                            let clean = cf.contactPhone.filter { $0.isNumber || $0 == "+" }
                            if let url = URL(string: "tel:\(clean)") {
                                UIApplication.shared.open(url)
                            }
                        } label: {
                            HStack(spacing: 4) {
                                Image(systemName: "phone.fill").font(.caption)
                                Text(cf.contactPhone).font(.caption.weight(.semibold))
                            }
                            .foregroundColor(IntraColors.brandPrimary)
                        }
                        .buttonStyle(.plain)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                } else {
                    kvRowAlways("Телефон контактного лица", "Не указан")
                }
            }
        }
        .intraCard(borderColor: (d.isOverdue && !d.isCurrentlyRepaired) ? IntraColors.errorRed.opacity(0.6) : IntraColors.subtleBorder)
    }

    func printerModelPickerBlock(_ d: TicketDetail) -> some View {
        let currentModel = effectivePrinterModel(for: d)
        let suggestions = isPrinterPickerExpanded
            ? PrinterModelCatalog.searchModels(
                query: printerModelQuery,
                brandHint: d.customFieldsMeta.deviceModel,
                limit: 8
            )
            : []
        let trimmedQuery = printerModelQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasExactSuggestion = !trimmedQuery.isEmpty && suggestions.contains {
            $0.fullName.caseInsensitiveCompare(trimmedQuery) == .orderedSame
        }

        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .center, spacing: 10) {
                Text("Модель аппарата")
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textPrimary)
                    .frame(width: kvLabelWidth, alignment: .leading)
                Button {
                    withAnimation(.easeInOut(duration: 0.16)) {
                        isPrinterPickerExpanded.toggle()
                        if isPrinterPickerExpanded && printerModelQuery.isEmpty {
                            printerModelQuery = currentModel
                        }
                    }
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "printer.fill")
                            .font(.caption)
                            .foregroundColor(IntraColors.brandPrimary)
                        Text(currentModel.isEmpty ? "Выбрать модель для распознавания" : currentModel)
                            .font(.caption.bold())
                            .foregroundColor(IntraColors.textPrimary)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                        Spacer()
                        Image(systemName: isPrinterPickerExpanded ? "chevron.up" : "chevron.down")
                            .font(.caption2.bold())
                            .foregroundColor(IntraColors.textSecondary)
                    }
                    .padding(.horizontal, 9)
                    .padding(.vertical, 6)
                    .frame(minHeight: 44)
                    .background(IntraColors.skyTint)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .stroke(IntraColors.brandPrimary.opacity(0.4), lineWidth: 1)
                    )
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }

            if isPrinterPickerExpanded {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 6) {
                        Image(systemName: "magnifyingglass")
                            .font(.caption)
                            .foregroundColor(IntraColors.textTertiary)
                        TextField("Поиск модели (Kyocera M2040dn, HP...)", text: $printerModelQuery)
                            .font(.caption)
                            .textInputAutocapitalization(.words)
                            .autocorrectionDisabled()
                        if !printerModelQuery.isEmpty {
                            Button {
                                printerModelQuery = ""
                            } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .font(.caption)
                                    .foregroundColor(IntraColors.textTertiary)
                                    .frame(minWidth: 44, minHeight: 44)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal, 9)
                    .padding(.vertical, 7)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))

                    if !trimmedQuery.isEmpty && !hasExactSuggestion {
                        Button {
                            applySelectedPrinterModel(PrinterModelCatalog.normalizePrinterModel(trimmedQuery))
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "checkmark.circle")
                                    .font(.caption)
                                Text("Использовать «\(PrinterModelCatalog.normalizePrinterModel(trimmedQuery))»")
                                    .font(.caption.weight(.semibold))
                                    .lineLimit(1)
                            }
                            .foregroundColor(IntraColors.brandPrimary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 6)
                            .background(IntraColors.skyTint)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }

                    if suggestions.isEmpty {
                        Text("Модели в каталоге не найдены")
                            .font(.caption2)
                            .foregroundColor(IntraColors.textSecondary)
                            .padding(.vertical, 4)
                    } else {
                        VStack(spacing: 4) {
                            ForEach(suggestions) { entry in
                                let isChosen = !currentModel.isEmpty &&
                                    currentModel.caseInsensitiveCompare(entry.fullName) == .orderedSame
                                Button {
                                    applySelectedPrinterModel(entry.fullName)
                                } label: {
                                    HStack(spacing: 6) {
                                        Text(entry.fullName)
                                            .font(.caption.weight(isChosen ? .bold : .medium))
                                            .foregroundColor(IntraColors.textPrimary)
                                            .lineLimit(1)
                                        Spacer()
                                        if !entry.category.isEmpty {
                                            IntraPill(
                                                text: entry.category,
                                                fg: IntraColors.textSecondary,
                                                bg: IntraColors.backgroundIce
                                            )
                                        }
                                        if isChosen {
                                            Image(systemName: "checkmark")
                                                .font(.caption2.bold())
                                                .foregroundColor(IntraColors.brandPrimary)
                                        }
                                    }
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 6)
                                    .background(isChosen ? IntraColors.brandPrimary.opacity(0.14) : IntraColors.surfaceWhite)
                                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                                            .stroke(isChosen ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: isChosen ? 1.5 : 1)
                                    )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                .padding(8)
                .background(IntraColors.backgroundIce)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
            }

            Divider().opacity(0.45)
        }
    }

    func kvRowAlways(_ key: String, _ value: String, highlightRed: Bool = false) -> some View {
        VStack(spacing: 6) {
            HStack(alignment: .top, spacing: 10) {
                Text(key)
                    .font(.caption.weight(.bold))
                    .foregroundColor(IntraColors.textPrimary)
                    .frame(width: kvLabelWidth, alignment: .leading)
                Text(value)
                    .font(.caption.weight(highlightRed ? .bold : .regular))
                    .foregroundColor(highlightRed ? IntraColors.errorRed : IntraColors.textPrimary)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            Divider().opacity(0.45)
        }
    }

    func statusTransitionNoticeCard(_ d: TicketDetail) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if d.isCurrentlyRepaired {
                Text("Статус «\(d.statusName)» уже установлен")
                    .font(.subheadline.weight(.medium))
                    .foregroundColor(IntraColors.emeraldDeep)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntraColors.emeraldTint)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    if let reason = d.repairedUnavailableReason, !reason.isEmpty {
                        Text(reason).font(.caption.bold())
                    }
                    if !d.availableTransitions.isEmpty {
                        Text("Переведите заявку в «В работе» или «Направлен СИ», чтобы открыть статус «Починил»:")
                            .font(.caption)
                            .foregroundColor(IntraColors.textSecondary)
                        ForEach(d.availableTransitions) { st in
                            Button {
                                pendingTransitionTarget = st
                            } label: {
                                Text(isTransitioningStatus ? "Перевод..." : "Перевести в «\(st.name)»")
                                    .font(.caption.bold())
                            }
                            .buttonStyle(.bordered)
                            .disabled(isTransitioningStatus || isSaving)
                        }
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(IntraColors.warningTint)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
        }
        .intraCard()
    }

    func commentCard(_ d: TicketDetail) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: "text.bubble.fill").foregroundColor(IntraColors.brandPrimary)
                Text(!d.isCurrentlyRepaired && d.isCommentRequiredForRepaired ? "Комментарий к заявке (обязательно)" : "Комментарий к заявке (необязательно)")
                    .font(.headline)
                    .foregroundColor(IntraColors.textPrimary)
            }
            TextEditor(text: $commentText)
                .focused($focusedField, equals: .comment)
                .frame(minHeight: 74)
                .padding(6)
                .background(IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
        }
        .intraCard()
    }

    func warehouseSelectorCard(_ d: TicketDetail) -> some View {
        let meta = d.customFieldsMeta
        let wf = meta.warehouseField
        let badgeText: String = {
            if let sel = selectedWarehouseOption {
                return warehouseAutoSelected && !warehouseManualOverride ? "Автоподбор" : sel.name
            }
            return "Не выбран"
        }()
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                isWarehouseExpanded.toggle()
            } label: {
                HStack {
                    Image(systemName: "shippingbox").foregroundColor(IntraColors.brandPrimary)
                    Text("Склад (Инженер ОТС)").font(.headline).foregroundColor(IntraColors.textPrimary)
                    Spacer()
                    IntraPill(
                        text: badgeText.count > 22 ? String(badgeText.prefix(20)) + "..." : badgeText,
                        fg: selectedWarehouseOption != nil ? IntraColors.emeraldDeep : IntraColors.textSecondary,
                        bg: selectedWarehouseOption != nil ? IntraColors.emeraldTint : IntraColors.backgroundIce
                    )
                    Image(systemName: isWarehouseExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isWarehouseExpanded {
                Button {
                    applyWarehouseFilterChange(!otherWarehouse, meta: meta)
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: otherWarehouse ? "checkmark.square.fill" : "square")
                            .font(.title3)
                            .foregroundColor(otherWarehouse ? IntraColors.brandPrimary : IntraColors.textSecondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Другой склад")
                                .font(.subheadline.weight(.semibold))
                                .foregroundColor(IntraColors.textPrimary)
                            Text("Разблокировать выбор из всех складов в Интре")
                                .font(.caption2)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        Spacer()
                    }
                    .padding(10)
                    .background(IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                }
                .buttonStyle(.plain)

                if wf != nil && !warehouseSelectionState.visibleOptions.isEmpty {
                    Button {
                        warehouseSearch = ""
                        showWarehousePicker = true
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Выбранный склад")
                                    .font(.caption2.bold())
                                    .foregroundColor(IntraColors.textTertiary)
                                Text(selectedWarehouseOption?.name ?? "Выберите склад из списка...")
                                    .font(.subheadline)
                                    .foregroundColor(selectedWarehouseOption != nil ? IntraColors.textPrimary : IntraColors.textSecondary)
                                    .multilineTextAlignment(.leading)
                            }
                            Spacer()
                            Image(systemName: "chevron.up.chevron.down")
                                .font(.caption)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        .padding(12)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder))
                    }
                    .buttonStyle(.plain)

                    let hint: String = {
                        if otherWarehouse {
                            return "Показаны все доступные склады в Интре (\(warehouseSelectionState.visibleOptions.count))."
                        }
                        if warehouseAutoSelected && !warehouseManualOverride {
                            return "Склад определён автоматически по ФИО инженера."
                        }
                        if warehouseSelectionState.usingGeneralFallback {
                            return "Именной склад не найден - показаны общие склады без привязки к ФИО."
                        }
                        if warehouseSelectionState.visibleOptions.count > 1 {
                            return "Найдено несколько складов по вашему ФИО - выберите нужный из списка."
                        }
                        return "Доступно складов: \(warehouseSelectionState.visibleOptions.count)."
                    }()
                    Text(hint)
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                } else {
                    Text(wf == nil
                        ? "Поле «Инженер ОТС» не передано сервером для этого типа заявки."
                        : "Список складов для поля «Инженер ОТС» пуст.")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
        }
        .intraCard()
    }

    func partsItemsCard() -> some View {
        let filledCount = partItems.filter { !$0.isBlankRow }.count
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                isPartsExpanded.toggle()
            } label: {
                HStack {
                    Image(systemName: "wrench.and.screwdriver").foregroundColor(IntraColors.brandPrimary)
                    Text("Товары заявки").font(.headline).foregroundColor(IntraColors.textPrimary)
                    Spacer()
                    IntraPill(
                        text: IntraPartsFormatter.formatPartsCount(filledCount),
                        fg: filledCount > 0 ? IntraColors.brandText : IntraColors.textSecondary,
                        bg: filledCount > 0 ? IntraColors.skyTint : IntraColors.backgroundIce
                    )
                    Image(systemName: isPartsExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isPartsExpanded {
                VStack(spacing: 10) {
                    ForEach(Array(partItems.enumerated()), id: \.element.id) { idx, row in
                        let incompleteRow = row.isIncompleteRow
                        let missingPartNumber = incompleteRow && row.partNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        let missingUt = incompleteRow && row.ut.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        let missingQty = incompleteRow && !row.isQuantityPositive
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text("Строка \(idx + 1)")
                                    .font(.caption.bold())
                                    .foregroundColor(incompleteRow ? IntraColors.errorRed : IntraColors.textSecondary)
                                Spacer()
                                Button {
                                    partsEdited = true
                                    if partItems.count > 1 {
                                        partItems.remove(at: idx)
                                    } else {
                                        partItems[0] = TicketPartItemRow()
                                    }
                                } label: {
                                    Text("Удалить")
                                        .font(.caption.weight(.semibold))
                                        .foregroundColor(IntraColors.errorRed)
                                }
                                .buttonStyle(.plain)
                            }

                            VStack(alignment: .leading, spacing: 4) {
                                Text("Парт-номер (артикул) *")
                                    .font(.caption2.bold())
                                    .foregroundColor(missingPartNumber ? IntraColors.errorRed : IntraColors.textPrimary)
                                TextField("Например: TK-1170 / 106R02773", text: Binding(
                                    get: { partItems.indices.contains(idx) ? partItems[idx].partNumber : "" },
                                    set: { val in
                                        guard partItems.indices.contains(idx) else { return }
                                        partItems[idx].partNumber = val
                                        partsEdited = true
                                    }
                                ))
                                .focused($focusedField, equals: .partNumber(row.id))
                                .textFieldStyle(.roundedBorder)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(missingPartNumber ? IntraColors.errorRed : Color.clear, lineWidth: 1)
                                )
                            }

                            HStack(spacing: 8) {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text("УТ *")
                                        .font(.caption2.bold())
                                        .foregroundColor(missingUt ? IntraColors.errorRed : IntraColors.textPrimary)
                                    TextField("УТ", text: Binding(
                                        get: { partItems.indices.contains(idx) ? partItems[idx].ut : "" },
                                        set: { val in
                                            guard partItems.indices.contains(idx) else { return }
                                            partItems[idx].ut = val
                                            partsEdited = true
                                        }
                                    ))
                                    .focused($focusedField, equals: .partUt(row.id))
                                    .textFieldStyle(.roundedBorder)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 6)
                                            .stroke(missingUt ? IntraColors.errorRed : Color.clear, lineWidth: 1)
                                    )
                                }

                                VStack(alignment: .leading, spacing: 4) {
                                    Text("Количество *")
                                        .font(.caption2.bold())
                                        .foregroundColor(missingQty ? IntraColors.errorRed : IntraColors.textPrimary)
                                    TextField("1", text: Binding(
                                        get: { partItems.indices.contains(idx) ? partItems[idx].quantity : "" },
                                        set: { val in
                                            guard partItems.indices.contains(idx) else { return }
                                            partItems[idx].quantity = val
                                            partsEdited = true
                                        }
                                    ))
                                    .focused($focusedField, equals: .partQty(row.id))
                                    .keyboardType(.numbersAndPunctuation)
                                    .textFieldStyle(.roundedBorder)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 6)
                                            .stroke(missingQty ? IntraColors.errorRed : Color.clear, lineWidth: 1)
                                    )
                                }
                                .frame(width: 110)
                            }

                            if incompleteRow {
                                Text("Заполните все 3 поля: Парт-номер (артикул), УТ и Количество (> 0)")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundColor(IntraColors.errorRed)
                            }
                        }
                        .padding(10)
                        .background(incompleteRow ? IntraColors.errorRed.opacity(0.06) : IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 8, style: .continuous)
                                .stroke(incompleteRow ? IntraColors.errorRed : IntraColors.subtleBorder)
                        )
                    }

                    Button {
                        partItems.append(TicketPartItemRow())
                        partsEdited = true
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "plus.circle.fill")
                            Text("Добавить строку")
                        }
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                    }
                    .buttonStyle(.bordered)

                    Text("Чтобы записать товары и склад, нажмите «Починил» внизу карточки заявки.")
                        .font(.caption2)
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
        }
        .intraCard()
    }

    var warehousePickerSheet: some View {
        let q = warehouseSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let filtered = warehouseSelectionState.visibleOptions.filter {
            q.isEmpty || $0.name.lowercased().contains(q)
        }
        return NavigationStack {
            VStack(spacing: 0) {
                HStack {
                    Image(systemName: "magnifyingglass").foregroundColor(IntraColors.textTertiary)
                    TextField("Поиск склада...", text: $warehouseSearch)
                        .textInputAutocapitalization(.never)
                }
                .padding(10)
                .background(IntraColors.surfaceMuted)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                .padding(12)

                List {
                    Button {
                        selectedWarehouseOption = nil
                        warehouseManualOverride = true
                        warehouseAutoSelected = false
                        showWarehousePicker = false
                    } label: {
                        HStack {
                            Text("Не выбрано")
                                .foregroundColor(IntraColors.textSecondary)
                            Spacer()
                            if selectedWarehouseOption == nil {
                                Image(systemName: "checkmark").foregroundColor(IntraColors.brandPrimary)
                            }
                        }
                    }

                    ForEach(filtered) { opt in
                        Button {
                            selectedWarehouseOption = opt
                            warehouseManualOverride = true
                            warehouseAutoSelected = false
                            showWarehousePicker = false
                        } label: {
                            HStack {
                                Text(opt.name)
                                    .foregroundColor(IntraColors.textPrimary)
                                    .multilineTextAlignment(.leading)
                                Spacer()
                                if selectedWarehouseOption?.id == opt.id {
                                    Image(systemName: "checkmark").foregroundColor(IntraColors.brandPrimary)
                                }
                            }
                        }
                    }
                }
                .listStyle(.plain)
            }
            .navigationTitle("Выбор склада (Инженер ОТС)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Закрыть") { showWarehousePicker = false }
                }
            }
        }
    }

    func attachmentsCard(_ d: TicketDetail) -> some View {
        let otherAtts = d.attachments.filter { PhotoDocumentTypeLock.detectTypeFromFileName($0.name) == nil }
        return VStack(alignment: .leading, spacing: 12) {
            Button {
                isDocsExpanded.toggle()
            } label: {
                HStack {
                    Image(systemName: "paperclip").foregroundColor(IntraColors.brandPrimary)
                    Text("Документы и фотоотчёт").font(.headline).foregroundColor(IntraColors.textPrimary)
                    Spacer()
                    IntraPill(text: "\(pendingPhotos.count + d.attachments.count)", fg: IntraColors.textSecondary, bg: IntraColors.backgroundIce)
                    Image(systemName: isDocsExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isDocsExpanded {
                let skipTestListAndCounter = isSkipTestListAndCounter(d)

                Button {
                    noAccess.toggle()
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: noAccess ? "checkmark.square.fill" : "square")
                            .font(.title3)
                            .foregroundColor(noAccess ? IntraColors.brandPrimary : IntraColors.textSecondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Нет доступа")
                                .font(.subheadline.weight(.semibold))
                                .foregroundColor(IntraColors.textPrimary)
                            Text("Тест-лист и счётчик не обязательны (АВР остаётся)")
                                .font(.caption2)
                                .foregroundColor(IntraColors.textSecondary)
                        }
                        Spacer()
                    }
                    .padding(10)
                    .background(noAccess ? IntraColors.brandPrimary.opacity(0.14) : IntraColors.surfaceMuted)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8, style: .continuous)
                            .stroke(noAccess ? IntraColors.brandPrimary : IntraColors.subtleBorder, lineWidth: noAccess ? 1.5 : 1)
                    )
                }
                .buttonStyle(.plain)

                if d.canAttachFiles {
                    HStack(spacing: 8) {
                        Button {
                            openCapture(for: nil)
                        } label: {
                            Label("Сделать фото", systemImage: "camera.fill")
                                .frame(maxWidth: .infinity, minHeight: 44)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(IntraColors.brandPrimary)

                        Button {
                            preselectedDocType = nil
                            showPhotoPicker = true
                        } label: {
                            Label("Галерея", systemImage: "photo")
                                .frame(maxWidth: .infinity, minHeight: 44)
                        }
                        .buttonStyle(.bordered)
                    }
                }

                ForEach([PhotoDocumentType.testList, PhotoDocumentType.configList, PhotoDocumentType.avr]) { dt in
                    photoCategoryBox(dt, detail: d, skipTestListAndCounter: skipTestListAndCounter)
                }

                if !otherAtts.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Прочие вложения в заявке (\(otherAtts.count))").font(.caption.bold())
                        ForEach(otherAtts) { att in
                            Button {
                                openServerAttachment(att)
                            } label: {
                                Label(att.name, systemImage: "paperclip").font(.caption)
                            }
                        }
                    }
                }
            }
        }
        .intraCard()
    }

    func photoCategoryBox(_ dt: PhotoDocumentType, detail: TicketDetail, skipTestListAndCounter: Bool) -> some View {
        let ofType = pendingPhotos.filter { $0.documentType == dt }
        let serverOfType = detail.attachments.filter { PhotoDocumentTypeLock.detectTypeFromFileName($0.name) == dt }
        let hasAny = !ofType.isEmpty || !serverOfType.isEmpty
        let dtRequired = dt.isRequired && !(dt == .testList && skipTestListAndCounter)

        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(dt.shortTitle).font(.subheadline.bold())
                        if hasAny {
                            IntraPill(text: "Приложено: \(ofType.count + serverOfType.count)", fg: IntraColors.emeraldDeep, bg: IntraColors.emeraldTint)
                        } else if dtRequired {
                            IntraPill(text: "Обязательно", fg: IntraColors.warningAmber, bg: IntraColors.warningTint)
                        } else {
                            IntraPill(text: "Необязательно", fg: IntraColors.textSecondary, bg: IntraColors.backgroundIce)
                        }
                    }
                    Text(dt == .testList && skipTestListAndCounter ? "Необязательно для этой заявки" : dt.descriptionText)
                        .font(.caption)
                        .foregroundColor(IntraColors.textSecondary)
                }
                Spacer()
                if detail.canAttachFiles {
                    Button {
                        openCapture(for: dt)
                    } label: {
                        Text(dt.captureButtonLabel).font(.caption.bold())
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(dtRequired ? IntraColors.emeraldSuccess : IntraColors.brandPrimary)
                }
            }

            if !ofType.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        ForEach(ofType) { p in
                            VStack(spacing: 6) {
                                ZStack(alignment: .topTrailing) {
                                    LocalPhotoThumbnailView(path: p.fileURL.path, width: 112, height: 104) {
                                        Task.detached(priority: .userInitiated) {
                                            let full = UIImage(contentsOfFile: p.fileURL.path)
                                            if let full {
                                                await MainActor.run {
                                                    previewImage = full
                                                    showPreviewSheet = true
                                                }
                                            }
                                        }
                                    }
                                    Button {
                                        OfflineStore.shared.removeTempUploadFile(at: p.fileURL)
                                        pendingPhotos.removeAll { $0.id == p.id }
                                        ocrSnapshotsByKey.removeValue(forKey: p.id)
                                        reconcileDocumentOcrFields()
                                    } label: {
                                        Image(systemName: "xmark.circle.fill")
                                            .foregroundColor(IntraColors.errorRed)
                                            .background(IntraColors.surfaceWhite.clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous)))
                                            .frame(minWidth: 44, minHeight: 44)
                                            .contentShape(Rectangle())
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityLabel("Удалить фото \(p.documentType.shortTitle)")
                                }
                                PhotoTypeCountdownButton(createdAtEpochMs: p.createdAtEpochMs) {
                                    cyclePhotoType(photoId: p.id)
                                }
                            }
                            .padding(6)
                            .background(IntraColors.surfaceWhite)
                            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
                        }
                    }
                }
            }

            ForEach(serverOfType) { att in
                Button {
                    openServerAttachment(att)
                } label: {
                    IntraPill(text: "На сервере: \(att.name)", fg: IntraColors.skyText, bg: IntraColors.skyTint)
                }
            }

            if dt == .avr {
                let hasAnyCropPhoto = !ofType.isEmpty ||
                    pendingPhotos.contains(where: { $0.documentType == .testList || $0.documentType == .configList }) ||
                    serverOcrCropImage != nil
                avrCounterBanner(hasAvrPhoto: hasAnyCropPhoto, isOptional: skipTestListAndCounter)
                if showColorCounter {
                    avrColorCounterBanner()
                } else {
                    Button {
                        showColorCounter = true
                        manualColorCounterDraft = ""
                        showManualColorCounterAlert = true
                    } label: {
                        Label("Добавить цветной счётчик", systemImage: "plus.circle")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                    }
                    .buttonStyle(.bordered)
                    .tint(IntraColors.brandPrimary)
                    .disabled(isSaving)
                }
                avrSerialBanner(expectedSerial: detail.customFieldsMeta.deviceSerial)
            }
        }
        .padding(12)
        .background(IntraColors.surfaceMuted)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
    }

    func avrCounterBanner(hasAvrPhoto: Bool, isOptional: Bool) -> some View {
        let valid = TaskSaveValidator.isValidCounter(counterValue)
        let neutralBg = valid ? IntraColors.emeraldTint : (isOptional ? IntraColors.surfaceWhite : IntraColors.warningTint)
        let subtitle: String = {
            if isServerOcrRunning && !valid {
                return "Распознаём счётчик и серийный номер по документам..."
            }
            if valid {
                switch counterSourceLabel {
                case "SERVER_FIELD": return "Загружен из заявки"
                case "AUTO_TEST_LIST": return "Распознан по тест-листу"
                case "AUTO_CONFIG_LIST": return "Распознан по листу конфигурации"
                case "AUTO_AVR", "AUTO": return "Распознан по АВР"
                case "CROP": return "Распознан по выделенной области"
                default: return "Указано инженером"
                }
            }
            if isOptional { return "Необязательно (нет доступа)" }
            return ocrAttemptedNoCounter
                ? "Не распознан по тест-листу, листу конфигурации и АВР - введите вручную"
                : "Проверка: Тест-лист -> Лист конфигурации -> АВР (или вручную)"
        }()
        return HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(showColorCounter ? "Чёрно-белый счётчик" : "Счётчик копий")
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.textSecondary)
                Text(valid ? IntraDomainLogic.groupThousands(counterValue) : (isOptional ? "Не требуется" : "Не распознан"))
                    .font(.title3.bold())
                    .lineLimit(1)
                    .foregroundColor(IntraColors.textPrimary)
                Text(subtitle)
                    .font(.caption)
                    .foregroundColor(IntraColors.textSecondary)
            }
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 6) {
                Button(valid ? "Изменить" : "Ввести") {
                    manualCounterDraft = counterValue
                    showManualCounterAlert = true
                }
                .font(.caption.bold())
                .buttonStyle(.bordered)
                .fixedSize(horizontal: true, vertical: false)

                if hasAvrPhoto {
                    Button("Область") { showCropSheet = true }
                        .font(.caption.bold())
                        .buttonStyle(.bordered)
                        .fixedSize(horizontal: true, vertical: false)
                }
            }
        }
        .padding(10)
        .background(neutralBg)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
    }

    func avrColorCounterBanner() -> some View {
        let valid = TaskSaveValidator.isValidCounter(colorCounterValue)
        let neutralBg = valid ? IntraColors.emeraldTint : IntraColors.surfaceWhite
        return HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Цветной счётчик")
                    .font(.caption.bold())
                    .foregroundColor(valid ? IntraColors.emeraldDeep : IntraColors.brandPrimary)
                Text(valid ? IntraDomainLogic.groupThousands(colorCounterValue) : "Не указан")
                    .font(.title3.bold())
                    .lineLimit(1)
                    .foregroundColor(valid ? IntraColors.textPrimary : IntraColors.brandPrimary)
                Text(valid ? "Для цветного аппарата" : "Нажмите «Ввести» для указания")
                    .font(.caption)
                    .foregroundColor(IntraColors.textSecondary)
            }
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 6) {
                Button(valid ? "Изменить" : "Ввести") {
                    manualColorCounterDraft = colorCounterValue
                    showManualColorCounterAlert = true
                }
                .font(.caption.bold())
                .buttonStyle(.bordered)
                .fixedSize(horizontal: true, vertical: false)

                Button("Убрать", role: .destructive) {
                    showColorCounter = false
                    colorCounterValue = ""
                }
                .font(.caption.bold())
                .buttonStyle(.bordered)
                .fixedSize(horizontal: true, vertical: false)
            }
        }
        .padding(10)
        .background(neutralBg)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .stroke(valid ? IntraColors.emeraldSuccess.opacity(0.45) : IntraColors.brandPrimary.opacity(0.35), lineWidth: 1)
        )
    }

    func avrSerialBanner(expectedSerial: String) -> some View {
        let hasSn = !serialNumber.trimmingCharacters(in: .whitespaces).isEmpty
        let expectedTrimmed = expectedSerial.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasExpected = !expectedTrimmed.isEmpty
        let isMatch = hasSn && hasExpected && IntraDomainLogic.serialMatchesTicket(scanned: serialNumber, expected: expectedTrimmed)
        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Серийный номер").font(.caption.bold()).foregroundColor(IntraColors.textSecondary)
                Spacer()
                Button("Сканировать") { showSerialScanner = true }.font(.caption.bold()).buttonStyle(.bordered)
                Button(hasSn ? "Изменить" : "Ввести") {
                    manualSerialDraft = serialNumber
                    showManualSerialAlert = true
                }
                .font(.caption.bold())
                .buttonStyle(.bordered)
            }
            Text(hasSn ? serialNumber : "Не указан")
                .font(.title3.bold())
                .lineLimit(1)
                .foregroundColor(IntraColors.textPrimary)
            if hasSn && hasExpected {
                IntraPill(
                    text: isMatch ? "Совпадает с заявкой" : "Не совпадает с номером в заявке",
                    fg: isMatch ? IntraColors.emeraldDeep : IntraColors.errorRed,
                    bg: isMatch ? IntraColors.emeraldTint : IntraColors.errorTint
                )
            }
            Text(hasSn ? "Считан с АВР / шильдика (O -> 0)" : "При необходимости отсканируйте шильдик или серийный номер")
                .font(.caption)
                .foregroundColor(IntraColors.textSecondary)
        }
        .padding(10)
        .background(hasSn ? IntraColors.emeraldTint : IntraColors.surfaceWhite)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(IntraColors.subtleBorder))
    }

    func historyCard(_ d: TicketDetail) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                isHistoryExpanded.toggle()
                if isHistoryExpanded && d.history.isEmpty {
                    Task {
                        let events = await repository.loadTicketHistory(taskId: d.id)
                        await MainActor.run {
                            if let cur = detail, cur.id == d.id {
                                detail = repository.mergeHistoryIntoDetail(cur, history: events)
                            }
                        }
                    }
                }
            } label: {
                HStack {
                    Image(systemName: "clock.arrow.circlepath").foregroundColor(IntraColors.brandPrimary)
                    Text("История (\(d.history.count))").font(.headline).foregroundColor(IntraColors.textPrimary)
                    Spacer()
                    Image(systemName: isHistoryExpanded ? "chevron.up" : "chevron.down")
                        .foregroundColor(IntraColors.textSecondary)
                }
            }
            .buttonStyle(.plain)

            if isHistoryExpanded {
                if d.history.isEmpty {
                    Text("Событий истории пока нет")
                        .font(.caption)
                        .foregroundColor(IntraColors.textSecondary)
                } else {
                    ForEach(d.history) { h in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(h.editorName).font(.caption.bold())
                                Spacer()
                                Text(h.dateText).font(.caption2).foregroundColor(IntraColors.textTertiary)
                            }
                            if !h.statusName.isEmpty { IntraPill(text: h.statusName) }
                            if !h.comment.isEmpty { Text(h.comment).font(.caption) }
                            if !h.addedFiles.isEmpty {
                                Text("+ " + h.addedFiles.joined(separator: ", "))
                                    .font(.caption2)
                                    .foregroundColor(IntraColors.brandPrimary)
                            }
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                }
            }
        }
        .intraCard()
    }

    func geolocationCard() -> some View {
        let gpsPillText: String = {
            if locationService.isUpdating { return "Обновление..." }
            if let g = geoSnapshot, g.accuracyMeters > 0 {
                return "±\(Int(g.accuracyMeters.rounded())) м"
            }
            return locationService.accessStatus == .ready ? "Готов" : "Отключено"
        }()
        let gpsPillFg: Color = {
            if let g = geoSnapshot, g.jammerSuspected { return IntraColors.warningAmber }
            return locationService.accessStatus == .ready ? IntraColors.emeraldDeep : IntraColors.warningAmber
        }()
        let gpsPillBg: Color = {
            if let g = geoSnapshot, g.jammerSuspected { return IntraColors.warningTint }
            return locationService.accessStatus == .ready ? IntraColors.emeraldTint : IntraColors.warningTint
        }()
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Button {
                    isGeoExpanded.toggle()
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Image(systemName: "location.fill").foregroundColor(IntraColors.brandPrimary)
                                Text("Геолокация на объекте").font(.headline).foregroundColor(IntraColors.textPrimary)
                                IntraPill(text: gpsPillText, fg: gpsPillFg, bg: gpsPillBg)
                            }
                            Text(locationService.isUpdating ? "Определение координат..." : (geoSnapshot?.fullAddress ?? "Нажмите для просмотра адреса"))
                                .font(.caption)
                                .foregroundColor(IntraColors.textSecondary)
                                .lineLimit(1)
                        }
                        Spacer()
                        Image(systemName: isGeoExpanded ? "chevron.up" : "chevron.down")
                            .foregroundColor(IntraColors.textSecondary)
                    }
                }
                .buttonStyle(.plain)

                Button {
                    Task { geoSnapshot = await locationService.captureFreshSnapshot() }
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.subheadline.bold())
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.bordered)
                .accessibilityLabel("Обновить геолокацию")
            }

            if isGeoExpanded {
                if let g = geoSnapshot {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(g.placeName.isEmpty ? "Адрес объекта" : g.placeName).font(.caption.bold())
                        Text(g.fullAddress.isEmpty ? "Адрес не определён (координаты сохранены)" : g.fullAddress).font(.caption)
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntraColors.skyTint)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        geoTile("Координаты", g.formatCoordinates())
                        geoTile("Точность", "±\(Int(g.accuracyMeters.rounded())) м - \(g.accuracyQualityLabel())")
                        geoTile("Время фиксации", g.capturedAtText)
                        geoTile("Подъезд / дом", [g.houseNumber, g.entrance.isEmpty ? "" : "подъезд \(g.entrance)"].filter { !$0.isEmpty }.joined(separator: ", "))
                    }
                    geoTile("Источник сигнала", g.sourceLabel + (g.geocoderProvider.isEmpty ? "" : " (\(g.geocoderProvider))"))
                } else {
                    Text("Геолокация ещё не получена").font(.caption).foregroundColor(IntraColors.textSecondary)
                }
            }
        }
        .intraCard()
    }

    func geoTile(_ k: String, _ v: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(k).font(.caption2.bold()).foregroundColor(IntraColors.textTertiary)
            Text(v.isEmpty ? "Уточняется" : v).font(.caption.bold()).foregroundColor(IntraColors.textPrimary)
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(IntraColors.backgroundIce)
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
    }

    func bottomStickyBar(_ d: TicketDetail) -> some View {
        let skipTestListAndCounter = isSkipTestListAndCounter(d)
        let hasIncompleteParts = partItems.contains(where: \.isIncompleteRow)
        let readiness = TaskSaveValidator.evaluate(
            pendingPhotos: pendingPhotos,
            existingAttachments: d.attachments,
            counterValue: counterValue,
            hasChanges: hasChanges,
            skipTestListAndCounter: skipTestListAndCounter,
            requireRepaired: false,
            isRepairedSelected: true,
            hasIncompletePartRows: hasIncompleteParts
        )
        let avrTone: StatusIconTone = readiness.hasAvr ? .green : .gray
        let testTone: StatusIconTone = readiness.hasTestList ? .green : (readiness.skipTestListAndCounter ? .blue : .gray)
        let counterTone: StatusIconTone = readiness.hasValidCounter ? .green : (readiness.skipTestListAndCounter ? .blue : .gray)
        let gpsMissingForSubmit = locationService.accessStatus != .ready

        let tooltipInfo: (title: String, desc: String, tone: StatusIconTone)? = {
            switch activeStatusTooltip {
            case .avr:
                return ("АВР", readiness.hasAvr ? "Документ приложен" : "Не приложен (обязательно)", avrTone)
            case .testList:
                let desc = readiness.hasTestList
                    ? "Документ приложен"
                    : (readiness.skipTestListAndCounter
                        ? (postponeDeadline ? "Не требуется для СПВ (Перенос срока)" : "Не требуется (отмечено «Нет доступа»)")
                        : "Не приложен (обязательно)")
                return ("Тест-лист", desc, testTone)
            case .counter:
                let desc: String
                if readiness.hasValidCounter {
                    if TaskSaveValidator.isValidCounter(colorCounterValue) {
                        desc = "Указан: \(IntraDomainLogic.groupThousands(counterValue)) / \(IntraDomainLogic.groupThousands(colorCounterValue))"
                    } else {
                        desc = "Указан: \(IntraDomainLogic.groupThousands(counterValue))"
                    }
                } else if readiness.skipTestListAndCounter {
                    desc = postponeDeadline ? "Не требуется для СПВ (Перенос срока)" : "Не требуется (отмечено «Нет доступа»)"
                } else {
                    desc = "Не указан (обязательно)"
                }
                return ("Счётчик", desc, counterTone)
            case .parts:
                guard hasIncompleteParts else { return nil }
                return ("Товары", "Заполните все 3 поля: Парт-номер, УТ и Количество (> 0)", .error)
            case nil:
                return nil
            }
        }()

        let ctaTitle = postponeDeadline ? "СПВ" : "Починил"
        return VStack(spacing: 6) {
            if gpsMissingForSubmit {
                GeoStatusWarningBanner(locationService: locationService, presentation: .compactBar)
            }

            if let actionError {
                let errContent = Text(actionError)
                    .font(.caption.bold())
                    .foregroundColor(IntraColors.errorRed)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                ViewThatFits(in: .vertical) {
                    errContent
                    ScrollView(.vertical) {
                        errContent
                    }
                    .frame(maxHeight: 120)
                }
                .padding(8)
                .background(IntraColors.errorTint)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            }

            if !isSaving, let tip = tooltipInfo {
                let dotColor = statusIconForeground(tip.tone)
                Button {
                    activeStatusTooltip = nil
                } label: {
                    HStack(spacing: 8) {
                        Circle()
                            .fill(dotColor)
                            .frame(width: 7, height: 7)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(tip.title)
                                .font(.caption.bold())
                                .foregroundColor(IntraColors.textPrimary)
                            Text(tip.desc)
                                .font(.caption)
                                .foregroundColor(IntraColors.textSecondary)
                                .multilineTextAlignment(.leading)
                        }
                        Spacer()
                        Image(systemName: "xmark")
                            .font(.caption)
                            .foregroundColor(IntraColors.textTertiary)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(IntraColors.backgroundIce)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8, style: .continuous)
                            .stroke(dotColor.opacity(0.45), lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)
            }

            if !isSaving {
                HStack(spacing: 8) {
                    statusCheckIconButton(systemName: "doc.text.fill", tone: avrTone, kind: .avr)
                    statusCheckIconButton(systemName: "checklist", tone: testTone, kind: .testList)
                    statusCheckIconButton(systemName: "gauge.medium", tone: counterTone, kind: .counter)
                    if hasIncompleteParts {
                        statusCheckIconButton(systemName: "shippingbox.fill", tone: .error, kind: .parts)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .center)
            }

            Button {
                saveTicket(d)
            } label: {
                HStack(spacing: 6) {
                    if !isSaving {
                        Image(systemName: postponeDeadline ? "clock.fill" : "checkmark.circle.fill")
                    }
                    Text(isSaving ? (postponeDeadline ? "Перевод в СПВ..." : "Сохранение...") : ctaTitle)
                        .font(.subheadline.bold())
                }
                .frame(maxWidth: .infinity, minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.borderedProminent)
            .tint(postponeDeadline ? IntraColors.warningAmber : IntraColors.emeraldSuccess)
            .disabled(!readiness.isReadyToSave || isSaving || gpsMissingForSubmit)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(.ultraThinMaterial)
        .overlay(Divider(), alignment: .top)
    }

    func statusIconBackground(_ tone: StatusIconTone) -> Color {
        switch tone {
        case .green: return IntraColors.emeraldTint
        case .blue: return IntraColors.brandPrimary.opacity(0.14)
        case .error: return IntraColors.errorTint
        case .gray: return IntraColors.backgroundIce
        }
    }

    func statusIconForeground(_ tone: StatusIconTone) -> Color {
        switch tone {
        case .green: return IntraColors.emeraldDeep
        case .blue: return IntraColors.brandPrimary
        case .error: return IntraColors.errorRed
        case .gray: return IntraColors.textTertiary
        }
    }

    func statusCheckIconButton(systemName: String, tone: StatusIconTone, kind: StatusCheckIconKind) -> some View {
        let fg = statusIconForeground(tone)
        let bg = statusIconBackground(tone)
        let selected = activeStatusTooltip == kind
        let a11yTitle: String = {
            switch kind {
            case .avr: return "Статус АВР"
            case .testList: return "Статус тест-листа"
            case .counter: return "Статус счётчика копий"
            case .parts: return "Статус товаров заявки"
            }
        }()
        let a11yState: String = {
            switch tone {
            case .green: return "Готово"
            case .blue: return "Не требуется"
            case .error: return "Требуется заполнить"
            case .gray: return "Не заполнено"
            }
        }()
        return Button {
            activeStatusTooltip = selected ? nil : kind
        } label: {
            ZStack(alignment: .topTrailing) {
                Image(systemName: systemName)
                    .font(.callout.weight(.semibold))
                    .foregroundColor(fg)
                    .frame(minWidth: 44, minHeight: 44)
                    .background(bg)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .stroke(selected ? fg : (tone == .gray ? IntraColors.subtleBorder : fg.opacity(0.45)), lineWidth: selected ? 1.5 : 1)
                    )
                if tone != .gray {
                    Circle()
                        .fill(fg)
                        .frame(width: 5, height: 5)
                        .padding(3)
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(a11yTitle)
        .accessibilityValue(a11yState)
    }
}
