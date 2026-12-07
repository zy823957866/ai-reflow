update mcp_tools t
set
  enabled = exists (
    select 1
    from mcp_connections c
    where c.id = t.server_id
      and c.user_id = t.user_id
      and c.tool_allowlist ? t.name
  ),
  updated_at = now();
