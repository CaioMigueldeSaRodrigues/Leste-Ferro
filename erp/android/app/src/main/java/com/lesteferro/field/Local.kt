package com.lesteferro.field

import android.content.Context
import androidx.room.*
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "diary_queue")
data class PendingDiary(
    @PrimaryKey val id: String,
    val tenant: String, val owner: String, val orderId: String,
    val date: String, val location: String, val work: String, val incidents: String,
    val latitude: Double?, val longitude: Double?, val acceptedBy: String?,
    val photoPath: String?, val signaturePath: String?, val assetTag: String?,
    val checklistJson: String = "[]",
    val state: String = "PENDENTE", val error: String? = null
)
@Entity(tableName = "cached_orders", primaryKeys = ["id","tenant","owner"])
data class LocalOrder(val id: String,val tenant: String,val owner: String,val code: String,val title: String)
@Entity(tableName="field_options",primaryKeys=["id","tenant","owner","kind"])
data class FieldOption(val id:String,val tenant:String,val owner:String,val kind:String,val label:String,val orderId:String="",val unit:String="",val progress:Double?=null,val due:String?=null)
@Entity(tableName="time_queue")
data class PendingTime(@PrimaryKey val id:String,val tenant:String,val owner:String,val orderId:String,val fabricationId:String,val workerId:String,val equipmentId:String?,val day:String,val hours:Double,val machineHours:Double,val quantity:Double,val finalKg:Double,val reworkHours:Double,val notes:String,val state:String="PENDENTE",val error:String?=null)
@Dao
interface FieldDao {
    @Insert(onConflict = OnConflictStrategy.ABORT) suspend fun enqueue(diary: PendingDiary)
    @Query("SELECT * FROM diary_queue WHERE tenant=:tenant AND owner=:owner ORDER BY date DESC") fun observe(tenant:String,owner:String):Flow<List<PendingDiary>>
    @Query("SELECT * FROM diary_queue WHERE tenant=:tenant AND owner=:owner AND state IN ('PENDENTE','REPETIR')") suspend fun pending(tenant:String,owner:String):List<PendingDiary>
    @Query("UPDATE diary_queue SET state=:state,error=:error WHERE id=:id") suspend fun mark(id:String,state:String,error:String?)
    @Query("SELECT * FROM cached_orders WHERE tenant=:tenant AND owner=:owner ORDER BY code") fun orders(tenant:String,owner:String):Flow<List<LocalOrder>>
    @Query("DELETE FROM cached_orders WHERE tenant=:tenant AND owner=:owner") suspend fun clearOrders(tenant:String,owner:String)
    @Insert(onConflict=OnConflictStrategy.REPLACE) suspend fun putOrders(rows:List<LocalOrder>)
    @Query("SELECT * FROM field_options WHERE tenant=:tenant AND owner=:owner ORDER BY label") fun options(tenant:String,owner:String):Flow<List<FieldOption>>
    @Query("DELETE FROM field_options WHERE tenant=:tenant AND owner=:owner") suspend fun clearOptions(tenant:String,owner:String)
    @Insert(onConflict=OnConflictStrategy.REPLACE) suspend fun putOptions(rows:List<FieldOption>)
    @Transaction suspend fun replaceOptions(tenant:String,owner:String,rows:List<FieldOption>){clearOptions(tenant,owner);putOptions(rows)}
    @Insert(onConflict=OnConflictStrategy.ABORT) suspend fun enqueueTime(row:PendingTime)
    @Query("SELECT * FROM time_queue WHERE tenant=:tenant AND owner=:owner ORDER BY day DESC") fun observeTime(tenant:String,owner:String):Flow<List<PendingTime>>
    @Query("SELECT * FROM time_queue WHERE tenant=:tenant AND owner=:owner AND state IN ('PENDENTE','REPETIR')") suspend fun pendingTime(tenant:String,owner:String):List<PendingTime>
    @Query("UPDATE time_queue SET state=:state,error=:error WHERE id=:id") suspend fun markTime(id:String,state:String,error:String?)
    @Transaction suspend fun replaceOrders(tenant:String,owner:String,rows:List<LocalOrder>) {clearOrders(tenant,owner);putOrders(rows)}
}
@Database(entities=[PendingDiary::class, LocalOrder::class,FieldOption::class,PendingTime::class],version=2,exportSchema=false)
abstract class FieldDb:RoomDatabase(){
    abstract fun dao():FieldDao
    companion object{
        @Volatile private var instance:FieldDb?=null
        private val migrate1to2=object:Migration(1,2){override fun migrate(db:SupportSQLiteDatabase){
            db.execSQL("CREATE TABLE IF NOT EXISTS field_options (id TEXT NOT NULL, tenant TEXT NOT NULL, owner TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL, orderId TEXT NOT NULL, unit TEXT NOT NULL, progress REAL, due TEXT, PRIMARY KEY(id,tenant,owner,kind))")
            db.execSQL("CREATE TABLE IF NOT EXISTS time_queue (id TEXT NOT NULL PRIMARY KEY, tenant TEXT NOT NULL, owner TEXT NOT NULL, orderId TEXT NOT NULL, fabricationId TEXT NOT NULL, workerId TEXT NOT NULL, equipmentId TEXT, day TEXT NOT NULL, hours REAL NOT NULL, machineHours REAL NOT NULL, quantity REAL NOT NULL, finalKg REAL NOT NULL, reworkHours REAL NOT NULL, notes TEXT NOT NULL, state TEXT NOT NULL, error TEXT)")
        }}
        fun get(c:Context):FieldDb=instance?:synchronized(this){instance?:Room.databaseBuilder(c.applicationContext,FieldDb::class.java,"leste-ferro-field.db").addMigrations(migrate1to2).build().also{instance=it}}
    }
}
