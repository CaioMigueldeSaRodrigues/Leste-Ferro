# Leste Ferro — ERP Industrial
**Entrega v0.1 / candidato a homologação.** Sistema engineer-to-order, independente do website institucional da raiz.

O ERP nasce com um único banco, identificadores por empresa, eventos de domínio e uma camada analítica reutilizada pelo assistente. Nenhum dado real, senha, certificado, proposta ou planilha da empresa foi incluído neste repositório público.

## Início rápido

1. Escolha um **projeto Supabase de homologação, vazio** e sem dados de produção. Defina orçamento de infraestrutura, região, usuários e responsável pelo banco. Não aplique a migração a um banco existente sem revisão.
2. Em ambiente com Docker e Supabase CLI (versão compatível com `config.jsonc`), em `erp/`: `supabase start`, `supabase db reset` **somente no banco local descartável**. Para homologação remota: vincule deliberadamente o projeto e revise `supabase migration list` e `supabase db push --dry-run` antes de `supabase db push`.
3. Crie contas de usuários pelo painel Auth; desative cadastro público de usuários e autenticação anônima. Provisione empresa e associação conforme `docs/OPERACAO.md`. Nenhuma senha padrão.
4. Em `erp/web/`: copie `.env.example` para `.env.local`, informe URL do projeto e chave **publicável** (não service_role). `npm ci`, `npm run dev`. Acesse http://localhost:3000.
5. `npm test` executa as migrações em PostgreSQL WASM/PGlite com pgvector e um simulador explicitamente isolado das funções Auth/Storage. `npm run typecheck` e `npm run build` verificam a aplicação. As fixtures são fictícias, não são seed de produção.

## Fluxo

```mermaid
flowchart LR
  CRM[CRM / visita] --> ORC[Orçamento e composição]
  ORC --> AP{Aprovação humana}
  AP --> OS[OS e custos congelados]
  OS --> OF[OF e apontamento]
  OS --> EST[Compras e consumo]
  OS --> CAM[Diário / fotos / checklist]
  OS --> Q[Qualidade e SST]
  OS --> MAN[Ativos e manutenção]
  OS --> MED[Medições aprovadas]
  MED --> FIN[Títulos e liquidações]
  OF --> BI[Camada semântica]
  EST --> BI
  FIN --> BI
  OS --> BI
  DOC[Documentos privados] --> RAG[Busca híbrida / fontes]
  BI --> RAG
```

## Implementado

| Área | Implementação |
|---|---|
| Cadastros | Parceiros, materiais/SKU/retalhos, serviços, equipe, colaboradores, equipamentos |
| CRM | Oportunidades / visitas e associação de documentos |
| Orçamento | Peso teórico por kg, perfil e chapa, perda, horas-homem e máquina, extras, tributos/comissão/margem, cinco modalidades, revisão/copiar orçamento, proposta imprimível |
| OS / PCP | Aprovação transacional (direção), OS única por revisão, referência de custo congelada, OF por processo, controle de horas e liberação final sem somar peso de etapas intermediárias |
| Estoque | Requisições, pedidos, recebimento, ledger append-only, devoluções, saldo e bloqueio de saldo insuficiente |
| Campo | Diários, checklists, anexos, Android com Room + WorkManager, registro de foto, QR e assinatura de ciência |
| Ativos | Contrato, patrimônio único, etiquetas QR imprimíveis, histórico de manutenção e vencimentos |
| Financeiro | Medições aprovadas, títulos, liquidações parciais, aditivos, apropriação de outros custos, registro da referência de documento fiscal |
| Qualidade / SST | Inspeções, RNC, controle documental, certificados, EPIs, APR/PT por referência, anexos e alertas. Não substitui a liberação técnica |
| BI | Fatos/dimensões no schema `analytics`, margem gerencial, custo/kg, progresso, caixa projetado, manutenções, views invoker e snapshot privado |
| RAG | Documentos classificados, texto/embeddings, pgvector, FTS português, busca híbrida com RLS, citação de fontes, consulta exata de OS, rascunho de síntese opcional, logs e quotas |
| Infra | Docker, compose para VPS atrás de proxy TLS, CI para web/testes/Android, instruções de backup e restauração |

## O que falta validar/ativar antes de produção
- Auth, Storage e RLS em **Supabase real de homologação**; PGlite não reproduz PostgREST, GoTrue, Storage, configuração dos grants da API, nem concorrência entre múltiplas conexões.
- Compilação/testes em Android SDK e testes de campo em dispositivo real: câmera, localização, assinatura, integração com Storage, sincronização e perda de rede. O registro local usa armazenamento privado do app e criptografia de dispositivo; não é SQLCipher. O app não permite editar/sobrescrever conflitos; eles ficam sinalizados.
- Validação humana de parâmetros, tarifas, fórmulas, permissões, fluxos de revisão/cancelamento/estorno, segregação mais granular por obra/cliente, e políticas de retenção. Hoje a segregação é por tenant e escopo funcional; operador exige associação com trabalhador para apontar.
- NF-e/NFS-e: somente referência/registro financeiro; **não emite, cancela, transmite ou calcula tributos automaticamente.** Integração fiscal depende de provedor, configuração e contador responsável.
- IA: sem credenciais, consulta textual e métricas ao vivo; provedor configurado pode gerar vetores 1536 e síntese rascunho. Indexação de texto é manual, parser PDF/DOCX/OCR, reindexação automática por evento e agentes adicionais são próximos incrementos. Quotas de chamadas não são orçamento em dinheiro. Não enviar documentos a provedor externo antes da aprovação da empresa.
- Faturamento por medição não substitui DRE/contabilidade. Custos-hora devem ser fornecidos pelo financeiro; custo de estoque é explicitamente informado (sem FIFO/custo médio automático). BI de margem real usa receita faturada e taxas congeladas, não lucro líquido.
- Migração: preparar base de cadastros e reconciliar histórico por OS. `scripts/import_preview.py` faz validação/dry-run e importação explícita de cadastros CSV; não migra lançamentos financeiros automaticamente. Volume inicial e capacidade de infraestrutura não foram presumidos.

## Android
Em `erp/android` use JDK17 + Gradle 8.11.1 + Android SDK 35. Para compilar com configuração pública:
```bash
gradle :app:assembleDebug -PsupabaseUrl=https://PROJETO.supabase.co -PsupabasePublishableKey=CHAVE_PUBLICAVEL
```
Configuração não deve conter chave privilegiada. A CI gera APK debug sem configuração. Faça versão assinada em processo separado, chave fora do repositório.

## Estrutura
- `supabase/migrations`: schema, constraints, RLS, RPC, métricas, storage, vetores.
- `web/`: Next.js/TypeScript/Tailwind, componentes e testes.
- `android/`: Kotlin/Compose/Room/WorkManager.
- `docs/`: arquitetura, operações e homologação.
- `compose.yaml`: serviço web (proxy/HTTPS externo), Supabase gerenciado separado.

## Fluxo modular integrado
Consulte [contratos, eventos e homologação](docs/INTEGRACAO_MODULAR.md). Configure o perfil fiscal e use o recebimento XML, nunca uma entrada de compra avulsa.

## BI de produção
Consulte [BI de produção: indicadores, API e homologação](docs/BI_PRODUCAO.md). O painel integra OS, OF e apontamentos do Android/web.

## Custo de capital
Consulte [custo de capital pela taxa de crescimento](docs/CUSTO_CAPITAL.md): ganho na compra a prazo, perda por descasamento de prazos, juros e prazo máximos de empréstimo.
