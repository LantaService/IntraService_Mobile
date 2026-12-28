package com.lantaservice.intra

import com.lantaservice.intra.data.model.PhotoDocumentType
import com.lantaservice.intra.data.model.TaskStatusDto
import com.lantaservice.intra.data.network.IntraApiService
import com.lantaservice.intra.data.network.IntraConnectionManager
import com.lantaservice.intra.data.repository.IntraRepository
import com.lantaservice.intra.data.repository.IntraStatusTransitionEngine
import com.lantaservice.intra.data.storage.CachePayloadCodec
import com.lantaservice.intra.data.storage.OutboxSyncHelper
import com.lantaservice.intra.data.storage.PendingOutboxEntry
import com.lantaservice.intra.data.storage.PendingOutboxPhoto
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.IOException
import java.net.SocketTimeoutException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

class IntraNetworkAndRepositoryTest {

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        explicitNulls = false
    }

    private fun newShortTimeoutClient(): OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(1500, TimeUnit.MILLISECONDS)
        .writeTimeout(1500, TimeUnit.MILLISECONDS)
        .retryOnConnectionFailure(false)
        .build()

    @Test
    fun connectionManagerNeverReplaysPostOnHttp502Or503AcrossVpnRoutes() {
        val server = MockWebServer()
        server.start()
        try {
            server.enqueue(MockResponse().setResponseCode(502).setBody("Bad Gateway"))
            server.enqueue(MockResponse().setResponseCode(200).setBody("Should Never Be Reached"))

            val client = newShortTimeoutClient()
            val req = Request.Builder()
                .url(server.url("/api/task/101"))
                .post("{\"StatusId\":12}".toRequestBody("application/json".toMediaType()))
                .build()

            val stickyRef = AtomicReference<IntraConnectionManager.VpnRouteStrategy?>(
                IntraConnectionManager.VpnRouteStrategy.TLS12_SYS_PROXY
            )
            var nonVpnCalled = 0
            var path2PlusCalled = 0

            val resp = IntraConnectionManager.executeWithVpnResilienceCore(
                request = req,
                vpnActive = true,
                isFixedHost = false,
                stickyStrategyRef = stickyRef,
                primaryProceed = { error("VPN branch must not call primaryProceed") },
                nonVpnExecutor = { _, _ ->
                    nonVpnCalled++
                    null to null
                },
                directFixedHostExecutor = { Result.failure(IOException("unused")) },
                strategyRunner = { strategy ->
                    if (strategy != IntraConnectionManager.VpnRouteStrategy.TLS12_SYS_PROXY) {
                        path2PlusCalled++
                    }
                    runCatching { client.newCall(req).execute() }
                },
                parallelStrategyRacer = { _, _ ->
                    path2PlusCalled++
                    null to null
                }
            )
            resp.use {
                assertEquals(502, it.code)
            }
            assertEquals("POST on 502 must be sent exactly once", 1, server.requestCount)
            assertEquals("Path 1 must not execute after Path 0 HTTP 502", 0, nonVpnCalled)
            assertEquals("Path 2/3 must not execute after Path 0 HTTP 502", 0, path2PlusCalled)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun connectionManagerNeverReplaysPutAfterTimeoutInPath0Path1OrPath2() {
        val client = newShortTimeoutClient()

        // Case A: Path 0 sticky times out -> must NOT fall through to Path 1/2/3
        run {
            val server = MockWebServer()
            server.start()
            try {
                server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
                val putReq = Request.Builder()
                    .url(server.url("/api/task/202"))
                    .put("{\"StatusId\":15}".toRequestBody("application/json".toMediaType()))
                    .build()

                val stickyRef = AtomicReference<IntraConnectionManager.VpnRouteStrategy?>(
                    IntraConnectionManager.VpnRouteStrategy.TLS12_SYS_PROXY
                )
                var path1Calls = 0
                var path2PlusCalls = 0

                try {
                    IntraConnectionManager.executeWithVpnResilienceCore(
                        request = putReq,
                        vpnActive = true,
                        isFixedHost = false,
                        stickyStrategyRef = stickyRef,
                        primaryProceed = { error("unused") },
                        nonVpnExecutor = { _, _ ->
                            path1Calls++
                            null to null
                        },
                        directFixedHostExecutor = { Result.failure(IOException("unused")) },
                        strategyRunner = { strategy ->
                            if (strategy != IntraConnectionManager.VpnRouteStrategy.TLS12_SYS_PROXY) {
                                path2PlusCalls++
                            }
                            runCatching { client.newCall(putReq).execute() }
                        },
                        parallelStrategyRacer = { _, _ -> null to null }
                    )
                    fail("Expected SocketTimeoutException on Path 0 PUT")
                } catch (expected: SocketTimeoutException) {
                    assertNotNull(expected.message)
                }
                assertEquals("Path 0 PUT timeout must not replay", 1, server.requestCount)
                assertEquals(0, path1Calls)
                assertEquals(0, path2PlusCalls)
            } finally {
                server.shutdown()
            }
        }

        // Case B: Path 1 non-VPN times out -> must NOT fall through to Path 2/3
        run {
            val server = MockWebServer()
            server.start()
            try {
                server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
                val putReq = Request.Builder()
                    .url(server.url("/api/task/203"))
                    .put("{\"StatusId\":15}".toRequestBody("application/json".toMediaType()))
                    .build()
                var path2AfterP1 = 0
                try {
                    IntraConnectionManager.executeWithVpnResilienceCore(
                        request = putReq,
                        vpnActive = true,
                        isFixedHost = false,
                        stickyStrategyRef = AtomicReference(null),
                        primaryProceed = { error("unused") },
                        nonVpnExecutor = { _, _ ->
                            val res = runCatching { client.newCall(putReq).execute() }
                            res.getOrNull() to (res.exceptionOrNull() as? IOException)
                        },
                        directFixedHostExecutor = { Result.failure(IOException("unused")) },
                        strategyRunner = {
                            path2AfterP1++
                            Result.failure(IOException("should not reach"))
                        },
                        parallelStrategyRacer = { _, _ -> null to null }
                    )
                    fail("Expected SocketTimeoutException on Path 1 PUT")
                } catch (expected: SocketTimeoutException) {
                    assertNotNull(expected.message)
                }
                assertEquals("Path 1 PUT timeout must not replay to Path 2/3", 1, server.requestCount)
                assertEquals(0, path2AfterP1)
            } finally {
                server.shutdown()
            }
        }

        // Case C: Path 2 times out on first TLS12 strategy -> must NOT continue loop or fall through to Path 3
        run {
            val server = MockWebServer()
            server.start()
            try {
                server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
                val putReq = Request.Builder()
                    .url(server.url("/api/task/204"))
                    .put("{\"StatusId\":15}".toRequestBody("application/json".toMediaType()))
                    .build()
                val strategiesCalled = mutableListOf<IntraConnectionManager.VpnRouteStrategy>()
                try {
                    IntraConnectionManager.executeWithVpnResilienceCore(
                        request = putReq,
                        vpnActive = true,
                        isFixedHost = false,
                        stickyStrategyRef = AtomicReference(null),
                        primaryProceed = { error("unused") },
                        nonVpnExecutor = { _, _ -> null to null },
                        directFixedHostExecutor = { Result.failure(IOException("unused")) },
                        strategyRunner = { strategy ->
                            strategiesCalled += strategy
                            runCatching { client.newCall(putReq).execute() }
                        },
                        parallelStrategyRacer = { _, _ -> null to null }
                    )
                    fail("Expected SocketTimeoutException on Path 2 PUT")
                } catch (expected: SocketTimeoutException) {
                    assertNotNull(expected.message)
                }
                assertEquals("Path 2 PUT timeout must stop after 1 attempt", 1, server.requestCount)
                assertEquals(
                    listOf(IntraConnectionManager.VpnRouteStrategy.TLS12_SYS_PROXY),
                    strategiesCalled
                )
            } finally {
                server.shutdown()
            }
        }
    }

    @Test
    fun connectionManagerRetriesIdempotentGetAcrossRoutesUntilSuccess() {
        val server = MockWebServer()
        server.start()
        try {
            server.enqueue(MockResponse().setResponseCode(503).setBody("Unavailable"))
            server.enqueue(MockResponse().setResponseCode(502).setBody("Bad Gateway"))
            server.enqueue(MockResponse().setResponseCode(200).setBody("{\"ok\":true}"))

            val client = newShortTimeoutClient()
            val getReq = Request.Builder()
                .url(server.url("/api/task?page=1"))
                .get()
                .build()

            val stickyRef = AtomicReference<IntraConnectionManager.VpnRouteStrategy?>(
                IntraConnectionManager.VpnRouteStrategy.TLS12_SYS_PROXY
            )

            val resp = IntraConnectionManager.executeWithVpnResilienceCore(
                request = getReq,
                vpnActive = true,
                isFixedHost = false,
                stickyStrategyRef = stickyRef,
                primaryProceed = { error("unused") },
                nonVpnExecutor = { _, _ ->
                    val r = client.newCall(getReq).execute()
                    if (r.code == 502) {
                        r.close()
                        null to IntraConnectionManager.HttpStatusBlockedException(502, "HTTP 502")
                    } else {
                        r to null
                    }
                },
                directFixedHostExecutor = { Result.failure(IOException("unused")) },
                strategyRunner = {
                    val r = client.newCall(getReq).execute()
                    if (r.code == 503) {
                        r.close()
                        Result.failure(IntraConnectionManager.HttpStatusBlockedException(503, "HTTP 503"))
                    } else {
                        Result.success(r)
                    }
                },
                parallelStrategyRacer = { _, _ ->
                    val r = client.newCall(getReq).execute()
                    r to null
                }
            )
            val body = resp.use {
                assertEquals(200, it.code)
                it.body?.string()
            }
            assertEquals("{\"ok\":true}", body)
            assertEquals(3, server.requestCount)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun repositoryPutSpvTransitionAndOutboxPartialAttachmentStripWorkWithMockServer() = runBlocking {
        val server = MockWebServer()
        server.start()
        try {
            val spvStatusId = 45
            val statuses = listOf(
                TaskStatusDto(id = 12, name = "В работе"),
                TaskStatusDto(id = spvStatusId, name = IntraRepository.SPV_STATUS_NAME)
            )

            val retrofit = Retrofit.Builder()
                .baseUrl(server.url("/"))
                .client(newShortTimeoutClient())
                .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
                .build()
            val api = retrofit.create(IntraApiService::class.java)

            // Verify SPV target discovery + PUT payload serialization against MockWebServer
            val spvTarget = IntraStatusTransitionEngine.findBestSpvTarget(
                IntraStatusTransitionEngine.enrichToStatuses(
                    listOf(com.lantaservice.intra.data.model.TaskStatusSimpleViewDto(id = spvStatusId, name = "")),
                    statuses.associateBy { it.id }
                )
            )
            assertNotNull(spvTarget)
            assertEquals(spvStatusId, spvTarget?.id)

            server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
            val payload = IntraRepository.buildTaskUpdateJsonObject(
                statusId = spvStatusId,
                fileTokens = "tok_avr_1",
                comment = "Перенос срока (СПВ)"
            )
            val encoded = IntraRepository.encodeTaskUpdateJson(payload, json)
            val putResp = api.updateTask(
                taskId = 777,
                body = encoded.toRequestBody("application/json; charset=utf-8".toMediaType())
            )
            assertTrue(putResp.isSuccessful)
            val recorded = server.takeRequest()
            assertEquals("PUT", recorded.method)
            assertEquals("/api/task/777", recorded.path)
            val sentBody = recorded.body.readUtf8()
            assertTrue(sentBody.contains("\"StatusId\":45"))
            assertTrue(sentBody.contains("\"FileTokens\":\"tok_avr_1\""))

            // Verify status satisfaction check for SPV vs Repaired
            assertTrue(
                IntraRepository.isTargetStatusSatisfied(
                    actualStatusId = spvStatusId,
                    actualStatusName = "Сервис печати восстановлен",
                    targetStatusId = spvStatusId,
                    targetStatusName = "Сервис печати восстановлен",
                    repairedStatusIds = emptySet()
                )
            )

            // Verify partial attachment handling strips uploaded photos so Outbox never re-uploads duplicates
            val outboxEntry = PendingOutboxEntry(
                taskId = 777,
                userId = 10,
                taskName = "Принтер офис",
                newStatusId = spvStatusId,
                newStatusName = IntraRepository.SPV_STATUS_NAME,
                comment = "АВР приложен",
                photos = listOf(
                    PendingOutboxPhoto(
                        id = "p1",
                        filePath = "/tmp/avr.jpg",
                        nameWithoutExt = "AVR_task777_1",
                        sizeBytes = 1024L,
                        documentType = PhotoDocumentType.AVR,
                        createdAtEpochMs = 1_000L
                    )
                ),
                recordedAtEpochMs = 2_000L,
                recordedAtText = "28.12.2026 10:00"
            )
            val stripped = OutboxSyncHelper.stripUploadedPhotosAfterPartialSave(
                entry = outboxEntry,
                errorMessage = "Документы прикреплены (1), но сервер оставил заявку в статусе «В работе»"
            )
            assertTrue(stripped.photos.isEmpty())
            assertTrue(IntraRepository.isPermanentOutboxError(stripped.lastError))
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun cachePayloadCodecEncryptsDecryptsAndFlagsLegacyPlaintextMigration() {
        val keyGen = KeyGenerator.getInstance("AES")
        keyGen.init(256)
        val key: SecretKey = keyGen.generateKey()

        val sampleJson = "[{\"id\":159,\"name\":\"Замена термопленки\",\"statusName\":\"В работе\"}]"
        val encrypted = CachePayloadCodec.encryptWithKey(sampleJson, key)
        assertTrue(encrypted.startsWith(CachePayloadCodec.CACHE_ENC_PREFIX))
        assertFalse(encrypted.contains("Замена термопленки"))

        val decResult = CachePayloadCodec.decryptCachePayloadWithMigrationFlag(encrypted) { payload ->
            CachePayloadCodec.decryptPayload(payload, key)
        }
        assertNotNull(decResult)
        assertEquals(sampleJson, decResult?.first)
        assertFalse("Fresh ENC1 payload must not require migration", decResult!!.second)

        // Legacy plaintext JSON object or array triggers migration flag = true
        val legacyObj = "{\"userId\":42,\"items\":[]}"
        val migObj = CachePayloadCodec.decryptCachePayloadWithMigrationFlag(legacyObj) { null }
        assertEquals(legacyObj to true, migObj)

        val migArr = CachePayloadCodec.decryptCachePayloadWithMigrationFlag(sampleJson) { null }
        assertEquals(sampleJson to true, migArr)

        // Tampered ciphertext or non-JSON garbage must fail closed (null)
        val tampered = encrypted.dropLast(4) + "AAAA"
        val tamperedRes = CachePayloadCodec.decryptCachePayloadWithMigrationFlag(tampered) { payload ->
            CachePayloadCodec.decryptPayload(payload, key)
        }
        assertNull(tamperedRes)
        assertNull(CachePayloadCodec.decryptCachePayloadWithMigrationFlag("corrupted-non-json") { null })
        assertNull(CachePayloadCodec.decryptCachePayloadWithMigrationFlag("   ") { null })
    }
}
