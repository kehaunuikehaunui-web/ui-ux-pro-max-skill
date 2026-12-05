package com.khn.ai.ui

import android.content.ClipData
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.toClipEntry
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.khn.ai.AppContainer
import com.khn.ai.R
import com.khn.ai.data.ChatRepository
import com.khn.ai.data.db.ConversationEntity
import com.khn.ai.data.db.MessageEntity
import com.khn.ai.designsystem.CodeTextStyle
import com.khn.ai.designsystem.KhnCard
import com.khn.ai.designsystem.KhnIcons
import com.khn.ai.designsystem.KhnLogo
import com.khn.ai.engine.ChatRole
import com.khn.ai.engine.ChatTurn
import com.khn.ai.engine.EngineState
import com.khn.ai.engine.GenerationEvent
import com.khn.ai.engine.GenerationRequest
import com.khn.ai.security.SecurityEventType
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// ------------------------------------------------------------------------------------ view model

@OptIn(ExperimentalCoroutinesApi::class)
class ChatViewModel(private val c: AppContainer, initialId: Long) : ViewModel() {
    private val conversationId = MutableStateFlow(initialId.takeIf { it > 0 })

    val conversation: StateFlow<ConversationEntity?> = conversationId
        .flatMapLatest { id -> if (id == null) flowOf(null) else c.chat.conversation(id) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val messages: StateFlow<List<MessageEntity>> = conversationId
        .flatMapLatest { id -> if (id == null) flowOf(emptyList()) else c.chat.messages(id) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** Text being generated, shown before it is saved. */
    data class Live(val messageId: Long, val content: String, val reasoning: String)

    private val _live = MutableStateFlow<Live?>(null)
    val live: StateFlow<Live?> = _live.asStateFlow()
    private val _generating = MutableStateFlow(false)
    val generating: StateFlow<Boolean> = _generating.asStateFlow()
    private val _dropped = MutableStateFlow(0)
    val dropped: StateFlow<Int> = _dropped.asStateFlow()
    val thinking = MutableStateFlow(false)
    private var job: Job? = null

    init {
        viewModelScope.launch { thinking.value = c.models.runtimeConfig().enableThinking }
    }

    fun send(text: String, systemPrompt: String, untitled: String) {
        val clean = text.trim()
        if (clean.isEmpty() || job?.isActive == true) return
        job = viewModelScope.launch {
            val id = conversationId.value
                ?: c.chat.createConversation(ChatRepository.titleFrom(clean).ifEmpty { untitled }).also { conversationId.value = it }
            c.chat.addUserMessage(id, clean)
            generate(id, systemPrompt)
        }
    }

    /** Replaces the last answer by a new one. */
    fun regenerate(systemPrompt: String) {
        val id = conversationId.value ?: return
        if (job?.isActive == true) return
        job = viewModelScope.launch {
            val last = c.chat.messageList(id).lastOrNull()
            if (last?.role == MessageEntity.ROLE_ASSISTANT) c.chat.deleteMessage(last.id)
            generate(id, systemPrompt)
        }
    }

    fun stop() = c.engine.cancel()

    fun rename(title: String) {
        val id = conversationId.value ?: return
        if (title.isNotBlank()) viewModelScope.launch { c.chat.rename(id, title) }
    }

    fun delete(onDone: () -> Unit) {
        val id = conversationId.value ?: return onDone()
        viewModelScope.launch {
            job?.cancel()
            c.chat.delete(id)
            onDone()
        }
    }

    fun currentId(): Long? = conversationId.value

    private suspend fun generate(id: Long, systemPrompt: String) {
        val cfg = c.models.runtimeConfig()
        val history = c.chat.messageList(id)
        val turns = buildList {
            add(ChatTurn(ChatRole.SYSTEM, systemPrompt))
            history.filter { it.content.isNotBlank() && it.status != MessageEntity.STATUS_ERROR }.forEach {
                add(ChatTurn(if (it.role == MessageEntity.ROLE_USER) ChatRole.USER else ChatRole.ASSISTANT, it.content))
            }
        }
        val modelName = when (val s = c.engine.state.value) {
            is EngineState.Ready -> s.info.name
            is EngineState.Generating -> s.info.name
            else -> ""
        }
        var msg = c.chat.startAssistantMessage(id, modelName)
        val content = StringBuilder()
        val reasoning = StringBuilder()
        _generating.value = true
        _dropped.value = 0
        _live.value = Live(msg.id, "", "")
        var lastSave = System.currentTimeMillis()
        try {
            val request = GenerationRequest(turns, enableThinking = thinking.value, maxTokens = cfg.maxTokens, sampling = cfg.sampling)
            c.engine.generate(request).collect { event ->
                when (event) {
                    is GenerationEvent.Piece -> {
                        if (event.reasoning) reasoning.append(event.text) else content.append(event.text)
                        _live.value = Live(msg.id, content.toString(), reasoning.toString())
                        val now = System.currentTimeMillis()
                        if (now - lastSave > 2_000) {
                            c.chat.updateMessage(msg.copy(content = content.toString(), reasoning = reasoning.toString()))
                            lastSave = now
                        }
                    }
                    is GenerationEvent.Completed -> {
                        val r = event.result
                        msg = msg.copy(
                            content = r.content.ifEmpty { content.toString() },
                            reasoning = r.reasoning.ifEmpty { reasoning.toString() },
                            status = when {
                                r.cancelled -> MessageEntity.STATUS_CANCELLED
                                r.truncated -> MessageEntity.STATUS_TRUNCATED
                                else -> MessageEntity.STATUS_DONE
                            },
                        )
                        _dropped.value = r.droppedMessages
                    }
                    is GenerationEvent.Failed -> msg = msg.copy(
                        content = content.toString(),
                        reasoning = reasoning.toString(),
                        status = MessageEntity.STATUS_ERROR,
                        error = event.message,
                    )
                }
            }
            if (msg.status == MessageEntity.STATUS_STREAMING) {
                msg = msg.copy(content = content.toString(), reasoning = reasoning.toString(), status = MessageEntity.STATUS_CANCELLED)
            }
        } catch (e: CancellationException) {
            msg = msg.copy(content = content.toString(), reasoning = reasoning.toString(), status = MessageEntity.STATUS_CANCELLED)
            throw e
        } finally {
            withContext(NonCancellable) { c.chat.updateMessage(msg) }
            _live.value = null
            _generating.value = false
        }
    }
}

class ConversationsViewModel(private val c: AppContainer) : ViewModel() {
    val query = MutableStateFlow("")

    @OptIn(ExperimentalCoroutinesApi::class)
    val conversations = query.flatMapLatest { c.chat.conversations(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    fun rename(id: Long, title: String) = viewModelScope.launch { c.chat.rename(id, title) }
    fun delete(id: Long) = viewModelScope.launch { c.chat.delete(id) }
}

// ------------------------------------------------------------------------------------ export

enum class ExportFormat(val mime: String, val extension: String) { JSON("application/json", "json"), MARKDOWN("text/markdown", "md") }

/** Exports through the system file picker (the user chooses where the file goes). */
@Composable
fun rememberExporter(container: AppContainer, ids: () -> List<Long>?): (ExportFormat) -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val you = stringResource(R.string.chat_you)
    val assistant = stringResource(R.string.assistant_name)
    var pending by remember { mutableStateOf(ExportFormat.JSON) }
    fun write(uri: Uri?) {
        uri ?: return
        val format = pending
        scope.launch {
            val result = runCatching {
                withContext(Dispatchers.IO) {
                    context.contentResolver.openOutputStream(uri, "wt")!!.use { out ->
                        when (format) {
                            ExportFormat.JSON -> container.chat.exportJson(out, ids())
                            ExportFormat.MARKDOWN -> container.chat.exportMarkdown(out, ids(), you, assistant)
                        }
                    }
                }
            }
            result.onSuccess { n ->
                container.recordEvent(SecurityEventType.DATA_EXPORTED, "$n ${format.extension}")
                toast(context, context.getString(R.string.export_done, n))
            }.onFailure { toast(context, context.getString(R.string.export_failed, it.message ?: "")) }
        }
    }
    val jsonLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(ExportFormat.JSON.mime)) { write(it) }
    val mdLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(ExportFormat.MARKDOWN.mime)) { write(it) }
    return { format ->
        pending = format
        val name = "khn-ai-${ChatRepository.iso(System.currentTimeMillis()).take(10)}.${format.extension}"
        when (format) {
            ExportFormat.JSON -> jsonLauncher.launch(name)
            ExportFormat.MARKDOWN -> mdLauncher.launch(name)
        }
    }
}

fun toast(context: Context, text: String) = Toast.makeText(context, text, Toast.LENGTH_LONG).show()

// ------------------------------------------------------------------------------------ list

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConversationsScreen(container: AppContainer, onOpen: (Long) -> Unit, onNew: () -> Unit) {
    val vm: ConversationsViewModel = viewModel { ConversationsViewModel(container) }
    val list by vm.conversations.collectAsStateWithLifecycle()
    val query by vm.query.collectAsStateWithLifecycle()
    val export = rememberExporter(container) { null }
    var menu by remember { mutableStateOf(false) }
    var renaming by remember { mutableStateOf<ConversationEntity?>(null) }
    var deleting by remember { mutableStateOf<ConversationEntity?>(null) }

    Scaffold(
        containerColor = Color.Transparent,
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.chats_title)) },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent),
                actions = {
                    IconButton(onClick = { menu = true }) { Icon(Icons.Filled.MoreVert, stringResource(R.string.chat_more)) }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(text = { Text(stringResource(R.string.chats_export_json)) }, onClick = { menu = false; export(ExportFormat.JSON) })
                        DropdownMenuItem(text = { Text(stringResource(R.string.chats_export_md)) }, onClick = { menu = false; export(ExportFormat.MARKDOWN) })
                    }
                },
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onNew,
                icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                text = { Text(stringResource(R.string.home_new_chat)) },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().padding(horizontal = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            OutlinedTextField(
                value = query,
                onValueChange = { vm.query.value = it },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                placeholder = { Text(stringResource(R.string.chats_search)) },
                singleLine = true,
                modifier = Modifier.widthIn(max = 720.dp).fillMaxWidth(),
            )
            val items = list
            when {
                items == null -> Unit
                items.isEmpty() -> Text(
                    stringResource(if (query.isBlank()) R.string.chats_empty else R.string.chats_no_result),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(32.dp),
                )
                else -> LazyColumn(
                    Modifier.widthIn(max = 720.dp).fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 12.dp, horizontal = 0.dp),
                ) {
                    items(items, key = { it.conversation.id }) { s ->
                        var itemMenu by remember { mutableStateOf(false) }
                        KhnCard(Modifier.clickable { onOpen(s.conversation.id) }) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(s.conversation.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    s.lastMessage?.let {
                                        Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    }
                                    Text(stringResource(R.string.chats_messages, s.messageCount), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.tertiary)
                                }
                                Box {
                                    IconButton(onClick = { itemMenu = true }) { Icon(Icons.Filled.MoreVert, stringResource(R.string.chat_more)) }
                                    DropdownMenu(expanded = itemMenu, onDismissRequest = { itemMenu = false }) {
                                        DropdownMenuItem(text = { Text(stringResource(R.string.action_rename)) }, onClick = { itemMenu = false; renaming = s.conversation })
                                        DropdownMenuItem(text = { Text(stringResource(R.string.action_delete)) }, onClick = { itemMenu = false; deleting = s.conversation })
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    renaming?.let { conv -> RenameDialog(conv.title, onRename = { vm.rename(conv.id, it) }, onDismiss = { renaming = null }) }
    deleting?.let { conv ->
        ConfirmDialog(
            title = stringResource(R.string.chats_delete_title),
            text = stringResource(R.string.chats_delete_body),
            confirmLabel = stringResource(R.string.action_delete),
            destructive = true,
            onConfirm = { vm.delete(conv.id) },
            onDismiss = { deleting = null },
        )
    }
}

@Composable
fun RenameDialog(initial: String, onRename: (String) -> Unit, onDismiss: () -> Unit) {
    var text by rememberSaveable { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.action_rename)) },
        text = { OutlinedTextField(value = text, onValueChange = { text = it.take(ChatRepository.MAX_TITLE) }, singleLine = true) },
        confirmButton = {
            TextButton(onClick = { onRename(text); onDismiss() }, enabled = text.isNotBlank()) { Text(stringResource(R.string.action_save)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

// ------------------------------------------------------------------------------------ chat

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(container: AppContainer, conversationId: Long, onBack: () -> Unit, onOpenModels: () -> Unit) {
    val vm: ChatViewModel = viewModel(key = "chat-$conversationId") { ChatViewModel(container, conversationId) }
    val conversation by vm.conversation.collectAsStateWithLifecycle()
    val messages by vm.messages.collectAsStateWithLifecycle()
    val live by vm.live.collectAsStateWithLifecycle()
    val generating by vm.generating.collectAsStateWithLifecycle()
    val dropped by vm.dropped.collectAsStateWithLifecycle()
    val thinking by vm.thinking.collectAsStateWithLifecycle()
    val engine by container.engine.state.collectAsStateWithLifecycle()
    val systemPrompt = stringResource(R.string.system_prompt)
    val untitled = stringResource(R.string.chat_untitled)
    var input by rememberSaveable { mutableStateOf("") }
    var menu by remember { mutableStateOf(false) }
    var renaming by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()
    val export = rememberExporter(container) { vm.currentId()?.let { listOf(it) } }
    val canSend = !generating && (engine is EngineState.Ready || engine is EngineState.Loading)

    LaunchedEffect(messages.size, live?.content?.length, live?.reasoning?.length) {
        val last = messages.size - 1
        if (last >= 0) listState.animateScrollToItem(last)
    }

    Scaffold(
        containerColor = Color.Transparent,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent),
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.action_back)) }
                },
                title = {
                    Text(conversation?.title ?: untitled, maxLines = 1, overflow = TextOverflow.Ellipsis)
                },
                actions = {
                    IconButton(onClick = { menu = true }) { Icon(Icons.Filled.MoreVert, stringResource(R.string.chat_more)) }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(
                            text = { Text(stringResource(R.string.chat_thinking)) },
                            leadingIcon = { Checkbox(checked = thinking, onCheckedChange = null) },
                            onClick = { vm.thinking.value = !thinking },
                        )
                        if (conversation != null) {
                            DropdownMenuItem(text = { Text(stringResource(R.string.action_rename)) }, onClick = { menu = false; renaming = true })
                            DropdownMenuItem(text = { Text(stringResource(R.string.chats_export_json)) }, onClick = { menu = false; export(ExportFormat.JSON) })
                            DropdownMenuItem(text = { Text(stringResource(R.string.chats_export_md)) }, onClick = { menu = false; export(ExportFormat.MARKDOWN) })
                            DropdownMenuItem(text = { Text(stringResource(R.string.action_delete)) }, onClick = { menu = false; deleting = true })
                        }
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().imePadding(), horizontalAlignment = Alignment.CenterHorizontally) {
            if (engine !is EngineState.Ready && engine !is EngineState.Generating) {
                Row(
                    Modifier.widthIn(max = 760.dp).fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    EngineStatusPill(engine, Modifier.weight(1f, fill = false))
                    Spacer(Modifier.weight(1f))
                    if (engine is EngineState.Idle || engine is EngineState.Failed) {
                        TextButton(onClick = onOpenModels) { Text(stringResource(R.string.nav_models)) }
                    }
                }
            }
            if (thinking) {
                Text(
                    stringResource(R.string.chat_thinking_hint),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.tertiary,
                    modifier = Modifier.widthIn(max = 760.dp).padding(horizontal = 20.dp),
                )
            }
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
                if (messages.isEmpty()) {
                    EmptyChat(engine)
                } else {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.widthIn(max = 760.dp).fillMaxSize(),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        items(messages, key = { it.id }) { m ->
                            val l = live?.takeIf { it.messageId == m.id }
                            MessageBubble(
                                message = m,
                                liveContent = l?.content,
                                liveReasoning = l?.reasoning,
                                isLast = m.id == messages.last().id,
                                canRegenerate = !generating && canSend,
                                onRegenerate = { vm.regenerate(systemPrompt) },
                            )
                        }
                        if (dropped > 0) {
                            item {
                                Text(
                                    stringResource(R.string.chat_context_dropped, dropped),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.tertiary,
                                )
                            }
                        }
                    }
                }
            }
            Row(
                Modifier.widthIn(max = 760.dp).fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = input,
                    onValueChange = { input = it },
                    placeholder = { Text(stringResource(R.string.chat_input_hint)) },
                    maxLines = 6,
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.weight(1f),
                )
                if (generating) {
                    FilledIconButton(onClick = { vm.stop() }, modifier = Modifier.size(52.dp)) {
                        Icon(KhnIcons.Stop, contentDescription = stringResource(R.string.chat_stop))
                    }
                } else {
                    FilledIconButton(
                        onClick = {
                            vm.send(input, systemPrompt, untitled)
                            input = ""
                        },
                        enabled = canSend && input.isNotBlank(),
                        modifier = Modifier.size(52.dp),
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = stringResource(R.string.chat_send))
                    }
                }
            }
        }
    }
    if (renaming) RenameDialog(conversation?.title.orEmpty(), onRename = vm::rename, onDismiss = { renaming = false })
    if (deleting) {
        ConfirmDialog(
            title = stringResource(R.string.chats_delete_title),
            text = stringResource(R.string.chats_delete_body),
            confirmLabel = stringResource(R.string.action_delete),
            destructive = true,
            onConfirm = { vm.delete(onBack) },
            onDismiss = { deleting = false },
        )
    }
}

