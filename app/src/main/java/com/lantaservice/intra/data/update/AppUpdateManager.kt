package com.lantaservice.intra.data.update

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.lantaservice.intra.BuildConfig
import com.lantaservice.intra.data.network.IntraResilientDns
import com.lantaservice.intra.util.DateAndTextFormatter
import com.lantaservice.intra.util.IntraJson
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.TimeUnit

data class AppUpdateInfo(
    val versionName: String,
    val tagName: String,
    val title: String,
    val changelog: String,
    val downloadUrl: String,
    val sizeBytes: Long = 0L,
    val publishedDateText: String = "",
    val releasePageUrl: String = "",
    val expectedSha256: String? = null,
    val sha256AssetUrl: String? = null
)

sealed interface UpdateUiState {
    data object Idle : UpdateUiState
    data class Available(val info: AppUpdateInfo) : UpdateUiState
    data class Downloading(
        val info: AppUpdateInfo,
        val progress: Float,
        val downloadedBytes: Long,
        val totalBytes: Long
    ) : UpdateUiState
    data class ReadyToInstall(val info: AppUpdateInfo, val apkFile: File) : UpdateUiState
    data class Error(val info: AppUpdateInfo, val message: String) : UpdateUiState
}

/**
 * Background GitHub Releases update checker and in-app APK downloader/installer.
 * Never attaches IntraService Authorization credentials to GitHub requests.
 * Automatically falls back to GitHub HTML release endpoints if api.github.com is rate-limited.
 */
