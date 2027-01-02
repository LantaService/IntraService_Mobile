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
import com.lantaservice.intra.ui.manager.StatsPeriodPreset
import com.lantaservice.intra.ui.manager.filterManagerEngineers
import com.lantaservice.intra.ui.tasks.TicketTab
import com.lantaservice.intra.ui.tasks.cleanTicketDescriptionPreview
import com.lantaservice.intra.ui.tasks.fullTabLabelForGrid
import com.lantaservice.intra.ui.tasks.shouldShowEngineerGpsBadge
import com.lantaservice.intra.ui.theme.HyperionActionIconType
import com.lantaservice.intra.ui.theme.HyperionIconColors
import com.lantaservice.intra.ui.theme.HyperionIconType
import com.lantaservice.intra.ui.theme.StormIconPack
import com.lantaservice.intra.ui.theme.StormNavigationStructure
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import com.lantaservice.intra.util.ReportExportHelper
import com.lantaservice.intra.util.ShareTarget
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
import java.time.LocalDate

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
    fun hyperionIcons_exposesAll16IconsAnd10PrismIconPacks() {
        assertEquals(16, HyperionIconType.entries.size)
        assertEquals(10, StormIconPack.entries.size)
        assertEquals(
            setOf(
                "sculpted_toy_hd",
                "ultra_gloss_3d",
                "jewel_enamel_chrome",
                "hyper_vector_25d",
                "studio_cel_vivid",
                "anodized_neon_precision",
                "crisp_optical_glass",
                "vivid_porcelain_3d",
                "premium_ink_vivid",
                "luxe_electro_3d"
            ),
            StormIconPack.entries.map { it.id }.toSet()
        )
        assertEquals(StormIconPack.SCULPTED_TOY_HD, StormIconPack.fromId("unknown"))
        assertEquals(StormIconPack.SCULPTED_TOY_HD, StormIconPack.fromId("studio_3d"))
        assertEquals(StormIconPack.SCULPTED_TOY_HD, StormIconPack.fromId("minimal"))
        assertEquals(StormIconPack.SCULPTED_TOY_HD, StormIconPack.fromId("sovereign_3d"))
        assertEquals(StormIconPack.SCULPTED_TOY_HD, StormIconPack.fromId("prism_glass"))
        HyperionIconType.entries.forEach { icon ->
            val lightPair = HyperionIconColors.semanticColorsFor(icon, isDark = false)
            val darkPair = HyperionIconColors.semanticColorsFor(icon, isDark = true)
            assertNotEquals("Light semantic colors must be dual-tone for $icon", lightPair.first, lightPair.second)
            assertNotEquals("Dark semantic colors must be dual-tone for $icon", darkPair.first, darkPair.second)
        }
        assertEquals("t03", StormThemeRegistry.DEFAULT_THEME_ID)
        assertEquals("sculpted_toy_hd", StormThemeRegistry.DEFAULT_ICON_PACK)
        assertEquals(13, StormThemeRegistry.themes.size)
        assertEquals(13, StormThemeRegistry.accents.size)
        assertEquals(5, StormNavigationStructure.entries.size)
        assertEquals(listOf("s1", "s2", "s3", "s4", "s5"), StormNavigationStructure.entries.map { it.id })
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

    @Test
    fun isExcludedEngineerIdentity_excludesPavelStasyukAndKeepsNormalEngineers() {
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("p.stasyuk", "Стасюк Павел"))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("user1", "Стасюк Павел Юрьевич"))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("user2", "Павел Стасюк"))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("user3", "Стасюк П."))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("user4", "Стасюк П.А."))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("user5", "Pavel Stasyuk"))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("user6", "Stasyuk Pavel"))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("user7", "Stasyuk P."))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("user8", "Stasyuk P.A."))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("stasyuk_p", "Сервис"))
        assertTrue(ManagerPortalHelper.isExcludedEngineerIdentity("ivan", "Иван", "p.stasyuk@lantaservice.com"))

        assertFalse(ManagerPortalHelper.isExcludedEngineerIdentity("p.petrov", "Петров Павел"))
        assertFalse(ManagerPortalHelper.isExcludedEngineerIdentity("p.petrov2", "Pavel Petrov"))
        assertFalse(ManagerPortalHelper.isExcludedEngineerIdentity("s.ivan", "Стасюк Иван"))
        assertFalse(ManagerPortalHelper.isExcludedEngineerIdentity("s.ivan2", "Ivan Stasyuk"))
        assertFalse(ManagerPortalHelper.isExcludedEngineerIdentity("ivanov", "Иванов Сергей"))

        val fallback = ManagerPortalViewModel.buildFallbackStatsFromLive(
            engineers = listOf(
                ManagerLiveEngineer(login = "ivanov", fio = "Иванов Сергей", inWorkCount = 2),
                ManagerLiveEngineer(login = "p.stasyuk", fio = "Стасюк Павел", inWorkCount = 9)
            ),
            prefs = ManagerTeamPrefs(filterConfigured = false),
            scope = ManagerTeamScope.ALL,
            periodLabel = "Сегодня"
        )
        assertEquals(1, fallback.engineers.size)
        assertEquals("ivanov", fallback.engineers.single().login)
    }

    @Test
    fun tabBackStack_pushesDedupsAndPopsInLifoOrder() {
        var state = ManagerPortalUiState(selectedTab = ManagerPortalTab.ENGINEERS)
        // Selecting same tab does not push
        state = ManagerPortalViewModel.pushTabTransition(state, ManagerPortalTab.ENGINEERS)
        assertTrue(state.tabBackStack.isEmpty())

        // Navigate ENGINEERS -> MAP -> STATS -> GEO_HISTORY
        state = ManagerPortalViewModel.pushTabTransition(state, ManagerPortalTab.MAP)
        state = ManagerPortalViewModel.pushTabTransition(state, ManagerPortalTab.STATS)
        state = ManagerPortalViewModel.pushTabTransition(state, ManagerPortalTab.GEO_HISTORY)
        assertEquals(ManagerPortalTab.GEO_HISTORY, state.selectedTab)
        assertEquals(
            listOf(ManagerPortalTab.ENGINEERS, ManagerPortalTab.MAP, ManagerPortalTab.STATS),
            state.tabBackStack
        )

        val (afterPop1, popped1) = ManagerPortalViewModel.popTabTransition(state)
        assertTrue(popped1)
        assertEquals(ManagerPortalTab.STATS, afterPop1.selectedTab)

        val (afterPop2, popped2) = ManagerPortalViewModel.popTabTransition(afterPop1)
        assertTrue(popped2)
        assertEquals(ManagerPortalTab.MAP, afterPop2.selectedTab)

        val (afterPop3, popped3) = ManagerPortalViewModel.popTabTransition(afterPop2)
        assertTrue(popped3)
        assertEquals(ManagerPortalTab.ENGINEERS, afterPop3.selectedTab)
        assertTrue(afterPop3.tabBackStack.isEmpty())

        val (afterEmpty, poppedEmpty) = ManagerPortalViewModel.popTabTransition(afterPop3)
        assertFalse(poppedEmpty)
        assertEquals(ManagerPortalTab.ENGINEERS, afterEmpty.selectedTab)
    }

    @Test
    fun managerPortalClient_exportUrlBuildersAndRoutesParserWorkAndExcludeStasyuk() {
        val client = ManagerPortalClient(Json { ignoreUnknownKeys = true })

        val statsXlsx = client.buildExportStatsXlsxUrl(
            baseUrl = "https://portal.example.com/",
            preset = "7d",
            scope = "mine",
            tzOffsetMinutes = 180
        )
        assertTrue(statsXlsx.startsWith("https://portal.example.com/api/manager/export/stats.xlsx?"))
        assertTrue(statsXlsx.contains("preset=7d"))
        assertTrue(statsXlsx.contains("scope=mine"))

        val pivotXlsx = client.buildExportPivotXlsxUrl(
            baseUrl = "https://portal.example.com",
            from = "2026-12-01",
            to = "2026-12-29",
            scope = "all",
            logins = listOf("ivanov", "p.stasyuk", "petrov"),
            groupBy = "partner",
            tzOffsetMinutes = 180
        )
        assertTrue(pivotXlsx.startsWith("https://portal.example.com/api/manager/export/pivot.xlsx?"))
        assertTrue(pivotXlsx.contains("from=2026-12-01"))
        assertTrue(pivotXlsx.contains("to=2026-12-29"))
        assertTrue(pivotXlsx.contains("groupBy=partner"))
        assertTrue(pivotXlsx.contains("ivanov%2Cpetrov") || pivotXlsx.contains("ivanov,petrov"))
        assertFalse(pivotXlsx.contains("stasyuk"))

        val routesDataUrl = client.buildExportRoutesDataUrl(
            baseUrl = "https://portal.example.com",
            day = "2026-12-29",
            logins = listOf("ivanov"),
            tzOffsetMinutes = 180
        )
        assertTrue(routesDataUrl.startsWith("https://portal.example.com/api/manager/export/routes-data?"))
        assertTrue(routesDataUrl.contains("day=2026-12-29"))

        val mapHtmlUrl = client.buildExportMapReportHtmlUrl(
            baseUrl = "https://portal.example.com",
            preset = "today",
            logins = listOf("ivanov", "petrov"),
            tzOffsetMinutes = 180
        )
        assertTrue(mapHtmlUrl.startsWith("https://portal.example.com/api/manager/export/map-report.html?"))
        assertTrue(mapHtmlUrl.contains("preset=today"))

        val sampleRoutesJson = """
            {
              "period": { "label": "29.12.2026" },
              "engineers": [
                {
                  "login": "p.stasyuk",
                  "fio": "Стасюк Павел",
                  "totalCount": 5,
                  "points": [{ "lat": 55.75, "lon": 37.61 }]
                },
                {
                  "login": "ivanov",
                  "fio": "Иванов Сергей",
                  "department": "Сервис",
                  "totalCount": 4,
                  "inProgressCount": 1,
                  "completedCount": 3,
                  "overdueCount": 0,
                  "points": [
                    { "lat": 55.7558, "lon": 37.6173, "createdText": "09:00" },
                    { "lat": 55.7658, "lon": 37.6273, "createdText": "10:00" }
                  ]
                }
              ]
            }
        """.trimIndent()
        val parsedRoutes = client.parseExportRoutesDataResponse(sampleRoutesJson)
        assertEquals("29.12.2026", parsedRoutes.periodLabel)
        assertEquals(1, parsedRoutes.engineers.size)
        assertEquals("ivanov", parsedRoutes.engineers[0].login)
        assertEquals(2, parsedRoutes.engineers[0].pointCount)
        assertTrue(parsedRoutes.engineers[0].distanceKm > 0.5)

        // P0-307-A: explicit logins must force scope=all even when caller passes mine/hidden
        val pivotMineWithLogins = client.buildExportPivotXlsxUrl(
            baseUrl = "https://portal.example.com",
            preset = "today",
            scope = "mine",
            logins = listOf("ivanov", "petrov"),
            groupBy = "department",
            tzOffsetMinutes = 180
        )
        assertTrue(pivotMineWithLogins.contains("scope=all"))
        assertFalse(pivotMineWithLogins.contains("scope=mine"))

        val routesHiddenWithLogins = client.buildExportRoutesDataUrl(
            baseUrl = "https://portal.example.com",
            preset = "today",
            scope = "hidden",
            logins = listOf("ivanov"),
            tzOffsetMinutes = 180
        )
        assertTrue(routesHiddenWithLogins.contains("scope=all"))
        assertFalse(routesHiddenWithLogins.contains("scope=hidden"))

        val singleEngineerStats = client.buildExportStatsXlsxUrl(
            baseUrl = "https://portal.example.com",
            preset = "today",
            scope = "mine",
            logins = listOf("ivanov"),
            tzOffsetMinutes = 180
        )
        assertTrue(singleEngineerStats.contains("scope=all"))

        // P0-307-B: real server JSON (period.from/period.to without label, eng.color, summary.totalCount, Latin Stasyuk)
        val realServerRangeJson = """
            {
              "ok": true,
              "generatedAt": "2026-12-29T10:15:00.000Z",
              "period": {
                "preset": "7d",
                "from": "2026-12-22",
                "to": "2026-12-29",
                "tzOffsetMinutes": 180
              },
              "scope": "all",
              "summary": {
                "engineerCount": 1,
                "totalCount": 7,
                "inProgressCount": 2,
                "completedCount": 5,
                "overdueCount": 1,
                "totalPoints": 2,
                "totalDistanceKm": 1.42
              },
              "engineers": [
                {
                  "login": "external_eng",
                  "fio": "Pavel Stasyuk",
                  "color": "#DC2626",
                  "totalCount": 9,
                  "points": [{ "lat": 55.75, "lon": 37.61 }]
                },
                {
                  "login": "ivanov",
                  "fio": "Иванов Сергей",
                  "department": "Сервис",
                  "color": "#059669",
                  "totalCount": 7,
                  "inProgressCount": 2,
                  "completedCount": 5,
                  "overdueCount": 1,
                  "pointCount": 2,
                  "distanceKm": 1.42,
                  "points": [
                    { "lat": 55.7558, "lon": 37.6173, "createdText": "09:00" },
                    { "lat": 55.7658, "lon": 37.6273, "createdText": "10:00" }
                  ]
                }
              ]
            }
        """.trimIndent()
        val parsedRealRange = client.parseExportRoutesDataResponse(realServerRangeJson)
        assertEquals("22.12.2026 - 29.12.2026", parsedRealRange.periodLabel)
        assertEquals(1, parsedRealRange.engineers.size)
        assertEquals("#059669", parsedRealRange.engineers[0].colorHex)
        assertEquals(7, parsedRealRange.totalTickets)
        assertEquals(2, parsedRealRange.totalInProgress)
        assertEquals(5, parsedRealRange.totalCompleted)
        assertEquals(1, parsedRealRange.totalOverdue)
        assertEquals(2, parsedRealRange.totalPoints)

        val realServerSingleDayJson = """
            {
              "ok": true,
              "period": { "preset": "today", "from": "2026-12-29", "to": "2026-12-29" },
              "summary": { "engineerCount": 0, "totalCount": 3, "inProgressCount": 1, "completedCount": 2, "overdueCount": 0, "totalPoints": 0, "totalDistanceKm": 0.0 },
              "engineers": []
            }
        """.trimIndent()
        val parsedSingleDay = client.parseExportRoutesDataResponse(realServerSingleDayJson)
        assertEquals("29.12.2026", parsedSingleDay.periodLabel)
        assertEquals(3, parsedSingleDay.totalTickets)
    }

    @Test
    fun exportHelpers_useBackgroundIoAndProvideShareTargetsAndActionIcons() {
        assertEquals(setOf(ShareTarget.TELEGRAM, ShareTarget.MAX, ShareTarget.SYSTEM), ShareTarget.entries.toSet())
        assertEquals(
            setOf(
                HyperionActionIconType.EXPORT,
                HyperionActionIconType.SHARE,
                HyperionActionIconType.TELEGRAM,
                HyperionActionIconType.MAX,
                HyperionActionIconType.VERSION_TAG
            ),
            HyperionActionIconType.entries.toSet()
        )
        assertEquals(androidx.compose.ui.graphics.Color.White, HyperionIconColors.OnDarkHeader.indigo)

        val helperCandidates = listOf(
            File("src/main/java/com/lantaservice/intra/util/ReportExportHelper.kt"),
            File("app/src/main/java/com/lantaservice/intra/util/ReportExportHelper.kt")
        )
        val helperText = helperCandidates.first { it.isFile }.readText(Charsets.UTF_8)
        assertTrue(helperText.contains("withContext(Dispatchers.IO)"))
        assertTrue(helperText.contains("coroutineScope"))
        assertTrue(helperText.contains("async(Dispatchers.IO)"))
        assertTrue(helperText.contains("withTimeoutOrNull(OSM_BATCH_TIMEOUT_MS)"))
        assertTrue(helperText.contains("ru.oneme.app"))
        assertTrue(helperText.contains("org.telegram.messenger"))

        // P0-307-C: computed OSM tiles must cover the entire 1440x720 viewport with zero side/vertical gaps
        val zoom = 14
        val width = 1440
        val height = 720
        val samples = listOf(
            9904.10 * 256.0 to 5126.05 * 256.0,
            9904.50 * 256.0 to 5126.50 * 256.0,
            9904.92 * 256.0 to 5126.95 * 256.0
        )
        samples.forEach { (cx, cy) ->
            val keys = ReportExportHelper.computeOsmTileKeys(cx, cy, width, height, zoom)
            assertTrue("Expected at least 18 tiles for 1440x720, got ${keys.size}", keys.size >= 18)
            assertTrue("Expected capped <= 28 tiles, got ${keys.size}", keys.size <= 28)
            val minLeft = keys.minOf { width / 2.0 + (it.tx * 256.0 - cx) }
            val maxRight = keys.maxOf { width / 2.0 + ((it.tx + 1) * 256.0 - cx) }
            val minTop = keys.minOf { height / 2.0 + (it.ty * 256.0 - cy) }
            val maxBottom = keys.maxOf { height / 2.0 + ((it.ty + 1) * 256.0 - cy) }
            assertTrue("Left margin must be covered: minLeft=$minLeft", minLeft <= 0.0)
            assertTrue("Right margin must be covered: maxRight=$maxRight", maxRight >= width.toDouble())
            assertTrue("Top margin must be covered: minTop=$minTop", minTop <= 0.0)
            assertTrue("Bottom margin must be covered: maxBottom=$maxBottom", maxBottom >= height.toDouble())
        }

        // P0-307-D: ManagerExportDialog must not reset selectedLogins on cleanEngineers poll
        val screenCandidates = listOf(
            File("src/main/java/com/lantaservice/intra/ui/manager/ManagerPortalScreen.kt"),
            File("app/src/main/java/com/lantaservice/intra/ui/manager/ManagerPortalScreen.kt")
        )
        val screenText = screenCandidates.first { it.isFile }.readText(Charsets.UTF_8)
        assertFalse(screenText.contains("var selectedLogins by remember(cleanEngineers)"))
        assertTrue(screenText.contains("var selectedLogins by remember { mutableStateOf(defaultLogins) }"))

        // P2-002: LoginScreen footer badges unify FontWeight.SemiBold
        val loginCandidates = listOf(
            File("src/main/java/com/lantaservice/intra/ui/login/LoginScreen.kt"),
            File("app/src/main/java/com/lantaservice/intra/ui/login/LoginScreen.kt")
        )
        val loginText = loginCandidates.first { it.isFile }.readText(Charsets.UTF_8)
        val settingsIdx = loginText.indexOf("text = \"Настройки\"")
        assertTrue(settingsIdx >= 0)
        val settingsSnippet = loginText.substring(settingsIdx, (settingsIdx + 260).coerceAtMost(loginText.length))
        assertTrue(settingsSnippet.contains("FontWeight.SemiBold"))
        assertFalse(settingsSnippet.contains("FontWeight.Bold"))
    }

    @Test
    fun statsPeriodPreset_containsYesterdayTodayAndAllSixPresetsWithValidQueryArgs() {
        val allPresets = StatsPeriodPreset.entries
        assertEquals(6, allPresets.size)
        assertEquals(
            listOf(
                StatsPeriodPreset.TODAY,
                StatsPeriodPreset.YESTERDAY,
                StatsPeriodPreset.YESTERDAY_TODAY,
                StatsPeriodPreset.DAYS_7,
                StatsPeriodPreset.DAYS_30,
                StatsPeriodPreset.CUSTOM
            ),
            allPresets
        )
        assertEquals("yesterday_today", StatsPeriodPreset.YESTERDAY_TODAY.apiKey)
        assertEquals("Вчера и Сегодня", StatsPeriodPreset.YESTERDAY_TODAY.label)

        val fixedToday = LocalDate.of(2026, 12, 29)
        val initial = ManagerPortalUiState()
        assertFalse(initial.statsFiltersExpanded)
        assertFalse(initial.statsSummaryExpanded)

        val filtersOpen = ManagerPortalViewModel.toggleStatsFilters(initial)
        assertTrue(filtersOpen.statsFiltersExpanded)
        assertFalse(filtersOpen.statsSummaryExpanded)

        val summaryOpen = ManagerPortalViewModel.toggleStatsSummary(filtersOpen)
        assertTrue(summaryOpen.statsFiltersExpanded)
        assertTrue(summaryOpen.statsSummaryExpanded)

        val filtersClosed = ManagerPortalViewModel.toggleStatsFilters(summaryOpen)
        assertFalse(filtersClosed.statsFiltersExpanded)
        assertTrue(filtersClosed.statsSummaryExpanded)

        val yestTodayState = ManagerPortalViewModel.applyStatsPreset(
            st = initial,
            preset = StatsPeriodPreset.YESTERDAY_TODAY,
            today = fixedToday
        )
        assertEquals(StatsPeriodPreset.YESTERDAY_TODAY, yestTodayState.statsPreset)
        assertEquals("2026-12-28", yestTodayState.statsFrom)
        assertEquals("2026-12-29", yestTodayState.statsTo)

        val queryArgs = ManagerPortalViewModel.resolveStatsQueryArgs(yestTodayState)
        assertFalse(queryArgs.useDay)
        assertEquals("yesterday_today", queryArgs.preset)
        assertEquals("", queryArgs.day)
        assertEquals("", queryArgs.from)
        assertEquals("", queryArgs.to)

        val client = ManagerPortalClient(Json { ignoreUnknownKeys = true })
        val statsUrl = client.buildStatsUrl(
            baseUrl = "https://portal.example.com",
            preset = queryArgs.preset,
            day = queryArgs.day,
            from = queryArgs.from,
            to = queryArgs.to,
            scope = "mine",
            tzOffsetMinutes = 180
        )
        assertTrue(statsUrl.contains("preset=yesterday_today"))
        assertFalse(statsUrl.contains("day="))
        assertFalse(statsUrl.contains("from="))
        assertFalse(statsUrl.contains("to="))
    }

    @Test
    fun buildExportStatsXlsxUrl_supportsYesterdayTodayAndMultiContractorLoginsExcludingIdentity() {
        val client = ManagerPortalClient(Json { ignoreUnknownKeys = true })
        val url = client.buildExportStatsXlsxUrl(
            baseUrl = "https://portal.example.com/",
            preset = "yesterday_today",
            scope = "all",
            logins = listOf("ivanov", "p.stasyuk", "petrov", "stasyuk_p"),
            tzOffsetMinutes = 180
        )
        assertTrue(url.startsWith("https://portal.example.com/api/manager/export/stats.xlsx?"))
        assertTrue(url.contains("preset=yesterday_today"))
        assertTrue(url.contains("scope=all"))
        assertTrue(url.contains("logins=ivanov%2Cpetrov") || url.contains("logins=ivanov,petrov"))
        assertFalse(url.contains("stasyuk"))
        assertFalse(url.contains("day="))
    }

    @Test
    fun managerPortalScreen_enablesPartnerPickerForReportXlsxAndCollapsibleStatsUi() {
        val screenCandidates = listOf(
            File("src/main/java/com/lantaservice/intra/ui/manager/ManagerPortalScreen.kt"),
            File("app/src/main/java/com/lantaservice/intra/ui/manager/ManagerPortalScreen.kt")
        )
        val screenText = screenCandidates.first { it.isFile }.readText(Charsets.UTF_8)

        val statsStart = screenText.indexOf("private fun ManagerStatsTabContent(")
        val statsEnd = screenText.indexOf("private fun StatsKpiTile(")
        assertTrue("ManagerStatsTabContent block must exist", statsStart in 0 until statsEnd)
        val statsBlock = screenText.substring(statsStart, statsEnd)
        assertTrue("Stats tab must use collapsible statsFiltersExpanded", statsBlock.contains("uiState.statsFiltersExpanded"))
        assertTrue("Stats tab must use collapsible statsSummaryExpanded", statsBlock.contains("uiState.statsSummaryExpanded"))
        assertTrue("Stats tab must expose YESTERDAY_TODAY preset", statsBlock.contains("StatsPeriodPreset.YESTERDAY_TODAY"))
        assertTrue("Stats tab must render collapsible Сводка header", statsBlock.contains("text = \"Сводка\""))
        assertFalse("Stats tab must remove floating GeoScopeMiniPill", statsBlock.contains("GeoScopeMiniPill("))
        assertFalse("Stats tab must never use abbreviated labels", statsBlock.contains("Вып.") || statsBlock.contains("Проср."))

        val exportStart = screenText.indexOf("private fun ManagerExportDialog(")
        assertTrue("ManagerExportDialog must exist", exportStart >= 0)
        val exportBlock = screenText.substring(exportStart)
        assertFalse(
            "Partner picker must NOT be hidden on REPORT_XLSX",
            exportBlock.contains("if (mode == ExportReportMode.PIVOT_XLSX || mode == ExportReportMode.MAP_ROUTES)")
        )
        assertFalse(
            "startExport must NOT skip empty-login validation on REPORT_XLSX",
            exportBlock.contains("if (mode != ExportReportMode.REPORT_XLSX && activeLogins.isEmpty())")
        )
        assertTrue(
            "ManagerExportDialog must render Подрядчики / инженеры header",
            exportBlock.contains("Подрядчики / инженеры (")
        )
        assertTrue(
            "ManagerExportDialog must validate empty contractor selection",
            exportBlock.contains("Выберите хотя бы одного подрядчика / инженера из списка")
        )
        assertTrue(
            "ManagerExportDialog must render YESTERDAY_TODAY in 3x2 preset grid",
            exportBlock.contains("StatsPeriodPreset.YESTERDAY_TODAY")
        )

        val reportBranchStart = exportBlock.indexOf("ExportReportMode.REPORT_XLSX ->")
        val pivotBranchStart = exportBlock.indexOf("ExportReportMode.PIVOT_XLSX ->")
        assertTrue("REPORT_XLSX branch must precede PIVOT_XLSX branch", reportBranchStart in 0 until pivotBranchStart)
        val reportBranch = exportBlock.substring(reportBranchStart, pivotBranchStart)
        assertTrue("REPORT_XLSX must call buildExportStatsXlsxUrl", reportBranch.contains("buildExportStatsXlsxUrl("))
        assertTrue("REPORT_XLSX must pass scope = \"all\"", reportBranch.contains("scope = \"all\""))
        assertTrue("REPORT_XLSX must pass logins = activeLogins", reportBranch.contains("logins = activeLogins"))

        // P1-RT-003: ManagerExportDialog keeps local export period state and never mutates uiState
        assertTrue("ManagerExportDialog must hold local exportPreset", exportBlock.contains("var exportPreset by remember"))
        assertTrue("ManagerExportDialog must hold local exportDay", exportBlock.contains("var exportDay by remember"))
        assertTrue("ManagerExportDialog must hold local exportFrom", exportBlock.contains("var exportFrom by remember"))
        assertTrue("ManagerExportDialog must hold local exportTo", exportBlock.contains("var exportTo by remember"))
        assertTrue(
            "ManagerExportDialog must compute query args from local exportPeriodState",
            exportBlock.contains("ManagerPortalViewModel.resolveStatsQueryArgs(exportPeriodState)")
        )
        assertFalse(
            "ManagerExportDialog must not mutate parent statsPreset via onSelectPreset callback",
            exportBlock.contains("onSelectPreset(")
        )

        // P1-417: Contractor checklist row uses >= 44.dp stacked 2-line FIO over login - department
        assertTrue("Contractor row must use heightIn(min = 44.dp)", exportBlock.contains(".heightIn(min = 44.dp)"))
        assertFalse("Contractor row must not use cramped height(36.dp)", exportBlock.contains(".height(36.dp)"))
        assertTrue("Contractor row must stack login - department subtitle", exportBlock.contains("\"\${eng.login} - \${eng.department}\""))
        assertTrue("Contractor row must allow 2 lines for FIO", exportBlock.contains("maxLines = 2"))
        assertTrue("Contractor row FIO must use SemiBold", exportBlock.contains("fontWeight = FontWeight.SemiBold"))

        // P2-RT-004: Both 3x2 preset grids use narrow-safe typography and uniform 32.dp height
        listOf("ManagerStatsTabContent" to statsBlock, "ManagerExportDialog" to exportBlock).forEach { (name, block) ->
            assertTrue("$name preset grid must use 9.sp at <= 340dp", block.contains("if (screenWidthDp <= 340) 9.sp"))
            assertTrue("$name preset grid must use letterSpacing = (-0.2).sp", block.contains("letterSpacing = (-0.2).sp"))
            assertTrue("$name preset grid must use horizontal padding 2.dp", block.contains("Modifier.padding(horizontal = 2.dp)"))
            assertTrue("$name preset grid must use uniform height(32.dp)", block.contains(".height(32.dp)"))
        }
    }

    @Test
    fun resolveStatsScope_normalizesHiddenToMineAndRespectsOverrides() {
        val hiddenState = ManagerPortalUiState(teamScope = ManagerTeamScope.HIDDEN)
        val mineState = ManagerPortalUiState(teamScope = ManagerTeamScope.MINE)
        val allState = ManagerPortalUiState(teamScope = ManagerTeamScope.ALL)
        val unsetConfigured = ManagerPortalUiState(
            teamScope = null,
            teamPrefs = ManagerTeamPrefs(filterConfigured = true)
        )
        val unsetUnconfigured = ManagerPortalUiState(
            teamScope = null,
            teamPrefs = ManagerTeamPrefs(filterConfigured = false)
        )

        assertEquals(ManagerTeamScope.MINE, ManagerPortalViewModel.resolveStatsScope(null, hiddenState))
        assertEquals(ManagerTeamScope.MINE, ManagerPortalViewModel.resolveStatsScope(null, mineState))
        assertEquals(ManagerTeamScope.ALL, ManagerPortalViewModel.resolveStatsScope(null, allState))
        assertEquals(ManagerTeamScope.MINE, ManagerPortalViewModel.resolveStatsScope(null, unsetConfigured))
        assertEquals(ManagerTeamScope.ALL, ManagerPortalViewModel.resolveStatsScope(null, unsetUnconfigured))

        // Explicit scopeOverride normalization
        assertEquals(ManagerTeamScope.MINE, ManagerPortalViewModel.resolveStatsScope(ManagerTeamScope.HIDDEN, allState))
        assertEquals(ManagerTeamScope.MINE, ManagerPortalViewModel.resolveStatsScope(ManagerTeamScope.MINE, allState))
        assertEquals(ManagerTeamScope.ALL, ManagerPortalViewModel.resolveStatsScope(ManagerTeamScope.ALL, hiddenState))
        assertEquals(ManagerTeamScope.ALL, ManagerPortalViewModel.resolveStatsScope(ManagerTeamScope.ALL, mineState))
    }

    @Test
    fun applyStatsPreset_customAfterSteppedSingleDayClearsStatsDayAndExitsSingleDayMode() {
        val steppedDayState = ManagerPortalUiState(
            statsPreset = StatsPeriodPreset.CUSTOM,
            statsDay = "2026-12-27",
            statsFrom = "2026-12-27",
            statsTo = "2026-12-27"
        )
        val beforeCustomArgs = ManagerPortalViewModel.resolveStatsQueryArgs(steppedDayState)
        assertTrue(beforeCustomArgs.useDay)
        assertEquals("2026-12-27", beforeCustomArgs.day)
        assertEquals("", beforeCustomArgs.from)
        assertEquals("", beforeCustomArgs.to)

        val customRangeState = ManagerPortalViewModel.applyStatsPreset(
            st = steppedDayState,
            preset = StatsPeriodPreset.CUSTOM,
            today = LocalDate.of(2026, 12, 29)
        )
        assertEquals(StatsPeriodPreset.CUSTOM, customRangeState.statsPreset)
        assertEquals("", customRangeState.statsDay)
        assertEquals("2026-12-27", customRangeState.statsFrom)
        assertEquals("2026-12-27", customRangeState.statsTo)

        val afterCustomArgs = ManagerPortalViewModel.resolveStatsQueryArgs(customRangeState)
        assertFalse(afterCustomArgs.useDay)
        assertEquals("", afterCustomArgs.preset)
        assertEquals("", afterCustomArgs.day)
        assertEquals("2026-12-27", afterCustomArgs.from)
        assertEquals("2026-12-27", afterCustomArgs.to)

        val client = ManagerPortalClient(Json { ignoreUnknownKeys = true })
        val statsUrl = client.buildStatsUrl(
            baseUrl = "https://portal.example.com",
            preset = afterCustomArgs.preset,
            day = afterCustomArgs.day,
            from = afterCustomArgs.from,
            to = afterCustomArgs.to,
            scope = "mine",
            tzOffsetMinutes = 180
        )
        assertFalse(statsUrl.contains("day="))
        assertFalse(statsUrl.contains("preset="))
        assertTrue(statsUrl.contains("from=2026-12-27"))
        assertTrue(statsUrl.contains("to=2026-12-27"))
    }
}
