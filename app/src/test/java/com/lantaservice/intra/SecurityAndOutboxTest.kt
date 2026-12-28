package com.lantaservice.intra

import com.lantaservice.intra.data.geo.GeoAntiSpoofSelector
import com.lantaservice.intra.data.geo.GeoCandidate
import com.lantaservice.intra.data.geo.GeoSource
import com.lantaservice.intra.data.model.PhotoDocumentType
import com.lantaservice.intra.data.model.TicketBucketsSnapshot
import com.lantaservice.intra.data.model.TicketItem
import com.lantaservice.intra.data.network.IntraConnectionManager
import com.lantaservice.intra.data.repository.IntraRepository
import com.lantaservice.intra.data.storage.OutboxSyncHelper
import com.lantaservice.intra.data.storage.PendingOutboxEntry
import com.lantaservice.intra.data.storage.PendingOutboxPhoto
import com.lantaservice.intra.data.update.AppUpdateManager
import com.lantaservice.intra.ui.tasks.TaskListUiState
import com.lantaservice.intra.ui.tasks.TicketTab
import com.lantaservice.intra.util.AvrCounterParser
import com.lantaservice.intra.util.CounterConfidence
import com.lantaservice.intra.util.DocumentOcrLayoutEngine
import com.lantaservice.intra.util.NormalizedOcrBox
import com.lantaservice.intra.util.OcrLayoutTemplate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.nio.file.Files
import javax.net.ssl.SSLHandshakeException

class SecurityAndOutboxTest {

    @Test
    fun apkSignatureAndSha256VerificationHelpersEnforceIntegrity() {
        assertTrue(
            AppUpdateManager.verifySigningCertificateSha256(
                installedCertDigests = setOf("AA:BB", "ab12cd34"),
                archiveCertDigests = setOf("AB12CD34")
            )
        )
        assertFalse(
            AppUpdateManager.verifySigningCertificateSha256(
                installedCertDigests = setOf("ab12cd34"),
                archiveCertDigests = setOf("deadbeef")
            )
        )
        assertFalse(
            AppUpdateManager.verifySigningCertificateSha256(
                installedCertDigests = setOf("ab12cd34"),
                archiveCertDigests = emptySet()
            )
        )

        val tempDir = Files.createTempDirectory("apk_verify_test").toFile()
        try {
            val apk = File(tempDir, "test.apk")
            val payload = ByteArray(2048) { 0x11 }
            payload[0] = 0x50
            payload[1] = 0x4B
            payload[2] = 0x03
            payload[3] = 0x04
            apk.writeBytes(payload)

            assertTrue(AppUpdateManager.isValidApkZipHeader(apk))
            val actualHash = AppUpdateManager.computeFileSha256Hex(apk)
            assertEquals(64, actualHash.length)
            assertTrue(AppUpdateManager.verifyApkSha256(apk, actualHash))
            assertFalse(AppUpdateManager.verifyApkSha256(apk, "0".repeat(64)))

            val parsedFromBody = AppUpdateManager.extractExpectedSha256(
                body = "Release notes\nSHA256: $actualHash\n",
                assetDigest = null
            )
            assertEquals(actualHash, parsedFromBody)

            val parsedFromDigest = AppUpdateManager.extractExpectedSha256(
                body = "No hash in body",
                assetDigest = "sha256:${actualHash.uppercase()}"
            )
            assertEquals(actualHash, parsedFromDigest)
        } finally {
            tempDir.deleteRecursively()
        }
    }

    @Test
    fun tlsCipherSuiteOrderPrioritizesAeadPfsGcmBeforeCbcAndStaticRsa() {
        val suites = IntraConnectionManager.COMPACT_IIS_CIPHER_SUITES.map { it.javaName }
        assertTrue(suites.isNotEmpty())

        val firstFour = suites.take(4)
        assertTrue(firstFour.all { it.contains("_ECDHE_") && it.contains("_GCM_") })

        val lastEcdheGcm = suites.indexOfLast { it.contains("_ECDHE_") && it.contains("_GCM_") }
        val firstEcdheCbc = suites.indexOfFirst { it.contains("_ECDHE_") && it.contains("_CBC_") }
        val firstStaticRsa = suites.indexOfFirst { it.startsWith("TLS_RSA_") }

        assertTrue("ECDHE GCM must precede ECDHE CBC", lastEcdheGcm in 0 until firstEcdheCbc)
        assertTrue("ECDHE CBC must precede static TLS_RSA", firstEcdheCbc in 0 until firstStaticRsa)
    }

