package com.lantaservice.intra

import com.lantaservice.intra.data.model.ManagerLiveEngineer
import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.UserSession
import com.lantaservice.intra.data.model.managerPortalViewModelKey
import com.lantaservice.intra.data.network.ManagerPortalClient
import com.lantaservice.intra.ui.manager.LiveFilterChip
import com.lantaservice.intra.ui.manager.filterManagerEngineers
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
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
}
