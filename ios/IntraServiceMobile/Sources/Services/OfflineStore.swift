import Foundation

final class OfflineStore: @unchecked Sendable {
    static let shared = OfflineStore()

    private let fm = FileManager.default
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()
    private let ioQueue = DispatchQueue(label: "ru.lantaservice.intramobile.offlinestore", qos: .utility)

    private init() {}

    var baseDir: URL {
        let appSupport = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.temporaryDirectory
        excludeFromBackup(appSupport)
        let dir = appSupport.appendingPathComponent("IntraServiceMobile", isDirectory: true)
        ensureProtectedDirectory(dir)
        return dir
    }

    var tempUploadsDir: URL {
        let dir = fm.temporaryDirectory.appendingPathComponent("intra_uploads", isDirectory: true)
        ensureProtectedDirectory(dir)
        return dir
    }

    private func ensureProtectedDirectory(_ dir: URL) {
        if !fm.fileExists(atPath: dir.path) {
            try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        excludeFromBackup(dir)
    }

    private func excludeFromBackup(_ url: URL) {
        var mutable = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? mutable.setResourceValues(values)
    }

    // MARK: - Ticket Cache

    func saveTicketCache(userId: Int, tickets: [TicketItem]) {
        writeAtomic(tickets, to: baseDir.appendingPathComponent("cache_tickets_\(userId).json"))
    }

    func loadTicketCache(userId: Int) -> [TicketItem] {
        read([TicketItem].self, from: baseDir.appendingPathComponent("cache_tickets_\(userId).json")) ?? []
    }

    func saveBucketCache(userId: Int, buckets: [TicketTab: [TicketItem]]) {
        var rawMap: [String: [TicketItem]] = [:]
        for tab in TicketTab.allCases {
            rawMap[tab.rawValue] = buckets[tab] ?? []
        }
        writeAtomic(rawMap, to: baseDir.appendingPathComponent("cache_buckets_\(userId).json"))
    }

    func loadBucketCache(userId: Int) -> [TicketTab: [TicketItem]]? {
        guard let rawMap = read([String: [TicketItem]].self, from: baseDir.appendingPathComponent("cache_buckets_\(userId).json")) else {
            return nil
        }
        var out: [TicketTab: [TicketItem]] = [:]
        for tab in TicketTab.allCases {
            out[tab] = rawMap[tab.rawValue] ?? []
        }
        return out
    }

    func saveAppCompletedRepaired(userId: Int, tickets: [TicketItem]) {
        let trimmed = Array(tickets.prefix(300))
        writeAtomic(trimmed, to: baseDir.appendingPathComponent("cache_app_completed_repaired_\(userId).json"))
    }

    func loadAppCompletedRepaired(userId: Int) -> [TicketItem] {
        read([TicketItem].self, from: baseDir.appendingPathComponent("cache_app_completed_repaired_\(userId).json")) ?? []
    }

    @discardableResult
    func recordAppCompletedRepaired(userId: Int, ticket: TicketItem) -> [TicketItem] {
        var existing = loadAppCompletedRepaired(userId: userId).filter { $0.id != ticket.id }
        let updated = TicketItem(
            id: ticket.id,
            name: ticket.name,
            descriptionPreview: ticket.descriptionPreview,
            statusId: ticket.statusId,
            statusName: ticket.statusName,
            priorityId: ticket.priorityId,
            priorityName: ticket.priorityName,
            serviceName: ticket.serviceName,
            creatorName: ticket.creatorName,
            createdText: ticket.createdText,
            changedText: ticket.changedText,
            changedRaw: ticket.changedRaw,
            deadlineText: ticket.deadlineText,
            deadlineRaw: ticket.deadlineRaw,
            isOverdue: ticket.isOverdue,
            attachmentCount: ticket.attachmentCount,
            hasHadRepairedStatus: true,
            isLifetimeChecked: true,
            executors: ticket.executors,
            descriptionFull: ticket.descriptionFull,
            creatorPhone: ticket.creatorPhone,
            categories: ticket.categories,
            typeName: ticket.typeName,
            isClosed: ticket.isClosed,
            isRejected: ticket.isRejected,
            hasAvrAttached: ticket.hasAvrAttached,
            isObserverTicket: ticket.isObserverTicket,
            typeId: ticket.typeId,
            serviceId: ticket.serviceId
        )
        existing.insert(updated, at: 0)
        let capped = Array(existing.prefix(300))
        saveAppCompletedRepaired(userId: userId, tickets: capped)
        return capped
    }

    // MARK: - Status Catalog & Repaired Hint

    func saveStatusCatalog(_ statuses: [TaskStatusDto]) {
        writeAtomic(statuses, to: baseDir.appendingPathComponent("cache_statuses.json"))
    }

    func loadStatusCatalog() -> [TaskStatusDto] {
        read([TaskStatusDto].self, from: baseDir.appendingPathComponent("cache_statuses.json")) ?? []
    }

    func saveRepairedStatusHint(_ status: TaskStatusDto) {
        writeAtomic(status, to: baseDir.appendingPathComponent("repaired_status_hint.json"))
    }

    func loadRepairedStatusHint() -> TaskStatusDto? {
        read(TaskStatusDto.self, from: baseDir.appendingPathComponent("repaired_status_hint.json"))
    }

    // MARK: - TaskType Fields & Ticket Detail Disk Caches

    func saveTaskTypeFieldsCache(_ map: [String: [TaskTypeFieldDef]]) {
        let trimmed = Dictionary(uniqueKeysWithValues: Array(map.prefix(25)))
        writeAtomic(trimmed, to: baseDir.appendingPathComponent("cache_tasktype_fields.json"))
    }

    func loadTaskTypeFieldsCache() -> [String: [TaskTypeFieldDef]] {
        read([String: [TaskTypeFieldDef]].self, from: baseDir.appendingPathComponent("cache_tasktype_fields.json")) ?? [:]
    }

    func saveDetailCache(userId: Int, details: [TicketDetail]) {
        let trimmed = Array(details.prefix(40))
        writeAtomic(trimmed, to: baseDir.appendingPathComponent("cache_details_\(userId).json"))
    }

    func loadDetailCache(userId: Int) -> [TicketDetail] {
        read([TicketDetail].self, from: baseDir.appendingPathComponent("cache_details_\(userId).json")) ?? []
    }

    // MARK: - Geo Caches

    func saveLastGoodGeo(_ geo: GeoAddressSnapshot) {
        writeAtomic(geo, to: baseDir.appendingPathComponent("last_good_geo.json"))
    }

    func loadLastGoodGeo() -> GeoAddressSnapshot? {
        read(GeoAddressSnapshot.self, from: baseDir.appendingPathComponent("last_good_geo.json"))
    }

    // MARK: - Outbox

    private var outboxDir: URL {
        let dir = baseDir.appendingPathComponent("pending_outbox", isDirectory: true)
        ensureProtectedDirectory(dir)
        return dir
    }

    private var queueURL: URL {
        outboxDir.appendingPathComponent("queue.json")
    }

    static func outboxFolderName(userId: Int, taskId: Int) -> String {
        "u_\(userId)_task_\(taskId)"
    }

    private func scopedTaskDir(userId: Int, taskId: Int) -> URL {
        outboxDir.appendingPathComponent(Self.outboxFolderName(userId: userId, taskId: taskId), isDirectory: true)
    }

    private func legacyTaskDir(taskId: Int) -> URL {
        outboxDir.appendingPathComponent("task_\(taskId)", isDirectory: true)
    }

    func loadOutbox(userId: Int? = nil) -> [PendingOutboxEntry] {
        let list = read([PendingOutboxEntry].self, from: queueURL) ?? []
        let sorted = list.sorted { $0.recordedAtEpochMs < $1.recordedAtEpochMs }
        if let uid = userId {
            return sorted.filter { $0.userId == uid }
        }
        return sorted
    }

    func stageAndSaveOutboxEntry(_ entry: PendingOutboxEntry, sourcePhotoURLs: [URL]) -> PendingOutboxEntry {
        ioQueue.sync {
            let taskDir = scopedTaskDir(userId: entry.userId, taskId: entry.taskId)
            ensureProtectedDirectory(taskDir)
            for (idx, ref) in entry.photos.enumerated() where idx < sourcePhotoURLs.count {
                let src = sourcePhotoURLs[idx]
                let dest = taskDir.appendingPathComponent(ref.fileName)
                if src != dest {
                    try? fm.removeItem(at: dest)
                    if let data = try? Data(contentsOf: src) {
                        try? data.write(to: dest, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                    } else {
                        try? fm.copyItem(at: src, to: dest)
                        try? fm.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: dest.path)
                    }
                }
            }
            // Remove obsolete orphaned JPEG files from scoped outbox folder
            let keepNames = Set(entry.photos.map(\.fileName))
            if let existingFiles = try? fm.contentsOfDirectory(at: taskDir, includingPropertiesForKeys: nil) {
                for fileUrl in existingFiles where !keepNames.contains(fileUrl.lastPathComponent) {
                    try? fm.removeItem(at: fileUrl)
                }
            }
            // Clean up legacy unscoped folder if present and no other user still references it
            let legacyDir = legacyTaskDir(taskId: entry.taskId)
            let queueAll = readQueueUnlocked()
            let otherUsersForTask = queueAll.contains { $0.taskId == entry.taskId && $0.userId != entry.userId }
            if !otherUsersForTask && fm.fileExists(atPath: legacyDir.path) {
                try? fm.removeItem(at: legacyDir)
            }

            var queue = queueAll.filter { !($0.userId == entry.userId && $0.taskId == entry.taskId) }
            queue.append(entry)
            queue.sort { $0.recordedAtEpochMs < $1.recordedAtEpochMs }
            writeQueueUnlocked(queue)
        }
        return entry
    }

    func outboxPhotoURL(userId: Int, taskId: Int, fileName: String) -> URL {
        let scoped = scopedTaskDir(userId: userId, taskId: taskId).appendingPathComponent(fileName)
        if fm.fileExists(atPath: scoped.path) {
            return scoped
        }
        let legacy = legacyTaskDir(taskId: taskId).appendingPathComponent(fileName)
        if fm.fileExists(atPath: legacy.path) {
            return legacy
        }
        return scoped
    }

    func clearOutboxPhotos(userId: Int, taskId: Int) {
        ioQueue.sync {
            let taskDir = scopedTaskDir(userId: userId, taskId: taskId)
            if fm.fileExists(atPath: taskDir.path) {
                try? fm.removeItem(at: taskDir)
            }
            let queueAll = readQueueUnlocked()
            let otherUsersForTask = queueAll.contains { $0.taskId == taskId && $0.userId != userId }
            let legacyDir = legacyTaskDir(taskId: taskId)
            if !otherUsersForTask && fm.fileExists(atPath: legacyDir.path) {
                try? fm.removeItem(at: legacyDir)
            }
        }
    }

    func removeOutboxEntry(userId: Int, taskId: Int) {
        ioQueue.sync {
            let queue = readQueueUnlocked().filter { !($0.userId == userId && $0.taskId == taskId) }
            writeQueueUnlocked(queue)
            let taskDir = scopedTaskDir(userId: userId, taskId: taskId)
            if fm.fileExists(atPath: taskDir.path) {
                try? fm.removeItem(at: taskDir)
            }
            let otherUsersForTask = queue.contains { $0.taskId == taskId && $0.userId != userId }
            let legacyDir = legacyTaskDir(taskId: taskId)
            if !otherUsersForTask && fm.fileExists(atPath: legacyDir.path) {
                try? fm.removeItem(at: legacyDir)
            }
        }
    }

    func updateOutboxEntry(_ entry: PendingOutboxEntry) {
        ioQueue.sync {
            var queue = readQueueUnlocked().filter { !($0.userId == entry.userId && $0.taskId == entry.taskId) }
            queue.append(entry)
            queue.sort { $0.recordedAtEpochMs < $1.recordedAtEpochMs }
            writeQueueUnlocked(queue)
        }
    }

    func removeTempUploadFile(at url: URL) {
        let stdTemp = tempUploadsDir.standardizedFileURL.path
        let stdTarget = url.standardizedFileURL.path
        guard stdTarget.hasPrefix(stdTemp) else { return }
        ioQueue.async { [fm] in
            try? fm.removeItem(at: url)
        }
    }

    func clearAllTempUploads() {
        let dir = tempUploadsDir
        ioQueue.async { [fm] in
            guard let items = try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return }
            for item in items {
                try? fm.removeItem(at: item)
            }
        }
    }

