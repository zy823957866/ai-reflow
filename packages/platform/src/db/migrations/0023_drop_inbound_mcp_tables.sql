drop table if exists mcp_call_audit;
drop table if exists workflow_mcp_exposures;

delete from credentials
where metadata->>'type' = 'mcp-inbound';
