package com.lesteferro.field

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class Session(val access:String,val refresh:String,val uid:String,val tenant:String="")
class SessionVault(context:Context){
    private val prefs=context.getSharedPreferences("field_secure",Context.MODE_PRIVATE)
    private val alias="lf-session-v1"
    private fun key():SecretKey{
        val store=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
        return store.getKey(alias,null) as? SecretKey ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").run{
            init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());generateKey()
        }
    }
    fun save(s:Session){
        val enc=Cipher.getInstance("AES/GCM/NoPadding").apply{init(Cipher.ENCRYPT_MODE,key())}
        val json=JSONObject().put("access",s.access).put("refresh",s.refresh).put("uid",s.uid).put("tenant",s.tenant)
        val payload=enc.doFinal(json.toString().toByteArray())
        prefs.edit().putString("iv",Base64.encodeToString(enc.iv,Base64.NO_WRAP)).putString("data",Base64.encodeToString(payload,Base64.NO_WRAP)).apply()
    }
    fun read():Session?=runCatching{
        val iv=Base64.decode(prefs.getString("iv",null)?:return null,Base64.NO_WRAP)
        val data=Base64.decode(prefs.getString("data",null)?:return null,Base64.NO_WRAP)
        val enc=Cipher.getInstance("AES/GCM/NoPadding").apply{init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,iv))}
        val j=JSONObject(String(enc.doFinal(data)))
        Session(j.getString("access"),j.getString("refresh"),j.getString("uid"),j.optString("tenant"))
    }.getOrNull()
    fun clear(){prefs.edit().clear().apply()}
}