    @Test
    fun crossRouteRetriesNeverReplayNonIdempotentRequestsAfterTimeoutOr5xx() {
        // Idempotent methods can retry across routes
        assertTrue(IntraConnectionManager.canRetryOnAlternateRoute("GET", SocketTimeoutException(), null))
        assertTrue(IntraConnectionManager.canRetryOnAlternateRoute("HEAD", null, 503))
        assertTrue(IntraConnectionManager.canRetryOnAlternateRoute("OPTIONS", IOException("reset"), 504))

        // POST / PUT must NOT replay after timeout or HTTP 502/503/504
        assertFalse(IntraConnectionManager.canRetryOnAlternateRoute("POST", SocketTimeoutException("read timed out"), null))
        assertFalse(IntraConnectionManager.canRetryOnAlternateRoute("PUT", SocketTimeoutException("write timed out"), null))
        assertFalse(IntraConnectionManager.canRetryOnAlternateRoute("POST", null, 502))
        assertFalse(IntraConnectionManager.canRetryOnAlternateRoute("PUT", null, 503))
        assertFalse(IntraConnectionManager.canRetryOnAlternateRoute("POST", null, 504))

        // Pre-send connection / DNS / TLS failures are safe to retry on alternate route
        assertTrue(IntraConnectionManager.canRetryOnAlternateRoute("POST", ConnectException("ECONNREFUSED"), null))
        assertTrue(IntraConnectionManager.canRetryOnAlternateRoute("PUT", UnknownHostException("dns"), null))
        assertTrue(IntraConnectionManager.canRetryOnAlternateRoute("POST", SSLHandshakeException("tls"), null))
    }

    @Test
    fun geoAntiSpoofRejectsMockOnlyAndCoarseNetworkOverrides() {
        val now = 1_760_000_000_000L
        val mockGps = GeoCandidate(55.7558, 37.6173, 5f, now, "gps", isMock = true)
        val mockNet = GeoCandidate(55.7560, 37.6175, 25f, now, "network", isMock = true)

        // Mock-only fixes with no fallback must be rejected (null)
        assertNull(GeoAntiSpoofSelector.selectBestCandidate(listOf(mockGps, mockNet), null, nowMs = now))

        // Mock-only fixes with cached breadcrumb fall back with jammerSuspected=true
        val cached = GeoCandidate(55.7500, 37.6100, 15f, now - 120_000L, "gps", isMock = false)
        val fallbackOnMock = GeoAntiSpoofSelector.selectBestCandidate(listOf(mockGps), cached, nowMs = now)
        assertNotNull(fallbackOnMock)
        assertEquals(GeoSource.PRE_ENTRY_CACHE, fallbackOnMock?.source)
        assertTrue(fallbackOnMock?.jammerSuspected == true)

        // Coarse cell-tower network fix (accuracy 320m > 150m) must NOT override a clean GPS fix even if >1500m apart
        val cleanGps = GeoCandidate(55.7558, 37.6173, 12f, now, "gps", isMock = false)
        val coarseCell = GeoCandidate(55.8000, 37.6800, 320f, now, "network", isMock = false)
        val resultWithCoarse = GeoAntiSpoofSelector.selectBestCandidate(listOf(cleanGps, coarseCell), null, nowMs = now)
        assertNotNull(resultWithCoarse)
        assertEquals(GeoSource.GPS, resultWithCoarse?.source)
        assertFalse(resultWithCoarse?.jammerSuspected == true)
    }

