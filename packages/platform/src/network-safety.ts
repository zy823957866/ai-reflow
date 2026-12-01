import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { AppError } from '@ai-reflow/core'

export interface HostLookupAddress {
  address: string
  family: number
}

export type HostLookup = (
  hostname: string,
  options: { all: true },
) => Promise<HostLookupAddress[]>

/**
 * 判断环境变量是否允许访问本地与私网地址。
 *
 * @param raw 环境变量值。
 * @returns 是否允许私网访问。
 */
export function allowPrivateNetworkAccess(
  raw = String(process.env.AI_REFLOW_ALLOW_PRIVATE ?? ''),
) {
  return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase())
}

/**
 * 校验主机名并拒绝回环、私网、链路本地和其它非公网地址。
 *
 * 域名会先解析，任一解析结果落在受限网段时整体拒绝。
 *
 * @param hostname URL 主机名。
 * @param options DNS 实现与私网豁免。
 */
export async function assertPublicNetworkHost(
  hostname: string,
  options: {
    lookupImpl?: HostLookup
    allowPrivate?: boolean
  } = {},
) {
  if (options.allowPrivate) return
  const normalized = normalizeHostname(hostname)
  if (isPrivateNetworkHostname(normalized)) {
    throw privateHostError(hostname)
  }
  if (isIP(normalized)) return
  let addresses: HostLookupAddress[]
  try {
    addresses = await (options.lookupImpl ?? defaultHostLookup)(normalized, { all: true })
  } catch (error) {
    throw new AppError({
      code: 'NETWORK_HOST_UNRESOLVED',
      message: `无法解析主机 ${hostname}。`,
      status: 502,
      details: { reason: error instanceof Error ? error.message : String(error) },
    })
  }
  if (!addresses.length || addresses.some((item) => isPrivateNetworkAddress(item.address))) {
    throw privateHostError(hostname)
  }
}

const defaultHostLookup: HostLookup = async (hostname, options) =>
  lookup(hostname, options)

/**
 * 判断主机名字面量是否属于本地或私网。
 *
 * @param hostname URL 主机名。
 * @returns 是否为受限主机名。
 */
export function isPrivateNetworkHostname(hostname: string) {
  const normalized = normalizeHostname(hostname)
  return (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    isPrivateNetworkAddress(normalized)
  )
}

/**
 * 判断 IP 地址是否属于回环、私网、链路本地或保留网段。
 *
 * @param value IP 地址。
 * @returns 是否为受限地址。
 */
export function isPrivateNetworkAddress(value: string) {
  const normalized = normalizeHostname(value)
  const family = isIP(normalized)
  if (family === 4) return isPrivateIpv4(normalized)
  if (family === 6) return isPrivateIpv6(normalized)
  return false
}

function normalizeHostname(value: string) {
  return value
    .trim()
    .replace(/^\[|\]$/g, '')
    .split('%')[0]!
    .toLowerCase()
}

function isPrivateIpv4(value: string) {
  const octets = value.split('.').map(Number)
  if (
    octets.length !== 4 ||
    octets.some((item) => !Number.isInteger(item) || item < 0 || item > 255)
  ) {
    return false
  }
  const [first, second, third] = octets as [number, number, number, number]
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0 && third === 0) ||
    (first === 192 && second === 0 && third === 2) ||
    (first === 192 && second === 168) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  )
}

function isPrivateIpv6(value: string) {
  if (
    value === '::' ||
    value === '::1' ||
    value.startsWith('fc') ||
    value.startsWith('fd') ||
    /^fe[89ab]/.test(value) ||
    value.startsWith('2001:db8:')
  ) {
    return true
  }
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(value)
  if (mappedHex) {
    const high = Number.parseInt(mappedHex[1]!, 16)
    const low = Number.parseInt(mappedHex[2]!, 16)
    return isPrivateIpv4(
      [high >> 8, high & 255, low >> 8, low & 255].join('.'),
    )
  }
  const mappedDotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value)
  return mappedDotted ? isPrivateIpv4(mappedDotted[1]!) : false
}

function privateHostError(hostname: string) {
  return new AppError({
    code: 'PRIVATE_NETWORK_HOST_BLOCKED',
    message: `默认禁止访问内网或回环地址：${hostname}。`,
    status: 403,
  })
}
