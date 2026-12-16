package com.lesteferro.field

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit

class ApiError(val code:Int,message:String):IOException(message)
data class Company(val id:String,val name:String)
class FieldApi(private val context:Context){
    private val vault=SessionVault(context)
    private val client=OkHttpClient.Builder().callTimeout(45,TimeUnit.SECONDS).build()
    private val base=BuildConfig.SUPABASE_URL.trimEnd('/')
    private val json="application/json".toMediaType()
    private fun request(path:String,method:String,body:RequestBody?,token:String?=null):Request{
        require(base.startsWith("https://")&&BuildConfig.SUPABASE_KEY.isNotBlank()){"Configure o Supabase por HTTPS"}
        return Request.Builder().url(base+path).header("apikey",BuildConfig.SUPABASE_KEY)
            .apply {if(token!=null)header("Authorization","Bearer $token")}.method(method,body).build()
    }
    private suspend fun call(path:String,method:String="GET",body:RequestBody?=null,token:String?=null):String=withContext(Dispatchers.IO){
      client.newCall(request(path,method,body,token)).execute().use{r->
        val text=r.body?.string().orEmpty();if(!r.isSuccessful)throw ApiError(r.code,JSONObjectOrMessage(text,r.code));text
      }
    }
    private fun JSONObjectOrMessage(s:String,code:Int)=runCatching{JSONObject(s).optString("message","HTTP $code")}.getOrDefault("HTTP $code")
    suspend fun login(email:String,password:String):Session{
        val j=JSONObject(call("/auth/v1/token?grant_type=password","POST",JSONObject().put("email",email).put("password",password).toString().toRequestBody(json)))
        return Session(j.getString("access_token"),j.getString("refresh_token"),j.getJSONObject("user").getString("id")).also(vault::save)
    }
    suspend fun refreshed():Session{
        val previous=vault.read()?:throw ApiError(401,"Entre novamente para sincronizar")
        val j=JSONObject(call("/auth/v1/token?grant_type=refresh_token","POST",JSONObject().put("refresh_token",previous.refresh).toString().toRequestBody(json)))
        val uid=j.getJSONObject("user").getString("id")
        if(uid!=previous.uid)throw ApiError(401,"Identidade da sessão alterada")
        if(vault.read()?.uid!=previous.uid||vault.read()?.tenant!=previous.tenant)throw ApiError(401,"Sessão mudou durante renovação")
        return previous.copy(access=j.getString("access_token"),refresh=j.getString("refresh_token")).also(vault::save)
    }
    suspend fun companies(s:Session):List<Company>{
        val a=JSONArray(call("/rest/v1/memberships?select=tenant_id,tenants(name)&user_id=eq."+s.uid+"&revoked_at=is.null",token=s.access))
        return (0 until a.length()).map { val j=a.getJSONObject(it);Company(j.getString("tenant_id"), j.optJSONObject("tenants")?.optString("name")?:j.getString("tenant_id")) }
    }
    suspend fun orders(s:Session):List<LocalOrder>{
        val a=JSONArray(call("/rest/v1/work_orders?select=id,code,title&tenant_id=eq."+s.tenant+"&status=in.(planejada,em_execucao,suspensa)&deleted_at=is.null&order=code&limit=1000",token=s.access))
        return (0 until a.length()).map{val j=a.getJSONObject(it);LocalOrder(j.getString("id"),s.tenant,s.uid,j.getString("code"),j.getString("title"))}
    }
    suspend fun fieldOptions(s:Session):List<FieldOption>{
        suspend fun rows(table:String,query:String):List<JSONObject>{
            val a=JSONArray(call("/rest/v1/$table?tenant_id=eq."+s.tenant+"&"+query+"&limit=1000",token=s.access))
            return (0 until a.length()).map{a.getJSONObject(it)}
        }
        val stages=rows("fabrication_orders","select=id,order_id,code,piece,process,unit,is_final_release&deleted_at=is.null&status=in.(fila,em_execucao)")
            .map{j->FieldOption(j.getString("id"),s.tenant,s.uid,if(j.optBoolean("is_final_release"))"final" else "stage",j.getString("code")+" — "+j.getString("piece")+" / "+j.getString("process"),j.getString("order_id"),j.getString("unit"))}
        val workers=rows("workers","select=id,name,code&deleted_at=is.null&active=eq.true").map{j->FieldOption(j.getString("id"),s.tenant,s.uid,"worker",j.getString("code")+" — "+j.getString("name"))}
        val machines=rows("equipment","select=id,name,code&deleted_at=is.null&status=in.(disponivel,em_uso)").map{j->FieldOption(j.getString("id"),s.tenant,s.uid,"machine",j.getString("code")+" — "+j.getString("name"))}
        val progress=rows("project_delivery","select=id,code,progress,due_on,forecast_on").map{j->FieldOption(j.getString("id"),s.tenant,s.uid,"progress",j.getString("code"),j.getString("id"),progress=if(j.isNull("progress"))null else j.getDouble("progress"),due=if(j.isNull("forecast_on"))null else j.getString("forecast_on"))}
        return stages+workers+machines+progress
    }
    suspend fun sendTime(t:PendingTime,s:Session){
        if(t.tenant!=s.tenant||t.owner!=s.uid)throw ApiError(403,"Apontamento pertence a outra sessão")
        val payload=JSONObject().put("id",t.id).put("tenant_id",t.tenant).put("order_id",t.orderId).put("fabrication_id",t.fabricationId).put("worker_id",t.workerId)
            .put("equipment_id",t.equipmentId?:JSONObject.NULL).put("worked_on",t.day).put("hours",t.hours).put("machine_hours",t.machineHours).put("processed_qty",t.quantity).put("final_kg",t.finalKg).put("rework_hours",t.reworkHours).put("notes",t.notes)
        insertIdempotent("time_logs",payload,s)
    }
    private suspend fun insertIdempotent(table:String,payload:JSONObject,s:Session){
        val id=payload.getString("id")
        try{call("/rest/v1/$table","POST",payload.toString().toRequestBody(json),s.access)}
        catch(e:ApiError){
            if(e.code!=409)throw e
            val a=JSONArray(call("/rest/v1/$table?select=*&id=eq.$id&tenant_id=eq."+s.tenant,token=s.access))
            if(a.length()!=1)throw ApiError(409,"Conflito: registro não disponível")
            val existing=a.getJSONObject(0)
            val fields=payload.keys().asSequence().toList()
            val matches=fields.all{ f->val x=payload.opt(f);val y=existing.opt(f); if(x is Number&&y is Number) kotlin.math.abs(x.toDouble()-y.toDouble())<0.000001 else x==y }
            if(!matches||existing.optString("created_by")!=s.uid)throw ApiError(409,"Conflito de versão. Não sobrescrito.")
        }
    }
    private suspend fun attach(d:PendingDiary,s:Session,path:String,kind:String){
        val f=File(path);if(!f.isFile)throw ApiError(422,"Anexo local não encontrado")
        val id=UUID.nameUUIDFromBytes((d.id+kind).toByteArray()).toString()
        val ext=if(kind=="assinatura")"png" else "jpg"
        val objectPath="${s.tenant}/$id/$kind.$ext"
        val payload=JSONObject().put("id",id).put("tenant_id",s.tenant).put("order_id",d.orderId).put("diary_id",d.id)
            .put("title","Diário ${d.date} — $kind").put("scope","field").put("category",kind).put("storage_path",objectPath).put("source_ref",d.id)
        insertIdempotent("documents",payload,s)
        try {call("/storage/v1/object/erp-private/$objectPath","POST",f.asRequestBody((if(ext=="png")"image/png" else "image/jpeg").toMediaType()),s.access)}
        catch(e:ApiError){if(e.code!=409&&e.code!=400)throw e
            // A retry may find a previous upload. Verify bytes before acknowledging.
            val existing=withContext(Dispatchers.IO){client.newCall(request("/storage/v1/object/authenticated/erp-private/$objectPath","GET",null,s.access)).execute().use{r->if(!r.isSuccessful)throw e;r.body?.bytes()?:throw e}}
            if(!existing.contentEquals(f.readBytes()))throw ApiError(409,"Conflito de anexo")
        }
    }
    suspend fun send(d:PendingDiary,s:Session){
        if(d.tenant!=s.tenant||d.owner!=s.uid)throw ApiError(403,"Diário pertence a outra sessão")
        val payload=JSONObject().put("id",d.id).put("tenant_id",d.tenant).put("order_id",d.orderId)
            .put("day",d.date).put("location",d.location).put("work_done",d.work)
            .put("incidents",listOfNotNull(d.incidents.takeIf{it.isNotBlank()},d.assetTag?.let{"Ativo QR: $it"}).joinToString("\n"))
            .put("latitude",d.latitude?:JSONObject.NULL).put("longitude",d.longitude?:JSONObject.NULL)
            .put("client_acceptance",d.acceptedBy?:JSONObject.NULL).put("status","enviado")
        insertIdempotent("field_diaries",payload,s)
        val checks=JSONArray(d.checklistJson)
        for(i in 0 until checks.length()){
            val c=checks.getJSONObject(i)
            val id=UUID.nameUUIDFromBytes((d.id+"/check/"+c.getString("item")).toByteArray()).toString()
            val item=JSONObject().put("id",id).put("tenant_id",d.tenant).put("order_id",d.orderId).put("diary_id",d.id).put("item",c.getString("item")).put("result",c.getString("result"))
            insertIdempotent("field_checklists",item,s)
        }
        d.photoPath?.let{attach(d,s,it,"foto")}
        d.signaturePath?.let{attach(d,s,it,"assinatura")}
    }
}
