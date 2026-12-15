package com.lantaservice.intra

import com.lantaservice.intra.data.model.ManagerPortalHelper
import com.lantaservice.intra.data.model.UserSession
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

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

        val engineer = base.copy(role = ManagerPortalHelper.ROLE_ENGINEER, workspaceMode = ManagerPortalHelper.MODE_ENGINEER)
        assertFalse(engineer.isManagerRole)
        assertFalse(engineer.isAdminRole)
        assertFalse(engineer.shouldOpenManagerPortal)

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
}
