# Leste Ferro ERP — organização por áreas

A versão 2 organiza o frontend em 16 áreas independentes com abas contextuais: visão executiva, CRM, orçamentos, engenharia/projetos, PCP, campo, suprimentos, estoque, ativos, financeiro, controladoria/fiscal, pessoas, qualidade, SST, documentos/IA e administração. A configuração fica em `erp/web/lib/workspaces.ts` e referencia o cadastro de módulos existente em `modules.ts`. As páginas especializadas de BI de produção, importação de XML e custo de capital permanecem disponíveis.

Cada área tem métricas e consultas autorizadas com identificação da fonte. A navegação é filtrada pelo perfil; a autorização efetiva permanece no Supabase/RLS. Registros e métricas consultam as tabelas e views já implementadas, com invalidação por eventos Realtime quando disponíveis e atualização de segurança a cada 30 segundos. Nenhuma fórmula de orçamento, contabilidade ou integração fiscal foi substituída por números de frontend. O catálogo usa o cadastro de serviços, busca e filtros locais; a prospecção continua no fluxo comercial existente.

## Limites operacionais
- A soma de indicadores dos painéis setoriais usa até 1.000 registros carregados por fonte, identificando resultados parciais. O BI de produção utiliza a RPC especializada. Para volumes maiores, criar RPCs agregadoras com filtros/competência e testes de RLS antes da produção.
- As telas existentes de criação, aprovação e apropriação continuam exigindo autenticação e confirmação conforme as regras do backend. A prévia publicada separadamente usa dados sintéticos, não contém o extrato financeiro real e impede gravações.
- Ainda é necessário provisionar o Supabase dedicado, executar migrations, importar relatórios privados, homologar os fluxos transacionais e integrar o Android, fiscal e RAG em produção.
