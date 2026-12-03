update mcp_connections
set
  auth_type = 'bearer',
  health_status = case
    when credential_id is null and health_status = 'healthy' then 'offline'
    else health_status
  end,
  updated_at = now()
where public_id = 'mcp_github'
  and auth_type = 'none';
