import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici'

let configured = false

/**
 * 让 Node 的出站 fetch 复用 HTTP(S)_PROXY 环境变量。
 *
 * Node 默认不读取系统代理；仅在显式配置代理时启用。未配置 NO_PROXY 时
 * 默认绕过本机地址，避免本地 Ollama 等请求被代理拦截。
 */
export function configureOutboundProxy() {
  if (configured) return
  configured = true
  const proxy =
    process.env.HTTPS_PROXY?.trim()
    || process.env.https_proxy?.trim()
    || process.env.HTTP_PROXY?.trim()
    || process.env.http_proxy?.trim()
  if (!proxy) return
  if (!process.env.NO_PROXY?.trim() && !process.env.no_proxy?.trim()) {
    process.env.NO_PROXY = 'localhost,127.0.0.1,::1'
  }
  setGlobalDispatcher(new EnvHttpProxyAgent())
}
