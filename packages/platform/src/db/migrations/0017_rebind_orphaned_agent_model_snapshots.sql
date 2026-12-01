-- 旧模型连接被删除后，活动会话和尚未开始的 invocation 会保留无效快照。
-- 仅在旧连接不可用且 Agent 当前连接可用时续接，避免静默改变正常快照。
update agent_conversations c
set
  agent_revision = a.revision,
  agent_snapshot = a.config,
  updated_at = now()
from agents a
where a.id = c.agent_id
  and a.user_id = c.user_id
  and c.status <> 'archived'
  and a.status = 'active'
  and not exists (
    select 1
    from model_connections m
    where m.user_id = c.user_id
      and m.public_id = c.agent_snapshot->>'modelConnectionId'
      and m.enabled = true
  )
  and exists (
    select 1
    from model_connections m
    where m.user_id = a.user_id
      and m.public_id = a.config->>'modelConnectionId'
      and m.enabled = true
  );

update agent_invocations i
set
  definition_snapshot = a.config,
  updated_at = now()
from agent_conversations c
join agents a on a.id = c.agent_id
where c.id = i.conversation_id
  and c.user_id = i.user_id
  and a.user_id = c.user_id
  and i.status in ('queued', 'interrupted')
  and not exists (
    select 1
    from model_connections m
    where m.user_id = i.user_id
      and m.public_id = i.definition_snapshot->>'modelConnectionId'
      and m.enabled = true
  )
  and exists (
    select 1
    from model_connections m
    where m.user_id = a.user_id
      and m.public_id = a.config->>'modelConnectionId'
      and m.enabled = true
  );
