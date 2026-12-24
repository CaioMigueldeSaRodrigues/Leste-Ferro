# BI de produção — Leste Ferro

## Acesso
No portal web, acesse **Obras e produção → BI de produção** (também disponível pelo botão na Visão geral). Selecione a empresa, o período de apontamentos, situação da OS e/ou código, título ou cliente. A tabela é paginada; os cartões são calculados sobre **toda** a seleção, não apenas a página. Abra uma OS para visualizar etapas/OF, avanço, horas, custos e material permitido ao perfil.

O BI usa o mesmo Postgres das OS, ordens de fabricação, apontamentos web/Android, material e custos já apropriados. Não cria cópia editável nem digitação adicional. Notificações Supabase Realtime invalidam a consulta; também há atualização manual e periódica (30 s enquanto a página estiver visível).

```mermaid
flowchart LR
  OS[OS + baseline] --> OF[OF / etapas planejadas]
  APP[Android ou web] --> LOG[Apontamento pendente]
  LOG -->|validate_time| VALID[Validação + custo congelado]
  OF --> FAT[Visões semânticas BI]
  VALID --> FAT
  ST[Estoque / consumo real] --> FAT
  FIN[Custos apropriados] --> FAT
  FAT --> API[RPC somente leitura com RLS]
  API --> DASH[BI de Produção]
  VALID -. eventos / Realtime .-> DASH
```

## Contratos semânticos

| Fonte / indicador | Definição |
|---|---|
| production_bi_activity | Um apontamento; dimensões OS, OF, processo, unidade, data, equipe atualmente atribuída e equipamento. Custos nulos se perfil sem escopo financeiro. |
| production_bi_stages | Uma OF; planejado × executado, horas validadas, retrabalho e bloqueio. OF cancelada permanece no histórico. |
| production_bi_orders | Uma OS; baseline, plano de OF, estado, avanço ponderado, prazo, horas e custos acumulados. Usa project_delivery e project_cost_detail existentes. |
| get_production_bi | Agrega no servidor. Filtro de situação e busca define carteira; data inclusiva filtra somente **produção no período** (até 366 dias). Paginação independente dos totais. |
| get_production_bi_order | Detalhe acumulado de uma OS, etapas e materiais autorizados. |

### Fórmulas e interpretação

- **Avanço físico por OS:** soma das horas planejadas de cada OF não cancelada multiplicadas pela fração validada de quantidade executada (limitada a 100%), dividida pela soma das horas planejadas dessas OF. Usa `project_delivery`. Sem etapas ou com etapa sem horas planejadas, o avanço é nulo (sem plano completo). Não é porcentagem de tempo decorrido.
- **Avanço da carteira:** horas ganhas / horas planejadas apenas nas OS não canceladas com avanço calculável; o cartão informa quantidade coberta e OS sem plano. Não é média simples de percentuais.
- **Horas efetivas:** soma de apontamentos validados, inclusive trabalho realizado em OF depois cancelada. Pendentes aparecem em separado, não entram em produção nem custo.
- **Kg final:** apenas kg validado em OF marcada para liberação final. Quantidades intermediárias são agrupadas por processo **e unidade** (kg, un, m, m²), sem totalizar unidades heterogêneas ou contar o mesmo produto a cada etapa.
- **Produtividade final:** kg liberado / horas de mão de obra de todas as etapas selecionadas; nulo quando não há horas. Pode ser zero em períodos com fabricação intermediária, não equivale à produtividade individual de solda/corte.
- **Retrabalho:** horas de retrabalho / horas de mão de obra validadas. Não é taxa de sucata.
- **Utilização de equipamento:** horas registradas e dias com uso; não é OEE ou taxa de utilização de capacidade instalada, pois turnos/disponibilidade ainda não foram informados.
- **Custos:** custos congelados na validação, material efetivamente apropriado e demais custos da camada financeira. Custo médio/h é custo apropriado dividido pelas respectivas horas validadas. Números financeiros só para escopo finance; valores não autorizados ficam nulos.
- **Previsão de entrega:** segue project_delivery, extrapolação em dias corridos pelo ritmo validado, exige ao menos dois dias de amostra. Sem plano/amostra, não apresenta data fictícia. Prazo vencido e risco de atraso estão separados.
- **Carteira acumulada x período:** plano, avanço, custos totais e prazos são acumulados; fluxo diário, horas, kg liberado e custos MO/máquina do período obedecem ao filtro de datas. O orçamento de OS cancelada não compõe a carteira planejada, mas o trabalho/custo ocorrido não é apagado.
- **Equipe:** atribuição atual da OF, com fallback da OS. Não representa uma dimensão temporal histórica de lotação de trabalhadores; alterações de equipe podem reclassificar históricos.

## Verificação
As views usam security_invoker e permissões existentes; RPCs validam o tenant e escopo execution, não usam service_role. Testes PGlite incluem produção com duas OF de unidades diferentes, período, pendência, custo/h, previsão, paginação e bloqueio cross-tenant/custos para operador. Homologar em Supabase real (performance, Realtime e concorrência) antes de uso produtivo. Sem dados reais ou credenciais embutidos.
