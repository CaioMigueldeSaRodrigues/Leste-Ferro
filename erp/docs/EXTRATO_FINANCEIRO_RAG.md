# Extrato financeiro real e Ferraz
Importação local do extrato completo Conta Azul, layout de 42 colunas. A extensão .xls é aceita quando o conteúdo é OOXML ZIP. O importador rejeita layouts diferentes, datas/sinais incompatíveis e arquivos grandes, e não retém a coluna de identificador fiscal nem observações. Nomes e descrições permanecem privados.
A base fica **em memória da sessão**, somente para administrador/diretor. Não há persistência nem mutação do banco a partir do arquivo. Reimporte após recarregar. Não enviar o extrato ao repositório ou provedor LLM.
## Semântica comum
- saldo inicial = primeiro saldo menos primeiro movimento; saldo realizado = inicial + Conciliado/Quitado/Transferido. Transferências entram no saldo e são excluídas de entradas/saídas econômicas.
- A receber e pagar = Em aberto + Atrasado. Saldo projetado = saldo realizado + AR - AP. Perdido/Desconsiderado não entra. Vencidos da exportação são separados da data de vencimento para a projeção hoje.
- Compras e vendas são liquidações por origem; não inferir estoque, faturamento fiscal ou valores da DRE. Categorias de venda orientam catálogo, fornecedores orientam compras.
- Valor presente por título usa taxa mensal aprovada e dias até vencimento. O cenário de caixa tem CET informado pelo gestor, balança a data de referência e custos/receitas adicionais não registrados, nunca duplica compromissos. Ausência de CET não equivale a custo zero.
- Ferraz financeiro: busca estruturada e lexical, síntese determinística com evidência das linhas. Nenhum LLM externo, nem embedding para este extrato. O assistente documental existente tem busca híbrida e LLM quando configurado. 
## Próxima implantação
PostgreSQL local/self-hosted em SSD, migração de staging com identificadores estáveis e reconciliados, RLS, trilha e controle de duplicidade. Validação do contador antes de converter títulos em lançamentos reais. Associar notas XML e chaves de OS em fontes próprias; não inferir vínculos pelo nome ou pela descrição. 

## Persistência opcional no servidor próprio (código preparado)
A migração financeira de staging cria snapshots imutáveis, deduplicados por SHA-256 das linhas, isolados por empresa e restritos à diretoria via RLS. A aplicação autenticada pode salvar ou carregar explicitamente o snapshot no PostgreSQL próprio; o endpoint de consulta usa o JWT do usuário, o mesmo snapshot e registra fontes em ai_runs. A prévia privada não usa esses endpoints: permanece exclusivamente em memória. Banco, migração e endpoints ainda precisam ser homologados no servidor Leste Ferro.
