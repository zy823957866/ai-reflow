import type { PluginMethodDescriptorDto } from '@/services/reflowApi'
import { registerNode, unregisterNode } from '@/shared/registry'
import type {
  ManifestField,
  NodeRegistration,
  SchemaField,
} from '@/shared/types'

const registeredMethodTypes = new Set<string>()

/**
 * 把已启用插件方法注册为独立工作流节点。
 *
 * 每次同步都会注销已经不可用的方法，并保留已有工作流中的只读节点定义。
 *
 * @param methods 当前 workspace 可用的方法描述符。
 */
export function syncPluginMethodNodes(methods: PluginMethodDescriptorDto[]) {
  const nextTypes = new Set(methods.map((method) => method.nodeType))
  for (const type of registeredMethodTypes) {
    if (!nextTypes.has(type)) unregisterNode(type)
  }
  registeredMethodTypes.clear()
  for (const method of methods) {
    registerNode(buildPluginMethodRegistration(method), { allowOverwrite: true })
    registeredMethodTypes.add(method.nodeType)
  }
}

/**
 * 将单个插件方法描述符转换为节点注册项。
 *
 * @param method 方法描述符。
 * @returns 带独立输入 Schema 和默认参数的节点注册项。
 */
export function buildPluginMethodRegistration(
  method: PluginMethodDescriptorDto,
): NodeRegistration {
  const configFields = fieldsFromSchema(method.inputSchema)
  const defaults: Record<string, unknown> = {
    kind: 'plugin',
    entryId: method.pluginEntryId,
    methodId: method.methodId,
    argumentKeys: configFields.map((field) => field.key),
    timeoutMs: 30000,
  }
  for (const field of configFields) {
    if (field.defaultValue !== undefined) {
      defaults[field.key] = structuredClone(field.defaultValue)
    }
  }
  return {
    manifest: {
      type: method.nodeType,
      version: '1.0.0',
      displayName: `${method.pluginName} · ${method.name}`,
      description: method.description || `调用 ${method.pluginName} 的${method.name}方法。`,
      category: '插件方法',
      icon: 'wrench',
      color: '#0E9F6E',
      phase: 'P0',
      inputs: [{ id: 'in', label: '输入', kind: 'target' }],
      outputs: [{ id: 'out', label: '输出', kind: 'source' }],
      outputFields: fieldsFromOutputSchema(method.outputSchema),
      configFields,
      capabilities: {
        cancellable: true,
        idempotent: method.annotations.idempotent,
        sideEffect: !method.annotations.readOnly,
        longRunning: true,
      },
      permissions: {
        plugin: true,
        openWorld: method.annotations.openWorld,
      },
      examples: [method.name],
      runtime: 'declarative',
      pluginEntryId: method.pluginEntryId,
      pluginName: method.pluginName,
      methodId: method.methodId,
    },
    form: {
      kind: 'schema',
      schema: method.inputSchema,
    },
    defaults,
  }
}

function fieldsFromSchema(schema: Record<string, unknown>): ManifestField[] {
  const properties = asRecord(schema.properties)
  const required = Array.isArray(schema.required)
    ? schema.required.filter((key): key is string => typeof key === 'string')
    : []
  return Object.entries(properties).map(([key, raw], index) => {
    const property = asRecord(raw)
    const type = String(property.type ?? 'string')
    const enumValues = Array.isArray(property.enum) ? property.enum : undefined
    return {
      key,
      label: String(property.title ?? key),
      widget: enumValues
        ? 'select'
        : type === 'number' || type === 'integer'
          ? 'number'
          : type === 'boolean'
            ? 'boolean'
            : type === 'object' || type === 'array'
              ? 'json'
              : 'text',
      required: required.includes(key),
      defaultValue: property.default,
      help: property.description ? String(property.description) : undefined,
      variable: property['x-variable'] === true,
      placeholder: property['x-example'] ? String(property['x-example']) : undefined,
      options: enumValues?.map((value) => ({
        value: String(value),
        label: String(value),
      })),
      _order: Number(property['x-order'] ?? index),
    } as ManifestField & { _order: number }
  }).sort((left, right) =>
    (left as ManifestField & { _order: number })._order
    - (right as ManifestField & { _order: number })._order,
  )
}

function fieldsFromOutputSchema(schema: Record<string, unknown>): SchemaField[] {
  const properties = asRecord(schema.properties)
  const required = Array.isArray(schema.required)
    ? schema.required.filter((key): key is string => typeof key === 'string')
    : []
  return Object.entries(properties).map(([name, raw]) => {
    const property = asRecord(raw)
    return {
      name,
      type: String(property.type ?? 'object'),
      required: required.includes(name),
      description: property.description ? String(property.description) : undefined,
    }
  })
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
