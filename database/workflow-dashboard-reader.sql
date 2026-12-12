-- Apply only in an approved Supabase project that contains one Maya workspace's data.
-- Review existing view definitions and grants before running this script.
BEGIN;

CREATE ROLE maya_dashboard_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE maya_dashboard_reader SET default_transaction_read_only = on;

GRANT CONNECT ON DATABASE postgres TO maya_dashboard_reader;
GRANT USAGE ON SCHEMA public TO maya_dashboard_reader;
GRANT SELECT (total_leads, hot_leads, warm_leads, cold_leads, bookings_confirmed,
  overdue_followups, due_today_followups, total_ad_spend, total_ad_leads, blended_cost_per_lead)
  ON public.dashboard_kpis TO maya_dashboard_reader;
GRANT SELECT (id, lead_code, name, source, destination, campaign, status, temperature, priority, created_at)
  ON public.leads TO maya_dashboard_reader;
GRANT SELECT (id, lead_code, name, due_date, next_action, live_status, assigned_to)
  ON public.follow_ups_live TO maya_dashboard_reader;
GRANT SELECT (platform, spend, clicks, leads, cost_per_lead)
  ON public.ads_summary TO maya_dashboard_reader;
GRANT SELECT (id, title, due_at, status) ON public.tasks TO maya_dashboard_reader;
GRANT SELECT (role, created_at) ON public.chat_messages TO maya_dashboard_reader;

-- These policies apply to the named reader only. Preserve the source tables' existing RLS settings and policies.
CREATE POLICY maya_dashboard_read_leads ON public.leads FOR SELECT TO maya_dashboard_reader USING (true);
CREATE POLICY maya_dashboard_read_tasks ON public.tasks FOR SELECT TO maya_dashboard_reader USING (true);
CREATE POLICY maya_dashboard_read_chat_metadata ON public.chat_messages FOR SELECT TO maya_dashboard_reader USING (true);

COMMIT;
