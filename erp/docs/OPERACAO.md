# Operação, segurança e homologação

## Provisionamento inicial — executar por administrador apenas em homologação
No painel Supabase Auth crie os usuários (convite ou criação administrativa). Obtenha seus UUIDs diretamente do painel. Execute SQL no projeto de homologação correto. Substitua os parâmetros antes de executar; não registre nem comite UUIDs reais.

```sql
insert into public.tenants(name,slug) values ('Leste Ferro','leste-ferro')
returning id;
insert into public.memberships(tenant_id,user_id,role)
values ('UUID_TENANT','UUID_USUARIO','admin');
-- Para operador, vincule a conta ao colaborador cadastrado:
update public.workers set auth_user_id='UUID_USUARIO_OPERADOR'
where tenant_id='UUID_TENANT' and id='UUID_COLABORADOR';
```
Habilite MFA para administradores conforme política da empresa, desative signup anônimo/público e revise duração de sessão. Acesso revogado com `memberships.revoked_at=now()`; encerre sessões e revise chaves. Nenhum cliente usa service_role. Restrinja permissões de banco e proteja o painel. Garanta grants Data API e RLS nos schemas expostos. Exponha somente public, não private ou analytics.

## Matriz de papéis (proposta a validar)
Admin/diretor: gestão completa, aprovação de proposta e encerramento OS.
Comercial: oportunidades, orçamento e revisão; sem aprovação final.
Engenharia: composição e planejamento; encarregado: execução e validação de apontamentos.
Operador: execução, apontamento do colaborador vinculado, dados operacionais permitidos.
Almoxarifado: pedidos, material, ledger transacional.
Financeiro: custo-hora, medição, títulos, liquidação, BI financeiro.
Qualidade e SST: respectivos registros; campo: diário/checklist; manutenção: ativos/contratos/intervenções.
Consulta: leitura operacional limitada. Os módulos e acessos são configurados de forma conservadora; validar papéis e necessidade de ACL de cliente/obra antes da produção.
A autorização é aplicada no banco; a interface apenas apresenta a navegação.

## VPS e ambientes
Use subdomínio dedicado ao ERP, sem mudar o site institucional; dev, homologação e produção com projetos/chaves separados. No VPS, configure Docker e reverse proxy com TLS, firewall, monitoramento e autenticação. A aplicação escuta apenas em loopback via compose. Defina .env fora do Git. As variáveis NEXT_PUBLIC são públicas por definição e fixadas no build; as LLM são server-only (injetadas em runtime). Não exponha porta Postgres aberta na internet.
```bash
cp .env.example .env
# preencher variáveis e definir permissões 0600 para arquivo
chmod 600 .env
docker compose build
docker compose up -d
docker compose ps
```
O site estático da raiz permanece intocado. Hospedar na mesma conta de web estático não é suficiente para Next.js. Use VPS/serviço Node.

## Backup e restauração
- Defina RPO/RTO e rotina aprovada pelo CEO. Backup de banco Supabase conforme plano, mais cópias externas cifradas; inclua objetos Storage em cópia separada (dump de Postgres não inclui seus bytes). Não use bucket público.
- Use credenciais de backup com privilégio mínimo, fora de scripts e do Git. Valide conexões TLS.
- Execute backup em job protegido e restaure em projeto isolado. Exemplo com ferramentas PostgreSQL e GPG, variáveis injetadas pelo cofre:
```bash
set -euo pipefail
umask 077
pg_dump --format=custom "$DATABASE_URL" | gpg --batch --yes --encrypt --recipient "$BACKUP_RECIPIENT" -o "lesteferro-$(date -u +%F).dump.gpg"
# Em ambiente de recuperação descartável, não execute contra produção:
gpg --decrypt arquivo.dump.gpg | pg_restore --exit-on-error --dbname="$RESTORE_DATABASE_URL"
```
- Automatize cópia Storage com API restrita, hash de objetos e inventário; não suponha que uma restauração SQL restaure fotos. Teste recuperação com contagem de registros, mídias/hash, login/escopo e fluxo de teste.
- Não há job de backup remoto ativo nesta entrega. Configure retenção, rotatividade, alarme de falha e restauração periódica.

## BI e eventos
As views públicas são canônicas e com `security_invoker`. O materialized snapshot privado de horas pode ser atualizado por agendador administrativo: `refresh materialized view analytics.order_snapshot;` (não conceder SELECT a authenticated). O dashboard usa views vivas, não expõe snapshot global. O outbox `domain_events` permite workers idempotentes; a indexação textual hoje é disparada manualmente no módulo documentos. Planejar processamento por evento, reindexação e notificações após definir infraestrutura e limites do provedor.

## Checklist de aceitação
1. Crie dois tenants e perfis diretoria/operador/financeiro. Teste RLS na API com IDs de outro tenant, incluindo Storage e vetores.
2. Teste proposta com perfil, chapa, perda, horas e extra; confirme valores com orçamento real. Revise peça/volume e regra de preço.
3. Aprove explicitamente, verifique congelamento de preço e OS; tente duplicar ou alterar revisão aprovada.
4. Cadastre lote/retalho, receba pedido, consuma e devolva; valide preço de custo e conciliação. Simule concorrência e insuficiência de saldo.
5. Planeje OF, aponte horas, valide custos, registre kg final apenas na etapa definida.
6. No Android, teste salvo local, fechamento do app, reinício, queda de rede, conflito, permissão e recebimento dos anexos. Verifique foto, localização e assinatura junto ao diário.
7. Medição com aceite, título e liquidação parcial; tente faturar acima da medição e liquidar acima do saldo. Compare custos e BI com cálculo independente.
8. RNC e SST: validar exigências com responsáveis habilitados. A plataforma NÃO autoriza atividade ou atesta conformidade de norma.
9. Indexe documento teste com escopo restrito; consulte com conta sem acesso. Teste quotas, citações, tentativa de instrução maliciosa em documento e remoção de permissões.
10. Execute `supabase db advisors` e teste recuperação/backup antes do go-live. Revisão de código, pentest e CI Android são gates.
