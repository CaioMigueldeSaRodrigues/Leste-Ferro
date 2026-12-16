package com.lesteferro.field

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

@Composable
private fun OptionPicker(label:String,items:List<FieldOption>,selected:FieldOption?,optional:Boolean=false,onSelect:(FieldOption?)->Unit){
    var open by remember{mutableStateOf(false)}
    Box{
        OutlinedButton(onClick={open=true},modifier=Modifier.fillMaxWidth().height(54.dp)){Text(selected?.label?:label)}
        DropdownMenu(expanded=open,onDismissRequest={open=false}){
            if(optional)DropdownMenuItem(text={Text("Sem equipamento")},onClick={onSelect(null);open=false})
            items.forEach{item->DropdownMenuItem(text={Text(item.label)},onClick={onSelect(item);open=false})}
        }
    }
}
@Composable
fun ProductionPanel(session:Session,order:LocalOrder,dao:FieldDao){
    val context=LocalContext.current
    val scope=rememberCoroutineScope()
    val options by dao.options(session.tenant,session.uid).collectAsState(initial=emptyList())
    val queue by dao.observeTime(session.tenant,session.uid).collectAsState(initial=emptyList())
    val stages=options.filter{(it.kind=="stage"||it.kind=="final")&&it.orderId==order.id}
    val progress=options.find{it.kind=="progress"&&it.orderId==order.id}
    var open by remember(order.id){mutableStateOf(false)}
    var stage by remember(order.id){mutableStateOf<FieldOption?>(null)}
    var worker by remember(order.id){mutableStateOf<FieldOption?>(null)}
    var machine by remember(order.id){mutableStateOf<FieldOption?>(null)}
    var hours by remember(order.id){mutableStateOf("")}
    var machineHours by remember(order.id){mutableStateOf("")}
    var quantity by remember(order.id){mutableStateOf("")}
    var kg by remember(order.id){mutableStateOf("")}
    var rework by remember(order.id){mutableStateOf("")}
    var notes by remember(order.id){mutableStateOf("")}
    var message by remember(order.id){mutableStateOf("")}
    var busy by remember(order.id){mutableStateOf(false)}
    fun number(v:String)=v.trim().replace(',','.').toDoubleOrNull()?.takeIf{it.isFinite()&&it>=0}
    ElevatedCard(Modifier.fillMaxWidth()){Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        Text("Produção / avanço da OS",style=MaterialTheme.typography.titleMedium)
        Text(progress?.progress?.let{"Avanço validado: "+(it*100).toInt()+"%"}?:"Avanço: aguardando planejamento / sincronização")
        Text("Previsão pelo ritmo: "+(progress?.due?:"dados insuficientes"))
        Text("Atualização após sincronização e validação do encarregado.")
        Button(onClick={open=!open},modifier=Modifier.fillMaxWidth().height(54.dp)){Text(if(open)"FECHAR APONTAMENTO" else "APONTAR PRODUÇÃO")}
        if(open){
            if(stages.isEmpty())Text("Nenhuma etapa liberada em cache. Sincronize antes de trabalhar.")
            OptionPicker("Selecione a etapa",stages,stage){stage=it;kg=""}
            OptionPicker("Selecione o colaborador",options.filter{it.kind=="worker"},worker){worker=it}
            OptionPicker("Equipamento (opcional)",options.filter{it.kind=="machine"},machine,true){machine=it;machineHours=""}
            OutlinedTextField(hours,{hours=it},label={Text("Horas de mão de obra")},modifier=Modifier.fillMaxWidth())
            if(machine!=null)OutlinedTextField(machineHours,{machineHours=it},label={Text("Horas de máquina")},modifier=Modifier.fillMaxWidth())
            OutlinedTextField(quantity,{quantity=it},label={Text("Quantidade feita ("+(stage?.unit?:"unidade da etapa")+")")},modifier=Modifier.fillMaxWidth())
            if(stage?.kind=="final")OutlinedTextField(kg,{kg=it},label={Text("Kg finais liberados")},modifier=Modifier.fillMaxWidth())
            OutlinedTextField(rework,{rework=it},label={Text("Horas de retrabalho (opcional)")},modifier=Modifier.fillMaxWidth())
            OutlinedTextField(notes,{notes=it},label={Text("Ocorrências")},modifier=Modifier.fillMaxWidth())
            Button(enabled=!busy&&stage!=null&&worker!=null,onClick={scope.launch{
                busy=true
                try{
                    val h=number(hours)?:error("Informe horas válidas")
                    val mh=if(machine==null||machineHours.isBlank())0.0 else number(machineHours)?:error("Horas de máquina inválidas")
                    val q=number(quantity)?:error("Informe quantidade válida, inclusive zero")
                    val k=if(stage?.kind!="final"||kg.isBlank())0.0 else number(kg)?:error("Kg inválidos")
                    val r=if(rework.isBlank())0.0 else number(rework)?:error("Retrabalho inválido")
                    require(h>0&&r<=h){"Horas devem ser positivas; retrabalho não pode superar as horas"}
                    require(listOf(h,mh,q,k,r).all{it<1e12}){"Valor muito grande"}
                    val f=stage?:error("Selecione a etapa");val w=worker?:error("Selecione o colaborador")
                    dao.enqueueTime(PendingTime(UUID.randomUUID().toString(),session.tenant,session.uid,order.id,f.id,w.id,machine?.id,LocalDate.now(ZoneId.of("America/Manaus")).toString(),h,mh,q,k,r,notes.trim()))
                    SyncWorker.schedule(context);message="Apontamento salvo. Aguardando envio e validação.";hours="";machineHours="";quantity="";kg="";rework="";notes="";open=false
                }catch(e:Exception){message=e.message?:"Falha ao salvar"}finally{busy=false}
            }},modifier=Modifier.fillMaxWidth().height(56.dp)){Text("SALVAR APONTAMENTO OFFLINE")}
        }
        if(message.isNotBlank())Text(message)
        queue.filter{it.orderId==order.id}.take(10).forEach{Text("${it.day} · ${it.hours} h · ${it.quantity} · ${it.state}"+(it.error?.let{e->" — $e"}?:""))}
    }}
}