    @Test
    fun pass2MediumConfidenceAllowsLearnedTemplateOverrideAndCyrillicConfusablesMatch() {
        val pass2 = AvrCounterParser.extractCounterFromLines(listOf("Счётчик: 1200"))
        assertEquals(CounterConfidence.MEDIUM, pass2.confidence)
        assertEquals("1200", pass2.value)

        // Learned server template (tplBw) overrides weak Pass 2 match
        val boxes = listOf(
            NormalizedOcrBox("Bcero haneyatano:", 0.05f, 0.20f, 0.30f, 0.03f),
            NormalizedOcrBox("48500", 0.40f, 0.20f, 0.12f, 0.03f),
            NormalizedOcrBox("Счётчик: 1200", 0.05f, 0.35f, 0.25f, 0.03f)
        )
        val templates = listOf(
            OcrLayoutTemplate(
                id = 1L,
                docType = "AVR",
                fieldType = DocumentOcrLayoutEngine.FIELD_COUNTER_BW,
                anchorLabel = "Всего напечатано",
                labelRel = "LEFT",
                matchKind = "exact_model"
            )
        )
        val snap = DocumentOcrLayoutEngine.extractEnhancedFields(
            normalizedBoxes = boxes,
            clusteredLines = listOf("Bcero haneyatano: 48500", "Счётчик: 1200"),
            baseCounter = pass2,
            baseCounterBox = null,
            baseSerial = null,
            docType = PhotoDocumentType.AVR,
            templates = templates
        )
        assertEquals("48500", snap.bwCounter?.value)
        assertEquals("template_anchor", snap.bwCounter?.source)
    }

    @Test
    fun spvTargetCheckDoesNotTreatRepairedAsSatisfiedAndAllowsHops() {
        val repairedIds = setOf(29)
        val spvStatusId = 44

        // Repaired status (29) must NOT satisfy SPV target (44)
        assertFalse(
            IntraRepository.isTargetStatusSatisfied(
                actualStatusId = 29,
                actualStatusName = "Починил",
                targetStatusId = spvStatusId,
                targetStatusName = "Сервис печати восстановлен",
                repairedStatusIds = repairedIds
            )
        )
        assertTrue(
            IntraRepository.isTargetStatusSatisfied(
                actualStatusId = 44,
                actualStatusName = "Сервис печати восстановлен",
                targetStatusId = spvStatusId,
                targetStatusName = "Сервис печати восстановлен",
                repairedStatusIds = repairedIds
            )
        )
        assertTrue(IntraRepository.shouldAttemptWorkflowHops(spvStatusId))
        assertTrue(IntraRepository.shouldAttemptWorkflowHops(29))
        assertFalse(IntraRepository.shouldAttemptWorkflowHops(null))
    }

