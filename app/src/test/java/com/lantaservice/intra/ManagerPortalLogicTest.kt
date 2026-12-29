package com.lantaservice.intra

import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.ManagerTeamPrefs
import com.lantaservice.intra.data.model.TicketItem
import com.lantaservice.intra.data.model.UserSession
import com.lantaservice.intra.data.model.managerPortalViewModelKey
import com.lantaservice.intra.data.network.ManagerPortalClient
import com.lantaservice.intra.ui.manager.LiveFilterChip
import com.lantaservice.intra.ui.manager.ManagerPortalTab
import com.lantaservice.intra.ui.manager.ManagerPortalUiState
import com.lantaservice.intra.ui.manager.ManagerPortalViewModel
import com.lantaservice.intra.ui.manager.ManagerTeamScope
import com.lantaservice.intra.ui.manager.filterManagerEngineers
import com.lantaservice.intra.ui.tasks.TicketTab
import com.lantaservice.intra.ui.tasks.cleanTicketDescriptionPreview
import com.lantaservice.intra.ui.tasks.fullTabLabelForGrid
import com.lantaservice.intra.ui.tasks.shouldShowEngineerGpsBadge
import com.lantaservice.intra.ui.theme.HyperionIconColors
import com.lantaservice.intra.ui.theme.HyperionIconType
import com.lantaservice.intra.ui.theme.StormIconPack
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ManagerPortalLogicTest {

    @Test
    fun normalizePortalBaseUrl_handlesSchemesAndTrailingSlashes() {
        assertEquals("https://app.lantaservice.com", ManagerPortalHelper.normalizePortalBaseUrl("app.lantaservice.com/"))
        assertEquals("http://127.0.0.1:8080", ManagerPortalHelper.normalizePortalBaseUrl("http://127.0.0.1:8080///"))
        assertEquals("", ManagerPortalHelper.normalizePortalBaseUrl("   "))
    }

    @Test
    fun shortSurnameLabel_formatsRussianFioCompactly() {
        assertEquals("Петухов М.", ManagerPortalHelper.shortSurnameLabel("Петухов Максим Андреевич", "m.petukhov"))
        assertEquals("m.petukhov", ManagerPortalHelper.shortSurnameLabel("", "m.petukhov"))
    }

    @Test
    fun userSession_roleRoutingSeparatesEngineerManagerAndAdmin() {
        val base = UserSession(
            baseUrl = "https://intra.lantaservice.com",
            login = "u",
            password = "p",
            userId = 1,
            displayName = "User",
            email = null,
            phone = null,
            position = null,
            roleType = null
        )

        val engineer = base.copy(role = ManagerPortalHelper.ROLE_ENGINEER, workspaceMode = ManagerPortalHelper.MODE_ENGINEER, portalToken = null, canSwitchToEngineer = false)
        assertFalse(engineer.isManagerRole)
        assertFalse(engineer.isAdminRole)
        assertFalse(engineer.shouldOpenManagerPortal)
        assertFalse(engineer.canSwitchToEngineer)

        val manager = base.copy(role = ManagerPortalHelper.ROLE_MANAGER, workspaceMode = ManagerPortalHelper.MODE_MANAGER)
        assertTrue(manager.isManagerRole)
        assertFalse(manager.isAdminRole)
        assertTrue(manager.shouldOpenManagerPortal)

        val managerEngineerMode = manager.copy(workspaceMode = ManagerPortalHelper.MODE_ENGINEER)
        assertTrue(managerEngineerMode.isManagerRole)
        assertFalse(managerEngineerMode.isAdminRole)
        assertFalse(managerEngineerMode.shouldOpenManagerPortal)

        val adminManagerMode = base.copy(role = ManagerPortalHelper.ROLE_ADMIN, workspaceMode = ManagerPortalHelper.MODE_MANAGER)
        assertTrue(adminManagerMode.isManagerRole)
        assertTrue(adminManagerMode.isAdminRole)
        assertTrue(adminManagerMode.shouldOpenManagerPortal)

        val adminEngineerMode = adminManagerMode.copy(workspaceMode = ManagerPortalHelper.MODE_ENGINEER)
        assertTrue(adminEngineerMode.isAdminRole)
        assertFalse(adminEngineerMode.shouldOpenManagerPortal)
    }

    @Test
    fun parseTimestampMs_prefersCreatedAtMsAndFallsBackToCreatedMs() {
        val withBoth = buildJsonObject {
            put("createdAtMs", JsonPrimitive(1700000001234L))
            put("createdMs", JsonPrimitive(1600000000000L))
        }
        assertEquals(1700000001234L, ManagerPortalClient.parseTimestampMs(withBoth))

        val fallbackOnly = buildJsonObject {
            put("createdAtMs", JsonPrimitive(0L))
            put("createdMs", JsonPrimitive(1650000005678L))
        }
        assertEquals(1650000005678L, ManagerPortalClient.parseTimestampMs(fallbackOnly))

        val missingCreatedAtMs = buildJsonObject {
            put("createdMs", JsonPrimitive(1650000009999L))
        }
        assertEquals(1650000009999L, ManagerPortalClient.parseTimestampMs(missingCreatedAtMs))

        val neither = buildJsonObject {}
        assertEquals(0L, ManagerPortalClient.parseTimestampMs(neither))
    }

    @Test
    fun managerPortalViewModelKey_distinguishesStandaloneVpsManagers() {
        val baseVpsManager = UserSession(
            baseUrl = "https://intra.lantaservice.com",
            login = "k.vorobeva",
            password = "p",
            userId = 0,
            displayName = "Воробьева К.",
            email = null,
            phone = null,
            position = "Менеджер",
            roleType = null,
            role = ManagerPortalHelper.ROLE_MANAGER,
            portalToken = "token-alpha",
            portalBaseUrl = "https://app.lantaservice.com",
            canSwitchToEngineer = false,
            hasIntraSession = false,
            workspaceMode = ManagerPortalHelper.MODE_MANAGER
        )

        val secondVpsManagerDifferentLogin = baseVpsManager.copy(login = "a.ivanova")
        val secondVpsManagerDifferentToken = baseVpsManager.copy(portalToken = "token-beta")
        val sameManagerUppercase = baseVpsManager.copy(login = "K.VOROBEVA", role = "MANAGER")

        val key1 = managerPortalViewModelKey(baseVpsManager)
        assertNotEquals(key1, managerPortalViewModelKey(secondVpsManagerDifferentLogin))
        assertNotEquals(key1, managerPortalViewModelKey(secondVpsManagerDifferentToken))
        assertEquals(key1, managerPortalViewModelKey(sameManagerUppercase))
    }

    @Test
    fun compactBottomNavItem_usesFixedHeightInsteadOfHeightInWithFillMaxSize() {
        val candidates = listOf(
            File("src/main/java/com/lantaservice/intra/ui/manager/ManagerPortalScreen.kt"),
            File("app/src/main/java/com/lantaservice/intra/ui/manager/ManagerPortalScreen.kt")
        )
        val sourceFile = candidates.firstOrNull { it.isFile }
            ?: error("ManagerPortalScreen.kt not found")
        val content = sourceFile.readText(Charsets.UTF_8)
        val start = content.indexOf("private fun CompactBottomNavItem(")
        assertTrue("CompactBottomNavItem must exist", start >= 0)
        val snippet = content.substring(start, (start + 950).coerceAtMost(content.length))
        assertTrue("CompactBottomNavItem must use fixed .height(48.dp)", snippet.contains(".height(48.dp)"))
        assertFalse("CompactBottomNavItem must NOT use heightIn", snippet.contains("heightIn("))
        assertFalse("CompactBottomNavItem must NOT use fillMaxSize", snippet.contains("fillMaxSize("))
        assertFalse("CompactBottomNavItem must NOT use fillMaxHeight", snippet.contains("fillMaxHeight("))
        assertTrue("CompactBottomNavItem Row must use fillMaxWidth()", snippet.contains("fillMaxWidth()"))
    }

    @Test
    fun filterManagerEngineers_filtersByChipAndQuery() {
        val list = listOf(
            ManagerLiveEngineer(login = "ivanov", fio = "Иванов Сергей", online = true, overdueCount = 0, lastAddress = "ул. Ленина 10"),
            ManagerLiveEngineer(login = "petrov", fio = "Петров Павел", online = false, overdueCount = 2, lastAddress = "ул. Мира 5")
        )
        assertEquals(1, filterManagerEngineers(list, "", LiveFilterChip.ONLINE).size)
        assertEquals("petrov", filterManagerEngineers(list, "", LiveFilterChip.OVERDUE).single().login)
        assertEquals("ivanov", filterManagerEngineers(list, "ленина", LiveFilterChip.ALL).single().login)
        assertEquals(2, filterManagerEngineers(list, "", LiveFilterChip.ONLINE, ignoreStatusFilter = true).size)
    }

    @Test
    fun managerPortalClient_buildStatsUrl_encodesPresetDayRangeAndFilters() {
        val client = ManagerPortalClient(Json { ignoreUnknownKeys = true })

        val presetUrl = client.buildStatsUrl(
            baseUrl = "https://portal.example.com/",
            preset = "7d",
            scope = "mine",
            tzOffsetMinutes = 180
        )
        assertTrue(presetUrl.startsWith("https://portal.example.com/api/manager/stats?"))
        assertTrue(presetUrl.contains("preset=7d"))
        assertTrue(presetUrl.contains("scope=mine"))
        assertTrue(presetUrl.contains("tzOffsetMinutes=180"))

        val dayUrl = client.buildStatsUrl(
            baseUrl = "https://portal.example.com",
            preset = "7d",
            day = "2026-12-28",
            login = "ivanov",
            includeTickets = true,
            tzOffsetMinutes = 180
        )
        assertTrue(dayUrl.contains("day=2026-12-28"))
        assertFalse(dayUrl.contains("preset="))
        assertTrue(dayUrl.contains("login=ivanov"))
        assertTrue(dayUrl.contains("includeTickets=1"))

        val rangeUrl = client.buildStatsUrl(
            baseUrl = "https://portal.example.com",
            from = "2026-12-01",
            to = "2026-12-29",
            scope = "all",
            tzOffsetMinutes = 180
        )
        assertTrue(rangeUrl.contains("from=2026-12-01"))
        assertTrue(rangeUrl.contains("to=2026-12-29"))
        assertTrue(rangeUrl.contains("scope=all"))
    }

    @Test
    fun managerPortalClient_parseStatsResponse_parsesPeriodSummaryEngineersAndTickets() {
        val client = ManagerPortalClient(Json { ignoreUnknownKeys = true })
        val sampleJson = """
            {
              "ok": true,
              "generatedAt": "2026-12-29T10:00:00Z",
              "period": {
                "preset": "7d",
                "day": "",
                "from": "2026-12-22",
                "to": "2026-12-29",
                "label": "22.12.2026 - 29.12.2026"
              },
              "scope": "mine",
              "filterConfigured": true,
              "selectedLogins": ["ivanov", "petrov"],
              "counts": { "mine": 2, "hidden": 1, "all": 3 },
              "summary": {
                "engineerCount": 2,
                "totalCount": 14,
                "inProgressCount": 5,
                "completedCount": 9,
                "overdueCount": 1
              },
              "engineers": [
                {
                  "login": "ivanov",
                  "fio": "Иванов Сергей",
                  "department": "Выездной сервис",
                  "position": "Инженер",
                  "online": true,
                  "isSelected": true,
                  "isHidden": false,
                  "totalCount": 8,
                  "inProgressCount": 3,
                  "completedCount": 5,
                  "overdueCount": 1
                }
              ],
              "tickets": [
                {
                  "id": 7711,
                  "login": "ivanov",
                  "name": "Замена ролика подачи",
                  "statusName": "Починил",
                  "serviceName": "МФУ",
                  "bucket": "COMPLETED",
                  "deadlineText": "29.12.2026 18:00",
                  "isOverdue": false,
                  "isCompleted": true,
                  "isClosed": false,
                  "address": "ул. Ленина 10"
                }
              ]
            }
        """.trimIndent()

        val parsed = client.parseStatsResponse(sampleJson)
        assertEquals("7d", parsed.period.preset)
        assertEquals("2026-12-22", parsed.period.from)
        assertEquals("2026-12-29", parsed.period.to)
        assertEquals("mine", parsed.scope)
        assertTrue(parsed.filterConfigured)
        assertEquals(setOf("ivanov", "petrov"), parsed.selectedLogins)
        assertEquals(2, parsed.counts.mine)
        assertEquals(14, parsed.summary.totalCount)
        assertEquals(5, parsed.summary.inProgressCount)
        assertEquals(9, parsed.summary.completedCount)
        assertEquals(1, parsed.summary.overdueCount)
        assertEquals(1, parsed.engineers.size)
        assertEquals("ivanov", parsed.engineers[0].login)
        assertEquals(8, parsed.engineers[0].totalCount)
        assertEquals(1, parsed.tickets.size)
        assertEquals(7711, parsed.tickets[0].id)
        assertTrue(parsed.tickets[0].isCompleted)
    }

    @Test
    fun managerPortalClient_buildTicketsTelemetryPayload_forwardsOptionalTimestampsAndStatuses() {
        val json = Json { ignoreUnknownKeys = true }
        val client = ManagerPortalClient(json)
        val ticket = TicketItem(
            id = 9001,
            name = "Ремонт принтера ул. Мира 12",
            descriptionPreview = "Адрес: ул. Мира 12",
            statusId = 29,
            statusName = "Починил",
            priorityId = 1,
            priorityName = "Средний",
            serviceName = "Оргтехника",
            creatorName = "Заказчик",
            createdText = "28.12.2026 09:00",
            changedText = "29.12.2026 11:30",
            changedRaw = "2026-12-29T11:30:00",
            deadlineText = "29.12.2026 18:00",
            isOverdue = false,
            attachmentCount = 1,
            hasHadRepairedStatus = true,
            isLifetimeChecked = true,
            deadlineRaw = "2026-12-29T18:00:00",
            isClosed = false,
            createdRaw = "2026-12-28T09:00:00",
            closedRaw = ""
        )

        val payload = client.buildTicketsTelemetryPayload(
            login = "ivanov",
            fio = "Иванов Сергей",
            buckets = mapOf("COMPLETED" to listOf(ticket)),
            nowMs = 1767000000000L
        )
        val root = json.parseToJsonElement(payload).jsonObject
        val first = root["tickets"]!!.jsonArray.first().jsonObject
        assertEquals("2026-12-28T09:00:00", first["createdAt"]!!.jsonPrimitive.content)
        assertEquals("2026-12-29T11:30:00", first["changedAt"]!!.jsonPrimitive.content)
        assertEquals("2026-12-29T18:00:00", first["deadlineAt"]!!.jsonPrimitive.content)
        assertEquals("29", first["statusId"]!!.jsonPrimitive.content)
        assertEquals("true", first["isCompleted"]!!.jsonPrimitive.content)
        assertEquals("false", first["isClosed"]!!.jsonPrimitive.content)
    }

    @Test
    fun hyperionIcons_exposesAll16IconsAnd5IconPacks() {
        assertEquals(16, HyperionIconType.entries.size)
        assertEquals(5, StormIconPack.entries.size)
        assertEquals(
            setOf("minimal", "studio_3d", "neo_enamel", "vector_ink", "duotone_pro"),
            StormIconPack.entries.map { it.id }.toSet()
        )
        assertEquals(StormIconPack.STUDIO_3D, StormIconPack.fromId("unknown"))
        HyperionIconType.entries.forEach { icon ->
            val lightPair = HyperionIconColors.semanticColorsFor(icon, isDark = false)
            val darkPair = HyperionIconColors.semanticColorsFor(icon, isDark = true)
            assertNotEquals("Light semantic colors must be dual-tone for $icon", lightPair.first, lightPair.second)
            assertNotEquals("Dark semantic colors must be dual-tone for $icon", darkPair.first, darkPair.second)
        }
        assertEquals(13, StormThemeRegistry.themes.size)
        assertEquals(13, StormThemeRegistry.accents.size)
    }

    @Test
    fun taskListScreen_hidesGpsBadgeForManagersAndStripsUuidNoise() {
        assertFalse(shouldShowEngineerGpsBadge(canSwitchToManager = true))
        assertTrue(shouldShowEngineerGpsBadge(canSwitchToManager = false))

        val noisy = """
            UUID заявки заказчика : 7f82a13b-49c1-4d8e-991a-1234567890ab
            Не печатает МФУ Kyocera в бухгалтерии
            UUID заявки: abcdef12-3456-7890-abcd-ef1234567890
        """.trimIndent()
        assertEquals("Не печатает МФУ Kyocera в бухгалтерии", cleanTicketDescriptionPreview(noisy))
        assertEquals("", cleanTicketDescriptionPreview("UUID заявки заказчика : 7f82a13b-49c1-4d8e-991a-1234567890ab"))
    }

    @Test
    fun taskListScreen_tabGridUsesFullRussianWordsWithoutAbbreviations() {
        val labels = TicketTab.entries.map { fullTabLabelForGrid(it) }
        assertEquals(listOf("В работе", "Выполнено", "Документы", "Наблюдатель", "Закрытые", "Отклонена"), labels)
        labels.forEach { lbl ->
            assertFalse("Abbreviated dot forbidden in $lbl", lbl.contains('.'))
        }
    }

    @Test
    fun managerPortalTab_hasFourBottomTabsWithEngineersDefault() {
        val defaultState = ManagerPortalUiState()
        assertEquals(ManagerPortalTab.ENGINEERS, defaultState.selectedTab)

        val candidates = listOf(
            File("src/main/java/com/lantaservice/intra/ui/manager/ManagerPortalScreen.kt"),
            File("app/src/main/java/com/lantaservice/intra/ui/manager/ManagerPortalScreen.kt")
        )
        val sourceFile = candidates.firstOrNull { it.isFile } ?: error("ManagerPortalScreen.kt not found")
        val content = sourceFile.readText(Charsets.UTF_8)
        val barStart = content.indexOf("internal fun ManagerPortalBottomBar(")
        assertTrue(barStart >= 0)
        val barSnippet = content.substring(barStart, (barStart + 2000).coerceAtMost(content.length))
        assertTrue(barSnippet.contains("Инженеры"))
        assertTrue(barSnippet.contains("Карта"))
        assertTrue(barSnippet.contains("Статистика"))
        assertTrue(barSnippet.contains("Маршруты"))
        assertFalse("ADMIN_LOGS must not live in bottom bar", barSnippet.contains("ADMIN_LOGS"))
        assertFalse("Bottom bar must not scroll horizontally", barSnippet.contains("horizontalScroll"))
    }

    @Test
    fun managerPortalViewModel_buildFallbackStatsFromLive_computesScopeSummaryAndTickets() {
        val engineers = listOf(
            ManagerLiveEngineer(login = "ivanov", fio = "Иванов", online = true, inWorkCount = 3, completedCount = 5, overdueCount = 1),
            ManagerLiveEngineer(login = "petrov", fio = "Петров", online = false, inWorkCount = 2, completedCount = 4, overdueCount = 0)
        )
        val prefs = ManagerTeamPrefs(filterConfigured = true, selectedLogins = setOf("ivanov"))
        val res = ManagerPortalViewModel.buildFallbackStatsFromLive(
            engineers = engineers,
            prefs = prefs,
            scope = ManagerTeamScope.MINE,
            periodLabel = "Сегодня"
        )
        assertTrue(res.isFallbackFromLive)
        assertEquals(1, res.summary.engineerCount)
        assertEquals(8, res.summary.totalCount)
        assertEquals(3, res.summary.inProgressCount)
        assertEquals(5, res.summary.completedCount)
        assertEquals(1, res.summary.overdueCount)
        assertEquals(1, res.counts.mine)
        assertEquals(1, res.counts.hidden)
        assertEquals(2, res.counts.all)
    }
}
