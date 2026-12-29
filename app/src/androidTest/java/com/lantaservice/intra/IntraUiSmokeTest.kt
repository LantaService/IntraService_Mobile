package com.lantaservice.intra

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Description
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.lantaservice.intra.ui.components.AboutAndPrivacyDialog
import com.lantaservice.intra.ui.components.PrivacyConsentRow
import com.lantaservice.intra.ui.detail.StatusCheckIconBadge
import com.lantaservice.intra.ui.detail.StatusIconTone
import com.lantaservice.intra.ui.manager.ManagerPortalBottomBar
import com.lantaservice.intra.ui.manager.ManagerPortalTab
import com.lantaservice.intra.ui.theme.IntraTheme
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class IntraUiSmokeTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun privacyConsentRowTogglesAndOpensPolicyDialog() {
        var accepted by mutableStateOf(false)
        var openedDialog = false

        composeRule.setContent {
            IntraTheme {
                PrivacyConsentRow(
                    accepted = accepted,
                    enabled = true,
                    onAcceptedChange = { accepted = it },
                    onOpenPolicyDialog = { openedDialog = true }
                )
            }
        }

        composeRule.onNode(isToggleable()).assertIsOff()
        composeRule.onNode(isToggleable()).performClick()
        composeRule.onNode(isToggleable()).assertIsOn()
        assertTrue(accepted)

        composeRule.onNodeWithText("Политика обработки персональных данных, условия и открытые лицензии")
            .assertIsDisplayed()
            .performClick()
        assertTrue(openedDialog)
    }

    @Test
    fun aboutAndPrivacyDialogRendersPolicyAndSwitchesTheme() {
        var currentTheme by mutableStateOf(StormThemeRegistry.DEFAULT_THEME_ID)
        var currentAccent by mutableStateOf(StormThemeRegistry.DEFAULT_ACCENT_HEX)
        var dismissed = false

        composeRule.setContent {
            IntraTheme(themeId = currentTheme, accentHex = currentAccent) {
                AboutAndPrivacyDialog(
                    themeMode = currentTheme,
                    onThemeModeChange = { currentTheme = it },
                    accentHex = currentAccent,
                    onAccentHexChange = { currentAccent = it },
                    onDismiss = { dismissed = true }
                )
            }
        }

        composeRule.onNodeWithText("Настройки, 152-ФЗ и о приложении").assertIsDisplayed()
        composeRule.onNodeWithText("STORM NIGHT").performClick()
        assertTrue(currentTheme == "t02")

        composeRule.onNodeWithText("Закрыть").performClick()
        assertTrue(dismissed)
    }

    @Test
    fun managerPortalBottomBarKeepsCompactFixedHeight() {
        var selected by mutableStateOf(ManagerPortalTab.ENGINEERS)

        composeRule.setContent {
            IntraTheme {
                Box(modifier = Modifier.fillMaxSize()) {
                    Box(modifier = Modifier.align(Alignment.BottomCenter)) {
                        ManagerPortalBottomBar(
                            selectedTab = selected,
                            onSelectTab = { selected = it }
                        )
                    }
                }
            }
        }

        val engineersNode = composeRule.onNodeWithText("Инженеры").assertIsDisplayed()
        composeRule.onNodeWithText("Карта").assertIsDisplayed()
        val statsNode = composeRule.onNodeWithText("Статистика").assertIsDisplayed()
        val routesNode = composeRule.onNodeWithText("Маршруты").assertIsDisplayed()
        val bounds = engineersNode.getUnclippedBoundsInRoot()
        val heightDp = bounds.bottom - bounds.top
        assertTrue("Bottom nav item must stay compact (<= 56.dp), got $heightDp", heightDp <= 56.dp)

        statsNode.performClick()
        assertTrue(selected == ManagerPortalTab.STATS)
        routesNode.performClick()
        assertTrue(selected == ManagerPortalTab.GEO_HISTORY)
    }

    @Test
    fun statusCheckIconBadgeMeetsMinimum48DpTouchTarget() {
        var clicked = false

        composeRule.setContent {
            IntraTheme {
                StatusCheckIconBadge(
                    icon = Icons.Rounded.Description,
                    contentDescription = "АВР",
                    tone = StatusIconTone.GREEN,
                    selected = false,
                    onClick = { clicked = true }
                )
            }
        }

        composeRule.onNodeWithContentDescription("АВР")
            .assertWidthIsAtLeast(48.dp)
            .assertHeightIsAtLeast(48.dp)
            .performClick()
        assertTrue(clicked)
    }
}