    @Test
    fun partialAttachmentExceptionStripsPhotosAndAtomicWriteCleansTmpOnFailure() {
        val entry = PendingOutboxEntry(
            taskId = 500,
            userId = 7,
            newStatusId = 29,
            photos = listOf(PendingOutboxPhoto("p1", "/tmp/a.jpg", "a", 2048L)),
            recordedAtEpochMs = 1000L,
            recordedAtText = "01.12.2026 10:00",
            attemptCount = 1
        )
        val stripped = OutboxSyncHelper.stripUploadedPhotosAfterPartialSave(
            entry = entry,
            errorMessage = "Документы прикреплены (1), но статус не обновлён",
            nowEpochMs = 2000L
        )
        assertTrue(stripped.photos.isEmpty())
        assertEquals(2, stripped.attemptCount)
        assertTrue(IntraRepository.isPermanentOutboxError(stripped.lastError))

        val dir = Files.createTempDirectory("atomic_dl_test").toFile()
        try {
            val validOut = File(dir, "doc.pdf")
            val bytes = ByteArray(256) { 0x41 }
            val written = OutboxSyncHelper.writeStreamAtomicallyToFile(
                input = ByteArrayInputStream(bytes),
                outFile = validOut,
                minBytes = 128L
            )
            assertEquals(256L, written)
            assertTrue(validOut.exists())
            assertFalse(File(dir, "doc.pdf.tmp").exists())

            val tinyOut = File(dir, "tiny.pdf")
            var threw = false
            try {
                OutboxSyncHelper.writeStreamAtomicallyToFile(
                    input = ByteArrayInputStream(ByteArray(32)),
                    outFile = tinyOut,
                    minBytes = 128L
                )
            } catch (_: IllegalStateException) {
                threw = true
            }
            assertTrue(threw)
            assertFalse(tinyOut.exists())
            assertFalse(File(dir, "tiny.pdf.tmp").exists())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun engineerGlobalSearchExcludesHiddenManagerBuckets() {
        fun ticket(id: Int, name: String) = TicketItem(
            id = id,
            name = name,
            descriptionPreview = "",
            statusId = 1,
            statusName = "В работе",
            priorityId = null,
            priorityName = "",
            serviceName = "",
            creatorName = "",
            createdText = "",
            changedText = "",
            changedRaw = "",
            deadlineText = "",
            isOverdue = false,
            attachmentCount = 0,
            hasHadRepairedStatus = false,
            isLifetimeChecked = true
        )

        val snap = TicketBucketsSnapshot(
            inWork = listOf(ticket(1, "Принтер HP офис")),
            completed = listOf(ticket(2, "Принтер HP склад")),
            requiresDocument = listOf(ticket(3, "Принтер HP бухгалтерия")),
            observer = listOf(ticket(4, "Принтер HP наблюдатель")),
            closed = listOf(ticket(5, "Принтер HP закрыта")),
            rejected = listOf(ticket(6, "Принтер HP отклонена"))
        )

        val engineerState = TaskListUiState.recompute(
            TaskListUiState(
                isLoading = false,
                isManager = false,
                buckets = TaskListUiState.bucketsFromSnapshot(snap),
                selectedTab = TicketTab.IN_WORK,
                searchQuery = "Принтер",
                searchScopedToTab = false
            )
        )
        assertEquals(setOf(1, 2, 3), engineerState.visibleTickets.map { it.id }.toSet())
        assertEquals(3, engineerState.totalSearchMatches)

        val managerState = TaskListUiState.recompute(
            TaskListUiState(
                isLoading = false,
                isManager = true,
                buckets = TaskListUiState.bucketsFromSnapshot(snap),
                selectedTab = TicketTab.IN_WORK,
                searchQuery = "Принтер",
                searchScopedToTab = false
            )
        )
        assertEquals(setOf(1, 2, 3, 4, 5, 6), managerState.visibleTickets.map { it.id }.toSet())
    }

    @Test
    fun sanitizeAndLocalizeChangelogHandlesEnglishFallbackAndStripsChecksumsWhilePreservingSha256() {
        val englishOnly = """
            ## IntraService Mobile 2.16.0
            ### What's New
            - Fixed layout bugs and improved performance.
            - See [release notes](https://github.com/LantaService/IntraService_Mobile) for <code>details</code>.
            ### Integrity
            SHA-256: 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
        """.trimIndent()

        val englishSanitized = AppUpdateManager.sanitizeAndLocalizeChangelog(englishOnly, "2.16.0")
        assertTrue(englishSanitized.contains("Доступна новая версия IntraService Mobile 2.16.0"))
        assertFalse(englishSanitized.contains("0123456789abcdef"))

        val fakeHash = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"
        val rawBody = """
            ## IntraService Mobile 2.16.0
            <!-- ru -->
            ### Что нового
            - Исправлен экран карты и обновлена [документация](https://example.com/docs).
            - Улучшен <code>OCR</code> счётчиков.
            ### Контроль целостности
            SHA-256: $fakeHash
            <!-- en -->
            ### What's new
            - English summary
        """.trimIndent()

        val releaseJson = """
            {
              "tag_name": "2.16.0",
              "name": "IntraService Mobile 2.16.0",
              "body": ${kotlinx.serialization.json.JsonPrimitive(rawBody)},
              "published_at": "2026-12-28T10:00:00Z",
              "assets": [
                {
                  "name": "IntraService-Mobile-2.16.0.apk",
                  "browser_download_url": "https://github.com/LantaService/IntraService_Mobile/releases/download/2.16.0/IntraService-Mobile-2.16.0.apk",
                  "size": 12345678
                }
              ]
            }
        """.trimIndent()

        val parsed = AppUpdateManager.parseReleaseApiJson(releaseJson)
        assertNotNull(parsed)
        assertEquals(fakeHash, parsed?.expectedSha256)
        val visible = parsed?.changelog.orEmpty()
        assertTrue(visible.contains("Исправлен экран карты"))
        assertTrue(visible.contains("документация"))
        assertFalse(visible.contains("https://example.com/docs"))
        assertFalse(visible.contains("<code>"))
        assertFalse(visible.contains(fakeHash))
        assertFalse(visible.contains("Контроль целостности"))
        assertFalse(visible.contains("English summary"))
        assertFalse(visible.contains("## IntraService Mobile 2.16.0"))
    }
}
