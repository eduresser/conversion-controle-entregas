import type { ApprovalStatus, DeliveryStatus, DeliveryType } from "./types";

export const CUTOFF_REFERENCE_DATE = "2026-10-31";

export const DELIVERY_TYPE_LABELS: Record<DeliveryType | string, string> = {
  report: "Relatório",
  analysis: "Análise",
  content: "Conteúdo",
};

export const STATUS_LABELS: Record<DeliveryStatus | string, string> = {
  pending_planning: "Aguardando planejamento",
  in_production: "Em produção",
  pending_approval: "Aguardando aprovação",
  changes_requested: "Ajuste solicitado",
  approved: "Aprovado",
  cancelled: "Cancelado",
};

export const STATUS_BADGE_CLASSES: Record<DeliveryStatus | string, string> = {
  pending_planning:
    "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20",
  in_production: "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20",
  pending_approval:
    "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/25",
  changes_requested:
    "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25",
  approved:
    "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
  cancelled: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20",
};

export const APPROVAL_LABELS: Record<ApprovalStatus | string, string> = {
  not_applicable: "Não se aplica",
  pending: "Pendente",
  approved: "Aprovado",
  approved_with_caveats: "Aprovado c/ ressalvas",
  rejected: "Ajuste solicitado",
};

export const APPROVAL_BADGE_CLASSES: Record<ApprovalStatus | string, string> = {
  not_applicable: "bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-300/70",
  pending: "bg-slate-50 text-slate-700 ring-1 ring-inset ring-slate-300",
  approved: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
  approved_with_caveats:
    "bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-600/25",
  rejected: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25",
};

export const EVENT_TYPE_LABELS: Record<string, string> = {
  imported: "Importado e saneado da planilha",
  created: "Entrega cadastrada na plataforma",
  status_changed: "Status operacional atualizado",
  planning_approved: "Planejamento aprovado",
  planning_changes_requested: "Ajuste solicitado no planejamento",
  submitted_for_approval: "Entregável enviado para aprovação final",
  final_approved: "Entrega final aprovada",
  final_changes_requested: "Ajuste solicitado na entrega final",
  reassigned: "Responsável redistribuído",
  due_date_updated: "Prazo previsto atualizado",
  cancelled: "Entrega cancelada",
};

export const QUALITY_FLAG_METADATA: Record<
  string,
  { label: string; description: string }
> = {
  missing_due_date: {
    label: "Sem prazo na origem",
    description: "Registro original na planilha não possuía data prevista preenchida.",
  },
  inferred_year: {
    label: "Ano inferido",
    description:
      "Data preenchida como dd/mmm sem ano explícito; ano inferido pela solicitação.",
  },
  inactive_assignee_open: {
    label: "Responsável inativo",
    description: "Demanda em aberto atribuída a analista desligado (Bruno).",
  },
  non_url_link: {
    label: "Referência textual",
    description:
      "Coluna de link continha texto informal (pasta do cliente, e-mail ou drive).",
  },
  missing_delivered_date: {
    label: "Sem data de entrega",
    description: "Entrega aprovada na origem sem data de entrega preenchida.",
  },
  duplicate_merged: {
    label: "Duplicata consolidada",
    description:
      "ID repetido na planilha consolidado pelo estágio mais avançado na importação.",
  },
  status_approval_conflict: {
    label: "Conflito status × aprovação",
    description:
      "Status aberto na planilha enquanto aprovação final já constava como aprovada.",
  },
  delivered_while_in_production: {
    label: "Data com status em produção",
    description:
      "Data de entrega preenchida na origem mesmo com status em produção/cancelado.",
  },
  cancelled_in_notes: {
    label: "Cancelado em observação",
    description:
      "Cancelamento registrado apenas nas observações com coluna status desatualizada.",
  },
  invalid_revision_count: {
    label: "Revisão inválida saneada",
    description:
      "Número de revisões inválido (-1 ou 99) na planilha convertido para nulo.",
  },
  planning_rejected_but_approved: {
    label: "Planejamento reprovado × aprovado",
    description:
      "Planejamento marcado como reprovado na origem, mas entrega final aprovada.",
  },
  inferred_type: {
    label: "Tipo inferido pelo título",
    description:
      "Coluna tipo_entrega estava em branco e foi inferida pelo título da demanda.",
  },
  suspended_in_notes: {
    label: "Suspensa em observação",
    description:
      "Pausa ou suspensão a pedido do cliente registrada nas observações.",
  },
  textual_revision_parsed: {
    label: "Revisão textual convertida",
    description:
      "Revisão preenchida por extenso (duas, 2x, 1 ou 2) convertida para inteiro 2.",
  },
  delivered_before_requested: {
    label: "Entrega anterior à solicitação",
    description:
      "Inconsistência temporal na origem: data de entrega anterior à solicitação.",
  },
};

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDatePtBr(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return "—";
  }
  const clean = isoDate.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) {
    return isoDate;
  }
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimePtBr(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) {
    return "—";
  }
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) {
    return isoDateTime;
  }
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function getDeliveryCode(legacyId: number | null, id: number): string {
  return legacyId !== null ? `#${legacyId}` : `#N-${id}`;
}

export function getSquadBadgeClasses(squadName: string | null): string {
  if (!squadName) {
    return "bg-slate-100 text-slate-600 ring-slate-300/70";
  }
  const normalized = squadName.toLowerCase();
  if (normalized.includes("azul")) {
    return "bg-blue-50 text-blue-700 ring-blue-600/20";
  }
  if (normalized.includes("verde")) {
    return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
  }
  if (normalized.includes("laranja")) {
    return "bg-orange-50 text-orange-700 ring-orange-600/20";
  }
  return "bg-slate-100 text-slate-700 ring-slate-300/80";
}
