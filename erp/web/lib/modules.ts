import {INTEGRATED_MODULES} from './integration-modules'
export type Field = {key:string;label:string;kind:string;required?:boolean;ref?:string;options?:string[];default?:string|boolean;readonly?:boolean;lockOnEdit?:boolean}
export type Module={key:string;label:string;scope:string;readScope:string;fields:Field[];columns:string[];readonly?:boolean;append?:boolean;editOnly?:boolean;view?:boolean;sort?:string|null}
export const MODULES:Module[] = [
 {
  "key": "partners",
  "label": "Clientes e fornecedores",
  "scope": "cadastros",
  "readScope": "cadastros",
  "fields": [
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true
   },
   {
    "key": "name",
    "label": "Nome",
    "kind": "text",
    "required": true
   },
   {
    "key": "kind",
    "label": "Tipo",
    "kind": "select",
    "required": true,
    "options": [
     "cliente",
     "fornecedor",
     "ambos"
    ],
    "default": "cliente"
   },
   {
    "key": "tax_id",
    "label": "CNPJ / CPF",
    "kind": "text",
    "required": false
   },
   {
    "key": "contact",
    "label": "Contato",
    "kind": "text",
    "required": false
   },
   {
    "key": "email",
    "label": "E-mail",
    "kind": "text",
    "required": false
   },
   {
    "key": "phone",
    "label": "Telefone",
    "kind": "text",
    "required": false
   },
   {
    "key": "city",
    "label": "Município",
    "kind": "text",
    "required": false
   },
   {
    "key": "state",
    "label": "UF",
    "kind": "text",
    "required": false
   },
   {
    "key": "payment_terms",
    "label": "Condições de pagamento",
    "kind": "text",
    "required": false
   },
   {
    "key": "active",
    "label": "Ativo",
    "kind": "bool",
    "required": true,
    "default": true
   }
  ],
  "columns": [
   "code",
   "name",
   "kind"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "materials",
  "label": "Materiais e retalhos",
  "scope": "stock",
  "readScope": "catalog",
  "fields": [
   {
    "key": "sku",
    "label": "SKU",
    "kind": "text",
    "required": true
   },
   {
    "key": "name",
    "label": "Nome",
    "kind": "text",
    "required": true
   },
   {
    "key": "family",
    "label": "Família",
    "kind": "select",
    "required": true,
    "options": [
     "perfil",
     "chapa",
     "retalho",
     "consumivel",
     "outro"
    ],
    "default": "perfil"
   },
   {
    "key": "specification",
    "label": "Bitola / especificação",
    "kind": "text",
    "required": false
   },
   {
    "key": "unit",
    "label": "Unidade",
    "kind": "select",
    "required": true,
    "options": [
     "kg",
     "m",
     "m2",
     "un",
     "l"
    ],
    "default": "kg"
   },
   {
    "key": "length_m",
    "label": "Comprimento (m)",
    "kind": "number",
    "required": false
   },
   {
    "key": "width_m",
    "label": "Largura (m)",
    "kind": "number",
    "required": false
   },
   {
    "key": "kg_per_base",
    "label": "Peso por base (kg/m, kg/m² ou kg/un)",
    "kind": "number",
    "required": false
   },
   {
    "key": "location",
    "label": "Local",
    "kind": "text",
    "required": false
   },
   {
    "key": "minimum_qty",
    "label": "Estoque mínimo",
    "kind": "number",
    "required": true,
    "default": "0"
   },
   {
    "key": "active",
    "label": "Ativo",
    "kind": "bool",
    "required": true,
    "default": true
   }
  ],
  "columns": [
   "sku",
   "name",
   "family",
   "specification",
   "unit",
   "length_m"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "services",
  "label": "Serviços",
  "scope": "cadastros",
  "readScope": "cadastros",
  "fields": [
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true
   },
   {
    "key": "name",
    "label": "Nome",
    "kind": "text",
    "required": true
   },
   {
    "key": "description",
    "label": "Descrição",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "unit",
    "label": "Unidade",
    "kind": "select",
    "required": true,
    "options": [
     "kg",
     "h",
     "un",
     "m",
     "m2",
     "servico"
    ],
    "default": "kg"
   },
   {
    "key": "active",
    "label": "Ativo",
    "kind": "bool",
    "required": true,
    "default": true
   }
  ],
  "columns": [
   "code",
   "name",
   "description"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "teams",
  "label": "Equipes",
  "scope": "cadastros",
  "readScope": "cadastros",
  "fields": [
   {
    "key": "name",
    "label": "Nome",
    "kind": "text",
    "required": true
   },
   {
    "key": "leader",
    "label": "Encarregado",
    "kind": "text",
    "required": false
   },
   {
    "key": "description",
    "label": "Descrição",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "active",
    "label": "Ativo",
    "kind": "bool",
    "required": true,
    "default": true
   }
  ],
  "columns": [
   "name",
   "leader",
   "description",
   "active"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "workers",
  "label": "Colaboradores",
  "scope": "cadastros",
  "readScope": "cadastros",
  "fields": [
   {
    "key": "team_id",
    "label": "Equipe",
    "kind": "ref",
    "required": false,
    "ref": "teams"
   },
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true
   },
   {
    "key": "name",
    "label": "Nome",
    "kind": "text",
    "required": true
   },
   {
    "key": "job_title",
    "label": "Função",
    "kind": "text",
    "required": false
   },
   {
    "key": "active",
    "label": "Ativo",
    "kind": "bool",
    "required": true,
    "default": true
   }
  ],
  "columns": [
   "team_id",
   "code",
   "name",
   "job_title",
   "active"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "equipment",
  "label": "Equipamentos",
  "scope": "cadastros",
  "readScope": "cadastros",
  "fields": [
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true
   },
   {
    "key": "name",
    "label": "Nome",
    "kind": "text",
    "required": true
   },
   {
    "key": "serial",
    "label": "Série / patrimônio",
    "kind": "text",
    "required": false
   },
   {
    "key": "location",
    "label": "Local",
    "kind": "text",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "disponivel",
     "em_uso",
     "manutencao",
     "inativo"
    ],
    "default": "disponivel"
   }
  ],
  "columns": [
   "code",
   "name",
   "status"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "opportunities",
  "label": "Oportunidades",
  "scope": "commercial",
  "readScope": "commercial",
  "fields": [
   {
    "key": "partner_id",
    "label": "Cliente / fornecedor",
    "kind": "ref",
    "required": true,
    "ref": "partners"
   },
   {
    "key": "title",
    "label": "Título",
    "kind": "text",
    "required": true
   },
   {
    "key": "scope",
    "label": "Escopo",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "service_line",
    "label": "Linha de serviço",
    "kind": "select",
    "required": true,
    "options": [
     "estruturas",
     "montagem",
     "serralheria",
     "reservatorios",
     "containers",
     "cacambas",
     "manutencao",
     "outro"
    ],
    "default": "estruturas"
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "novo",
     "visita",
     "orcamento",
     "negociacao",
     "ganho",
     "perdido"
    ],
    "default": "novo"
   },
   {
    "key": "owner",
    "label": "Responsável",
    "kind": "text",
    "required": false
   },
   {
    "key": "next_action_on",
    "label": "Próxima ação em",
    "kind": "date",
    "required": false
   },
   {
    "key": "next_action",
    "label": "Próxima ação",
    "kind": "text",
    "required": false
   }
  ],
  "columns": [
   "title",
   "status",
   "partner_id",
   "scope"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "technical_visits",
  "label": "Visitas técnicas",
  "scope": "commercial",
  "readScope": "commercial",
  "fields": [
   {
    "key": "opportunity_id",
    "label": "Oportunidade",
    "kind": "ref",
    "required": true,
    "ref": "opportunities"
   },
   {
    "key": "visited_on",
    "label": "Data da visita",
    "kind": "date",
    "required": true
   },
   {
    "key": "location",
    "label": "Local",
    "kind": "text",
    "required": false
   },
   {
    "key": "findings",
    "label": "Levantamento",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "requirements",
    "label": "Requisitos",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "responsible",
    "label": "Responsável",
    "kind": "text",
    "required": false
   }
  ],
  "columns": [
   "opportunity_id",
   "visited_on",
   "location",
   "findings",
   "requirements",
   "responsible"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "proposals",
  "label": "Propostas e revisões",
  "scope": "budget",
  "readScope": "budget",
  "fields": [
   {
    "key": "partner_id",
    "label": "Cliente / fornecedor",
    "kind": "ref",
    "required": true,
    "ref": "partners"
   },
   {
    "key": "opportunity_id",
    "label": "Oportunidade",
    "kind": "ref",
    "required": false,
    "ref": "opportunities"
   },
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true
   },
   {
    "key": "revision",
    "label": "Revisão",
    "kind": "number",
    "required": true,
    "default": "1"
   },
   {
    "key": "title",
    "label": "Título",
    "kind": "text",
    "required": true
   },
   {
    "key": "scope",
    "label": "Escopo",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "exclusions",
    "label": "Exclusões",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "valid_until",
    "label": "Validade",
    "kind": "date",
    "required": true
   },
   {
    "key": "lead_days",
    "label": "Prazo (dias)",
    "kind": "number",
    "required": true
   },
   {
    "key": "payment_terms",
    "label": "Condições de pagamento",
    "kind": "text",
    "required": true
   },
   {
    "key": "pricing_method",
    "label": "Modalidade de preço",
    "kind": "select",
    "required": true,
    "options": [
     "calculado",
     "por_kg",
     "por_hora",
     "por_unidade",
     "global"
    ],
    "default": "calculado"
   },
   {
    "key": "manual_rate",
    "label": "Tarifa / preço global (R$)",
    "kind": "money",
    "required": false
   },
   {
    "key": "billing_qty",
    "label": "Quantidade para cobrar",
    "kind": "number",
    "required": false
   },
   {
    "key": "tax_rate",
    "label": "Tributos sobre venda (%)",
    "kind": "percent",
    "required": true
   },
   {
    "key": "commission_rate",
    "label": "Comissão sobre venda (%)",
    "kind": "percent",
    "required": true
   },
   {
    "key": "margin_rate",
    "label": "Margem alvo (%)",
    "kind": "percent",
    "required": true
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "rascunho",
     "aprovada",
     "cancelada"
    ],
    "default": "rascunho",
    "readonly": true
   }
  ],
  "columns": [
   "code",
   "title",
   "status",
   "partner_id",
   "scope"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "proposal_lines",
  "label": "Composição de orçamento",
  "scope": "budget",
  "readScope": "budget",
  "fields": [
   {
    "key": "proposal_id",
    "label": "Revisão do orçamento",
    "kind": "ref",
    "required": true,
    "ref": "proposals"
   },
   {
    "key": "material_id",
    "label": "Material",
    "kind": "ref",
    "required": false,
    "ref": "materials"
   },
   {
    "key": "service_id",
    "label": "Serviço",
    "kind": "ref",
    "required": false,
    "ref": "services"
   },
   {
    "key": "kind",
    "label": "Tipo",
    "kind": "select",
    "required": true,
    "options": [
     "material",
     "mao_de_obra",
     "maquina",
     "extra"
    ],
    "default": "material"
   },
   {
    "key": "description",
    "label": "Descrição",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "basis",
    "label": "Base do cálculo",
    "kind": "select",
    "required": true,
    "options": [
     "kg",
     "perfil_m",
     "chapa_m2",
     "unidade",
     "hora",
     "servico"
    ],
    "default": "kg"
   },
   {
    "key": "quantity",
    "label": "Quantidade",
    "kind": "number",
    "required": true
   },
   {
    "key": "length_m",
    "label": "Comprimento (m)",
    "kind": "number",
    "required": false
   },
   {
    "key": "width_m",
    "label": "Largura (m)",
    "kind": "number",
    "required": false
   },
   {
    "key": "kg_per_base",
    "label": "Peso por base (kg/m, kg/m² ou kg/un)",
    "kind": "number",
    "required": false
   },
   {
    "key": "loss_rate",
    "label": "Acréscimo de perda (%)",
    "kind": "percent",
    "required": true,
    "default": "0"
   },
   {
    "key": "unit_cost",
    "label": "Custo unitário (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "net_kg",
    "label": "Peso líquido (kg)",
    "kind": "number",
    "required": false,
    "readonly": true
   },
   {
    "key": "cost",
    "label": "Custo (R$)",
    "kind": "money",
    "required": false,
    "readonly": true
   }
  ],
  "columns": [
   "description",
   "kind",
   "quantity",
   "cost",
   "net_kg",
   "proposal_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "work_orders",
  "label": "Ordens de serviço",
  "scope": "projects",
  "readScope": "operations",
  "fields": [
   {
    "key": "proposal_id",
    "label": "Revisão do orçamento",
    "kind": "ref",
    "required": true,
    "ref": "proposals",
    "readonly": true
   },
   {
    "key": "partner_id",
    "label": "Cliente / fornecedor",
    "kind": "ref",
    "required": true,
    "ref": "partners",
    "readonly": true
   },
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true,
    "readonly": true
   },
   {
    "key": "title",
    "label": "Título",
    "kind": "text",
    "required": true,
    "readonly": true
   },
   {
    "key": "scope",
    "label": "Escopo",
    "kind": "textarea",
    "required": true,
    "readonly": true
   },
   {
    "key": "location",
    "label": "Local",
    "kind": "text",
    "required": false
   },
   {
    "key": "team_id",
    "label": "Equipe",
    "kind": "ref",
    "required": false,
    "ref": "teams"
   },
   {
    "key": "start_on",
    "label": "Início",
    "kind": "date",
    "required": true
   },
   {
    "key": "due_on",
    "label": "Prazo",
    "kind": "date",
    "required": true
   },
   {
    "key": "target_kg",
    "label": "Peso alvo (kg)",
    "kind": "number",
    "required": true,
    "default": "0",
    "readonly": true
   },
   {
    "key": "target_hours",
    "label": "Horas-homem alvo",
    "kind": "number",
    "required": true,
    "default": "0",
    "readonly": true
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "planejada",
     "em_execucao",
     "suspensa"
    ],
    "default": "planejada"
   }
  ],
  "columns": [
   "code",
   "title",
   "status",
   "due_on",
   "proposal_id",
   "partner_id",
   "scope"
  ],
  "readonly": false,
  "append": false,
  "editOnly": true,
  "sort": "created_at"
 },
 {
  "key": "order_changes",
  "label": "Aditivos autorizados",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text",
    "required": true
   },
   {
    "key": "description",
    "label": "Descrição",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "price_delta",
    "label": "Aditivo de preço (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "cost_delta",
    "label": "Aditivo de custo (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "approved_on",
    "label": "Data de aprovação",
    "kind": "date",
    "required": true
   },
   {
    "key": "evidence",
    "label": "Evidência",
    "kind": "text",
    "required": true
   }
  ],
  "columns": [
   "reference",
   "description",
   "order_id"
  ],
  "readonly": false,
  "append": true,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "fabrication_orders",
  "label": "Ordens de fabricação",
  "scope": "planning",
  "readScope": "operations",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "team_id",
    "label": "Equipe",
    "kind": "ref",
    "required": false,
    "ref": "teams"
   },
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true
   },
   {
    "key": "piece",
    "label": "Peça / conjunto",
    "kind": "text",
    "required": true
   },
   {
    "key": "drawing_revision",
    "label": "Desenho / revisão",
    "kind": "text",
    "required": false
   },
   {
    "key": "process",
    "label": "Processo",
    "kind": "select",
    "required": true,
    "options": [
     "corte",
     "dobra",
     "calandragem",
     "soldagem",
     "usinagem",
     "jateamento",
     "pintura",
     "montagem",
     "inspecao",
     "outro"
    ],
    "default": "corte"
   },
   {
    "key": "quantity",
    "label": "Quantidade",
    "kind": "number",
    "required": true
   },
   {
    "key": "unit",
    "label": "Unidade",
    "kind": "select",
    "required": true,
    "options": [
     "kg",
     "un",
     "m",
     "m2"
    ],
    "default": "kg"
   },
   {
    "key": "planned_hours",
    "label": "Horas-homem previstas",
    "kind": "number",
    "required": true,
    "default": "0"
   },
   {
    "key": "start_on",
    "label": "Início",
    "kind": "date",
    "required": true
   },
   {
    "key": "due_on",
    "label": "Prazo",
    "kind": "date",
    "required": true
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "fila",
     "em_execucao",
     "bloqueada",
     "concluida",
     "cancelada"
    ],
    "default": "fila"
   },
   {
    "key": "block_reason",
    "label": "Motivo do bloqueio",
    "kind": "text",
    "required": false
   },
   {
    "key": "is_final_release",
    "label": "Operação de liberação final (peso apenas aqui)",
    "kind": "bool",
    "required": true,
    "default": false
   }
  ],
  "columns": [
   "code",
   "piece",
   "process",
   "status",
   "quantity",
   "due_on",
   "order_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "time_logs",
  "label": "Apontamentos",
  "scope": "execution",
  "readScope": "execution",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "fabrication_id",
    "label": "Ordem de fabricação",
    "kind": "ref",
    "required": true,
    "ref": "fabrication_orders"
   },
   {
    "key": "worker_id",
    "label": "Colaborador",
    "kind": "ref",
    "required": true,
    "ref": "workers"
   },
   {
    "key": "equipment_id",
    "label": "Equipamento",
    "kind": "ref",
    "required": false,
    "ref": "equipment"
   },
   {
    "key": "worked_on",
    "label": "Data",
    "kind": "date",
    "required": true
   },
   {
    "key": "hours",
    "label": "Horas-homem",
    "kind": "number",
    "required": true
   },
   {
    "key": "machine_hours",
    "label": "Horas-máquina",
    "kind": "number",
    "required": true,
    "default": "0"
   },
   {
    "key": "processed_qty",
    "label": "Quantidade processada",
    "kind": "number",
    "required": true,
    "default": "0"
   },
   {
    "key": "final_kg",
    "label": "Kg final liberado (apenas última operação)",
    "kind": "number",
    "required": true,
    "default": "0"
   },
   {
    "key": "rework_hours",
    "label": "Horas de retrabalho",
    "kind": "number",
    "required": true,
    "default": "0"
   },
   {
    "key": "notes",
    "label": "Observações",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "pendente",
     "validado"
    ],
    "default": "pendente",
    "readonly": true
   }
  ],
  "columns": [
   "worked_on",
   "status",
   "hours",
   "order_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "cost_rates",
  "label": "Custo-hora vigente",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "worker_id",
    "label": "Colaborador",
    "kind": "ref",
    "required": false,
    "ref": "workers"
   },
   {
    "key": "equipment_id",
    "label": "Equipamento",
    "kind": "ref",
    "required": false,
    "ref": "equipment"
   },
   {
    "key": "hourly_cost",
    "label": "Custo-hora (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "effective_on",
    "label": "Vigente a partir de",
    "kind": "date",
    "required": true
   }
  ],
  "columns": [
   "worker_id",
   "equipment_id",
   "hourly_cost",
   "effective_on"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "time_costs",
  "label": "Custos de apontamentos",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "log_id",
    "label": "Apontamento",
    "kind": "ref",
    "required": true,
    "ref": "time_logs"
   },
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "labor_cost",
    "label": "Mão de obra (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "machine_cost",
    "label": "Máquina (R$)",
    "kind": "money",
    "required": true
   }
  ],
  "columns": [
   "log_id",
   "order_id",
   "labor_cost",
   "machine_cost"
  ],
  "readonly": true,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "purchase_requests",
  "label": "Requisições",
  "scope": "stock",
  "readScope": "stock",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": false,
    "ref": "work_orders"
   },
   {
    "key": "material_id",
    "label": "Material",
    "kind": "ref",
    "required": true,
    "ref": "materials"
   },
   {
    "key": "quantity",
    "label": "Quantidade",
    "kind": "number",
    "required": true
   },
   {
    "key": "needed_on",
    "label": "Necessário em",
    "kind": "date",
    "required": false
   },
   {
    "key": "reason",
    "label": "Motivo",
    "kind": "text",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "solicitada",
     "cotacao",
     "atendida",
     "cancelada"
    ],
    "default": "solicitada"
   }
  ],
  "columns": [
   "status",
   "quantity",
   "order_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "purchase_items",
  "label": "Pedidos de compra",
  "scope": "stock",
  "readScope": "stock",
  "fields": [
   {
    "key": "request_id",
    "label": "Requisição",
    "kind": "ref",
    "required": false,
    "ref": "purchase_requests"
   },
   {
    "key": "supplier_id",
    "label": "Fornecedor",
    "kind": "ref",
    "required": true,
    "ref": "partners"
   },
   {
    "key": "material_id",
    "label": "Material",
    "kind": "ref",
    "required": true,
    "ref": "materials"
   },
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": false,
    "ref": "work_orders"
   },
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text",
    "required": true
   },
   {
    "key": "quantity",
    "label": "Quantidade",
    "kind": "number",
    "required": true
   },
   {
    "key": "unit_cost",
    "label": "Custo unitário (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "due_on",
    "label": "Prazo",
    "kind": "date",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "aberto",
     "cancelado"
    ],
    "default": "aberto"
   }
  ],
  "columns": [
   "reference",
   "status",
   "quantity",
   "due_on",
   "order_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "stock_movements",
  "label": "Movimentos de estoque",
  "scope": "stock",
  "readScope": "stock",
  "fields": [
   {
    "key": "material_id",
    "label": "Material",
    "kind": "ref",
    "required": true,
    "ref": "materials"
   },
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": false,
    "ref": "work_orders"
   },
   {
    "key": "purchase_id",
    "label": "Pedido de compra",
    "kind": "ref",
    "required": false,
    "ref": "purchase_items"
   },
   {
    "key": "kind",
    "label": "Tipo",
    "kind": "select",
    "required": true,
    "options": [
     "entrada_compra",
     "saida_os",
     "devolucao_os",
     "ajuste_entrada",
     "ajuste_saida"
    ],
    "default": "entrada_compra"
   },
   {
    "key": "quantity",
    "label": "Quantidade",
    "kind": "number",
    "required": true
   },
   {
    "key": "unit_cost",
    "label": "Custo unitário (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "moved_on",
    "label": "Data do movimento",
    "kind": "date",
    "required": true
   },
   {
    "key": "lot",
    "label": "Lote / certificado",
    "kind": "text",
    "required": false
   },
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text",
    "required": true
   }
  ],
  "columns": [
   "reference",
   "kind",
   "quantity",
   "order_id"
  ],
  "readonly": true,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "contracts",
  "label": "Contratos recorrentes",
  "scope": "maintenance",
  "readScope": "maintenance",
  "fields": [
   {
    "key": "partner_id",
    "label": "Cliente / fornecedor",
    "kind": "ref",
    "required": true,
    "ref": "partners"
   },
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true
   },
   {
    "key": "scope",
    "label": "Escopo",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "starts_on",
    "label": "Início",
    "kind": "date",
    "required": true
   },
   {
    "key": "ends_on",
    "label": "Fim / renovação",
    "kind": "date",
    "required": true
   },
   {
    "key": "billing",
    "label": "Cobrança",
    "kind": "select",
    "required": true,
    "options": [
     "mensal",
     "por_ativo",
     "por_evento",
     "global"
    ],
    "default": "mensal"
   },
   {
    "key": "agreed_value",
    "label": "Valor acordado (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "interval_days",
    "label": "Periodicidade (dias)",
    "kind": "number",
    "required": false
   },
   {
    "key": "sla",
    "label": "SLA",
    "kind": "text",
    "required": false
   },
   {
    "key": "contract_reference",
    "label": "Contrato assinado / referência",
    "kind": "text",
    "required": true
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "negociacao",
     "ativo",
     "encerrado",
     "suspenso"
    ],
    "default": "negociacao"
   }
  ],
  "columns": [
   "code",
   "status",
   "partner_id",
   "scope"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "assets",
  "label": "Ativos e QR",
  "scope": "maintenance",
  "readScope": "maintenance",
  "fields": [
   {
    "key": "partner_id",
    "label": "Cliente / fornecedor",
    "kind": "ref",
    "required": true,
    "ref": "partners"
   },
   {
    "key": "contract_id",
    "label": "Contrato",
    "kind": "ref",
    "required": false,
    "ref": "contracts"
   },
   {
    "key": "code",
    "label": "Código",
    "kind": "text",
    "required": true
   },
   {
    "key": "kind",
    "label": "Tipo",
    "kind": "select",
    "required": true,
    "options": [
     "roll_on",
     "poli",
     "basculante",
     "tampa",
     "contentor",
     "container",
     "equipamento",
     "outro"
    ],
    "default": "roll_on"
   },
   {
    "key": "serial",
    "label": "Série / patrimônio",
    "kind": "text",
    "required": false
   },
   {
    "key": "location",
    "label": "Local",
    "kind": "text",
    "required": false
   },
   {
    "key": "next_service_on",
    "label": "Próxima manutenção",
    "kind": "date",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "operacao",
     "aguardando",
     "manutencao",
     "inativo"
    ],
    "default": "operacao"
   }
  ],
  "columns": [
   "code",
   "kind",
   "status",
   "partner_id",
   "next_service_on"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "maintenance_jobs",
  "label": "Manutenções",
  "scope": "maintenance",
  "readScope": "maintenance",
  "fields": [
   {
    "key": "asset_id",
    "label": "Ativo",
    "kind": "ref",
    "required": true,
    "ref": "assets"
   },
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "kind",
    "label": "Tipo",
    "kind": "select",
    "required": true,
    "options": [
     "preventiva",
     "corretiva",
     "reforma",
     "inspecao"
    ],
    "default": "preventiva"
   },
   {
    "key": "received_on",
    "label": "Recebido em",
    "kind": "date",
    "required": true
   },
   {
    "key": "due_on",
    "label": "Prazo",
    "kind": "date",
    "required": false
   },
   {
    "key": "delivered_on",
    "label": "Entregue em",
    "kind": "date",
    "required": false
   },
   {
    "key": "initial_condition",
    "label": "Condição inicial",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "work_done",
    "label": "Serviço executado",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "acceptance",
    "label": "Referência do aceite",
    "kind": "text",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "recebida",
     "em_reparo",
     "aguardando_aceite",
     "concluida",
     "cancelada"
    ],
    "default": "recebida"
   }
  ],
  "columns": [
   "kind",
   "status",
   "due_on",
   "order_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "field_diaries",
  "label": "Diários de obra",
  "scope": "field",
  "readScope": "field",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "team_id",
    "label": "Equipe",
    "kind": "ref",
    "required": false,
    "ref": "teams"
   },
   {
    "key": "day",
    "label": "Data",
    "kind": "date",
    "required": true
   },
   {
    "key": "location",
    "label": "Local",
    "kind": "text",
    "required": true
   },
   {
    "key": "weather",
    "label": "Clima",
    "kind": "text",
    "required": false
   },
   {
    "key": "work_done",
    "label": "Serviço executado",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "incidents",
    "label": "Ocorrências e atrasos",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "permit_reference",
    "label": "Referência APR / PT",
    "kind": "text",
    "required": false
   },
   {
    "key": "latitude",
    "label": "Latitude",
    "kind": "number",
    "required": false
   },
   {
    "key": "longitude",
    "label": "Longitude",
    "kind": "number",
    "required": false
   },
   {
    "key": "client_acceptance",
    "label": "Aceite do cliente",
    "kind": "text",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "rascunho",
     "enviado",
     "aceito"
    ],
    "default": "rascunho"
   }
  ],
  "columns": [
   "day",
   "status",
   "order_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "field_checklists",
  "label": "Checklists de campo",
  "scope": "field",
  "readScope": "field",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "diary_id",
    "label": "Diário",
    "kind": "ref",
    "required": false,
    "ref": "field_diaries"
   },
   {
    "key": "item",
    "label": "Item",
    "kind": "text",
    "required": true
   },
   {
    "key": "result",
    "label": "Resultado",
    "kind": "select",
    "required": true,
    "options": [
     "pendente",
     "conforme",
     "nao_conforme",
     "nao_aplicavel"
    ],
    "default": "pendente"
   },
   {
    "key": "evidence",
    "label": "Evidência",
    "kind": "text",
    "required": false
   },
   {
    "key": "responsible",
    "label": "Responsável",
    "kind": "text",
    "required": false
   }
  ],
  "columns": [
   "order_id",
   "diary_id",
   "item",
   "result",
   "evidence",
   "responsible"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "measurements",
  "label": "Medições",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text",
    "required": true
   },
   {
    "key": "measured_on",
    "label": "Data da medição",
    "kind": "date",
    "required": true
   },
   {
    "key": "description",
    "label": "Descrição",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "unit",
    "label": "Unidade",
    "kind": "select",
    "required": true,
    "options": [
     "kg",
     "h",
     "un",
     "m",
     "m2",
     "servico"
    ],
    "default": "kg"
   },
   {
    "key": "quantity",
    "label": "Quantidade",
    "kind": "number",
    "required": true
   },
   {
    "key": "unit_price",
    "label": "Preço unitário (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "amount",
    "label": "Valor (R$)",
    "kind": "money",
    "required": false,
    "readonly": true
   },
   {
    "key": "acceptance",
    "label": "Referência do aceite",
    "kind": "text",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "rascunho",
     "aprovada",
     "cancelada"
    ],
    "default": "rascunho",
    "readonly": true
   }
  ],
  "columns": [
   "reference",
   "description",
   "status",
   "quantity",
   "amount",
   "order_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "financial_titles",
  "label": "Contas a pagar e receber",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": false,
    "ref": "work_orders"
   },
   {
    "key": "partner_id",
    "label": "Cliente / fornecedor",
    "kind": "ref",
    "required": true,
    "ref": "partners"
   },
   {
    "key": "measurement_id",
    "label": "Medição",
    "kind": "ref",
    "required": false,
    "ref": "measurements"
   },
   {
    "key": "kind",
    "label": "Tipo",
    "kind": "select",
    "required": true,
    "options": [
     "receita",
     "despesa"
    ],
    "default": "receita"
   },
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text",
    "required": true
   },
   {
    "key": "category",
    "label": "Categoria",
    "kind": "text",
    "required": true
   },
   {
    "key": "competence_on",
    "label": "Competência",
    "kind": "date",
    "required": true
   },
   {
    "key": "due_on",
    "label": "Prazo",
    "kind": "date",
    "required": true
   },
   {
    "key": "issued_on",
    "label": "Data de emissão",
    "kind": "date",
    "required": false
   },
   {
    "key": "fiscal_reference",
    "label": "Referência fiscal (não emite NF)",
    "kind": "text",
    "required": false
   },
   {
    "key": "amount",
    "label": "Valor (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "ativo",
     "cancelado"
    ],
    "default": "ativo",
    "readonly": true
   }
  ],
  "columns": [
   "reference",
   "kind",
   "status",
   "amount",
   "due_on",
   "order_id",
   "partner_id"
  ],
  "readonly": false,
  "append": true,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "settlements",
  "label": "Liquidações",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "title_id",
    "label": "Título financeiro",
    "kind": "ref",
    "required": true,
    "ref": "financial_titles"
   },
   {
    "key": "amount",
    "label": "Valor (R$)",
    "kind": "money",
    "required": true
   },
   {
    "key": "paid_on",
    "label": "Data de liquidação",
    "kind": "date",
    "required": true
   },
   {
    "key": "method",
    "label": "Meio de pagamento",
    "kind": "text",
    "required": true
   },
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text",
    "required": true
   }
  ],
  "columns": [
   "title_id",
   "amount",
   "paid_on",
   "method",
   "reference"
  ],
  "readonly": true,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "other_costs",
  "label": "Outros custos por OS",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "competence_on",
    "label": "Competência",
    "kind": "date",
    "required": true
   },
   {
    "key": "category",
    "label": "Categoria",
    "kind": "text",
    "required": true
   },
   {
    "key": "description",
    "label": "Descrição",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text",
    "required": true
   },
   {
    "key": "amount",
    "label": "Valor (R$)",
    "kind": "money",
    "required": true
   }
  ],
  "columns": [
   "reference",
   "description",
   "amount",
   "order_id"
  ],
  "readonly": false,
  "append": true,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "inspections",
  "label": "Inspeções",
  "scope": "quality",
  "readScope": "quality",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "fabrication_id",
    "label": "Ordem de fabricação",
    "kind": "ref",
    "required": false,
    "ref": "fabrication_orders"
   },
   {
    "key": "inspected_on",
    "label": "Data da inspeção",
    "kind": "date",
    "required": true
   },
   {
    "key": "item",
    "label": "Item",
    "kind": "text",
    "required": true
   },
   {
    "key": "criterion_reference",
    "label": "Critério / procedimento / revisão",
    "kind": "text",
    "required": true
   },
   {
    "key": "inspector",
    "label": "Inspetor",
    "kind": "text",
    "required": true
   },
   {
    "key": "result",
    "label": "Resultado",
    "kind": "select",
    "required": true,
    "options": [
     "pendente",
     "conforme",
     "nao_conforme"
    ],
    "default": "pendente"
   },
   {
    "key": "evidence",
    "label": "Evidência",
    "kind": "text",
    "required": false
   }
  ],
  "columns": [
   "order_id",
   "fabrication_id",
   "inspected_on",
   "item",
   "criterion_reference",
   "inspector"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "nonconformities",
  "label": "Não conformidades (RNC)",
  "scope": "quality",
  "readScope": "quality",
  "fields": [
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": true,
    "ref": "work_orders"
   },
   {
    "key": "inspection_id",
    "label": "Inspeção",
    "kind": "ref",
    "required": false,
    "ref": "inspections"
   },
   {
    "key": "description",
    "label": "Descrição",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "root_cause",
    "label": "Causa",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "corrective_action",
    "label": "Ação corretiva",
    "kind": "textarea",
    "required": false
   },
   {
    "key": "responsible",
    "label": "Responsável",
    "kind": "text",
    "required": false
   },
   {
    "key": "due_on",
    "label": "Prazo",
    "kind": "date",
    "required": false
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "aberta",
     "tratamento",
     "encerrada"
    ],
    "default": "aberta"
   },
   {
    "key": "closure_evidence",
    "label": "Evidência de encerramento",
    "kind": "textarea",
    "required": false
   }
  ],
  "columns": [
   "description",
   "status",
   "due_on",
   "order_id"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "safety_records",
  "label": "Documentação SST",
  "scope": "safety",
  "readScope": "safety",
  "fields": [
   {
    "key": "worker_id",
    "label": "Colaborador",
    "kind": "ref",
    "required": false,
    "ref": "workers"
   },
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": false,
    "ref": "work_orders"
   },
   {
    "key": "kind",
    "label": "Tipo",
    "kind": "select",
    "required": true,
    "options": [
     "treinamento",
     "epi",
     "apr",
     "pt",
     "certificado",
     "outro"
    ],
    "default": "treinamento"
   },
   {
    "key": "requirement",
    "label": "Requisito documental",
    "kind": "text",
    "required": true
   },
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text",
    "required": true
   },
   {
    "key": "issued_on",
    "label": "Data de emissão",
    "kind": "date",
    "required": true
   },
   {
    "key": "expires_on",
    "label": "Vencimento",
    "kind": "date",
    "required": false
   },
   {
    "key": "responsible",
    "label": "Responsável",
    "kind": "text",
    "required": true
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "select",
    "required": true,
    "options": [
     "pendente",
     "verificado",
     "revogado"
    ],
    "default": "pendente"
   }
  ],
  "columns": [
   "reference",
   "kind",
   "status",
   "order_id",
   "expires_on"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "documents",
  "label": "Documentos e fotos",
  "scope": "documents",
  "readScope": "documents",
  "fields": [
   {
    "key": "partner_id",
    "label": "Cliente / fornecedor",
    "kind": "ref",
    "required": false,
    "ref": "partners"
   },
   {
    "key": "order_id",
    "label": "Ordem de serviço",
    "kind": "ref",
    "required": false,
    "ref": "work_orders"
   },
   {
    "key": "asset_id",
    "label": "Ativo",
    "kind": "ref",
    "required": false,
    "ref": "assets"
   },
   {
    "key": "visit_id",
    "label": "Visita técnica",
    "kind": "ref",
    "required": false,
    "ref": "technical_visits"
   },
   {
    "key": "diary_id",
    "label": "Diário",
    "kind": "ref",
    "required": false,
    "ref": "field_diaries"
   },
   {
    "key": "title",
    "label": "Título",
    "kind": "text",
    "required": true
   },
   {
    "key": "scope",
    "label": "Escopo",
    "kind": "select",
    "required": true,
    "options": [
     "cadastros",
     "commercial",
     "budget",
     "projects",
     "planning",
     "execution",
     "stock",
     "maintenance",
     "field",
     "finance",
     "quality",
     "safety",
     "documents"
    ],
    "default": "cadastros",
    "lockOnEdit": true
   },
   {
    "key": "category",
    "label": "Categoria",
    "kind": "text",
    "required": true
   },
   {
    "key": "source_ref",
    "label": "Referência da fonte",
    "kind": "text",
    "required": false
   },
   {
    "key": "document_date",
    "label": "Data do documento",
    "kind": "date",
    "required": false
   }
  ],
  "columns": [
   "title",
   "order_id",
   "partner_id",
   "scope"
  ],
  "readonly": false,
  "append": false,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "ai_runs",
  "label": "Histórico do assistente",
  "scope": "documents",
  "readScope": "documents",
  "fields": [
   {
    "key": "question",
    "label": "Pergunta",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "answer",
    "label": "Resposta",
    "kind": "textarea",
    "required": true
   },
   {
    "key": "model",
    "label": "Modelo",
    "kind": "text",
    "required": true
   }
  ],
  "columns": [
   "question",
   "answer",
   "model"
  ],
  "readonly": true,
  "append": true,
  "editOnly": false,
  "sort": "created_at"
 },
 {
  "key": "proposal_totals",
  "label": "Resultados dos orçamentos",
  "scope": "budget",
  "readScope": "budget",
  "fields": [
   {
    "key": "id",
    "label": "ID",
    "kind": "text"
   },
   {
    "key": "estimated_cost",
    "label": "Custo orçado (R$)",
    "kind": "money"
   },
   {
    "key": "net_kg",
    "label": "Peso líquido (kg)",
    "kind": "text"
   },
   {
    "key": "labor_hours",
    "label": "Horas-homem",
    "kind": "text"
   },
   {
    "key": "recommended_price",
    "label": "Preço sugerido (R$)",
    "kind": "money"
   },
   {
    "key": "proposed_price",
    "label": "Preço proposto (R$)",
    "kind": "money"
   },
   {
    "key": "actual_margin",
    "label": "Margem proposta (%)",
    "kind": "percent"
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "text"
   }
  ],
  "columns": [
   "id",
   "estimated_cost",
   "net_kg",
   "labor_hours",
   "recommended_price",
   "proposed_price",
   "actual_margin",
   "status"
  ],
  "readonly": true,
  "view": true,
  "sort": null
 },
 {
  "key": "production_progress",
  "label": "Avanço da fabricação",
  "scope": "execution",
  "readScope": "execution",
  "fields": [
   {
    "key": "code",
    "label": "Código",
    "kind": "text"
   },
   {
    "key": "piece",
    "label": "Peça / conjunto",
    "kind": "text"
   },
   {
    "key": "process",
    "label": "Processo",
    "kind": "text"
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "text"
   },
   {
    "key": "due_on",
    "label": "Prazo",
    "kind": "date"
   },
   {
    "key": "planned_hours",
    "label": "Horas-homem previstas",
    "kind": "number"
   },
   {
    "key": "actual_hours",
    "label": "Horas reais validadas",
    "kind": "number"
   },
   {
    "key": "pending_hours",
    "label": "Horas pendentes",
    "kind": "number"
   },
   {
    "key": "progress",
    "label": "Avanço (%)",
    "kind": "percent"
   }
  ],
  "columns": [
   "code",
   "piece",
   "process",
   "status",
   "due_on",
   "planned_hours",
   "actual_hours",
   "pending_hours",
   "progress"
  ],
  "readonly": true,
  "view": true,
  "sort": null
 },
 {
  "key": "purchase_balances",
  "label": "Recebimentos de compras",
  "scope": "stock",
  "readScope": "stock",
  "fields": [
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text"
   },
   {
    "key": "quantity",
    "label": "Quantidade",
    "kind": "number"
   },
   {
    "key": "received_qty",
    "label": "Qtd. recebida",
    "kind": "number"
   },
   {
    "key": "remaining_qty",
    "label": "Qtd. restante",
    "kind": "number"
   },
   {
    "key": "unit_cost",
    "label": "Custo unitário (R$)",
    "kind": "money"
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "text"
   }
  ],
  "columns": [
   "reference",
   "quantity",
   "received_qty",
   "remaining_qty",
   "unit_cost",
   "status"
  ],
  "readonly": true,
  "view": true,
  "sort": null
 },
 {
  "key": "inventory_balance",
  "label": "Saldo por material",
  "scope": "stock",
  "readScope": "stock",
  "fields": [
   {
    "key": "sku",
    "label": "SKU",
    "kind": "text"
   },
   {
    "key": "name",
    "label": "Nome",
    "kind": "text"
   },
   {
    "key": "unit",
    "label": "Unidade",
    "kind": "text"
   },
   {
    "key": "balance",
    "label": "Saldo",
    "kind": "number"
   },
   {
    "key": "minimum_qty",
    "label": "Estoque mínimo",
    "kind": "number"
   }
  ],
  "columns": [
   "sku",
   "name",
   "unit",
   "balance",
   "minimum_qty"
  ],
  "readonly": true,
  "view": true,
  "sort": null
 },
 {
  "key": "finance_balances",
  "label": "Saldo de títulos",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "reference",
    "label": "Referência única",
    "kind": "text"
   },
   {
    "key": "kind",
    "label": "Tipo",
    "kind": "text"
   },
   {
    "key": "category",
    "label": "Categoria",
    "kind": "text"
   },
   {
    "key": "due_on",
    "label": "Prazo",
    "kind": "date"
   },
   {
    "key": "amount",
    "label": "Valor (R$)",
    "kind": "money"
   },
   {
    "key": "liquidated",
    "label": "Liquidado (R$)",
    "kind": "money"
   },
   {
    "key": "open_amount",
    "label": "Saldo (R$)",
    "kind": "money"
   }
  ],
  "columns": [
   "reference",
   "kind",
   "category",
   "due_on",
   "amount",
   "liquidated",
   "open_amount"
  ],
  "readonly": true,
  "view": true,
  "sort": null
 },
 {
  "key": "order_metrics",
  "label": "Resultados por obra",
  "scope": "finance",
  "readScope": "finance",
  "fields": [
   {
    "key": "code",
    "label": "Código",
    "kind": "text"
   },
   {
    "key": "title",
    "label": "Título",
    "kind": "text"
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "text"
   },
   {
    "key": "contract_price",
    "label": "Preço contratado (R$)",
    "kind": "money"
   },
   {
    "key": "budget_cost",
    "label": "Custo previsto (R$)",
    "kind": "money"
   },
   {
    "key": "actual_cost",
    "label": "Custo realizado (R$)",
    "kind": "money"
   },
   {
    "key": "cost_variance",
    "label": "Desvio de custo (R$)",
    "kind": "money"
   },
   {
    "key": "actual_hours",
    "label": "Horas reais validadas",
    "kind": "number"
   },
   {
    "key": "final_kg",
    "label": "Kg final liberado (apenas última operação)",
    "kind": "number"
   },
   {
    "key": "actual_cost_per_kg",
    "label": "Custo/kg (R$)",
    "kind": "money"
   },
   {
    "key": "estimated_margin",
    "label": "Margem orçada (%)",
    "kind": "percent"
   },
   {
    "key": "realized_margin",
    "label": "Margem apurada (%)",
    "kind": "percent"
   },
   {
    "key": "billed",
    "label": "Faturado (R$)",
    "kind": "money"
   },
   {
    "key": "received",
    "label": "Recebido (R$)",
    "kind": "money"
   },
   {
    "key": "pending_logs",
    "label": "Apontamentos pendentes",
    "kind": "number"
   }
  ],
  "columns": [
   "code",
   "title",
   "status",
   "contract_price",
   "budget_cost",
   "actual_cost",
   "cost_variance",
   "actual_hours",
   "final_kg",
   "actual_cost_per_kg",
   "estimated_margin",
   "realized_margin",
   "billed",
   "received",
   "pending_logs"
  ],
  "readonly": true,
  "view": true,
  "sort": null
 },
 {
  "key": "audit_log",
  "label": "Auditoria",
  "scope": "admin",
  "readScope": "admin",
  "fields": [
   {
    "key": "occurred_at",
    "label": "Data/hora",
    "kind": "text"
   },
   {
    "key": "entity",
    "label": "Entidade",
    "kind": "text"
   },
   {
    "key": "entity_id",
    "label": "ID do registro",
    "kind": "text"
   },
   {
    "key": "operation",
    "label": "Operação",
    "kind": "text"
   }
  ],
  "columns": [
   "occurred_at",
   "entity",
   "entity_id",
   "operation"
  ],
  "readonly": true,
  "view": true,
  "sort": "occurred_at"
 },
 {
  "key": "domain_events",
  "label": "Eventos",
  "scope": "admin",
  "readScope": "admin",
  "fields": [
   {
    "key": "occurred_at",
    "label": "Data/hora",
    "kind": "text"
   },
   {
    "key": "event_type",
    "label": "Evento",
    "kind": "text"
   },
   {
    "key": "entity_id",
    "label": "ID do registro",
    "kind": "text"
   },
   {
    "key": "processed_at",
    "label": "Processado em",
    "kind": "text"
   }
  ],
  "columns": [
   "occurred_at",
   "event_type",
   "entity_id",
   "processed_at"
  ],
  "readonly": true,
  "view": true,
  "sort": "occurred_at"
 },
 {
  "key": "cash_projection",
  "label": "Fluxo de caixa projetado",
  "scope": "finance",
  "readScope": "finance",
  "readonly": true,
  "view": true,
  "sort": "period",
  "columns": [
   "period",
   "projected_in",
   "projected_out",
   "net_projection"
  ],
  "fields": [
   {
    "key": "period",
    "label": "Mês",
    "kind": "date"
   },
   {
    "key": "projected_in",
    "label": "Recebimentos previstos",
    "kind": "money"
   },
   {
    "key": "projected_out",
    "label": "Pagamentos previstos",
    "kind": "money"
   },
   {
    "key": "net_projection",
    "label": "Fluxo líquido previsto",
    "kind": "money"
   }
  ]
 },
 {
  "key": "maintenance_metrics",
  "label": "Indicadores de contratos e ativos",
  "scope": "maintenance",
  "readScope": "maintenance",
  "readonly": true,
  "view": true,
  "sort": "code",
  "columns": [
   "code",
   "billing",
   "agreed_value",
   "status",
   "ends_on",
   "active_assets",
   "overdue_assets"
  ],
  "fields": [
   {
    "key": "code",
    "label": "Contrato",
    "kind": "text"
   },
   {
    "key": "billing",
    "label": "Modalidade",
    "kind": "text"
   },
   {
    "key": "agreed_value",
    "label": "Valor contratado",
    "kind": "money"
   },
   {
    "key": "status",
    "label": "Situação",
    "kind": "text"
   },
   {
    "key": "ends_on",
    "label": "Renovação",
    "kind": "date"
   },
   {
    "key": "active_assets",
    "label": "Ativos",
    "kind": "number"
   },
   {
    "key": "overdue_assets",
    "label": "Vencidos",
    "kind": "number"
   }
  ]
 }
]
MODULES.push(...INTEGRATED_MODULES,{key:'production_bi',label:'BI de produção',scope:'execution',readScope:'execution',fields:[],columns:[],view:true,readonly:true})
// Structured terms are optional for legacy rows, but no free-text payment terms are guessed.
const proposalTermModule=MODULES.find(m=>m.key==='proposals')!
proposalTermModule.fields.push({key:'payment_term_basis',label:'Prazo financeiro contado da',kind:'select',options:['aprovacao','entrega']},{key:'payment_term_days',label:'Dias para receber o saldo',kind:'number'},{key:'payment_advance_rate',label:'Entrada na aprovação (%)',kind:'percent'})
const purchaseTermModule=MODULES.find(m=>m.key==='purchase_items')!
purchaseTermModule.fields.push({key:'payment_term_days',label:'Prazo financeiro de pagamento (dias)',kind:'number'},{key:'cash_unit_cost',label:'Cotação unitária à vista (R$)',kind:'money'})
MODULES.push({key:'capital_cost',label:'Custo de capital',scope:'finance',readScope:'finance',fields:[],columns:[],view:true,readonly:true})
const purchaseModule=MODULES.find(m=>m.key==='purchase_items')!
purchaseModule.fields.find(f=>f.key==='supplier_id')!.required=false
Object.assign(purchaseModule.fields.find(f=>f.key==='status')!,{options:['rascunho'],default:'rascunho'})
export const GROUPS = [
 {
  "label": "Cadastros",
  "description": "Cadastro único de parceiros, materiais, serviços e recursos.",
  "modules": [
   "partners",
   "materials",
   "services",
   "teams",
   "workers",
   "equipment"
  ]
 },
 {
  "label": "Comercial",
  "description": "Oportunidades e levantamento de campo.",
  "modules": [
   "opportunities",
   "technical_visits"
  ]
 },
 {
  "label": "Orçamentos",
  "description": "Composição, revisão e aprovação.",
  "modules": [
   "proposals",
   "proposal_lines",
   "proposal_totals"
  ]
 },
 {
  "label": "Obras e produção",
  "description": "Planejamento, fabricação e produtividade.",
  "modules": [
   "work_orders",
   "fabrication_orders",
   "time_logs",
   "production_progress", "project_delivery", "production_bi"
  ]
 },
 {
  "label": "Estoque e compras",
  "description": "Requisições, pedidos, recebimento e saldo.",
  "modules": [
   "purchase_requests",
   "purchase_items",
   "purchase_balances",
   "stock_movements",
   "inventory_balance", "stock_availability", "project_material_control", "purchase_invoices", "purchase_invoice_lines", "fiscal_profiles"
  ]
 },
 {
  "label": "Campo",
  "description": "Diário, checklists e registro de evidências.",
  "modules": [
   "field_diaries",
   "field_checklists"
  ]
 },
 {
  "label": "Ativos e manutenção",
  "description": "Contratos, patrimônio e intervenções.",
  "modules": [
   "contracts",
   "assets",
   "maintenance_jobs",
   "maintenance_metrics"
  ]
 },
 {
  "label": "Financeiro",
  "description": "Medições, títulos, liquidações e apropriação.",
  "modules": [
   "measurements",
   "financial_titles",
   "finance_balances", "capital_cost",
   "settlements",
   "order_changes",
   "cost_rates",
   "time_costs",
   "other_costs",
   "order_metrics",
   "cash_projection", "project_cost_detail", "accounting_prepostings"
  ]
 },
 {
  "label": "Qualidade e SST",
  "description": "Inspeções, RNC e vencimentos.",
  "modules": [
   "inspections",
   "nonconformities",
   "safety_records"
  ]
 },
 {
  "label": "Documentos e IA",
  "description": "Arquivos classificados e recuperação de conhecimento.",
  "modules": [
   "documents",
   "ai_runs"
  ]
 },
 {
  "label": "Administração",
  "description": "Trilha de eventos e auditoria.",
  "modules": [
   "audit_log",
   "domain_events"
  ]
 }
]
export const ROLES:Record<string,string[]> = {
 "admin": [
  "*"
 ],
 "diretor": [
  "*"
 ],
 "comercial": [
  "cadastros:r",
  "catalog:r",
  "commercial:w",
  "budget:w",
  "projects:r","operations:r",
  "maintenance:r",
  "documents:r"
 ],
 "engenharia": [
  "cadastros:r",
  "catalog:r",
  "commercial:r",
  "budget:w",
  "projects:w",
  "planning:w",
  "operations:r",
  "execution:r",
  "quality:r",
  "documents:w"
 ],
 "encarregado": [
  "cadastros:r",
  "catalog:r",
  "operations:r",
  "planning:w",
  "execution:w",
  "field:w",
  "quality:r",
  "safety:r",
  "documents:r"
 ],
 "operador": [
  "cadastros:r",
  "catalog:r",
  "operations:r",
  "planning:r",
  "execution:w",
  "documents:r"
 ],
 "almoxarifado": [
  "cadastros:r",
  "catalog:r",
  "operations:r",
  "stock:w",
  "documents:r"
 ],
 "financeiro": [
  "cadastros:r",
  "catalog:r",
  "commercial:r",
  "budget:r",
  "operations:r",
  "execution:r",
  "stock:r",
  "finance:w",
  "maintenance:r",
  "documents:w"
 ],
 "qualidade": [
  "cadastros:r",
  "catalog:r",
  "operations:r",
  "planning:r",
  "execution:r",
  "quality:w",
  "documents:w"
 ],
 "sst": [
  "cadastros:r",
  "operations:r",
  "safety:w",
  "documents:w"
 ],
 "campo": [
  "cadastros:r",
  "catalog:r",
  "operations:r",
  "planning:r",
  "execution:w",
  "field:w",
  "maintenance:r",
  "safety:r",
  "documents:r"
 ],
 "manutencao": [
  "cadastros:r",
  "catalog:r",
  "operations:r",
  "maintenance:w",
  "field:w",
  "documents:r"
 ],
 "consulta": [
  "cadastros:r",
  "catalog:r",
  "operations:r",
  "planning:r"
 ]
}
export const byKey=(key:string)=>MODULES.find(m=>m.key===key)!
export function can(role:string,scope:string,write=false){const rules=ROLES[role]??[];return rules.includes('*')||rules.includes(scope+':w')||(!write&&rules.includes(scope+':r'))}
export const readable=(role:string,m:Module)=>m.scope==='admin'?['admin','diretor'].includes(role):m.key==='documents'||m.key==='ai_runs'||can(role,m.readScope)||can(role,m.scope,true)
export const writable=(role:string,m:Module)=>!m.readonly&&(m.key==='documents'?true:can(role,m.scope,true))