    func sweepStaleTempUploads(olderThanDays days: Int = 7) {
        let dir = tempUploadsDir
        let cutoff = Date().addingTimeInterval(-Double(days) * 86_400)
        ioQueue.async { [fm] in
            let keys: [URLResourceKey] = [.contentModificationDateKey, .creationDateKey]
            guard let items = try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: keys) else { return }
            for item in items {
                let vals = try? item.resourceValues(forKeys: Set(keys))
                let date = vals?.contentModificationDate ?? vals?.creationDate
                if let date, date < cutoff {
                    try? fm.removeItem(at: item)
                }
            }
        }
    }

    func sweepStaleTempExports() {
        let dir = fm.temporaryDirectory
        ioQueue.async { [fm] in
            guard let items = try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return }
            for item in items {
                let name = item.lastPathComponent.lowercased()
                let isPrivacyJson = name.hasPrefix("intraservice-privacy-") && name.hasSuffix(".json")
                let isLogsCsv = name.hasPrefix("intraservice-logs") && name.hasSuffix(".csv")
                if isPrivacyJson || isLogsCsv {
                    try? fm.removeItem(at: item)
                }
            }
        }
    }

    private func readQueueUnlocked() -> [PendingOutboxEntry] {
        guard let data = try? Data(contentsOf: queueURL) else { return [] }
        return (try? decoder.decode([PendingOutboxEntry].self, from: data)) ?? []
    }

    private func writeQueueUnlocked(_ queue: [PendingOutboxEntry]) {
        writeDataUnlocked(queue, to: queueURL)
    }

    private func writeDataUnlocked<T: Encodable>(_ value: T, to url: URL) {
        guard let data = try? encoder.encode(value) else { return }
        let dir = url.deletingLastPathComponent()
        ensureProtectedDirectory(dir)
        let tmp = url.appendingPathExtension("tmp")
        do {
            try data.write(to: tmp, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            if fm.fileExists(atPath: url.path) {
                _ = try fm.replaceItemAt(url, withItemAt: tmp)
            } else {
                try fm.moveItem(at: tmp, to: url)
            }
        } catch {
            try? fm.removeItem(at: tmp)
        }
    }

    private func writeAtomic<T: Encodable>(_ value: T, to url: URL) {
        ioQueue.async { [self] in
            writeDataUnlocked(value, to: url)
        }
    }

    private func read<T: Decodable>(_ type: T.Type, from url: URL) -> T? {
        ioQueue.sync { [decoder] in
            guard let data = try? Data(contentsOf: url) else { return nil }
            return try? decoder.decode(T.self, from: data)
        }
    }
}
