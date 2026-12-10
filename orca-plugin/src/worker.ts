// Token之上 · Orca worker half —— 通用加载器（自动更新）。
//
// 本 worker 不再冻结看板逻辑，而是运行时动态加载共享文件夹里的代码：
//   - 数据 / API 核心：5_Token之上/board-host.js（CommonJS，node:fs）；
//   - 浏览器看板 UI：5_Token之上/client.js（原文 served 给面板）。
// 每次请求都重新读取这两个文件，因此在共享文件夹里改代码，插件无需重装即自动生效。
// 看板只读，不触发模型请求、不启动 Agent；收藏写入由 board-host.js 负责。
//
// 设置：dataDir（briefing/data 绝对路径）、codeDir（共享代码目录 5_Token之上），都必填、没有默认值；
// 任何一项为空或不是绝对路径时，两个请求都返回 settings-missing，面板显示设置提示。
import type { OrcaWorkerApi } from 'orca/worker'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join } from 'node:path'
import { readFileSync } from 'node:fs'
import type { ApiAnswer, ClientSourceAnswer } from './protocol'
import './protocol'

const require = createRequire(import.meta.url)

/** 两个必填设置在「设置 → Token之上」里的名字。插件不带默认路径，各台机器自己填。 */
const SETTING_TITLES = { dataDir: '简报数据目录', codeDir: '共享代码目录' } as const
type DirKey = keyof typeof SETTING_TITLES

/** 设置为空或不是绝对路径时，面板显示的提示。 */
const SETTINGS_HINT =
  '请打开「设置 → Token之上」，填写「简报数据目录」（briefing/data 的绝对路径）和「共享代码目录」（5_Token之上 的绝对路径）。'

type Dirs = { ok: true; dataDir: string; codeDir: string } | { ok: false; error: { code: string; message: string } }

/** 读一个目录设置：去掉首尾空白与尾斜杠；读不到时当作空。 */
async function readSetting(orca: OrcaWorkerApi, key: DirKey): Promise<string> {
  try {
    const value = await orca.settings.get(key)
    if (typeof value === 'string') return value.trim().replace(/(.)\/+$/, '$1')
  } catch {
    /* settings unavailable: treat as empty. */
  }
  return ''
}

/**
 * 读两个目录设置。任何一个为空或不是绝对路径，都返回 settings-missing，
 * 消息写明缺哪一项、去哪里填，面板原样显示，不崩。
 */
async function resolveDirs(orca: OrcaWorkerApi): Promise<Dirs> {
  const dirs = { dataDir: await readSetting(orca, 'dataDir'), codeDir: await readSetting(orca, 'codeDir') }
  const keys = Object.keys(dirs) as DirKey[]
  const names = (list: DirKey[]) => list.map((key) => `「${SETTING_TITLES[key]}」`).join('和')
  const empty = keys.filter((key) => dirs[key] === '')
  const relative = keys.filter((key) => dirs[key] !== '' && !isAbsolute(dirs[key]))
  if (empty.length === 0 && relative.length === 0) return { ok: true, ...dirs }
  const parts: string[] = []
  if (empty.length > 0) parts.push(`还没有填写${names(empty)}`)
  if (relative.length > 0) parts.push(`${names(relative)}不是绝对路径`)
  return {
    ok: false,
    error: { code: 'settings-missing', message: `Token之上：${parts.join('，')}。${SETTINGS_HINT}` },
  }
}

/** 动态加载共享 board-host.js（每次请求重新读取，保证自动更新）。 */
function loadHost(codeDir: string): { api: (name: string, ctx: any) => Promise<any> } {
  const source = readFileSync(join(codeDir, 'board-host.js'), 'utf8')
  const module = { exports: {} as any }
  // 以 CommonJS 方式执行共享核心，注入真实 require（node:fs / node:path 等）。
  const factory = new Function('module', 'exports', 'require', source)
  factory(module, module.exports, require)
  return module.exports
}

export default function activate(orca: OrcaWorkerApi): void {
  // 面板启动时取共享 client.js 原文，在浏览器里编译挂载（UI 自动更新）。
  orca.panels.handle('clientSource', async (): Promise<ClientSourceAnswer> => {
    const dirs = await resolveDirs(orca)
    if (!dirs.ok) return dirs
    const { codeDir } = dirs
    try {
      const source = readFileSync(join(codeDir, 'client.js'), 'utf8')
      return { ok: true, value: { source, codeDir } }
    } catch (cause: any) {
      return {
        ok: false,
        error: {
          code: 'client-missing',
          message: `读不到共享看板代码 ${join(codeDir, 'client.js')}：${cause?.code ?? cause?.message ?? 'unknown'}。请在「设置 → Token之上」把「共享代码目录」改成 5_Token之上 的绝对路径。`,
        },
      }
    }
  })

  // 通用 API：把 fetch('/api/beyond-token/<name>') 转发给共享 board-host.js 的 api()。
  orca.panels.handle('api', async (input: any): Promise<ApiAnswer> => {
    const dirs = await resolveDirs(orca)
    if (!dirs.ok) return dirs
    const { dataDir, codeDir } = dirs
    const briefingDir = dirname(dataDir)
    const env = {
      dataDir,
      topicsPath: join(briefingDir, 'topics.json'),
      briefingDir,
      favoritesPath: join(briefingDir, 'favorites.json'),
      now: new Date().toISOString(),
    }
    const name = String(input?.name ?? '')
    try {
      const host = loadHost(codeDir)
      return await host.api(name, {
        method: String(input?.method ?? 'GET'),
        params: input?.params ?? {},
        env,
      })
    } catch (cause: any) {
      return {
        ok: false,
        error: {
          code: 'host-error',
          message: `加载或执行共享 board-host.js 失败：${cause?.message ?? cause}。`,
        },
      }
    }
  })
}
