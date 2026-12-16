package com.lesteferro.field

import android.content.Context
import androidx.work.*
import java.io.IOException
import java.util.concurrent.TimeUnit

class SyncWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params){
    override suspend fun doWork():Result{
        val vault=SessionVault(applicationContext)
        val session=vault.read()?:return Result.success()
        if(session.tenant.isBlank())return Result.success()
        val dao=FieldDb.get(applicationContext).dao()
        val api=FieldApi(applicationContext)
        var s=session
        try{
            try{dao.replaceOrders(s.tenant,s.uid,api.orders(s))}
            catch(e:ApiError){if(e.code!=401)throw e;s=api.refreshed();dao.replaceOrders(s.tenant,s.uid,api.orders(s))}
        }catch(e:ApiError){return if(e.code==401||e.code==403)Result.failure() else Result.retry()}
         catch(e:IOException){return Result.retry()}
        var retry=false
        for(d in dao.pending(s.tenant,s.uid)){
            // A tenant/user switch while work is running must not transmit old local data.
            val current=vault.read()
            if(current?.uid!=s.uid||current?.tenant!=s.tenant)return Result.success()
            try{
                try{api.send(d,s)}catch(e:ApiError){if(e.code!=401)throw e;s=api.refreshed();api.send(d,s)}
                dao.mark(d.id,"SINCRONIZADO",null)
            }catch(e:ApiError){
                when {
                    e.code==409 -> dao.mark(d.id,"CONFLITO","Registro existente diferente. Conferir com responsável.")
                    e.code==401||e.code==403 -> dao.mark(d.id,"REPETIR","Sessão/permissão indisponível. Entre novamente.")
                    e.code==429||e.code>=500 -> {dao.mark(d.id,"REPETIR","Servidor indisponível");retry=true}
                    else -> dao.mark(d.id,"REVISAR",e.message)
                }
            }catch(e:IOException){dao.mark(d.id,"REPETIR","Sem conexão");retry=true}
        }
        return if(retry)Result.retry() else Result.success()
    }
    companion object{
        fun schedule(context:Context){
            val req=OneTimeWorkRequestBuilder<SyncWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build()
            WorkManager.getInstance(context).enqueueUniqueWork("lf-field-sync",ExistingWorkPolicy.APPEND_OR_REPLACE,req)
        }
    }
}
