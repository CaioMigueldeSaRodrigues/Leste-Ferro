# Custo de capital pela taxa de crescimento

Menu **Financeiro → Custo de capital**. Somente perfis com leitura financeira veem o indicador; somente perfis com escrita financeira alteram os parâmetros. API: `get_capital_cost(p_tenant, p_as_of)`.

## Premissa

O custo de oportunidade do dinheiro é a **taxa de crescimento da própria empresa**, não a Selic: um real que fica no caixa pode ser reinvestido na operação e render o que a empresa cresce. Todas as taxas são mensais e os prazos são convertidos por 30 dias ao mês, com juros compostos.

## Cálculos

| Indicador | Fórmula |
|---|---|
| Crescimento mensal (g) | `(receita últimos N meses ÷ receita N meses anteriores)^(1/N) − 1`, por competência dos títulos de receita. N = janela (3, 6, 9 ou 12; padrão 6). Uma taxa manual, se informada, substitui a apurada. Crescimento negativo é tratado como zero nos valores e sinalizado. |
| Prazo de cada título | `vencimento − emissão` (ou competência, sem emissão), mínimo zero |
| PMP / PMR | prazo médio ponderado pelo valor das despesas / receitas da janela |
| Ganho na compra a prazo | `valor × ((1+g)^(prazo/30) − 1)`; no período usa o prazo total; em aberto usa os dias que faltam até o vencimento |
| Desconto à vista que empata | `1 − (1+g)^(−PMP/30)`. Desconto maior que isso: pagar à vista compensa |
| Diferença de prazo | `PMR − PMP`. Positiva = a empresa paga antes de receber |
| Capital empatado | `pagamentos diários médios × diferença de prazo` |
| Perda de capital | por mês `capital empatado × g`; em 12 meses `capital empatado × ((1+g)^12 − 1)` |
| Juros máximos | taxa mensal = g; valor = `capital empatado × ((1+g)^(diferença/30) − 1)` |
| Prazo máximo do empréstimo | a diferença de prazo, em dias: depois disso os recebimentos já cobrem o capital |
| Empréstimo informado | `capital empatado × ((1+i)^(diferença/30) − 1)`; compensa quando `i < g` |

O indicador também mostra contas a receber e a pagar **a partir da data de referência**, e sinaliza quando o contas a pagar é menor que o contas a receber nesse horizonte.

## Limites

- Gerencial: não substitui análise de crédito, contrato bancário, IOF/tarifas nem orientação do contador.
- Depende de títulos lançados com competência, emissão e vencimento corretos. Sem 2×N meses de faturamento, informe a taxa manual.
- Pagamentos diários usam todas as despesas da janela (fornecedores, folha e demais títulos).
