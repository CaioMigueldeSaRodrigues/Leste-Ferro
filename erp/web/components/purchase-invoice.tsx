'use client'
import {useEffect,useState,type FormEvent} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
type Row=Record<string,unknown>
type Item={item_number:number,fiscal_qty:number,fiscal_code:string,fiscal_unit:string,fiscal_value:number,name:string,purchase_id:string,base_qty:string}
type Parcel={due_on:string,amount:string}
type Invoice={key:string,number:string,issued:string,total:number,cnpj:string,items:Item[],parcels:Parcel[],xml:string}
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Manaus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const read=(root:ParentNode,tag:string)=>root.querySelector(tag)?.textContent?.trim()??''
function parseInvoice(xml:string):Invoice{
 if(/<!\s*(DOCTYPE|ENTITY)/i.test(xml))throw Error('XML contém declaração proibida.')
 const doc=new DOMParser().parseFromString(xml,'application/xml')
 if(doc.querySelector('parsererror'))throw Error('XML inválido.')
 const nf=doc.querySelector('infNFe')
 if(!nf)throw Error('Documento não contém infNFe.')
 const key=(nf.getAttribute('Id')??'').replace(/^NFe/,'')
 const number=read(nf,'ide nNF'),issued=read(nf,'ide dhEmi').slice(0,10),total=Number(read(nf,'ICMSTot vNF')),cnpj=read(nf,'emit CNPJ')
 if(!/^\d{44}$/.test(key)||!number||!issued||!(total>0)||!/^[0-9A-Z]{14}$/.test(cnpj))throw Error('Cabeçalho da NF-e incompleto.')
 const items=Array.from(nf.querySelectorAll('det')).map(det=>({item_number:Number(det.getAttribute('nItem')),fiscal_qty:Number(read(det,'prod qCom')),fiscal_code:read(det,'prod cProd'),fiscal_unit:read(det,'prod uCom'),fiscal_value:Number(read(det,'prod vProd')),name:read(det,'prod xProd'),purchase_id:'',base_qty:read(det,'prod qCom')}))
 if(!items.length||items.length>500||items.some(x=>!x.item_number||!(x.fiscal_qty>0)||!x.fiscal_unit))throw Error('Itens inválidos ou acima de 500.')
 const parcels=Array.from(nf.querySelectorAll('cobr dup')).map(d=>({due_on:read(d,'dVenc'),amount:read(d,'vDup')}))
 return {key,number,issued,total,cnpj,items,parcels:parcels.length?parcels:[{due_on:issued,amount:total.toFixed(2)}],xml}
}
export function PurchaseInvoicePanel({db,tenant,onSaved}:{db:SupabaseClient,tenant:string,onSaved:(message:string)=>void}){
 const [invoice,setInvoice]=useState<Invoice|null>(null),[suppliers,setSuppliers]=useState<Row[]>([]),[orders,setOrders]=useState<Row[]>([]),[materials,setMaterials]=useState<Row[]>([]),[supplier,setSupplier]=useState(''),[receipt,setReceipt]=useState(today()),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false)
 useEffect(()=>{void Promise.all([db.from('partners').select('id,name,tax_id').eq('tenant_id',tenant).in('kind',['fornecedor','ambos']).eq('active',true).is('deleted_at',null),db.from('purchase_balances').select('*').eq('tenant_id',tenant).eq('status','aberto').gt('remaining_qty',0),db.from('materials').select('id,sku,name,unit').eq('tenant_id',tenant).is('deleted_at',null)]).then(([s,o,m])=>{if(s.error||o.error||m.error){setMessage((s.error||o.error||m.error)?.message??'Erro de consulta');return}setSuppliers(s.data??[]);setOrders(o.data??[]);setMaterials(m.data??[])})},[db,tenant])
 // Existing purchase_balances omits supplier_id; retrieve supplier/order links independently.
 const [links,setLinks]=useState<Row[]>([])
 useEffect(()=>{void db.from('purchase_items').select('id,supplier_id,order_id,material_id').eq('tenant_id',tenant).eq('status','aberto').is('deleted_at',null).then(({data,error})=>{if(error)setMessage(error.message);else setLinks(data??[])})},[db,tenant,invoice?.key])
 const options=orders.filter(o=>links.some(l=>l.id===o.id&&l.supplier_id===supplier))
 function changeItem(index:number,patch:Partial<Item>){setInvoice(v=>v&&({...v,items:v.items.map((it,i)=>i===index?{...it,...patch}:it)}));setConfirm(false)}
 async function send(e:FormEvent){e.preventDefault();if(!invoice||!confirm||!supplier)return;setBusy(true);setMessage('');try{
  if(invoice.items.some(i=>!i.purchase_id||!(Number(i.base_qty)>0)))throw Error('Associe os itens aos pedidos e confira a quantidade base.')
  const {error}=await db.rpc('receive_purchase_invoice',{p_tenant:tenant,p_supplier:supplier,p_key:invoice.key,p_number:invoice.number,p_issued:invoice.issued,p_received:receipt,p_total:invoice.total,p_xml:invoice.xml,p_lines:invoice.items.map(({name:_,...item})=>({...item,base_qty:Number(item.base_qty)})),p_installments:invoice.parcels.map(p=>({...p,amount:Number(p.amount)})),p_confirm:true})
  if(error)throw error;setInvoice(null);setConfirm(false);setMessage('NF registrada. Estoque e parcelas atualizados.');onSaved('NF registrada: estoque e contas a pagar atualizados.')
 }catch(e){setMessage(e&&typeof e==='object'&&'message'in e?String(e.message):String(e))}finally{setBusy(false)}}
 return <section className="data-card" style={{padding:20,marginBottom:18}}><h2>Recebimento por XML da NF-e</h2><p className="help">Configure o CNPJ da empresa antes de importar. Importação e conferência física/fiscal. O custo de estoque segue o pedido autorizado; diferenças aguardam classificação contábil. Não consulta autorização ou cancelamento na SEFAZ.</p>
 <input type="file" accept=".xml,text/xml,application/xml" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;setMessage('');setInvoice(null);setConfirm(false);try{if(f.size>2097152)throw Error('Limite de 2 MB.');const parsed=parseInvoice(await f.text());setInvoice(parsed);setSupplier(String(suppliers.find(s=>String(s.tax_id??'').toUpperCase().replace(/[^0-9A-Z]/g,'')===parsed.cnpj)?.id??''))}catch(err){setMessage(err instanceof Error?err.message:String(err))}finally{e.target.value=''}}}/>
 {invoice&&<form onSubmit={send}><p><b>NF {invoice.number}</b> · {invoice.issued} · Total R$ {invoice.total.toFixed(2)} · CNPJ {invoice.cnpj}</p><div className="form-grid"><label>Fornecedor<select required value={supplier} onChange={e=>{setSupplier(e.target.value);setConfirm(false)}}><option value="">Selecione</option>{suppliers.filter(s=>String(s.tax_id??'').toUpperCase().replace(/[^0-9A-Z]/g,'')===invoice.cnpj).map(s=><option key={String(s.id)} value={String(s.id)}>{String(s.name)}</option>)}</select></label><label>Recebimento físico<input required type="date" value={receipt} onChange={e=>{setReceipt(e.target.value);setConfirm(false)}}/></label></div>
 <div className="table-scroll"><table><thead><tr><th>Item fiscal</th><th>Quantidade NF</th><th>Pedido autorizado</th><th>Quantidade na unidade de estoque</th></tr></thead><tbody>{invoice.items.map((it,i)=><tr key={it.item_number}><td>{it.name} ({it.fiscal_code})</td><td>{it.fiscal_qty} {it.fiscal_unit}</td><td><select required value={it.purchase_id} onChange={e=>changeItem(i,{purchase_id:e.target.value})}><option value="">Vincular pedido</option>{options.map(o=>{const m=materials.find(m=>m.id===o.material_id);return <option key={String(o.id)} value={String(o.id)}>{String(o.reference)} · {String(m?.sku??'')} {String(m?.name??'')} · saldo {String(o.remaining_qty)} {String(m?.unit??'')}</option>})}</select></td><td><input required type="number" min="0.0001" step="0.0001" value={it.base_qty} onChange={e=>changeItem(i,{base_qty:e.target.value})}/>{String(materials.find(m=>m.id===orders.find(o=>o.id===it.purchase_id)?.material_id)?.unit??'')}</td></tr>)}</tbody></table></div>
 <h3>Parcelas a pagar</h3>{invoice.parcels.map((p,i)=><div className="form-grid" key={i}><label>Vencimento<input required type="date" value={p.due_on} onChange={e=>{const v=e.target.value;setInvoice(x=>x&&({...x,parcels:x.parcels.map((p,j)=>j===i?{...p,due_on:v}:p)}));setConfirm(false)}}/></label><label>Valor (R$)<input required type="number" min=".01" step=".01" value={p.amount} onChange={e=>{const v=e.target.value;setInvoice(x=>x&&({...x,parcels:x.parcels.map((p,j)=>j===i?{...p,amount:v}:p)}));setConfirm(false)}}/></label><button className="tiny" type="button" onClick={()=>{setInvoice(x=>x&&({...x,parcels:x.parcels.filter((_,j)=>j!==i)}));setConfirm(false)}}>Remover parcela</button></div>)}<button className="secondary" type="button" onClick={()=>{setInvoice(x=>x&&({...x,parcels:[...x.parcels,{due_on:today(),amount:''}]}));setConfirm(false)}}>Adicionar parcela</button>
 <label className="confirm"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Conferi fornecedor, documento, recebimento físico, unidades, vínculos e parcelas.</label><button className="primary" disabled={!confirm||busy||!supplier}> {busy?'Registrando...':'Confirmar NF, estoque e financeiro'}</button></form>}
 {message&&<p role="status">{message}</p>}</section>
}
