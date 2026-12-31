-- Yanabee 0031: indexes on the lookup columns that pages search by (owner, Dec 2026: "continue so we could finish").
-- The database performance check listed these foreign keys with no index. Each one is read by a team, member or
-- person page (a team's posts, a member's marks, a person's reactions), so without an index every such read scans the
-- whole table once families join. Audit columns (created_by, updated_by, decided_by ...) are left alone: nothing
-- looks rows up by them, and an index there would only slow down saving.
-- Indexes only: no table, rule or function changes. Safe to run twice.

create index if not exists yb_admin_task_done_team_id_idx on public.yb_admin_task_done (team_id);
create index if not exists yb_ads_owner_idx on public.yb_ads (owner);
create index if not exists yb_awards_member_id_idx on public.yb_awards (member_id);
create index if not exists yb_events_place_id_idx on public.yb_events (place_id);
create index if not exists yb_incidents_team_id_idx on public.yb_incidents (team_id);
create index if not exists yb_judge_conflicts_team_id_idx on public.yb_judge_conflicts (team_id);
create index if not exists yb_judge_scores_judge_id_idx on public.yb_judge_scores (judge_id);
create index if not exists yb_link_requests_member_id_idx on public.yb_link_requests (member_id);
create index if not exists yb_link_requests_team_id_idx on public.yb_link_requests (team_id);
create index if not exists yb_match_marks_member_id_idx on public.yb_match_marks (member_id);
create index if not exists yb_meet_present_member_id_idx on public.yb_meet_present (member_id);
create index if not exists yb_post_reactions_user_id_idx on public.yb_post_reactions (user_id);
create index if not exists yb_posts_team_id_idx on public.yb_posts (team_id);
create index if not exists yb_privacy_requests_user_id_idx on public.yb_privacy_requests (user_id);
