package com.khn.ai.data.db

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Embedded
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.Update
import kotlinx.coroutines.flow.Flow
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory

@Entity(tableName = "conversations")
data class ConversationEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val title: String,
    val createdAt: Long,
    val updatedAt: Long,
)

@Entity(
    tableName = "messages",
    foreignKeys = [
        ForeignKey(
            entity = ConversationEntity::class,
            parentColumns = ["id"],
            childColumns = ["conversationId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index("conversationId")],
)
data class MessageEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val conversationId: Long,
    val role: String,
    val content: String,
    val reasoning: String = "",
    val createdAt: Long,
    val status: String = STATUS_DONE,
    val error: String = "",
    val modelName: String = "",
) {
    companion object {
        const val ROLE_USER = "user"
        const val ROLE_ASSISTANT = "assistant"
        const val STATUS_DONE = "done"
        const val STATUS_STREAMING = "streaming"
        const val STATUS_CANCELLED = "cancelled"
        const val STATUS_TRUNCATED = "truncated"
        const val STATUS_ERROR = "error"
    }
}

data class ConversationSummary(
    @Embedded val conversation: ConversationEntity,
    val lastMessage: String?,
    val messageCount: Int,
)

@Entity(tableName = "models")
data class InstalledModelEntity(
    @PrimaryKey val sha256: String,
    val displayName: String,
    val fileName: String,
    val sizeBytes: Long,
    val architecture: String,
    val quantization: String,
    val sizeLabel: String,
    val license: String,
    val source: String,
    val installedAt: Long,
    val slot: String,
    val catalogId: String = "",
) {
    companion object {
        const val SLOT_ACTIVE = "ACTIVE"
        const val SLOT_PREVIOUS = "PREVIOUS"
        const val SLOT_INACTIVE = "INACTIVE"
        const val SOURCE_BUNDLED = "bundled"
        const val SOURCE_IMPORTED = "imported"
        const val SOURCE_DOWNLOADED = "downloaded"
    }
}

@Entity(tableName = "security_events", indices = [Index("timestamp")])
data class SecurityEventEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val type: String,
    val timestamp: Long,
    val detail: String = "",
)

private const val SUMMARY_SELECT = """
    SELECT c.*,
      (SELECT m.content FROM messages m WHERE m.conversationId = c.id ORDER BY m.id DESC LIMIT 1) AS lastMessage,
      (SELECT COUNT(*) FROM messages m WHERE m.conversationId = c.id) AS messageCount
    FROM conversations c
"""

@Dao
interface ChatDao {
    @Query("$SUMMARY_SELECT ORDER BY c.updatedAt DESC")
    fun observeSummaries(): Flow<List<ConversationSummary>>

    @Query(
        "$SUMMARY_SELECT WHERE c.title LIKE '%' || :query || '%' OR EXISTS (SELECT 1 FROM messages m " +
            "WHERE m.conversationId = c.id AND m.content LIKE '%' || :query || '%') ORDER BY c.updatedAt DESC",
    )
    fun search(query: String): Flow<List<ConversationSummary>>

    @Query("SELECT * FROM conversations WHERE id = :id")
    fun observeConversation(id: Long): Flow<ConversationEntity?>

    @Query("SELECT * FROM conversations WHERE id = :id")
    suspend fun conversation(id: Long): ConversationEntity?

    @Query("SELECT * FROM conversations ORDER BY updatedAt DESC")
    suspend fun allConversations(): List<ConversationEntity>

    @Insert
    suspend fun insertConversation(conversation: ConversationEntity): Long

    @Query("UPDATE conversations SET title = :title WHERE id = :id")
    suspend fun rename(id: Long, title: String)

    @Query("UPDATE conversations SET updatedAt = :now WHERE id = :id")
    suspend fun touch(id: Long, now: Long)

    @Query("DELETE FROM conversations WHERE id = :id")
    suspend fun deleteConversation(id: Long)

    @Query("DELETE FROM conversations")
    suspend fun deleteAllConversations()

    @Query("SELECT * FROM messages WHERE conversationId = :conversationId ORDER BY id")
    fun observeMessages(conversationId: Long): Flow<List<MessageEntity>>

    @Query("SELECT * FROM messages WHERE conversationId = :conversationId ORDER BY id")
    suspend fun messages(conversationId: Long): List<MessageEntity>

    @Insert
    suspend fun insertMessage(message: MessageEntity): Long

    @Update
    suspend fun updateMessage(message: MessageEntity)

    @Query("DELETE FROM messages WHERE id = :id")
    suspend fun deleteMessage(id: Long)

    /** Answers left "streaming" by a crash or a killed process. */
    @Query("UPDATE messages SET status = 'cancelled' WHERE status = 'streaming'")
    suspend fun closeInterruptedMessages(): Int
}

@Dao
interface ModelDao {
    @Query("SELECT * FROM models ORDER BY CASE slot WHEN 'ACTIVE' THEN 0 WHEN 'PREVIOUS' THEN 1 ELSE 2 END, installedAt DESC")
    fun observeAll(): Flow<List<InstalledModelEntity>>

    @Query("SELECT * FROM models")
    suspend fun all(): List<InstalledModelEntity>

    @Query("SELECT * FROM models WHERE sha256 = :sha256")
    suspend fun get(sha256: String): InstalledModelEntity?

    @Query("SELECT * FROM models WHERE slot = :slot LIMIT 1")
    suspend fun bySlot(slot: String): InstalledModelEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(model: InstalledModelEntity)

    @Query("UPDATE models SET slot = :slot WHERE sha256 = :sha256")
    suspend fun setSlot(sha256: String, slot: String)

    @Query("DELETE FROM models WHERE sha256 = :sha256")
    suspend fun delete(sha256: String)

    /** Makes [activeSha] the only ACTIVE model and [previousSha] (if any) the rollback slot. */
    @Transaction
    suspend fun assignSlots(activeSha: String, previousSha: String?) {
        for (m in all()) {
            val slot = when (m.sha256) {
                activeSha -> InstalledModelEntity.SLOT_ACTIVE
                previousSha -> InstalledModelEntity.SLOT_PREVIOUS
                else -> InstalledModelEntity.SLOT_INACTIVE
            }
            if (slot != m.slot) setSlot(m.sha256, slot)
        }
    }
}

@Dao
interface SecurityEventDao {
    @Query("SELECT * FROM security_events ORDER BY timestamp DESC, id DESC LIMIT :limit")
    fun observeRecent(limit: Int): Flow<List<SecurityEventEntity>>

    @Insert
    suspend fun insertAll(events: List<SecurityEventEntity>)

    @Query("DELETE FROM security_events")
    suspend fun clear()

    /** Keeps the access history bounded. */
    @Query("DELETE FROM security_events WHERE id NOT IN (SELECT id FROM security_events ORDER BY timestamp DESC, id DESC LIMIT :keep)")
    suspend fun trim(keep: Int)
}

@Database(
    entities = [ConversationEntity::class, MessageEntity::class, InstalledModelEntity::class, SecurityEventEntity::class],
    version = 1,
    exportSchema = true,
)
abstract class KhnDatabase : RoomDatabase() {
    abstract fun chatDao(): ChatDao
    abstract fun modelDao(): ModelDao
    abstract fun securityEventDao(): SecurityEventDao

    companion object {
        const val NAME = "khn.db"

        /**
         * Opens the SQLCipher database with the 256-bit key held by the vault. The key is passed in
         * SQLCipher's raw-key form (x'…'): it is already random, so no extra key derivation is needed.
         * Fails immediately (wrong key, corrupted file) instead of at the first query.
         */
        fun openEncrypted(context: Context, key: ByteArray): KhnDatabase {
            System.loadLibrary("sqlcipher")
            val hex = key.joinToString("") { "%02x".format(it) }
            val passphrase = "x'$hex'".toByteArray(Charsets.US_ASCII)
            val db = Room.databaseBuilder(context.applicationContext, KhnDatabase::class.java, NAME)
                .openHelperFactory(SupportOpenHelperFactory(passphrase))
                .build()
            try {
                db.openHelper.writableDatabase
            } catch (e: Exception) {
                db.close()
                throw e
            }
            // The passphrase array is kept by the connection pool (new connections reuse it): not wiped.
            return db
        }

        fun deleteFiles(context: Context) {
            context.deleteDatabase(NAME)
        }
    }
}
