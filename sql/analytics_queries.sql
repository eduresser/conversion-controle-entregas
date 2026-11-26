SELECT
    COALESCE(f.squad_name, 'Unassigned') AS squad_name,
    dt.delivery_type_key,
    dt.label_pt AS delivery_type_label,
    COUNT(*) AS total_deliveries,
    COUNT(*) FILTER (WHERE NOT ds.is_terminal) AS open_deliveries,
    COUNT(*) FILTER (WHERE f.is_currently_overdue_at_cutoff) AS currently_overdue_at_cutoff,
    COUNT(*) FILTER (WHERE f.is_currently_overdue_today) AS currently_overdue_today,
    ROUND(
        100.0 * COUNT(*) FILTER (WHERE f.is_currently_overdue_at_cutoff)
        / NULLIF(COUNT(*) FILTER (WHERE NOT ds.is_terminal), 0),
        2
    ) AS open_overdue_cutoff_rate_pct,
    COUNT(*) FILTER (WHERE f.status_key = 'approved') AS completed_deliveries,
    COUNT(*) FILTER (WHERE f.is_delivered_late) AS delivered_late_count,
    ROUND(
        100.0 * COUNT(*) FILTER (WHERE f.is_delivered_late)
        / NULLIF(COUNT(*) FILTER (WHERE f.status_key = 'approved' AND f.due_date_key IS NOT NULL AND f.delivered_date_key IS NOT NULL), 0),
        2
    ) AS historical_late_rate_pct,
    ROUND(AVG(f.delay_days_historical)::numeric, 2) AS avg_historical_delay_days,
    ROUND(AVG(f.lead_time_days)::numeric, 2) AS avg_lead_time_days
FROM fact_deliveries f
JOIN dim_delivery_type dt ON dt.delivery_type_key = f.delivery_type_key
JOIN dim_status ds ON ds.status_key = f.status_key
GROUP BY COALESCE(f.squad_name, 'Unassigned'), dt.delivery_type_key, dt.label_pt
ORDER BY currently_overdue_at_cutoff DESC, historical_late_rate_pct DESC NULLS LAST;

SELECT
    f.delivery_id,
    f.legacy_id,
    dc.client_name,
    COALESCE(f.squad_name, da.default_squad_name, 'Unassigned') AS squad_name,
    COALESCE(da.assignee_name, 'Unassigned') AS assignee_name,
    COALESCE(da.is_active, FALSE) AS assignee_is_active,
    dt.label_pt AS delivery_type_label,
    ds.label_pt AS status_label,
    f.requested_date_key,
    f.due_date_key,
    f.is_currently_overdue_at_cutoff,
    f.overdue_days_at_cutoff,
    f.title
FROM fact_deliveries f
JOIN dim_client dc ON dc.client_key = f.client_key
LEFT JOIN dim_assignee da ON da.assignee_key = f.assignee_key
JOIN dim_delivery_type dt ON dt.delivery_type_key = f.delivery_type_key
JOIN dim_status ds ON ds.status_key = f.status_key
WHERE f.needs_reassignment = TRUE
ORDER BY f.is_currently_overdue_at_cutoff DESC, f.due_date_key ASC NULLS LAST, f.delivery_id ASC;

SELECT
    dc.client_name,
    dc.requires_legal_review,
    dc.requires_po_review,
    dt.delivery_type_key,
    dt.label_pt AS delivery_type_label,
    COUNT(*) AS total_deliveries,
    ROUND(AVG(f.revision_count)::numeric, 2) AS avg_revision_count,
    MAX(f.revision_count) AS max_revision_count,
    COUNT(*) FILTER (WHERE COALESCE(f.revision_count, 0) > 0) AS reworked_deliveries_count,
    ROUND(
        100.0 * COUNT(*) FILTER (WHERE COALESCE(f.revision_count, 0) > 0)
        / NULLIF(COUNT(*), 0),
        2
    ) AS rework_rate_pct,
    COUNT(*) FILTER (
        WHERE f.planning_approval_status IN ('approved_with_caveats', 'rejected')
    ) AS planning_caveats_or_rejections,
    COUNT(*) FILTER (
        WHERE f.final_approval_status IN ('approved_with_caveats', 'rejected')
    ) AS final_caveats_or_rejections
FROM fact_deliveries f
JOIN dim_client dc ON dc.client_key = f.client_key
JOIN dim_delivery_type dt ON dt.delivery_type_key = f.delivery_type_key
GROUP BY
    dc.client_name,
    dc.requires_legal_review,
    dc.requires_po_review,
    dt.delivery_type_key,
    dt.label_pt
ORDER BY reworked_deliveries_count DESC, avg_revision_count DESC NULLS LAST, dc.client_name ASC;

SELECT
    dc.client_name,
    dc.contract_due_day,
    COUNT(*) AS delivered_reports,
    COUNT(*) FILTER (WHERE dd.day_of_month <= dc.contract_due_day) AS within_contract_day_count,
    COUNT(*) FILTER (WHERE dd.day_of_month > dc.contract_due_day) AS breached_contract_day_count,
    ROUND(
        100.0 * COUNT(*) FILTER (WHERE dd.day_of_month <= dc.contract_due_day)
        / NULLIF(COUNT(*), 0),
        2
    ) AS contract_sla_compliance_pct,
    ROUND(AVG(dd.day_of_month)::numeric, 2) AS avg_delivered_day_of_month
FROM fact_deliveries f
JOIN dim_client dc ON dc.client_key = f.client_key
JOIN dim_date dd ON dd.date_key = f.delivered_date_key
WHERE dc.contract_due_day IS NOT NULL
  AND f.delivery_type_key = 'report'
GROUP BY dc.client_name, dc.contract_due_day
ORDER BY breached_contract_day_count DESC, dc.client_name ASC;

WITH total_base AS (
    SELECT COUNT(*) AS total_deliveries
    FROM fact_deliveries
),
expanded_flags AS (
    SELECT
        f.delivery_id,
        f.status_key,
        f.is_currently_overdue_at_cutoff,
        flag_item.flag_name
    FROM fact_deliveries f
    CROSS JOIN LATERAL (
        SELECT jsonb_array_elements_text(
            CASE
                WHEN f.quality_flags IS NOT NULL AND jsonb_typeof(f.quality_flags) = 'array'
                    THEN f.quality_flags
                ELSE '[]'::jsonb
            END
        ) AS flag_name
    ) AS flag_item
)
SELECT
    ef.flag_name AS quality_flag,
    COUNT(DISTINCT ef.delivery_id) AS affected_deliveries,
    ROUND(
        100.0 * COUNT(DISTINCT ef.delivery_id)
        / NULLIF(MAX(tb.total_deliveries), 0),
        2
    ) AS pct_of_total_deliveries,
    COUNT(DISTINCT ef.delivery_id) FILTER (
        WHERE ef.status_key NOT IN ('approved', 'cancelled')
    ) AS open_affected_deliveries,
    COUNT(DISTINCT ef.delivery_id) FILTER (
        WHERE ef.is_currently_overdue_at_cutoff
    ) AS overdue_at_cutoff_affected
FROM expanded_flags ef
CROSS JOIN total_base tb
GROUP BY ef.flag_name
ORDER BY affected_deliveries DESC, ef.flag_name ASC;
