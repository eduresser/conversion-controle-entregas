import type {
  ApprovalStatus,
  DeliveryItem,
  DeliveryStatus,
  DeliveryType,
} from "./types";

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

export const STATUS_DOT_CLASSES: Record<DeliveryStatus | string, string> = {
  pending_planning: "bg-slate-400",
  in_production: "bg-[#1649FF]",
  pending_approval: "bg-violet-500",
  changes_requested: "bg-amber-500",
  approved: "bg-emerald-500",
  cancelled: "bg-slate-300",
};

export const STATUS_PILL_CLASSES: Record<DeliveryStatus | string, string> = {
  pending_planning: "bg-slate-100 text-[#404555] border-slate-200/80",
  in_production: "bg-[#EEF2FF] text-[#1649FF] border-[#CDD9FF]",
  pending_approval: "bg-violet-50 text-violet-700 border-violet-200/80",
  changes_requested: "bg-amber-50 text-amber-800 border-amber-200/80",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200/80",
};

export const APPROVAL_LABELS: Record<ApprovalStatus | string, string> = {
  not_applicable: "Não se aplica",
  pending: "Pendente",
  approved: "Aprovado",
  approved_with_caveats: "Aprovado c/ ressalvas",
  rejected: "Ajuste solicitado",
};

export const EVENT_TYPE_LABELS: Record<string, string> = {
  imported: "Registro saneado da base histórica",
  created: "Entrega cadastrada",
  status_changed: "Etapa atualizada",
  planning_approved: "Planejamento aprovado",
  planning_changes_requested: "Ajuste solicitado no planejamento",
  submitted_for_approval: "Entregável enviado para aprovação",
  final_approved: "Entrega final aprovada",
  final_changes_requested: "Ajuste solicitado na entrega final",
  reassigned: "Responsável atualizado",
  due_date_updated: "Prazo atualizado",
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
    description: "Demanda em aberto atribuída a analista desligado na origem.",
  },
  non_url_link: {
    label: "Referência textual",
    description:
      "Coluna de link continha texto livre (pasta do cliente, e-mail ou drive).",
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
      "Data de entrega preenchida na origem mesmo com status em produção ou cancelado.",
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
      "Revisão preenchida por extenso (duas, 2x, 1 ou 2) convertida para inteiro.",
  },
  delivered_before_requested: {
    label: "Entrega anterior à solicitação",
    description:
      "Inconsistência temporal na origem: data de entrega anterior à solicitação.",
  },
};

const MONTH_SHORT_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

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

export function formatShortDatePtBr(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return "—";
  }
  const clean = isoDate.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) {
    return isoDate;
  }
  return `${parts[2]}/${parts[1]}`;
}

export function formatYearMonthPtBr(yearMonth: string): string {
  const [year, month] = yearMonth.split("-");
  const monthIdx = Number(month) - 1;
  if (!year || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return yearMonth;
  }
  return `${MONTH_SHORT_PT[monthIdx]}/${year.slice(-2)}`;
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

export function getInitials(name: string | null | undefined): string {
  if (!name) {
    return "?";
  }
  const withoutParens = name.replace(/\([^)]*\)/g, " ");
  const words = withoutParens
    .replace(/[^a-zA-ZÀ-ÿ\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1 || wordsFallbackAllowed(w));
  if (words.length === 0) {
    return "?";
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

function wordsFallbackAllowed(word: string): boolean {
  return /^[a-zA-ZÀ-ÿ]$/.test(word) && !["e", "a", "o"].includes(word.toLowerCase());
}

export interface SlaSignal {
  label: string;
  tone: "danger" | "warning" | "success" | "neutral";
}

export function describeSlaSignal(item: DeliveryItem): SlaSignal {
  if (item.status === "cancelled") {
    return { label: "Cancelada", tone: "neutral" };
  }
  if (item.is_currently_overdue) {
    return { label: `Atrasada há ${item.days_overdue}d`, tone: "danger" };
  }
  if (item.status === "approved") {
    if (item.is_delivered_late) {
      return {
        label: `Concluída +${item.historical_delay_days}d`,
        tone: "warning",
      };
    }
    return { label: "Concluída no prazo", tone: "success" };
  }
  if (!item.due_date) {
    return { label: "Sem prazo definido", tone: "neutral" };
  }
  return { label: "No prazo", tone: "neutral" };
}

export function validateKanbanTransition(
  item: DeliveryItem,
  targetStatus: DeliveryStatus
): { allowed: true; mode: "patch" | "submit" | "resubmit_planning" } | { allowed: false; reason: string } {
  if (item.status === targetStatus) {
    return { allowed: false, reason: "A entrega já está nesta etapa." };
  }

  const requiresPlanning =
    item.delivery_type === "content" || item.delivery_type === "analysis";
  const planningApproved =
    item.planning_approval_status === "approved" ||
    item.planning_approval_status === "approved_with_caveats" ||
    item.planning_approval_status === "not_applicable";

  if (targetStatus === "pending_approval") {
    if (item.status === "approved" || item.status === "cancelled") {
      return {
        allowed: false,
        reason: "Reabra a entrega antes de enviá-la novamente para aprovação.",
      };
    }
    if (requiresPlanning && !planningApproved) {
      return {
        allowed: false,
        reason:
          "O planejamento precisa ser aprovado pelo cliente antes de enviar para aprovação final.",
      };
    }
    return { allowed: true, mode: "submit" };
  }

  if (targetStatus === "pending_planning") {
    if (item.delivery_type === "report") {
      return {
        allowed: false,
        reason: "Entregas do tipo Relatório não possuem etapa de planejamento.",
      };
    }
    if (
      item.status === "changes_requested" &&
      item.planning_approval_status === "rejected"
    ) {
      return { allowed: true, mode: "resubmit_planning" };
    }
    return { allowed: true, mode: "patch" };
  }

  if (
    requiresPlanning &&
    !planningApproved &&
    (targetStatus === "in_production" || targetStatus === "approved")
  ) {
    return {
      allowed: false,
      reason:
        "Aprove o planejamento primeiro antes de avançar para produção ou conclusão.",
    };
  }

  return { allowed: true, mode: "patch" };
}