class AppUpdateManager(
    private val context: Context,
    resilientDns: IntraResilientDns,
    baseOkHttpClient: OkHttpClient? = null
) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val updateScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val checkMutex = Mutex()
    private var downloadJob: Job? = null

    @Volatile
    private var lastCheckCompletedAtMs: Long = 0L

    private val githubClient: OkHttpClient = (baseOkHttpClient?.newBuilder() ?: OkHttpClient.Builder())
        .dns(resilientDns)
        .followRedirects(true)
        .followSslRedirects(true)
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    private val _state = MutableStateFlow<UpdateUiState>(UpdateUiState.Idle)
    val state: StateFlow<UpdateUiState> = _state.asStateFlow()

    private val _isDialogDismissed = MutableStateFlow(false)
    val isDialogDismissed: StateFlow<Boolean> = _isDialogDismissed.asStateFlow()

    private var pendingInstallApk: File? = null

    fun triggerCheckForUpdateAsync(
        force: Boolean = false,
        reopenIfAvailable: Boolean = false
    ) {
        updateScope.launch {
            checkForUpdateInBackground(
                force = force,
                reopenIfAvailable = reopenIfAvailable
            )
        }
    }

    suspend fun checkForUpdateInBackground(
        currentVersion: String = BuildConfig.VERSION_NAME,
        repo: String = BuildConfig.GITHUB_REPO,
        force: Boolean = false,
        reopenIfAvailable: Boolean = false
    ) = withContext(Dispatchers.IO) {
        checkMutex.withLock {
            val nowMs = System.currentTimeMillis()
            if (!force && lastCheckCompletedAtMs > 0L && (nowMs - lastCheckCompletedAtMs) < AUTO_RECHECK_COOLDOWN_MS) {
                if (reopenIfAvailable && _state.value !is UpdateUiState.Idle) {
                    _isDialogDismissed.value = false
                }
                return@withLock
            }

            val found = runCatching { fetchLatestRelease(repo, currentVersion) }.getOrNull()
                ?: return@withLock
            lastCheckCompletedAtMs = System.currentTimeMillis()

            val skippedVersion = prefs.getString(KEY_SKIPPED_VERSION, null).orEmpty()
            val transition = resolveNextUpdateState(
                currentState = _state.value,
                currentlyDismissed = _isDialogDismissed.value,
                found = found,
                currentVersion = currentVersion,
                skippedVersion = skippedVersion,
                reopenIfAlreadyAvailable = reopenIfAvailable
            )
            if (transition != null) {
                _state.value = transition.first
                _isDialogDismissed.value = transition.second
            }
        }
    }

    fun dismissDialog() {
        _isDialogDismissed.value = true
    }

    fun reopenDialog() {
        _isDialogDismissed.value = false
    }

    fun skipVersion(versionName: String) {
        val clean = normalizeVersion(versionName)
        if (clean.isNotBlank()) {
            prefs.edit().putString(KEY_SKIPPED_VERSION, clean).apply()
        }
        _isDialogDismissed.value = true
        _state.value = UpdateUiState.Idle
    }

    fun startDownloadInBackground(info: AppUpdateInfo) {
        if (downloadJob?.isActive == true) {
            _isDialogDismissed.value = false
            return
        }
        _isDialogDismissed.value = false
        downloadJob = updateScope.launch {
            downloadUpdate(info)
        }
    }

    suspend fun downloadUpdate(info: AppUpdateInfo) = withContext(Dispatchers.IO) {
        try {
            _state.value = UpdateUiState.Downloading(
                info = info,
                progress = 0f,
                downloadedBytes = 0L,
                totalBytes = info.sizeBytes
            )
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            val safeVer = info.versionName.replace(Regex("[^0-9A-Za-z._-]"), "_")
            val targetFile = File(updatesDir, "IntraService-Mobile-$safeVer.apk")
            if (targetFile.exists()) targetFile.delete()

            val req = Request.Builder()
                .url(info.downloadUrl)
                .header("User-Agent", "IntraService-Mobile/${BuildConfig.VERSION_NAME}")
                .get()
                .build()

            githubClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    throw IllegalStateException("Ошибка скачивания (HTTP ${resp.code})")
                }
                val body = resp.body ?: throw IllegalStateException("Пустой ответ при загрузке APK")
                val total = body.contentLength().takeIf { it > 0L } ?: info.sizeBytes
                var downloaded = 0L
                val buf = ByteArray(16 * 1024)

                body.byteStream().use { input ->
                    FileOutputStream(targetFile).use { output ->
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            output.write(buf, 0, read)
                            downloaded += read
                            val frac = if (total > 0L) {
                                (downloaded.toFloat() / total.toFloat()).coerceIn(0f, 1f)
                            } else {
                                -1f
                            }
                            _state.value = UpdateUiState.Downloading(
                                info = info,
                                progress = frac,
                                downloadedBytes = downloaded,
                                totalBytes = total
                            )
                        }
                    }
                }
            }

            if (!isValidApkZipHeader(targetFile)) {
                runCatching { targetFile.delete() }
                throw IllegalStateException("Загруженный файл поврежден или не является APK")
            }

            val expectedHash = info.expectedSha256?.takeIf { it.isNotBlank() }
                ?: info.sha256AssetUrl?.let { fetchSha256FromAsset(it) }
            if (expectedHash != null && !verifyApkSha256(targetFile, expectedHash)) {
                runCatching { targetFile.delete() }
                throw IllegalStateException("Контрольная сумма SHA-256 загруженного APK не совпадает")
            }

            if (!verifyArchiveSigningMatchesInstalled(targetFile)) {
                runCatching { targetFile.delete() }
                throw IllegalStateException("Цифровая подпись APK не совпадает с установленным приложением")
            }

            _state.value = UpdateUiState.ReadyToInstall(info, targetFile)
            _isDialogDismissed.value = false
        } catch (t: Throwable) {
            _state.value = UpdateUiState.Error(
                info = info,
                message = t.message?.takeIf { it.isNotBlank() } ?: "Не удалось загрузить обновление"
            )
            _isDialogDismissed.value = false
        }
    }

    fun launchInstaller(apkFile: File): Boolean {
        if (!apkFile.exists()) return false
        if (!isValidApkZipHeader(apkFile) || !verifyArchiveSigningMatchesInstalled(apkFile)) {
            runCatching { apkFile.delete() }
            pendingInstallApk = null
            return false
        }
        if (!context.packageManager.canRequestPackageInstalls()) {
            pendingInstallApk = apkFile
            val permIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { context.startActivity(permIntent) }
            return false
        }
        pendingInstallApk = null
        val contentUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(installIntent)
        return true
    }

    fun resumePendingInstallIfPermitted() {
        val pending = pendingInstallApk ?: return
        if (context.packageManager.canRequestPackageInstalls()) {
            launchInstaller(pending)
        }
    }

    private fun fetchLatestRelease(repo: String, currentVersion: String): AppUpdateInfo? {
        // 1. Try GitHub Releases API
        val apiReq = Request.Builder()
            .url("https://api.github.com/repos/$repo/releases/latest")
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "IntraService-Mobile/$currentVersion")
            .get()
            .build()

        val apiResult = runCatching {
            githubClient.newCall(apiReq).execute().use { resp ->
                if (resp.isSuccessful) {
                    val body = resp.body?.string().orEmpty()
                    parseReleaseApiJson(body, repo)
                } else {
                    null
                }
            }
        }.getOrNull()
        if (apiResult != null) return apiResult

        // 2. Rate-limit-proof fallback via GitHub releases HTML redirect & expanded_assets
        val latestPageReq = Request.Builder()
            .url("https://github.com/$repo/releases/latest")
            .header("User-Agent", "IntraService-Mobile/$currentVersion")
            .get()
            .build()

        val resolvedTag = runCatching {
            githubClient.newCall(latestPageReq).execute().use { resp ->
                val finalUrl = resp.request.url.toString()
                val marker = "/releases/tag/"
                val idx = finalUrl.indexOf(marker)
                if (idx >= 0) {
                    finalUrl.substring(idx + marker.length).substringBefore('?').substringBefore('#').trim('/')
                } else {
                    null
                }
            }
        }.getOrNull() ?: return null

        if (resolvedTag.isBlank()) return null

        val assetsUrl = "https://github.com/$repo/releases/expanded_assets/$resolvedTag"
        val html = runCatching {
            githubClient.newCall(
                Request.Builder()
                    .url(assetsUrl)
                    .header("User-Agent", "IntraService-Mobile/$currentVersion")
                    .get()
                    .build()
            ).execute().use { resp ->
                if (resp.isSuccessful) resp.body?.string().orEmpty() else ""
            }
        }.getOrDefault("")

        return parseExpandedAssetsHtml(html, resolvedTag, repo)
    }

    private fun fetchSha256FromAsset(url: String): String? {
        return runCatching {
            val req = Request.Builder()
                .url(url)
                .header("User-Agent", "IntraService-Mobile/${BuildConfig.VERSION_NAME}")
                .get()
                .build()
            githubClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use null
                parseSha256Text(resp.body?.string().orEmpty())
            }
        }.getOrNull()
    }

    @Suppress("DEPRECATION")
    private fun verifyArchiveSigningMatchesInstalled(apkFile: File): Boolean {
        val installedDigests = getInstalledSigningCertSha256Set()
        if (installedDigests.isEmpty()) return false
        val archiveDigests = extractApkSigningCertSha256Set(apkFile)
        return verifySigningCertificateSha256(installedDigests, archiveDigests)
    }

    @Suppress("DEPRECATION")
    private fun getInstalledSigningCertSha256Set(): Set<String> {
        return runCatching {
            val pm = context.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val pkgInfo = pm.getPackageInfo(
                    context.packageName,
                    PackageManager.GET_SIGNING_CERTIFICATES
                )
                val signingInfo = pkgInfo.signingInfo ?: return@runCatching emptySet()
                val signers = if (signingInfo.hasMultipleSigners()) {
                    signingInfo.apkContentsSigners
                } else {
                    signingInfo.signingCertificateHistory
                }
                signers.orEmpty().map { sha256Hex(it.toByteArray()) }.toSet()
            } else {
                val pkgInfo = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
                pkgInfo.signatures.orEmpty().map { sha256Hex(it.toByteArray()) }.toSet()
            }
        }.getOrDefault(emptySet())
    }

    @Suppress("DEPRECATION")
    private fun extractApkSigningCertSha256Set(apkFile: File): Set<String> {
        return runCatching {
            val pm = context.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val pkgInfo = pm.getPackageArchiveInfo(
                    apkFile.absolutePath,
                    PackageManager.GET_SIGNING_CERTIFICATES
                ) ?: return@runCatching emptySet()
                val signingInfo = pkgInfo.signingInfo ?: return@runCatching emptySet()
                val signers = if (signingInfo.hasMultipleSigners()) {
                    signingInfo.apkContentsSigners
                } else {
                    signingInfo.signingCertificateHistory
                }
                signers.orEmpty().map { sha256Hex(it.toByteArray()) }.toSet()
            } else {
                val pkgInfo = pm.getPackageArchiveInfo(
                    apkFile.absolutePath,
                    PackageManager.GET_SIGNATURES
                ) ?: return@runCatching emptySet()
                pkgInfo.signatures.orEmpty().map { sha256Hex(it.toByteArray()) }.toSet()
            }
        }.getOrDefault(emptySet())
    }

    companion object {
        private const val PREFS_NAME = "intra_update_prefs"
        private const val KEY_SKIPPED_VERSION = "skipped_update_version"
        private const val AUTO_RECHECK_COOLDOWN_MS = 60_000L
        private val SHA256_BODY_REGEX = Regex("(?i)(?:sha256\\s*[:=]\\s*|\\b)([0-9a-f]{64})\\b")
        private val SHA256_LINE_REGEX = Regex("(?i)(?:sha-?256|checksum|контрольная\\s+сумма|[0-9a-f]{64})")
        private val MARKDOWN_LINK_REGEX = Regex("\\[([^\\]]+)]\\([^)]+\\)")
        private val HTML_TAG_CLEANUP_REGEX = Regex("</?(?:a|code|pre|span|div|p|strong|em|b|i|br\\s*/?|details|summary)[^>]*>", RegexOption.IGNORE_CASE)
        private val TOP_RELEASE_TITLE_REGEX = Regex("(?iu)^#{1,3}\\s*IntraService\\s+Mobile(?:$|\\s).*$")
        private val TECH_SECTION_HEADING_REGEX = Regex("(?iu)^#{2,4}\\s*(?:Контроль\\s+целостности|Integrity|Checksums?|CI/CD\\s*&\\s*Artifacts|Artifacts|Verification)(?:$|\\s|[:(]).*$")
        private val RU_SECTION_START_REGEX = Regex("(?iu)^#{1,3}\\s*(?:Русский|Russian|RU)(?:$|\\s|[:(]).*$")
        private val EN_SECTION_START_REGEX = Regex("(?iu)^#{1,3}\\s*(?:English|EN|Английский)(?:$|\\s|[:(]).*$")

        fun sanitizeAndLocalizeChangelog(raw: String, versionName: String): String {
            val cleanVer = normalizeVersion(versionName)
            val fallback = "Доступна новая версия IntraService Mobile $cleanVer с улучшениями безопасности, стабильности и интерфейса."
            val normalized = raw.replace("\r\n", "\n").trim()
            if (normalized.isEmpty()) return fallback

            // 1. Extract Russian section if multilingual HTML markers exist
            val ruMarkerStart = Regex("(?is)<!--\\s*(?:lang:)?ru\\s*-->").find(normalized)
            var working = if (ruMarkerStart != null) {
                val after = normalized.substring(ruMarkerStart.range.last + 1)
                val endMarker = Regex("(?is)<!--\\s*(?:/ru|(?:lang:)?en)\\s*-->").find(after)
                val untilNextEn = if (endMarker != null) after.substring(0, endMarker.range.first) else after
                untilNextEn.trim()
            } else {
                normalized
            }

            // 2. Extract Russian heading section if no HTML marker was used
            if (ruMarkerStart == null) {
                val lines = working.lines()
                val ruHeadingIdx = lines.indexOfFirst { RU_SECTION_START_REGEX.matches(it.trim()) }
                if (ruHeadingIdx >= 0) {
                    val collected = mutableListOf<String>()
                    for (idx in (ruHeadingIdx + 1) until lines.size) {
                        val trimmed = lines[idx].trim()
                        if (EN_SECTION_START_REGEX.matches(trimmed)) break
                        collected += lines[idx]
                    }
                    if (collected.isNotEmpty()) {
                        working = collected.joinToString("\n").trim()
                    }
                }
            }

            // 3. Strip duplicate title headings, checksum/CI-CD technical sections, SHA-256 lines, HTML tags, and markdown URLs
            val resultLines = mutableListOf<String>()
            var inTechSection = false
            for (rawLine in working.lines()) {
                val trimmed = rawLine.trim()
                if (TECH_SECTION_HEADING_REGEX.matches(trimmed)) {
                    inTechSection = true
                    continue
                }
                if (inTechSection) {
                    if (trimmed.startsWith("#") || trimmed == "---" || trimmed == "***") {
                        inTechSection = false
                        if (trimmed == "---" || trimmed == "***") continue
                    } else {
                        continue
                    }
                }
                if (TOP_RELEASE_TITLE_REGEX.matches(trimmed)) continue
                if (SHA256_LINE_REGEX.containsMatchIn(trimmed)) continue
                if (trimmed.startsWith("<!--") && trimmed.endsWith("-->")) continue

                val noLinks = MARKDOWN_LINK_REGEX.replace(rawLine, "$1")
                val noHtml = HTML_TAG_CLEANUP_REGEX.replace(noLinks, "")
                resultLines += noHtml.trimEnd()
            }

            val cleaned = resultLines
                .joinToString("\n")
                .replace(Regex("\n{3,}"), "\n\n")
                .trim()
                .trim('-')
                .trim()

            if (cleaned.isEmpty()) return fallback

            var letterCount = 0
            var cyrillicCount = 0
            for (ch in cleaned) {
                if (ch.isLetter()) {
                    letterCount++
                    if (ch in '\u0400'..'\u04FF') {
                        cyrillicCount++
                    }
                }
            }
            val cyrillicRatio = if (letterCount == 0) 0f else cyrillicCount.toFloat() / letterCount.toFloat()
            if (cyrillicCount == 0 || (letterCount > 40 && cyrillicRatio < 0.20f)) {
                return fallback
            }
            return cleaned
        }

        fun isValidApkZipHeader(file: File): Boolean {
            if (!file.exists() || file.length() < 1024L) return false
            return runCatching {
                file.inputStream().use { s ->
                    val header = ByteArray(4)
                    val n = s.read(header)
                    n == 4 &&
                        header[0] == 0x50.toByte() &&
                        header[1] == 0x4B.toByte() &&
                        header[2] == 0x03.toByte() &&
                        header[3] == 0x04.toByte()
                }
            }.getOrDefault(false)
        }

        fun sha256Hex(bytes: ByteArray): String {
            val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
            return digest.joinToString("") { "%02x".format(Locale.US, it) }
        }

        fun computeFileSha256Hex(file: File): String {
            val md = MessageDigest.getInstance("SHA-256")
            val buf = ByteArray(16 * 1024)
            FileInputStream(file).use { input ->
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    md.update(buf, 0, read)
                }
            }
            return md.digest().joinToString("") { "%02x".format(Locale.US, it) }
        }

        fun verifyApkSha256(file: File, expectedSha256Hex: String?): Boolean {
            val expected = expectedSha256Hex?.trim()?.lowercase(Locale.US) ?: return true
            if (expected.isEmpty()) return true
            if (!file.exists()) return false
            val actual = runCatching { computeFileSha256Hex(file) }.getOrNull() ?: return false
            return actual.equals(expected, ignoreCase = true)
        }

        fun verifySigningCertificateSha256(
            installedCertDigests: Set<String>,
            archiveCertDigests: Set<String>
        ): Boolean {
            if (installedCertDigests.isEmpty() || archiveCertDigests.isEmpty()) return false
            val normInstalled = installedCertDigests.map { it.trim().lowercase(Locale.US) }.toSet()
            return archiveCertDigests.any { it.trim().lowercase(Locale.US) in normInstalled }
        }

        fun parseSha256Text(raw: String): String? {
            return SHA256_BODY_REGEX.find(raw)?.groupValues?.getOrNull(1)?.lowercase(Locale.US)
        }

        fun extractExpectedSha256(body: String, assetDigest: String? = null): String? {
            val cleanDigest = assetDigest?.trim().orEmpty()
            if (cleanDigest.startsWith("sha256:", ignoreCase = true)) {
                val hex = cleanDigest.substringAfter(':').trim()
                if (hex.length == 64 && hex.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }) {
                    return hex.lowercase(Locale.US)
                }
            }
            val explicitMatch = Regex("(?i)sha-?256\\s*[:=]\\s*([0-9a-f]{64})").find(body)
            if (explicitMatch != null) {
                return explicitMatch.groupValues[1].lowercase(Locale.US)
            }
            return null
        }

        fun resolveNextUpdateState(
            currentState: UpdateUiState,
            currentlyDismissed: Boolean,
            found: AppUpdateInfo,
            currentVersion: String,
            skippedVersion: String,
            reopenIfAlreadyAvailable: Boolean
        ): Pair<UpdateUiState, Boolean>? {
            if (skippedVersion.isNotBlank() && compareVersions(found.versionName, skippedVersion) == 0) {
                return null
            }
            if (compareVersions(found.versionName, currentVersion) <= 0) {
                return null
            }

            return when (currentState) {
                is UpdateUiState.Downloading,
                is UpdateUiState.ReadyToInstall -> {
                    if (reopenIfAlreadyAvailable) currentState to false else null
                }
                is UpdateUiState.Available -> {
                    val isSameVersion = compareVersions(currentState.info.versionName, found.versionName) == 0
                    if (isSameVersion) {
                        val nextDismissed = if (reopenIfAlreadyAvailable) false else currentlyDismissed
                        UpdateUiState.Available(found) to nextDismissed
                    } else {
                        // A brand-new higher release arrived -> notify immediately
                        UpdateUiState.Available(found) to false
                    }
                }
                UpdateUiState.Idle,
                is UpdateUiState.Error -> UpdateUiState.Available(found) to false
            }
        }

        fun normalizeVersion(raw: String): String {
            return raw.trim().removePrefix("v").removePrefix("V")
        }

        fun compareVersions(remote: String, local: String): Int {
            val rParts = normalizeVersion(remote).split('.').map { it.takeWhile { ch -> ch.isDigit() }.toIntOrNull() ?: 0 }
            val lParts = normalizeVersion(local).split('.').map { it.takeWhile { ch -> ch.isDigit() }.toIntOrNull() ?: 0 }
            val maxLen = maxOf(rParts.size, lParts.size)
            for (i in 0 until maxLen) {
                val r = rParts.getOrElse(i) { 0 }
                val l = lParts.getOrElse(i) { 0 }
                if (r != l) return r.compareTo(l)
            }
            return 0
        }

        fun parseReleaseApiJson(
            jsonText: String,
            repo: String = BuildConfig.GITHUB_REPO
        ): AppUpdateInfo? {
            if (jsonText.isBlank()) return null
            return runCatching {
                val root = IntraJson.lenient.parseToJsonElement(jsonText).jsonObject
                if (root["draft"]?.jsonPrimitive?.contentOrNull == "true") return null
                val tag = root["tag_name"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                if (tag.isEmpty()) return null
                val version = normalizeVersion(tag)
                val title = root["name"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                    ?: "IntraService Mobile $version"
                val rawChangelog = root["body"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                val publishedRaw = root["published_at"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                val publishedDateText = DateAndTextFormatter.formatDateOnly(publishedRaw)
                val htmlUrl = root["html_url"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                    ?: "https://github.com/$repo/releases/tag/$tag"

                val assets = root["assets"]?.jsonArray.orEmpty()
                val apkAsset = assets.mapNotNull { it as? JsonObject }.firstOrNull { asset ->
                    val name = asset["name"]?.jsonPrimitive?.contentOrNull.orEmpty()
                    name.endsWith(".apk", ignoreCase = true)
                } ?: return null

                val downloadUrl = apkAsset["browser_download_url"]?.jsonPrimitive?.contentOrNull.orEmpty()
                if (downloadUrl.isBlank()) return null
                val size = apkAsset["size"]?.jsonPrimitive?.longOrNull ?: 0L
                val assetDigest = apkAsset["digest"]?.jsonPrimitive?.contentOrNull
                val expectedSha256 = extractExpectedSha256(rawChangelog, assetDigest)
                val changelog = sanitizeAndLocalizeChangelog(rawChangelog, version)
                val sha256AssetUrl = assets.mapNotNull { it as? JsonObject }.firstOrNull { asset ->
                    val name = asset["name"]?.jsonPrimitive?.contentOrNull.orEmpty()
                    name.endsWith(".sha256", ignoreCase = true) || name.endsWith(".sha256.txt", ignoreCase = true)
                }?.get("browser_download_url")?.jsonPrimitive?.contentOrNull

                AppUpdateInfo(
                    versionName = version,
                    tagName = tag,
                    title = title,
                    changelog = changelog,
                    downloadUrl = downloadUrl,
                    sizeBytes = size,
                    publishedDateText = publishedDateText,
                    releasePageUrl = htmlUrl,
                    expectedSha256 = expectedSha256,
                    sha256AssetUrl = sha256AssetUrl
                )
            }.getOrNull()
        }

        fun parseExpandedAssetsHtml(html: String, tagName: String, repo: String): AppUpdateInfo? {
            val cleanTag = tagName.trim()
            if (cleanTag.isEmpty()) return null
            val version = normalizeVersion(cleanTag)
            val pattern = Regex("""href=["'](/${Regex.escape(repo)}/releases/download/[^"']+\.apk)["']""")
            val match = pattern.find(html)
            val downloadUrl = if (match != null) {
                "https://github.com${match.groupValues[1]}"
            } else {
                "https://github.com/$repo/releases/download/$cleanTag/IntraService-Mobile-$version.apk"
            }
            return AppUpdateInfo(
                versionName = version,
                tagName = cleanTag,
                title = "IntraService Mobile $version",
                changelog = "Доступна новая версия приложения для скачивания и установки.",
                downloadUrl = downloadUrl,
                sizeBytes = 0L,
                publishedDateText = "",
                releasePageUrl = "https://github.com/$repo/releases/tag/$cleanTag"
            )
        }
    }
}
