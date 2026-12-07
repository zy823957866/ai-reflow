---
name: browser-control
description: "浏览器控制：通过已授权的本机 browser-use 工具操作真实浏览器、填写表单、截图并验证网页。Control a real browser through the local browser-use tool."
metadata:
  openclaw:
    requires:
      bins: [browser-use]
    install:
      - id: uv
        kind: uv
        package: browser-use
        bins: [browser-use]
        label: Install Browser Use CLI (uv)
---

# 浏览器控制

通过用户已授权的本机工具 `local__browser_use` 驱动真实浏览器。工具参数使用 `args` 数组，浏览器脚本通过 `stdin` 传入 Python；常规调用使用 `args: []`，只有需要 CLI 标志时才添加参数。

## 何时使用

- 需要点击、输入、切换标签页、读取登录态页面或执行 JavaScript。
- 静态 HTTP 请求无法拿到渲染后的页面。
- 需要截图验证页面变化或交付视觉结果。

公开信息能直接用普通请求读取时，不要启动浏览器。

## 基本流程

1. 先读取页面状态，再决定下一步：`page_info()`、`cdp("Accessibility.getFullAXTree")` 或针对性的 `js(...)`。
2. 首次导航使用 `new_tab(url)`，随后调用 `wait_for_load()`；同一任务复用当前工作标签页。
3. 点击优先使用可访问性树定位元素，计算元素中心后调用 `click_at_xy(x, y)`，再读取页面验证结果。
4. 文本输入后验证页面保留了完整内容，不要只假设输入成功。
5. 页面发生变化、需要用户确认或需要交付结果时，调用 `capture_screenshot(path)` 保存截图。

## 标签页

- 一次任务只维护一个工作标签页。
- 只有用户明确要求查看时，才调用 `activate_tab(tab)` 把浏览器切到前台。
- 不要关闭用户自己的标签页；完成后保留工作标签页，除非用户要求清理。

## 安全边界

- 不自动填写登录密码、短信验证码、支付确认或其它需要本人确认的敏感步骤，遇到时停下并说明需要人工完成。
- 不绕过网站访问控制，不伪造身份，不读取与任务无关的账户数据。
- 停止控制只取消当前 Agent 调用，不要关闭用户浏览器。

## 失败处理

- 连接异常时先运行 `browser-use --doctor`，按输出处理。
- 页面元素找不到时，回退到 `js(...)` 检查 DOM 或截图确认布局，不要盲目重复点击。
- 输出保持简洁，只打印完成判断所需的信息；截图路径要写入最终回复。
