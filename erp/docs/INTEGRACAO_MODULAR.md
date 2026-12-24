# Integração modular — fluxo industrial Leste Ferro

O ERP é um **monólito modular transacional**, com contratos de RPC, entidades de domínio, eventos persistidos (outbox) e read models independentes. Isso evita os custos e falhas distribuídas de microserviços prematuros. Módulos podem evoluir e ser extraídos sem reescrever as telas. A base única é fonte de verdade; Realtime é apenas invalidação do cache, com consulta autorizada e fallback periódico.

```mermaid
flowchart LR
  CRM[CRM / carteira / ativos] -->|qualify_lead| BUD[Orçamento versionado]
  BUD -->|approve_proposal| OS[OS / baseline]
  OS --> PLAN[Lista de materiais]
  PLAN --> RES[Reserva de saldo]
  PLAN -->|faltas| PO[Compras: rascunho]
  PO -->|authorize_purchase| FISC[NF-e XML / conferência]
  FISC -->|receive_purchase_invoice| STOCK[Estoque]
  FISC --> AP[Contas a pagar]
  STOCK -->|post_stock| OS
  APP[Android offline] -->|time_logs| PROD[Oficina / campo]
  PROD -->|validate_time| COST[Custos de MO e máquinas]
  OS --> MED[Medição / aceite]
  MED --> FIN[Faturamento e contas a receber]
  AP --> FIN
  STOCK --> BI[BI / custos por obra]
  COST --> BI
  FIN --> BI
  STOCK --> ACC[Pré-lançamento gerencial]
  COST --> ACC
  FIN --> ACC
  OS -. eventos .-> OUT[Outbox / auditoria]
  FISC -. eventos .-> OUT
  PROD -. eventos .-> OUT
  OUT -. consumidores futuros .-> RAG[IA / notificações]
```

## Contratos e responsabilidade

| Módulo | Comando | Resultado confirmado |
|---|---|---|
| Comercial | generate_prospects / qualify_lead | Sugestões da carteira e de manutenção prevista em até 30 dias, sem enviar mensagens; orçamento rascunho com parâmetros reais |
| Orçamento | approve_proposal | Revisão congelada; OS, baseline, necessidade por SKU, reserva e rascunho por falta, em uma transação |
| Compras | authorize_purchase | Fornecedor, valor por unidade base e prazo aprovados por direção; não envia pedido externamente |
| Fiscal | receive_purchase_invoice | XML, recebedor e emitente conferidos, itens mapeados, entrada, reserva da OS e parcelas a pagar atomicamente |
| Estoque | post_stock | Razão de movimentações, saldo livre, custo médio, retorno de sobra e desvio real |
| Oficina/campo | time_logs / validate_time | Fila persistida localmente, UUID, apontamento pendente e custos congelados ao validar |
| Financeiro | approve_measurement / settle_title | Registro de medição, faturamento informado, saldos e liquidação |
| BI | project_delivery / project_material_control / project_cost_detail | Consultas RLS de prazo, horas, planejado × realizado |
| Contabilidade | accounting_prepostings | Lançamentos gerenciais sugeridos, sem emissão de escrituração ou classificação fiscal presumida |

## Premissas e homologação

- Configurar CNPJ de destino e CNPJ dos fornecedores. XML até 2 MB, formato NF-e com chave de 44 dígitos, itens, quantidades, total e parcelas. Conferência da autorização/cancelamento na SEFAZ e do documento físico é etapa humana até integração homologada. Não é emissor de NF-e/NFS-e.
- Compra automática **é rascunho**, nunca obrigação financeira ou transmissão externa antes da confirmação. Recebimento parcial permitido até a quantidade autorizada. Nota repetida é rejeitada integralmente. Para NFs que abrangem várias OS, vínculo contábil/financeiro no cabeçalho é geral; detalhamento por OS nos itens. A diferença total da NF versus valor dos pedidos fica em conta gerencial de diferença a classificar. A conta a pagar não é custo industrial adicional; só consumo apropriado entra no custo da OS.
- Estoque: base por SKU; peso líquido, perdas e arredondamento para unidades inteiras. Custo médio a centavos; validar critérios contábeis de valorização com responsável. Retalhos/lotes e conversão de unidades do XML precisam de conferência humana; não há otimizador de plano de corte. Reserva inicial usa saldo livre; entrada do pedido vinculado aloca à respectiva OS. Excesso de material é desvio, não desaparece. Replanejamento de demandas, cancelamento e reversão fiscal formal ainda exigem comandos específicos.
- Planejamento da fabricação: etapas e horas planejadas cadastradas pela engenharia. Progresso ponderado por horas planejadas, não soma o mesmo kg em diversas etapas. ETA em dias corridos pelo ritmo observado com pelo menos dois dias de apontamento; nulo se dados insuficientes. Não é promessa de prazo; calendário, turnos, dependências e bloqueios requerem evolução posterior.
- O Android registra dados offline por usuário/tenant. Após conexão, WorkManager tenta transmitir; supervisão valida produção e custo. Cache atualiza em sincronização manual, envio e trabalho periódico (mínimo 15 minutos do Android; sistema operacional pode adiar). No web, notificações Realtime + atualização periódica. Sem prometer entrega instantânea offline.
- Pré-lançamentos são gerenciais, com débito e crédito sugeridos. Plano de contas real, centros de custo, competência, impostos, resíduos de arredondamento, ajustes/reversões, exportação para contador e conciliação bancária requerem homologação. Nenhuma transmissão contábil ou tributária foi habilitada.
- Nenhuma chave, CNPJ real, trabalhadores ou contratos reais no Git. Ambientes separados. Migração de dados somente após aprovação.
- Eventos de alteração e aprovação persistidos no outbox existente; consumidores de alerta, integração contábil e reindexação RAG autônoma devem ter checkpoint, deduplicação por event ID, retries, DLQ e escopo de tenant. Nesta etapa as consultas BI são dinâmicas (views) e não dependem de entrega do evento.

## Testes
`cd erp/web && npm test && npm run typecheck && npm run build`. PGlite valida migrações, RLS, conversão, faltas, recepção XML, parcelas, reserva, saldo e projeção; homologar concorrência, restore, fiscal e dispositivos reais em PostgreSQL/Supabase e Android.
