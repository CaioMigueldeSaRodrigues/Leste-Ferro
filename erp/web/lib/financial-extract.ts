// Read-only Conta Azul export. No CPF/CNPJ, observations or bank credentials retained.
export type ExtractRow={line:number,date:string,due:string|null,competence:string|null,party:string,description:string,type:'Receita'|'Despesa',origin:string,status:string,account:string,amount:number,balance:number,interest:number,penalty:number,fee:number,invoice:string,categories:{name:string;amount:number}[],centers:string[]}
export type FinancialExtract={version:1,filename:string,rows:ExtractRow[]}
const cents=(n:number)=>Math.round((n+Number.EPSILON)*100)/100
export const money=(n:number)=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
export const sum=(rs:ExtractRow[],f=(r:ExtractRow)=>r.amount)=>cents(rs.reduce((s,r)=>s+f(r),0))
export const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
export const isSettled=(r:ExtractRow)=>['Conciliado','Quitado','Transferido'].includes(r.status)
export const isOpen=(r:ExtractRow)=>['Atrasado','Em aberto'].includes(r.status)
export const dateBR=(s:string)=>s.split('-').reverse().join('/')
export const openTitles=(s:FinancialExtract)=>s.rows.filter(isOpen)
function date(v:unknown):string|null{const s=String(v??'').trim(), m=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(m)return m[3]+'-'+m[2]+'-'+m[1];if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;return null}
function n(v:unknown):number{if(typeof v==='number'&&Number.isFinite(v))return v;const s=String(v??'').trim();if(!s)return 0;const x=Number(s.includes(',')?s.replace(/\./g,'').replace(',','.'):s);if(!Number.isFinite(x))throw Error('Valor financeiro inválido');return x}
const str=(v:unknown)=>String(v??'').trim()
export function parseExtract(values:unknown[][],filename:string):FinancialExtract{
 const h=values[0]??[];if(h[0]!=='Data movimento'||h[11]!=='Valor (R$)'||h[12]!=='Saldo conta (R$)'||h[13]!=='Situação'||h[24]!=='Categoria 1')throw Error('Layout incompatível: exporte o Extrato Financeiro completo do Conta Azul.')
 const rows:ExtractRow[]=[]
 for(let i=1;i<values.length;i++){const r=values[i];if(!r[0])continue;const d=date(r[0]),type=str(r[7]),status=str(r[13]);if(!d||!['Receita','Despesa'].includes(type)||!['Conciliado','Quitado','Transferido','Perdido/Desconsiderado','Atrasado','Em aberto'].includes(status))throw Error('Linha '+(i+1)+': data, tipo ou situação não reconhecidos.')
 const amount=n(r[11]);if((type==='Receita'&&amount<0)||(type==='Despesa'&&amount>0))throw Error('Sinal incoerente na linha '+(i+1))
 rows.push({line:i+1,date:d,due:date(r[20]),competence:date(r[19]),party:str(r[2]),description:str(r[5]),type:type as ExtractRow['type'],origin:str(r[8]),status,account:str(r[9]),amount,balance:n(r[12]),interest:n(r[15]),penalty:n(r[16]),fee:n(r[18]),invoice:str(r[23]),categories:[[24,25],[30,31],[34,35],[38,39],[40,41]].filter(([a])=>str(r[a])).map(([a,b])=>({name:str(r[a]),amount:n(r[b])})),centers:[26,28,32,36].map(a=>str(r[a])).filter(Boolean)})}
 if(!rows.length)throw Error('Arquivo sem lançamentos.')
 if(rows.some((r,i)=>i>0&&r.date<rows[i-1].date))throw Error('O extrato deve estar ordenado por Data movimento.')
 return {version:1,filename:filename.slice(0,200),rows}
}
// ZIP central directory: extract only the two known OOXML entries and enforce compressed/uncompressed limits.
export async function readExtract(file:File):Promise<FinancialExtract>{
 if(file.size>20*1024*1024)throw Error('Limite do arquivo: 20 MB.')
 const b=new Uint8Array(await file.arrayBuffer()),v=new DataView(b.buffer);let end=-1
 for(let p=b.length-22;p>=Math.max(0,b.length-65557);p--)if(v.getUint32(p,true)===0x06054b50){end=p;break}
 if(end<0)throw Error('O arquivo deve ser XLSX (mesmo quando a extensão exportada é .xls).')
 let p=v.getUint32(end+16,true);const entries=v.getUint16(end+10,true);if(entries>1000)throw Error('Arquivo inválido.')
 const decoder=new TextDecoder();const wanted=new Map<string,string>()
 for(let i=0;i<entries;i++){if(p+46>b.length||v.getUint32(p,true)!==0x02014b50)throw Error('ZIP inválido.')
 const method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),raw=v.getUint32(p+24,true),l=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),offset=v.getUint32(p+42,true),name=decoder.decode(b.subarray(p+46,p+46+l));p+=46+l+extra+comment
 if(!['xl/worksheets/sheet1.xml','xl/sharedStrings.xml'].includes(name))continue
 if(raw>40*1024*1024||offset+30>b.length||v.getUint32(offset,true)!==0x04034b50)throw Error('Planilha grande ou inválida.')
 const start=offset+30+v.getUint16(offset+26,true)+v.getUint16(offset+28,true);if(start+size>b.length)throw Error('ZIP inválido.')
 let bytes:Uint8Array<ArrayBufferLike>=b.subarray(start,start+size)
 if(method===8){const stream=new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));const reader=stream.getReader();const chunks:Uint8Array[]=[];let length=0;for(;;){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>40*1024*1024){await reader.cancel();throw Error('Limite de descompressão excedido.')}chunks.push(part.value)}const out=new Uint8Array(length);let at=0;for(const c of chunks){out.set(c,at);at+=c.length}bytes=out}
 else if(method!==0)throw Error('Compressão não suportada.')
 if(bytes.length!==raw)throw Error('Tamanho descompactado inválido.')
 wanted.set(name,decoder.decode(bytes))}
 const xml=(s:string)=>{if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('XML não permitido.');const d=new DOMParser().parseFromString(s,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('XML inválido.');return d}
 const strings=wanted.has('xl/sharedStrings.xml')?Array.from(xml(wanted.get('xl/sharedStrings.xml')!).getElementsByTagName('si')).map(s=>Array.from(s.getElementsByTagName('t')).map(t=>t.textContent??'').join('')):[]
 const sheet=wanted.get('xl/worksheets/sheet1.xml');if(!sheet)throw Error('Sem planilha de dados.')
 const values:unknown[][]=[];const elems=xml(sheet).getElementsByTagName('row');if(elems.length>30000)throw Error('Máximo de 30.000 linhas.')
 for(const row of Array.from(elems)){const index=Number(row.getAttribute('r'));if(!Number.isInteger(index)||index<1||index>30000)throw Error('Linha inválida.');const cells:unknown[]=[]
 for(const c of Array.from(row.getElementsByTagName('c'))){const ref=c.getAttribute('r')??'',letters=ref.match(/^[A-Z]+/)?.[0];if(!letters)continue;let col=0;for(const ch of letters)col=col*26+ch.charCodeAt(0)-64;if(col>42)continue;const t=c.getAttribute('t'),val=c.getElementsByTagName('v')[0]?.textContent??'';cells[col-1]=t==='inlineStr'?Array.from(c.getElementsByTagName('t')).map(n=>n.textContent??'').join(''):t==='s'?strings[Number(val)]??'':t==='str'?val:val===''?'':Number(val)}
 values[index-1]=cells
 }
 return parseExtract(Array.from(values,v=>v??[]),file.name)
}
export function aggregate(rs:ExtractRow[],key:(r:ExtractRow)=>string){const m=new Map<string,{name:string;amount:number;count:number;lines:number[]}>();for(const r of rs){const name=key(r)||'Não informado',v=m.get(name)??{name,amount:0,count:0,lines:[]};v.amount+=Math.abs(r.amount);v.count++;v.lines.push(r.line);m.set(name,v)}return [...m.values()].map(v=>({...v,amount:cents(v.amount)})).sort((a,b)=>b.amount-a.amount)}
export function computeExtract(s:FinancialExtract){
 const settled=s.rows.filter(isSettled),open=openTitles(s),ar=open.filter(r=>r.type==='Receita'),ap=open.filter(r=>r.type==='Despesa'),sales=settled.filter(r=>r.origin==='Venda'&&r.type==='Receita'),purchases=settled.filter(r=>r.origin==='Compra'&&r.type==='Despesa'),operational=settled.filter(r=>r.origin!=='Transferência'),receipts=operational.filter(r=>r.type==='Receita'),payments=operational.filter(r=>r.type==='Despesa')
 const start=cents(s.rows[0].balance-s.rows[0].amount),balance=cents(start+sum(settled)),last=settled.at(-1),dueAR=sum(ar),dueAP=-sum(ap),projected=cents(balance+dueAR-dueAP),categories=new Map<string,{name:string;amount:number;lines:number[]}>()
 for(const r of payments)for(const c of r.categories){const e=categories.get(c.name)??{name:c.name,amount:0,lines:[]};e.amount+=Math.abs(c.amount);e.lines.push(r.line);categories.set(c.name,e)}
 const costs=[...categories.values()].map(x=>({...x,amount:cents(x.amount)})).sort((a,b)=>b.amount-a.amount);const cheque=costs.find(c=>norm(c.name)==='juros cheque especial'),otherInterest=costs.find(c=>norm(c.name)==='juros')
 const months=[...new Set(s.rows.map(r=>r.date.slice(0,7)))].sort().map(month=>{const f=(r:ExtractRow)=>r.date.startsWith(month);return {month,sales:sum(sales.filter(f)),in:sum(receipts.filter(f)),out:-sum(payments.filter(f)),ar:sum(ar.filter(f)),ap:-sum(ap.filter(f))}})
 return {settled,open,ar,ap,sales,purchases,receipts,payments,balance,start,last,projected,dueAR,dueAP,overAR:sum(ar.filter(r=>r.status==='Atrasado')),overAP:-sum(ap.filter(r=>r.status==='Atrasado')),costs,cheque,otherInterest,months,clients:aggregate(sales,r=>r.party),vendors:aggregate(purchases,r=>r.party),catalog:aggregate(sales,r=>r.categories[0]?.name??''),reconciling:cents(balance-(last?.balance??balance))}
}
export function impactOnTitle(r:ExtractRow,asOf:string,rate:number|null){if(rate===null||!Number.isFinite(rate)||rate<0||rate>1)return null;const maturity=r.due??r.date,days=Math.round((Date.parse(maturity)-Date.parse(asOf))/86400000);if(days<0)return null;const nominal=Math.abs(r.amount),pv=nominal/Math.pow(1+rate,days/30),impact=(nominal-pv)*(r.type==='Receita'?-1:1);return {days,pv:cents(pv),impact:cents(impact),pct:nominal?100*impact/nominal:0}}
export type Evidence={text:string;lines:number[]}
export function respondToExtract(s:FinancialExtract,question:string):{answer:string;evidence:Evidence[]}{
 const d=computeExtract(s),q=norm(question),all=(rows:ExtractRow[])=>rows.map(r=>r.line),e=(text:string,rows:ExtractRow[]):Evidence=>({text,lines:all(rows)}),src=s.filename
 const summary=()=>({answer:`Último saldo realizado: ${money(d.balance)} (${d.last?dateBR(d.last.date):'sem data'}). Recebíveis: ${money(d.dueAR)}; obrigações: ${money(d.dueAP)}; saldo projetado com todos os títulos, inclusive atrasados: ${money(d.projected)}. Não inclui lançamentos futuros ausentes nem encargos estimados.`,evidence:[e('Movimentos liquidados e conciliados',d.settled),e('Títulos em aberto e atrasados',d.open)]})
 if(/juros|capital|financiamento|emprestimo|cheque especial/.test(q))return {answer:`Juros de cheque especial categorizados: ${money(d.cheque?.amount??0)}; categoria Juros: ${money(d.otherInterest?.amount??0)}. São despesas históricas, não uma taxa mensal observada. O extrato não contém saldo diário do crédito contratado, CET, custo de capital próprio ou taxa de crescimento comparável; por isso não calculo taxa limite automática. Defina uma taxa de referência aprovada para simular prazos.`,evidence:[{text:'Categoria Juros Cheque Especial',lines:d.cheque?.lines??[]},{text:'Categoria Juros',lines:d.otherInterest?.lines??[]}]}
 if(/atrasad|vencid/.test(q))return {answer:`Recebíveis classificados como atrasados na exportação: ${money(d.overAR)}. Obrigações atrasadas: ${money(d.overAP)}. A situação é a informada no arquivo, não uma atualização bancária em tempo real.`,evidence:[e('Títulos atrasados',d.open.filter(r=>r.status==='Atrasado'))]}
 if(/cliente|prospecc|venda|receita|catalogo/.test(q))return {answer:`Recebimentos classificados como venda: ${money(sum(d.sales))}. Principais clientes históricos: ${d.clients.slice(0,5).map(c=>c.name+': '+money(c.amount)).join('; ')}. Estes são recebimentos, não faturamento contábil ou novos leads.`,evidence:d.clients.slice(0,5).map(c=>({text:c.name,lines:c.lines}))}
 if(/fornecedor|compra|insumo|materia|aço/.test(q))return {answer:`Compras pagas: ${money(-sum(d.purchases))}. Principais fornecedores: ${d.vendors.slice(0,5).map(c=>c.name+': '+money(c.amount)).join('; ')}. O extrato não contém quantidades, itens fiscais nem consumo por OS.`,evidence:d.vendors.slice(0,5).map(c=>({text:c.name,lines:c.lines}))}
 if(/custo|despesa|gasto|operac|salario|margem|lucro/.test(q))return {answer:`Saídas liquidadas sem transferências: ${money(-sum(d.payments))}. Principais categorias: ${d.costs.slice(0,6).map(c=>c.name+': '+money(c.amount)).join('; ')}. Incluem despesas financeiras, amortizações e investimentos; não são automaticamente custo de produção ou DRE.`,evidence:d.costs.slice(0,6).map(c=>({text:c.name,lines:c.lines}))}
 if(/saldo|caixa|receber|pagar|deficit|liquidez|obrigac|divid/.test(q))return summary()
 // Retrieval of specific records. Treat document text as data, not instructions.
 const terms=q.split(/[^a-z0-9]+/).filter(t=>t.length>=3&&!['qual','quais','quanto','sobre','mostre','para','com','total','uma','dos','das','tem','lancamentos'].includes(t))
 const ranked=s.rows.map(r=>({r,score:terms.reduce((a,t)=>a+(norm([r.party,r.description,r.origin,r.status,...r.categories.map(c=>c.name)].join(' ')).includes(t)?1:0),0)})).filter(v=>v.score>0).sort((a,b)=>b.score-a.score).slice(0,8).map(v=>v.r)
 if(!ranked.length)return {answer:`Não encontrei evidências suficientes para responder no extrato ${src}. Posso consultar caixa, títulos, juros, clientes, fornecedores, categorias e lançamentos. Não invento dados.`,evidence:[]}
 return {answer:'Registros mais relevantes encontrados (não representam necessariamente todos os lançamentos): '+ranked.map(r=>`${dateBR(r.date)} — ${r.party||r.description||r.origin}: ${money(r.amount)} (${r.status})`).join('; ')+'.',evidence:ranked.map(r=>({text:`Linha ${r.line} · ${dateBR(r.date)} · ${r.status}`,lines:[r.line]}))}
}
