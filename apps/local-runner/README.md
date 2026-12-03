# AI Reflow 本机 Runner

该进程只执行用户在智能体技能页面显式授权、且技能包声明的本机二进制。
它不提供通用 Shell，所有命令都以结构化参数启动，并限制超时、标准输入
和输出大小。

## 配对

先在技能页面生成一次性配对码，然后运行：

```powershell
pnpm --filter @ai-reflow/local-runner pair -- --code <配对码> --api-url http://127.0.0.1:8787
```

凭据默认保存到 `~/.ai-reflow/local-runner.json`，权限会尽力限制为仅当前
用户可读写。

## 启动与检查

```powershell
pnpm --filter @ai-reflow/local-runner start
pnpm --filter @ai-reflow/local-runner status
```

Runner 会定期上报心跳、领取已授权任务并回传结果。撤销 Runner 后，旧
Runner token 立即失效。
