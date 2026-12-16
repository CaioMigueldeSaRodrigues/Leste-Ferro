# Painel executivo — Leste Ferro

## Leitura gerencial

A Visão executiva > Painel reúne os dados dos módulos existentes, respeitando o tenant e o perfil autenticado. Não grava ou altera lançamentos. Os atalhos abrem os módulos de origem; os filtros de período atual e anterior consideram dias inclusivos.

| Indicador | Origem / regra |
| --- | --- |
| Faturamento fiscal registrado | finance_balances: receitas ativas com referência fiscal e emissão no período; não representa verificação junto à SEFAZ |
| Recebimentos e pagamentos | settlements, data da liquidação, classificação do título financeiro ativo; caso haja vínculo não classificável, valores não são exibidos como completos |
| Caixa movimentado líquido | Recebimentos menos pagamentos; não é o saldo bancário |
| Competência | Títulos ativos pela data de competência; não é DRE contábil |
| Recebíveis/pagáveis e projeção | finance_balances, saldos em aberto hoje; vencidos em separado, próximos seis meses por vencimento incluindo o mês corrente |
| Contratos e saldo a faturar | order_metrics, OS abertas; valor contratado incluindo aditivos aprovados menos faturado, sem valores negativos por OS |
| Margens | order_metrics; estimada ponderada pelo valor contratual, realizada somente em OS concluídas elegíveis ponderada pelo faturamento |
| Atraso e previsão | project_delivery; prazo vencido, previsão posterior ao prazo ou previsão indeterminada |
| Custos | project_cost_detail + order_metrics; material, mão de obra, máquinas e demais custos apropriados, excluídas OS canceladas |
| Produção | RPC get_production_bi; reaproveita indicadores oficiais de avanço ponderado, bloqueios, kg, horas, produtividade e retrabalho |
| Comercial | opportunities por estágio atual, proposals e proposal_totals com última revisão por código; contratos mensais ativos |
| Alertas | delivery, produção, financeiro, compras, estoque, qualidade, SST e ativos |

Indicadores de carteira, margens, compromissos e alertas representam a posição atual, não uma fotografia histórica do período financeiro selecionado. O painel identifica explicitamente essa diferença.

## Segurança e atualização

- Consultas por tenant_id, perfil de leitura e RLS existentes. O cliente não usa service_role.
- Paginação ordenada por ID; acima de 5.000 linhas por fonte, ou se a leitura falhar/incompleta, a fonte fica indisponível. Não exibir total parcial como completo. Para volumes maiores, implementar RPCs agregadas no Postgres.
- Atualização periódica a cada 30 s e por eventos Realtime; fontes são lidas separadamente e não constituem um fechamento transacional único. Datas do painel seguem a referência de Manaus.
- Exportação CSV dos indicadores exibidos e impressão não geram registros fiscais ou contábeis.

## Homologação

Testes unitários em web/tests/executive-metrics.test.mjs: períodos, liquidação, projeção de saldos, margem, revisões e agrupamento temporal. A prévia visual usa dados fictícios e não conecta o banco de produção. Validar RLS, permissões, reconciliação bancária, DRE, qualidade dos dados importados e desempenho com volumetria real antes de uso operacional. 
