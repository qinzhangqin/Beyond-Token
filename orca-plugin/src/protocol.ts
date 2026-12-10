// 面板 <-> worker 契约。面板适配层与 src/worker.ts 都读它。
export {}

/** 通用 API 信封（与 DSH fetch 路由一致）。 */
export type ApiAnswer =
  | { ok: true; value: unknown }
  | { ok: false; error: { code: string; message: string } }

/** 共享 client.js 原文。 */
export type ClientSourceAnswer =
  | { ok: true; value: { source: string; codeDir: string } }
  | { ok: false; error: { code: string; message: string } }

declare module 'orca' {
  interface PluginRequests {
    /** 取共享 5_Token之上/client.js 原文，面板动态编译挂载（UI 自动更新）。 */
    'clientSource': { output: ClientSourceAnswer }
    /** 通用 API：input={name,method,params}，转发给共享 board-host.js 的 api()。 */
    'api': { input: { name: string; method?: string; params?: unknown }; output: ApiAnswer }
  }
}
