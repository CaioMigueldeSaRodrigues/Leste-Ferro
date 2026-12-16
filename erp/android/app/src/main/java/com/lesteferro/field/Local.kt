package com.lesteferro.field

import android.content.Context
import androidx.room.*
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
@Dao
interface FieldDao {
    @Insert(onConflict = OnConflictStrategy.ABORT) suspend fun enqueue(diary: PendingDiary)
    @Query("SELECT * FROM diary_queue WHERE tenant=:tenant AND owner=:owner ORDER BY date DESC") fun observe(tenant:String,owner:String):Flow<List<PendingDiary>>
    @Query("SELECT * FROM diary_queue WHERE tenant=:tenant AND owner=:owner AND state IN ('PENDENTE','REPETIR')") suspend fun pending(tenant:String,owner:String):List<PendingDiary>
    @Query("UPDATE diary_queue SET state=:state,error=:error WHERE id=:id") suspend fun mark(id:String,state:String,error:String?)
    @Query("SELECT * FROM cached_orders WHERE tenant=:tenant AND owner=:owner ORDER BY code") fun orders(tenant:String,owner:String):Flow<List<LocalOrder>>
    @Query("DELETE FROM cached_orders WHERE tenant=:tenant AND owner=:owner") suspend fun clearOrders(tenant:String,owner:String)
    @Insert(onConflict=OnConflictStrategy.REPLACE) suspend fun putOrders(rows:List<LocalOrder>)
    @Transaction suspend fun replaceOrders(tenant:String,owner:String,rows:List<LocalOrder>) {clearOrders(tenant,owner);putOrders(rows)}
}
@Database(entities=[PendingDiary::class, LocalOrder::class],version=1,exportSchema=false)
abstract class FieldDb:RoomDatabase(){
    abstract fun dao():FieldDao
    companion object{
        @Volatile private var instance:FieldDb?=null
        fun get(c:Context):FieldDb=instance?:synchronized(this){instance?:Room.databaseBuilder(c.applicationContext,FieldDb::class.java,"leste-ferro-field.db").build().also{instance=it}}
    }
}
