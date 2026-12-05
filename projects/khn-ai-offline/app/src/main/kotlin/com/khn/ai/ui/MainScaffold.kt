package com.khn.ai.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.khn.ai.AppContainer
import com.khn.ai.R
import com.khn.ai.designsystem.KhnCard
import com.khn.ai.designsystem.KhnColors
import com.khn.ai.designsystem.KhnIcons
import com.khn.ai.designsystem.KhnLogo
import com.khn.ai.designsystem.SectionTitle
import com.khn.ai.designsystem.StatusPill
import com.khn.ai.engine.EngineState
import java.util.Calendar

private data class TopDestination(val route: String, val label: Int, val icon: ImageVector)

private val topDestinations = listOf(
    TopDestination("home", R.string.nav_home, Icons.Filled.Home),
    TopDestination("conversations", R.string.nav_chats, KhnIcons.Chat),
    TopDestination("models", R.string.nav_models, KhnIcons.Chip),
    TopDestination("settings", R.string.nav_settings, Icons.Filled.Settings),
)

fun NavHostController.openTop(route: String) = navigate(route) {
    popUpTo(graph.findStartDestination().id) { saveState = true }
    launchSingleTop = true
    restoreState = true
}

/** Adaptive navigation: bottom bar on phones, rail on tablets / landscape. */
@Composable
fun MainScaffold(container: AppContainer, onRestart: () -> Unit) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    val pending by container.pendingRoute.collectAsStateWithLifecycle()
    LaunchedEffect(pending) {
        pending?.let {
            nav.openTop(it)
            container.pendingRoute.value = null
        }
    }
    NavigationSuiteScaffold(
        navigationSuiteItems = {
            topDestinations.forEach { d ->
                item(
                    selected = route == d.route || (d.route == "conversations" && route?.startsWith("chat/") == true),
                    onClick = { nav.openTop(d.route) },
                    icon = { Icon(d.icon, contentDescription = null) },
                    label = { Text(stringResource(d.label)) },
                )
            }
        },
    ) {
        NavHost(nav, startDestination = "home", modifier = Modifier.fillMaxSize()) {
            composable("home") {
                HomeScreen(
                    container,
                    onNewChat = { nav.navigate("chat/0") },
                    onOpenChat = { id -> nav.navigate("chat/$id") },
                    onOpenModels = { nav.openTop("models") },
                    onSeeAll = { nav.openTop("conversations") },
                )
            }
            composable("conversations") {
                ConversationsScreen(container, onOpen = { id -> nav.navigate("chat/$id") }, onNew = { nav.navigate("chat/0") })
            }
            composable("chat/{id}", arguments = listOf(navArgument("id") { type = NavType.LongType })) { e ->
                ChatScreen(
                    container,
                    conversationId = e.arguments?.getLong("id") ?: 0L,
                    onBack = { nav.popBackStack() },
                    onOpenModels = { nav.openTop("models") },
                )
            }
            composable("models") { ModelsScreen(container, onOpenSettings = { nav.openTop("settings") }) }
            composable("settings") { SettingsScreen(container, onOpenLog = { nav.navigate("security-log") }, onRestart = onRestart) }
            composable("security-log") { SecurityLogScreen(container, onBack = { nav.popBackStack() }) }
        }
    }
}

@Composable
private fun HomeScreen(
    container: AppContainer,
    onNewChat: () -> Unit,
    onOpenChat: (Long) -> Unit,
    onOpenModels: () -> Unit,
    onSeeAll: () -> Unit,
) {
    val engine by container.engine.state.collectAsStateWithLifecycle()
    val models by container.models.models.collectAsStateWithLifecycle(initialValue = null)
    val recent by container.chat.conversations().collectAsStateWithLifecycle(initialValue = emptyList())
    val settings by container.settings.settings.collectAsStateWithLifecycle(initialValue = null)
    val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
    val active = models?.firstOrNull { it.slot == "ACTIVE" }

    Column(
        Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                KhnLogo(size = 56.dp, contentDescription = stringResource(R.string.cd_logo))
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(if (hour in 5..17) R.string.home_greeting_morning else R.string.home_greeting_evening),
                        style = MaterialTheme.typography.headlineMedium,
                    )
                    Text(stringResource(R.string.home_subtitle), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (settings?.internetAllowed == true) {
                    StatusPill(stringResource(R.string.home_internet_on), KhnColors.warn)
                } else {
                    StatusPill(stringResource(R.string.home_offline), KhnColors.ok)
                }
                EngineStatusPill(engine)
            }

            if (models != null && active == null) {
                KhnCard(highlighted = true) {
                    Text(stringResource(R.string.home_no_model_title), style = MaterialTheme.typography.titleMedium)
                    Text(stringResource(R.string.home_no_model_body), color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Button(onClick = onOpenModels) { Text(stringResource(R.string.home_install_model)) }
                }
            } else if (active != null) {
                KhnCard {
                    Text(stringResource(R.string.models_active), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    Text(active.displayName, style = MaterialTheme.typography.titleMedium)
                    Text(
                        listOf(active.sizeLabel, active.quantization, formatBytes(active.sizeBytes)).filter { it.isNotBlank() }.joinToString(" · "),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }

            Button(
                onClick = onNewChat,
                enabled = engine is EngineState.Ready || engine is EngineState.Generating || engine is EngineState.Loading,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Filled.Add, contentDescription = null)
                Spacer(Modifier.size(8.dp))
                Text(stringResource(R.string.home_new_chat))
            }

            if (recent.isNotEmpty()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle(stringResource(R.string.home_recent), Modifier.weight(1f))
                    TextButton(onClick = onSeeAll) { Text(stringResource(R.string.home_see_all)) }
                }
                recent.take(4).forEach { c ->
                    KhnCard(Modifier.clickable { onOpenChat(c.conversation.id) }) {
                        Text(c.conversation.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        c.lastMessage?.let {
                            Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            } else if (active != null) {
                OutlinedButton(onClick = onSeeAll, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.nav_chats)) }
            }
        }
    }
}
