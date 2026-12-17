package com.lesteferro.field

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Paint
import android.location.Location
import android.location.LocationManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.launch
import java.io.File
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

class MainActivity:ComponentActivity(){
    override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState);setContent{
        MaterialTheme(colorScheme=lightColorScheme(primary=Color(0xFF9A4416),secondary=Color(0xFF315660))) { FieldApp() }
    }}
}
private fun saveBitmap(context:Context,bitmap:Bitmap,format:Bitmap.CompressFormat,extension:String):String{
    val dir=File(context.filesDir,"field-attachments").apply{mkdirs()}
    val f=File(dir,"${UUID.randomUUID()}.$extension")
    f.outputStream().use{check(bitmap.compress(format,85,it)){"Falha ao salvar anexo"}}
    return f.absolutePath
}
private fun bestLocation(context:Context):Location?{
    val manager=context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    val fine=ContextCompat.checkSelfPermission(context,Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED
    val coarse=ContextCompat.checkSelfPermission(context,Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED
    if(!fine&&!coarse)return null
    return manager.getProviders(true).mapNotNull{runCatching{manager.getLastKnownLocation(it)}.getOrNull()}
        .filter{System.currentTimeMillis()-it.time in 0..300000L}.maxByOrNull{it.time}
}
@Composable
fun FieldApp(){
    val context=LocalContext.current;val vault=remember{SessionVault(context)};val api=remember{FieldApi(context)}
    val scope=rememberCoroutineScope();var session by remember{mutableStateOf(vault.read())}
    var companies by remember{mutableStateOf<List<Company>>(emptyList())};var message by remember{mutableStateOf("")}
    var busy by remember{mutableStateOf(false)}
    if(session==null){
        var email by remember{mutableStateOf("")};var password by remember{mutableStateOf("")}
        Column(Modifier.fillMaxSize().padding(24.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(16.dp)){
            Text("LESTE FERRO",style=MaterialTheme.typography.headlineMedium,color=MaterialTheme.colorScheme.primary)
            Text("Campo • diário offline",style=MaterialTheme.typography.titleLarge)
            if(BuildConfig.SUPABASE_URL.isBlank())Text("Aplicativo sem configuração Supabase. Informe as variáveis no build.")
            OutlinedTextField(email,{email=it},label={Text("E-mail")},singleLine=true,modifier=Modifier.fillMaxWidth())
            OutlinedTextField(password,{password=it},label={Text("Senha")},visualTransformation=PasswordVisualTransformation(),singleLine=true,modifier=Modifier.fillMaxWidth())
            Button(onClick={scope.launch{busy=true;try{val s=api.login(email,password);companies=api.companies(s);session=s;password="";message=""}catch(e:Exception){message=e.message?:"Não foi possível entrar"}finally{busy=false}}},enabled=!busy&&email.isNotBlank()&&password.isNotBlank(),modifier=Modifier.fillMaxWidth().height(55.dp)){Text(if(busy)"Entrando..." else "ENTRAR")}
            if(message.isNotBlank())Text(message,color=MaterialTheme.colorScheme.error)
        }
        return
    }
    val s=session!!
    if(s.tenant.isBlank()){
        LaunchedEffect(s.uid){if(companies.isEmpty())try{companies=api.companies(s)}catch(e:Exception){message=e.message?:"Sem acesso"}}
        Column(Modifier.fillMaxSize().padding(24.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text("Selecione a empresa",style=MaterialTheme.typography.headlineSmall)
            if(companies.isEmpty())Text("Nenhuma empresa vinculada ou conexão indisponível.")
            companies.forEach{c->Button(onClick={val chosen=s.copy(tenant=c.id);vault.save(chosen);session=chosen;SyncWorker.schedule(context)},modifier=Modifier.fillMaxWidth().height(56.dp)){Text(c.name)}}
            TextButton(onClick={vault.clear();session=null;companies=emptyList()}){Text("Sair")}
            Text(message)
        };return
    }
    key(s.tenant,s.uid){DiaryScreen(s, onLogout={
        androidx.work.WorkManager.getInstance(context).cancelUniqueWork("lf-field-sync")
        vault.clear();session=null;companies=emptyList();message=""
    })}
}
data class Stroke(val from:Offset,val to:Offset)
@Composable
fun DiaryScreen(session:Session,onLogout:()->Unit){
    val context=LocalContext.current;val dao=remember{FieldDb.get(context).dao()};val scope=rememberCoroutineScope()
    val orders by dao.orders(session.tenant,session.uid).collectAsState(initial=emptyList())
    val queue by dao.observe(session.tenant,session.uid).collectAsState(initial=emptyList())
    var order by remember{mutableStateOf<LocalOrder?>(null)};var orderMenu by remember{mutableStateOf(false)}
    var location by remember{mutableStateOf("")};var work by remember{mutableStateOf("")};var incidents by remember{mutableStateOf("")}
    var accepted by remember{mutableStateOf("")};var photo by remember{mutableStateOf<String?>(null)};var tag by remember{mutableStateOf<String?>(null)}
    var geo by remember{mutableStateOf<Location?>(null)};var message by remember{mutableStateOf("")};var signing by remember{mutableStateOf(false)}
    var signature by remember{mutableStateOf<String?>(null)}
    val checklist = remember { mutableStateMapOf<String,String>() }
    val checkItems = listOf("Serviço executado conferido","Evidências registradas","Pendências comunicadas")

    val scan=rememberLauncherForActivityResult(ScanContract()){r->r.contents?.let {value->
        val safe=runCatching{UUID.fromString(value.trim()).toString()}.getOrNull()
        if(safe!=null){tag=safe;message="QR registrado; confirme o ativo na OS."}else message="QR inválido. Use identificador UUID de ativo."
    }}
    val camera=rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()){b->if(b!=null)try{photo=saveBitmap(context,b,Bitmap.CompressFormat.JPEG,"jpg");message="Foto salva no dispositivo."}catch(e:Exception){message=e.message?:"Erro de foto"}}
    val cameraPermission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){granted->if(granted)camera.launch(null)else message="Permissão de câmera negada."}
    val geoPermission=rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()){_->geo=bestLocation(context);message=if(geo!=null)"Localização recente capturada." else "Localização indisponível; o diário pode ser salvo sem coordenadas."}
    LaunchedEffect(session.tenant){SyncWorker.schedule(context)}
    Column(Modifier.fillMaxSize().padding(16.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text("LESTE FERRO",style=MaterialTheme.typography.titleLarge,color=MaterialTheme.colorScheme.primary);TextButton(onClick=onLogout){Text("Sair")}}
        Text("Diário de obra",style=MaterialTheme.typography.headlineSmall)
        Text("Os registros ficam no aparelho até a confirmação do servidor. Não substitui APR/PT ou liberação de SST.")
        Box{
            OutlinedButton(onClick={orderMenu=true},modifier=Modifier.fillMaxWidth().height(56.dp)){Text(order?.let{"${it.code} — ${it.title}"}?:"SELECIONAR OS")}
            DropdownMenu(expanded=orderMenu,onDismissRequest={orderMenu=false}){orders.forEach{o->DropdownMenuItem(text={Text("${o.code} — ${o.title}")},onClick={order=o;orderMenu=false})}}
        }
        if(orders.isEmpty())Text("Sincronize as OS autorizadas antes de trabalhar offline.")
        order?.let{ProductionPanel(session,it,dao)}
        OutlinedTextField(location,{location=it},label={Text("Local / frente de serviço")},modifier=Modifier.fillMaxWidth())
        OutlinedTextField(work,{work=it},label={Text("Serviço realizado")},modifier=Modifier.fillMaxWidth(),minLines=3)
        OutlinedTextField(incidents,{incidents=it},label={Text("Ocorrências e atrasos")},modifier=Modifier.fillMaxWidth(),minLines=2)
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
            FilledTonalButton(onClick={if(ContextCompat.checkSelfPermission(context,Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)camera.launch(null)else cameraPermission.launch(Manifest.permission.CAMERA)},modifier=Modifier.weight(1f).height(50.dp)){Text(if(photo==null)"FOTO" else "FOTO ✓")}
            FilledTonalButton(onClick={scan.launch(ScanOptions().setPrompt("Leia o QR do ativo").setBeepEnabled(false))},modifier=Modifier.weight(1f).height(50.dp)){Text(if(tag==null)"QR ATIVO" else "QR ✓")}
        }
        OutlinedButton(onClick={geo=bestLocation(context);if(geo==null)geoPermission.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION))else message="Localização recente capturada."},modifier=Modifier.fillMaxWidth().height(50.dp)){Text(if(geo==null)"REGISTRAR LOCALIZAÇÃO (OPCIONAL)" else "LOCALIZAÇÃO ✓")}
        Text("Checklist operacional",style=MaterialTheme.typography.titleMedium)
        checkItems.forEach { item ->
            Text(item,style=MaterialTheme.typography.bodyMedium)
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                listOf("conforme" to "Sim","nao_conforme" to "Não","nao_aplicavel" to "N/A").forEach{(value,caption)->
                    FilterChip(selected=checklist[item]==value,onClick={checklist[item]=value},label={Text(caption)})
                }
            }
        }
        OutlinedTextField(accepted,{accepted=it},label={Text("Nome do representante (opcional)")},modifier=Modifier.fillMaxWidth())
        OutlinedButton(onClick={signing=true},modifier=Modifier.fillMaxWidth().height(50.dp)){Text(if(signature==null)"COLETAR ASSINATURA" else "ASSINATURA ✓")}
        if(signing)SignatureDialog(onDismiss={signing=false},onSaved={bitmap->signature=saveBitmap(context,bitmap,Bitmap.CompressFormat.PNG,"png");signing=false})
        Button(enabled=order!=null&&location.isNotBlank()&&work.isNotBlank()&&(signature==null||accepted.isNotBlank()),onClick={scope.launch{
            try{
                val id=UUID.randomUUID().toString()
                val diary=PendingDiary(id,session.tenant,session.uid,order!!.id,LocalDate.now(ZoneId.of("America/Manaus")).toString(),location.trim(),work.trim(),incidents.trim(),geo?.latitude,geo?.longitude,accepted.trim().takeIf{it.isNotEmpty()},photo,signature,tag,JSONArray(checklist.map{(k,v)->JSONObject().put("item",k).put("result",v)}).toString())
                dao.enqueue(diary);SyncWorker.schedule(context);message="Diário salvo localmente. Aguardando sincronização."
                location="";work="";incidents="";accepted="";photo=null;signature=null;tag=null;geo=null;checklist.clear()
            }catch(e:Exception){message=e.message?:"Não foi possível salvar"}
        }},modifier=Modifier.fillMaxWidth().height(60.dp)){Text("SALVAR DIÁRIO OFFLINE")}
        if(message.isNotBlank())Text(message,color=MaterialTheme.colorScheme.primary)
        HorizontalDivider()
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text("Fila de sincronização",style=MaterialTheme.typography.titleLarge);TextButton(onClick={SyncWorker.schedule(context)}){Text("Sincronizar")}}
        if(queue.isEmpty())Text("Nenhum diário salvo.")
        queue.forEach { d->Card(Modifier.fillMaxWidth()){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){Text("${d.date} · ${d.state}",style=MaterialTheme.typography.titleMedium);Text(d.work.take(150));d.error?.let{Text(it,color=MaterialTheme.colorScheme.error)}}}}
    }
}
@Composable
fun SignatureDialog(onDismiss:()->Unit,onSaved:(Bitmap)->Unit){
    val strokes=remember{mutableStateListOf<Stroke>()}
    AlertDialog(onDismissRequest=onDismiss,title={Text("Assinatura de ciência")},text={
        Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text("Assine na área abaixo. Registro de ciência, não assinatura digital qualificada.")
            Canvas(Modifier.fillMaxWidth().height(180.dp).background(Color(0xFFF0F2F3)).pointerInput(Unit){
                detectDragGestures{change,drag->
                    change.consume()
                    val to=Offset(change.position.x/size.width,change.position.y/size.height)
                    val from=Offset((change.position.x-drag.x)/size.width,(change.position.y-drag.y)/size.height)
                    strokes.add(Stroke(from,to))
                }
            }){strokes.forEach{line->drawLine(Color.Black,Offset(line.from.x*size.width,line.from.y*size.height),Offset(line.to.x*size.width,line.to.y*size.height),strokeWidth=4f)}}
            TextButton(onClick={strokes.clear()}){Text("Limpar")}
        }
    },confirmButton={Button(enabled=strokes.isNotEmpty(),onClick={
        val bitmap=Bitmap.createBitmap(900,430,Bitmap.Config.ARGB_8888)
        val c=android.graphics.Canvas(bitmap);c.drawColor(android.graphics.Color.WHITE)
        val p=Paint(Paint.ANTI_ALIAS_FLAG).apply{color=android.graphics.Color.BLACK;strokeWidth=5f;strokeCap=Paint.Cap.ROUND}
        strokes.forEach{l->c.drawLine(l.from.x*900,l.from.y*430,l.to.x*900,l.to.y*430,p)}
        onSaved(bitmap)
    }){Text("Guardar")}},dismissButton={TextButton(onClick=onDismiss){Text("Cancelar")}})
}
