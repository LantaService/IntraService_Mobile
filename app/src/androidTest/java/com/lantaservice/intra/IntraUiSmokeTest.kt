package com.lantaservice.intra

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Description
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.lantaservice.intra.data.storage.SecureSessionStorage
import com.lantaservice.intra.ui.components.AboutAndPrivacyDialog
import com.lantaservice.intra.ui.components.PrivacyConsentRow
import com.lantaservice.intra.ui.detail.StatusCheckIconBadge
import com.lantaservice.intra.ui.detail.StatusIconTone
import com.lantaservice.intra.ui.theme.IntraTheme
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

        composeRule.onNodeWithText("Политика ПДн, условия и лицензии OSS")
            .assertIsDisplayed()
            .performClick()
        assertTrue(openedDialog)
    }

    @Test
    fun aboutAndPrivacyDialogRendersPolicyAndSwitchesTheme() {
        var currentTheme by mutableStateOf(SecureSessionStorage.THEME_MODE_LIGHT)
        var dismissed = false

        composeRule.setContent {
            IntraTheme {
                AboutAndPrivacyDialog(
                    themeMode = currentTheme,
                    onThemeModeChange = { currentTheme = it },
                    onDismiss = { dismissed = true }
                )
            }
        }

        composeRule.onNodeWithText("О приложении, ПДн и лицензии OSS").assertIsDisplayed()
        composeRule.onNodeWithText("Тёмная").performClick()
        assertTrue(currentTheme == SecureSessionStorage.THEME_MODE_DARK)

        composeRule.onNodeWithText("Закрыть").performClick()
        assertTrue(dismissed)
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
