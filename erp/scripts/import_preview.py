#!/usr/bin/env python3
"""Importação de cadastros: valida CSV e só escreve com --apply explícito.
Formato de exportação é padronizado, não depende do layout visual da planilha.
"""
import argparse,csv,json,os,sys,uuid,urllib.request,urllib.error
from decimal import Decimal,InvalidOperation
CONFIG={
    'partners':({'code','name','kind'},{'tax_id','contact','email','phone','city','state','payment_terms'},'code'),
    'materials':({'sku','name','family','unit'},{'specification','length_m','width_m','kg_per_base','minimum_qty','location'},'sku'),
    'teams':({'name'},{'leader','description'},'name'),
    'services':({'code','name','unit'},{'description'},'code'),
    'equipment':({'code','name'},{'serial','location','status'},'code'),
}
ENUM={'kind':{'cliente','fornecedor','ambos'},'family':{'perfil','chapa','retalho','consumivel','outro'},'unit':{'kg','m','m2','un','l','h','servico'},'status':{'disponivel','em_uso','manutencao','inativo'}}
NUM={'length_m','width_m','kg_per_base','minimum_qty'}
def parse(path,table,tenant):
    required,optional,key=CONFIG[table];rows=[];seen=set()
    with open(path,encoding='utf-8-sig',newline='') as f:
        sample=f.read(8192);f.seek(0)
        reader=csv.DictReader(f,dialect=csv.Sniffer().sniff(sample,delimiters=',;'))
        fields=set(reader.fieldnames or [])
        if not required<=fields or fields-(required|optional):raise ValueError(f'Colunas esperadas: obrigatórias {sorted(required)}, opcionais {sorted(optional)}')
        for line,r in enumerate(reader,2):
            if None in r:raise ValueError(f'Linha {line}: colunas excedentes')
            data={k:(v or '').strip() for k,v in r.items() if (v or '').strip()}
            if not required<=data.keys():raise ValueError(f'Linha {line}: campos obrigatórios ausentes')
            if data[key] in seen:raise ValueError(f'Linha {line}: chave duplicada no arquivo')
            seen.add(data[key])
            for k,v in list(data.items()):
                if k in ENUM and v not in ENUM[k]:raise ValueError(f'Linha {line}: categoria inválida em {k}')
                if table=='materials' and k=='unit' and v not in {'kg','m','m2','un','l'}:raise ValueError(f'Linha {line}: unidade de material inválida')
                if k in NUM:
                    try:
                        d=Decimal(v.replace(',','.'))
                        if not d.is_finite() or d<0:raise InvalidOperation()
                        data[k]=str(d)
                    except InvalidOperation:raise ValueError(f'Linha {line}: número inválido em {k}')
            rows.append({'tenant_id':tenant,**data})
    return rows
def main():
    p=argparse.ArgumentParser();p.add_argument('table',choices=CONFIG);p.add_argument('csv');p.add_argument('--tenant',required=True,type=lambda x:str(uuid.UUID(x)));p.add_argument('--apply',action='store_true')
    args=p.parse_args();rows=parse(args.csv,args.table,args.tenant)
    print(f'{len(rows)} registros validados. Não foram exibidos dados pessoais.')
    if not args.apply:return
    if len(rows)>500:raise ValueError('Limite por importação: 500; separe lotes e reconcilie')
    url=os.environ['SUPABASE_URL'].rstrip('/');key=os.environ['SUPABASE_PUBLISHABLE_KEY'];jwt=os.environ['ERP_USER_JWT']
    if not url.startswith('https://'):raise ValueError('Aplique apenas via HTTPS')
    # Uma requisição atômica: sem upsert. Duplicidade resulta em erro, nunca sobrescrita.
    req=urllib.request.Request(url+'/rest/v1/'+args.table,method='POST',data=json.dumps(rows).encode(),headers={'Content-Type':'application/json','apikey':key,'Authorization':'Bearer '+jwt,'Prefer':'return=minimal, missing=default'})
    with urllib.request.urlopen(req,timeout=60) as response:print('Importação confirmada:',response.status)
if __name__=='__main__':
    try:main()
    except (ValueError,KeyError,urllib.error.URLError) as e:
        print('Importação não concluída:',str(e),file=sys.stderr);sys.exit(1)
