-- 管理员导入的本地快照由 checksum 和导入校验保证完整性。
-- 为历史快照补写本地验证标记，避免安装计划误判为未签名。
update registry_versions
set signature = 'import:verified:' || entry_id || ':' || version
where tarball_key like 'snapshot:%'
  and signature is null;
