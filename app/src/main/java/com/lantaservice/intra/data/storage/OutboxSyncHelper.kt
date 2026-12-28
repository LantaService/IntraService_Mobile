package com.lantaservice.intra.data.storage

import java.io.File
import java.io.FileOutputStream
import java.io.InputStream

/**
 * Pure JVM helper for safe outbox partial-attachment handling and atomic file cache writes.
 */
object OutboxSyncHelper {

    fun stripUploadedPhotosAfterPartialSave(
        entry: PendingOutboxEntry,
        errorMessage: String,
        nowEpochMs: Long = System.currentTimeMillis()
    ): PendingOutboxEntry {
        return entry.copy(
            photos = emptyList(),
            lastError = errorMessage,
            attemptCount = entry.attemptCount + 1,
            lastAttemptAtEpochMs = nowEpochMs
        )
    }

    fun writeStreamAtomicallyToFile(
        input: InputStream,
        outFile: File,
        minBytes: Long = 128L
    ): Long {
        val parent = outFile.parentFile
        if (parent != null && !parent.exists()) {
            parent.mkdirs()
        }
        val tmpFile = File(parent, "${outFile.name}.tmp")
        if (tmpFile.exists()) {
            runCatching { tmpFile.delete() }
        }
        var totalBytes = 0L
        try {
            val buf = ByteArray(16 * 1024)
            FileOutputStream(tmpFile).use { output ->
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    output.write(buf, 0, read)
                    totalBytes += read
                }
                output.flush()
            }
            if (totalBytes <= minBytes) {
                throw IllegalStateException("Загруженный файл поврежден или пустой ($totalBytes Б)")
            }
            if (outFile.exists()) {
                runCatching { outFile.delete() }
            }
            if (!tmpFile.renameTo(outFile)) {
                tmpFile.copyTo(outFile, overwrite = true)
                runCatching { tmpFile.delete() }
            }
            return totalBytes
        } catch (t: Throwable) {
            runCatching { tmpFile.delete() }
            throw t
        }
    }
}
