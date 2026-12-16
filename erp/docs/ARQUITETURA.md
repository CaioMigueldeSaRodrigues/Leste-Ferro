# Arquitetura de referência

```mermaid
flowchart TB
  Web[Next.js Web] --> Auth[Supabase Auth]
  Android[Kotlin Compose] --> Auth
  Android --> Room[Room / fila local]
  Room --> Work[WorkManager]
  Work --> REST[PostgREST / RPC]
  Web --> REST
  Web --> Agent[API Next / ferramentas somente leitura]
  REST --> RLS[Postgres / RLS / funções]
  Agent --> RLS
  RLS --> Outbox[Eventos + auditoria]
  RLS --> BI[Views analíticas]
  RLS --> V[pgvector / FTS]
  Work --> Storage[Storage privado]
  Web --> Storage
  Agent -. provedor opcional .-> Model[LLM / embeddings]
```

## Entidades e invariantes
```mermaid
erDiagram
 TENANTS ||--o{ MEMBERSHIPS : autoriza
 TENANTS ||--o{ PARTNERS : possui
 PARTNERS ||--o{ OPPORTUNITIES : solicita
 PARTNERS ||--o{ PROPOSALS : recebe
 PROPOSALS ||--o{ PROPOSAL_LINES : compoe
 PROPOSALS ||--o| WORK_ORDERS : aprova
 WORK_ORDERS ||--|| ORDER_BASELINES : congela
 WORK_ORDERS ||--o{ FABRICATION_ORDERS : planeja
 FABRICATION_ORDERS ||--o{ TIME_LOGS : aponta
 TIME_LOGS ||--o| TIME_COSTS : congela
 MATERIALS ||--o{ STOCK_MOVEMENTS : movimenta
 WORK_ORDERS ||--o{ STOCK_MOVEMENTS : consome
 WORK_ORDERS ||--o{ MEASUREMENTS : mede
 MEASUREMENTS ||--o{ FINANCIAL_TITLES : fatura
 FINANCIAL_TITLES ||--o{ SETTLEMENTS : liquida
 PARTNERS ||--o{ ASSETS : possui
 ASSETS ||--o{ MAINTENANCE_JOBS : manutem
 WORK_ORDERS ||--o{ FIELD_DIARIES : documenta
 WORK_ORDERS ||--o{ DOCUMENTS : vincula
 DOCUMENTS ||--o{ DOCUMENT_CHUNKS : indexa
```
IDs UUID e relacionamentos compostos por tenant evitam referências cruzadas; RLS garante acesso em todas as tabelas expostas. Sem DELETE para clientes autenticados; registros críticos ficam imutáveis. A trilha registra ator, operação, instante e versão; não armazena integralmente imagens nem conteúdo sensível anterior. Aprovação direta de status pela API bloqueada por política. Functions privilegiadas privadas verificam identidade/papel/tenant, search_path vazio e wrappers públicos estreitos. Eventos atômicos sem conteúdo sensível alimentam futuros workers.

## Semântica
- Peso perfil = qtd × comprimento × kg/m; chapa = qtd × área × kg/m². Valores de engenharia vêm do cadastro/fonte validada, não da densidade presumida. Perda é acréscimo ao consumo líquido.
- Preço sugerido = custo total/(1−tributos−comissão−margem). Percentuais do valor da venda. Preço em centavos; volume e custo técnico com precisão decimal. Não confundir margem e markup.
- Apontamentos validados congelam custo por hora vigente (mão de obra e máquina separadas). Custo OS = materiais líquidos + custo de apontamentos + outras apropriações. Não repetir contas a pagar como custo sem regra de apropriação.
- Receita faturada = título ativo com data de emissão e referência fiscal; caixa = liquidação. Medição é incremental. Fluxo futuro = saldo em aberto por vencimento, não previsão estatística.
- Margem apurada gerencial aparece somente em OS concluída e com faturamento; aplica taxas comercialmente congeladas, não substitui DRE/fiscal. Qualidade e SST são evidências, não liberação automática.
- AI pode consultar view financeira por código exato da OS; não executa SQL gerado nem invoca RPC de escrita. A cópia de orçamento é um rascunho iniciado pelo usuário e exige confirmação; aprovação é ação distinta.
