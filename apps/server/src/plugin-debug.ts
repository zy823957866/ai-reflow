import { z } from 'zod'

/** 插件方法调试请求体：只接收方法参数，不接受凭据或执行配置覆盖。 */
export const pluginMethodDebugSchema = z.object({
  arguments: z.record(z.string(), z.unknown()).optional(),
}).strict()
