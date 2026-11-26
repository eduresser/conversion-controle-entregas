CREATE OR REPLACE VIEW dim_client AS
SELECT
    c.id AS client_key,
    c.name AS client_name,
    c.slug AS client_slug,
    c.contract_due_day,
    COALESCE(c.contract_due_day = 5, FALSE) AS has_day_5_sla,
    c.requires_legal_review,
    c.requires_po_review
FROM clients c;

CREATE OR REPLACE VIEW dim_assignee AS
SELECT
    a.id AS assignee_key,
    a.name AS assignee_name,
    a.squad_id AS squad_key,
    s.name AS default_squad_name,
    a.is_active
FROM assignees a
LEFT JOIN squads s ON s.id = a.squad_id;

CREATE OR REPLACE VIEW dim_delivery_type AS
SELECT
    v.delivery_type_key,
    v.label_pt,
    v.requires_planning_approval
FROM (
    VALUES
        ('report'::varchar(32), 'Relatório'::varchar(50), FALSE),
        ('analysis'::varchar(32), 'Análise'::varchar(50), TRUE),
        ('content'::varchar(32), 'Conteúdo'::varchar(50), TRUE)
) AS v(delivery_type_key, label_pt, requires_planning_approval);

CREATE OR REPLACE VIEW dim_status AS
SELECT
    v.status_key,
    v.label_pt,
    v.is_terminal,
    v.funnel_order
FROM (
    VALUES
        ('pending_planning'::varchar(32), 'Aguardando planejamento'::varchar(60), FALSE, 1),
        ('in_production'::varchar(32), 'Em produção'::varchar(60), FALSE, 2),
        ('pending_approval'::varchar(32), 'Aguardando aprovação'::varchar(60), FALSE, 3),
        ('changes_requested'::varchar(32), 'Ajuste solicitado'::varchar(60), FALSE, 4),
        ('approved'::varchar(32), 'Aprovado'::varchar(60), TRUE, 5),
        ('cancelled'::varchar(32), 'Cancelado'::varchar(60), TRUE, 6)
) AS v(status_key, label_pt, is_terminal, funnel_order);

CREATE OR REPLACE VIEW dim_date AS
SELECT
    gs.dt::date AS date_key,
    EXTRACT(YEAR FROM gs.dt)::int AS year,
    EXTRACT(MONTH FROM gs.dt)::int AS month,
    TO_CHAR(gs.dt, 'YYYY-MM') AS year_month,
    EXTRACT(QUARTER FROM gs.dt)::int AS quarter,
    EXTRACT(DAY FROM gs.dt)::int AS day_of_month,
    EXTRACT(ISODOW FROM gs.dt)::int AS day_of_week,
    (EXTRACT(ISODOW FROM gs.dt) IN (6, 7)) AS is_weekend
FROM generate_series('2025-01-01'::date, '2027-12-31'::date, '1 day'::interval) AS gs(dt);

CREATE OR REPLACE VIEW fact_deliveries AS
SELECT
    d.id AS delivery_id,
    d.legacy_id,
    d.client_id AS client_key,
    d.assignee_id AS assignee_key,
    d.squad_id AS squad_key,
    sq.name AS squad_name,
    d.delivery_type AS delivery_type_key,
    d.raw_subtype,
    d.status AS status_key,
    d.planning_approval_status,
    d.final_approval_status,
    d.requested_date AS requested_date_key,
    d.due_date AS due_date_key,
    d.delivered_date AS delivered_date_key,
    d.title,
    CASE
        WHEN d.delivered_date IS NOT NULL AND d.requested_date IS NOT NULL
            THEN (d.delivered_date - d.requested_date)
        ELSE NULL
    END AS lead_time_days,
    CASE
        WHEN d.status = 'approved' AND d.delivered_date IS NOT NULL AND d.due_date IS NOT NULL
            THEN GREATEST(0, (d.delivered_date - d.due_date))
        ELSE NULL
    END AS delay_days_historical,
    COALESCE(
        d.status = 'approved'
        AND d.delivered_date IS NOT NULL
        AND d.due_date IS NOT NULL
        AND d.delivered_date > d.due_date,
        FALSE
    ) AS is_delivered_late,
    COALESCE(
        d.status NOT IN ('approved', 'cancelled')
        AND d.due_date IS NOT NULL
        AND d.due_date < '2026-10-31'::date,
        FALSE
    ) AS is_currently_overdue_at_cutoff,
    COALESCE(
        d.status NOT IN ('approved', 'cancelled')
        AND d.due_date IS NOT NULL
        AND d.due_date < CURRENT_DATE,
        FALSE
    ) AS is_currently_overdue_today,
    CASE
        WHEN d.status NOT IN ('approved', 'cancelled')
            AND d.due_date IS NOT NULL
            AND d.due_date < '2026-10-31'::date
            THEN ('2026-10-31'::date - d.due_date)
        ELSE 0
    END AS overdue_days_at_cutoff,
    d.revision_count,
    CASE
        WHEN d.quality_flags IS NULL THEN FALSE
        WHEN jsonb_typeof(d.quality_flags) = 'array' THEN jsonb_array_length(d.quality_flags) > 0
        WHEN jsonb_typeof(d.quality_flags) = 'object' THEN d.quality_flags <> '{}'::jsonb
        ELSE FALSE
    END AS has_quality_anomaly,
    COALESCE(
        d.status NOT IN ('approved', 'cancelled')
        AND (d.assignee_id IS NULL OR a.is_active = FALSE),
        FALSE
    ) AS needs_reassignment,
    d.quality_flags
FROM deliveries d
LEFT JOIN squads sq ON sq.id = d.squad_id
LEFT JOIN assignees a ON a.id = d.assignee_id;
