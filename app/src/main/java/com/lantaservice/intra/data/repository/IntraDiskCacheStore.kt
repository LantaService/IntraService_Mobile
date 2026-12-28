package com.lantaservice.intra.data.repository

import android.content.Context
import com.lantaservice.intra.data.model.TaskStatusDto
import com.lantaservice.intra.data.model.TaskTypeFieldDef
import com.lantaservice.intra.data.model.TicketBucketsSnapshot
import com.lantaservice.intra.data.model.TicketDetail
import com.lantaservice.intra.data.model.TicketItem
import com.lantaservice.intra.data.storage.SecureSessionStorage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Atomic disk cache store for ticket lists, details, buckets, repaired history, and catalogs.
 * All user-scoped PII/ticket caches are encrypted at rest via AES-256-GCM with legacy migration.
 */
internal class IntraDiskCacheStore(
    private val context: Context,
    private val json: Json,
    private val repoScope: CoroutineScope,
    private val encryptPayload: (String) -> String,
    private val decryptPayloadWithMigrationFlag: (String) -> Pair<String, Boolean>?
) {

    constructor(
        context: Context,
        json: Json,
        sessionStorage: SecureSessionStorage,
        repoScope: CoroutineScope
    ) : this(
        context = context,
        json = json,
        repoScope = repoScope,
        encryptPayload = sessionStorage::encryptCachePayload,
        decryptPayloadWithMigrationFlag = sessionStorage::decryptCachePayloadWithMigrationFlag
    )

    private val diskFileLocks = ConcurrentHashMap<String, Any>()
    private val perfPrefs by lazy {
        context.getSharedPreferences("intra_perf_hints", Context.MODE_PRIVATE)
    }

    fun getLastUserId(): Int = perfPrefs.getInt("last_user_id", -1)

    fun saveLastUserAndAuthHint(userId: Int, storedLoginInput: String, authLogin: String) {
        perfPrefs.edit()
            .putInt("last_user_id", userId)
            .putString("auth_hint_${storedLoginInput.lowercase()}", authLogin)
            .apply()
    }

    fun getAuthLoginHint(cleanInput: String): String? {
        return perfPrefs.getString("auth_hint_${cleanInput.lowercase()}", null)
            ?.takeIf { it.isNotBlank() }
    }

    fun persistRepairedHintIfPresent(statuses: Iterable<TaskStatusDto>) {
        val repaired = IntraStatusTransitionEngine.findCatalogRepairedStatus(statuses) ?: return
        runCatching {
            perfPrefs.edit()
                .putInt(KEY_REPAIRED_STATUS_ID, repaired.id)
                .putString(KEY_REPAIRED_STATUS_NAME, repaired.name)
                .putBoolean(KEY_REPAIRED_COMMENT_REQUIRED, repaired.isCommentRequired)
                .apply()
        }
    }

    fun loadPersistedRepairedHint(): TaskStatusDto? {
        val id = perfPrefs.getInt(KEY_REPAIRED_STATUS_ID, -1)
        if (id <= 0) return null
        val name = perfPrefs.getString(KEY_REPAIRED_STATUS_NAME, null)?.takeIf { it.isNotBlank() }
            ?: IntraStatusTransitionEngine.REPAIRED_STATUS_NAME
        val commentReq = perfPrefs.getBoolean(KEY_REPAIRED_COMMENT_REQUIRED, false)
        return TaskStatusDto(id = id, name = name, isCommentRequired = commentReq)
    }

    fun loadAppCompletedRepaired(userId: Int): List<TicketItem> {
        val file = File(context.filesDir, "cache_app_completed_repaired_$userId.json")
        return loadEncryptedJson(
            file = file,
            serializer = ListSerializer(TicketItem.serializer()),
            onMigrated = { migrated ->
                if (migrated.isNotEmpty()) saveAppCompletedRepaired(userId, migrated)
            }
        ).orEmpty()
    }

    fun saveAppCompletedRepaired(userId: Int, items: Collection<TicketItem>) {
        val snapshot = items
            .sortedByDescending { it.id }
            .take(300)
        val file = File(context.filesDir, "cache_app_completed_repaired_$userId.json")
        saveEncryptedJsonAsync(file, ListSerializer(TicketItem.serializer()), snapshot)
    }

    fun loadBuckets(userId: Int): TicketBucketsSnapshot? {
        val file = File(context.filesDir, "cache_buckets_$userId.json")
        return loadEncryptedJson(
            file = file,
            serializer = TicketBucketsSnapshot.serializer(),
            onMigrated = { migrated -> saveBuckets(userId, migrated) }
        )?.copy(isResolvingHistory = false)
    }

    fun saveBuckets(userId: Int, snapshot: TicketBucketsSnapshot) {
        val file = File(context.filesDir, "cache_buckets_$userId.json")
        saveEncryptedJsonAsync(
            file = file,
            serializer = TicketBucketsSnapshot.serializer(),
            value = snapshot.copy(isResolvingHistory = false)
        )
    }

    fun loadTicketList(userId: Int): List<TicketItem> {
        val file = File(context.filesDir, "cache_tickets_$userId.json")
        return loadEncryptedJson(
            file = file,
            serializer = ListSerializer(TicketItem.serializer()),
            onMigrated = { migrated ->
                if (migrated.isNotEmpty()) saveTicketList(userId, migrated)
            }
        ).orEmpty()
    }

    fun saveTicketList(userId: Int, items: List<TicketItem>) {
        val file = File(context.filesDir, "cache_tickets_$userId.json")
        saveEncryptedJsonAsync(file, ListSerializer(TicketItem.serializer()), items)
    }

    fun loadDetails(userId: Int): List<TicketDetail> {
        val file = File(context.filesDir, "cache_details_$userId.json")
        return loadEncryptedJson(
            file = file,
            serializer = ListSerializer(TicketDetail.serializer()),
            onMigrated = { migrated ->
                if (migrated.isNotEmpty()) saveDetailsSnapshot(userId, migrated)
            }
        ).orEmpty()
    }

    fun saveDetails(
        userId: Int,
        details: Collection<TicketDetail>,
        freshAtMs: Map<Int, Long>
    ) {
        val snapshot = details
            .sortedByDescending { freshAtMs[it.id] ?: 0L }
            .take(40)
            .map { it.copy(history = emptyList()) }
        saveDetailsSnapshot(userId, snapshot)
    }

    private fun saveDetailsSnapshot(userId: Int, snapshot: List<TicketDetail>) {
        val file = File(context.filesDir, "cache_details_$userId.json")
        saveEncryptedJsonAsync(file, ListSerializer(TicketDetail.serializer()), snapshot)
    }

    fun loadRepairedHistory(userId: Int): Map<String, Boolean> {
        val file = File(context.filesDir, "cache_repaired_history_$userId.json")
        return loadEncryptedJson(
            file = file,
            serializer = MapSerializer(String.serializer(), Boolean.serializer()),
            onMigrated = { migrated ->
                if (migrated.isNotEmpty()) saveRepairedHistory(userId, migrated)
            }
        ).orEmpty()
    }

    fun saveRepairedHistory(userId: Int, entries: Map<String, Boolean>) {
        val snapshot = entries.entries
            .take(2000)
            .associate { it.key to it.value }
        val file = File(context.filesDir, "cache_repaired_history_$userId.json")
        saveEncryptedJsonAsync(
            file = file,
            serializer = MapSerializer(String.serializer(), Boolean.serializer()),
            value = snapshot
        )
    }

    fun loadTaskTypeFields(): Map<String, List<TaskTypeFieldDef>> {
        val file = File(context.filesDir, "cache_tasktype_fields.json")
        if (!file.exists()) return emptyMap()
        return runCatching {
            json.decodeFromString(
                MapSerializer(String.serializer(), ListSerializer(TaskTypeFieldDef.serializer())),
                file.readText(Charsets.UTF_8)
            )
        }.getOrElse { emptyMap() }
    }

    fun saveTaskTypeFields(entries: Map<String, List<TaskTypeFieldDef>>) {
        val snapshot = entries.entries
            .take(30)
            .associate { it.key to it.value }
        repoScope.launch {
            runCatching {
                val file = File(context.filesDir, "cache_tasktype_fields.json")
                val encoded = json.encodeToString(
                    MapSerializer(String.serializer(), ListSerializer(TaskTypeFieldDef.serializer())),
                    snapshot
                )
                writeTextAtomic(file, encoded)
            }
        }
    }

    fun loadStatusCatalog(): List<TaskStatusDto> {
        val file = File(context.filesDir, "cache_statuses.json")
        if (!file.exists()) return emptyList()
        return runCatching {
            json.decodeFromString(ListSerializer(TaskStatusDto.serializer()), file.readText(Charsets.UTF_8))
        }.getOrElse { emptyList() }
    }

    fun saveStatusCatalog(list: List<TaskStatusDto>) {
        runCatching {
            val file = File(context.filesDir, "cache_statuses.json")
            writeTextAtomic(file, json.encodeToString(ListSerializer(TaskStatusDto.serializer()), list))
        }
    }

    private fun <T> loadEncryptedJson(
        file: File,
        serializer: KSerializer<T>,
        onMigrated: (T) -> Unit
    ): T? {
        if (!file.exists()) return null
        val raw = runCatching { file.readText(Charsets.UTF_8) }.getOrNull().orEmpty()
        if (raw.isBlank()) return null
        val (plain, needsMigration) = decryptPayloadWithMigrationFlag(raw) ?: return null
        val decoded = runCatching { json.decodeFromString(serializer, plain) }.getOrNull() ?: return null
        if (needsMigration) {
            onMigrated(decoded)
        }
        return decoded
    }

    private fun <T> saveEncryptedJsonAsync(
        file: File,
        serializer: KSerializer<T>,
        value: T
    ) {
        repoScope.launch {
            runCatching {
                val encoded = json.encodeToString(serializer, value)
                writeTextAtomic(file, encryptPayload(encoded))
            }
        }
    }

    fun writeTextAtomic(file: File, text: String) {
        val key = runCatching { file.canonicalPath }.getOrDefault(file.absolutePath)
        val lock = diskFileLocks.getOrPut(key) { Any() }
        synchronized(lock) {
            file.parentFile?.mkdirs()
            val tmp = File(file.parentFile, "${file.name}.tmp")
            tmp.writeText(text, Charsets.UTF_8)
            if (!tmp.renameTo(file)) {
                file.writeText(text, Charsets.UTF_8)
                runCatching { tmp.delete() }
            }
        }
    }

    private companion object {
        const val KEY_REPAIRED_STATUS_ID = "repaired_status_id_hint"
        const val KEY_REPAIRED_STATUS_NAME = "repaired_status_name_hint"
        const val KEY_REPAIRED_COMMENT_REQUIRED = "repaired_status_comment_req_hint"
    }
}