@Composable
private fun EmptyChat(engine: EngineState) {
    Column(
        Modifier.widthIn(max = 520.dp).fillMaxWidth().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Spacer(Modifier.size(24.dp))
        KhnLogo(size = 88.dp)
        Text(stringResource(R.string.chat_empty_title), style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
        Text(
            stringResource(if (engine is EngineState.Idle || engine is EngineState.Failed) R.string.chat_no_model else R.string.chat_empty_body),
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun MessageBubble(
    message: MessageEntity,
    liveContent: String?,
    liveReasoning: String?,
    isLast: Boolean,
    canRegenerate: Boolean,
    onRegenerate: () -> Unit,
) {
    val isUser = message.role == MessageEntity.ROLE_USER
    val content = liveContent ?: message.content
    val reasoning = liveReasoning ?: message.reasoning
    val clipboard = LocalClipboard.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val copied = stringResource(R.string.copied)
    var showReasoning by rememberSaveable(message.id) { mutableStateOf(false) }
    val scheme = MaterialTheme.colorScheme
    Column(
        Modifier.fillMaxWidth(),
        horizontalAlignment = if (isUser) Alignment.End else Alignment.Start,
    ) {
        Surface(
            color = if (isUser) scheme.primaryContainer else scheme.surfaceContainer,
            shape = RoundedCornerShape(
                topStart = 20.dp, topEnd = 20.dp,
                bottomStart = if (isUser) 20.dp else 6.dp, bottomEnd = if (isUser) 6.dp else 20.dp,
            ),
            modifier = Modifier.widthIn(max = 620.dp),
        ) {
            Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (!isUser && reasoning.isNotBlank()) {
                    Text(
                        stringResource(if (showReasoning) R.string.chat_hide_reasoning else R.string.chat_show_reasoning),
                        style = MaterialTheme.typography.labelMedium,
                        color = scheme.primary,
                        modifier = Modifier.clickable { showReasoning = !showReasoning },
                    )
                    if (showReasoning) {
                        Text(reasoning.trim(), style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
                    }
                }
                if (content.isBlank() && message.status == MessageEntity.STATUS_STREAMING) {
                    Text("…", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                } else {
                    SelectionContainer { RichText(content.trim()) }
                }
                when (message.status) {
                    MessageEntity.STATUS_CANCELLED -> StatusNote(stringResource(R.string.chat_stopped))
                    MessageEntity.STATUS_TRUNCATED -> StatusNote(stringResource(R.string.chat_truncated))
                    MessageEntity.STATUS_ERROR -> StatusNote(stringResource(R.string.chat_error, message.error), scheme.error)
                }
            }
        }
        if (!isUser && message.status != MessageEntity.STATUS_STREAMING) {
            Row {
                IconButton(onClick = {
                    scope.launch { clipboard.setClipEntry(ClipData.newPlainText("KHN AI", content).toClipEntry()) }
                    toast(context, copied)
                }) { Icon(KhnIcons.Copy, contentDescription = stringResource(R.string.action_copy), modifier = Modifier.size(18.dp)) }
                if (isLast && canRegenerate) {
                    IconButton(onClick = onRegenerate) {
                        Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.chat_regenerate), modifier = Modifier.size(20.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusNote(text: String, color: Color = MaterialTheme.colorScheme.tertiary) {
    Text(text, style = MaterialTheme.typography.labelSmall, color = color)
}

/** Minimal Markdown: ``` code blocks, **bold** and `inline code`. */
@Composable
private fun RichText(text: String) {
    val parts = remember(text) { text.split("```") }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        parts.forEachIndexed { i, part ->
            if (i % 2 == 1) {
                val code = part.substringAfter('\n', part).trimEnd()
                Surface(color = MaterialTheme.colorScheme.surfaceContainerLowest, shape = RoundedCornerShape(10.dp)) {
                    Text(
                        code,
                        style = CodeTextStyle,
                        modifier = Modifier
                            .horizontalScroll(rememberScrollState())
                            .padding(10.dp),
                    )
                }
            } else if (part.isNotBlank()) {
                Text(inlineMarkdown(part.trim('\n')), style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}

private fun inlineMarkdown(text: String): AnnotatedString = buildAnnotatedString {
    var i = 0
    while (i < text.length) {
        when {
            text.startsWith("**", i) -> {
                val end = text.indexOf("**", i + 2)
                if (end > i + 2) {
                    withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(text, i + 2, end) }
                    i = end + 2
                } else {
                    append("**"); i += 2
                }
            }
            text[i] == '`' -> {
                val end = text.indexOf('`', i + 1)
                if (end > i + 1) {
                    withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = Color(0x22888888))) { append(text, i + 1, end) }
                    i = end + 1
                } else {
                    append('`'); i++
                }
            }
            else -> {
                append(text[i]); i++
            }
        }
    }
}
