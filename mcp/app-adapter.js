/* Token之上 · 网页适配层（MCP Apps 与静态快照共用）。
 *
 * 做的事与 Orca 的 orca-plugin/panel/adapter.js 相同（宿主约定见 docs/host-contract.md）：
 *   1. 提供 window.__ModuleLoader__ 与 cordis 客户端上下文 shim（locale / effect / slots）；
 *   2. 拦截 client.js 的 fetch('/api/beyond-token/<name>')；
 *   3. 捕获 'main' 页（BoardPage）并挂载到 #root。
 *
 * 数据从哪来由 window.__BEYOND_TOKEN__.mode 决定：
 *   - 'snapshot'：信封已嵌在页面里，直接返回；跟随浏览器的明暗与语言。
 *   - 'mcp-app'：在宿主的 iframe 里，经 postMessage（JSON-RPC 2.0）与宿主对话：
 *       ui/initialize → ui/notifications/initialized；之后 tools/call board_data 取信封；
 *       hostContext 的 theme / styles.variables / locale / displayMode 用来定主题、语言和高度。
 * 只读：不写数据，不发模型请求。
 */
(function () {
  'use strict';

  var CONFIG = window.__BEYOND_TOKEN__ || {};
  var MODE = CONFIG.mode === 'snapshot' ? 'snapshot' : 'mcp-app';
  var APP_PROTOCOL = '2026-01-26';
  var React = window.React;
  var ReactDOM = window.ReactDOM;
  var dictionaries = Object.create(null);
  var BoardPage = null;
  /* 语言：快照按生成时的 --lang（缺省中文）；MCP Apps 跟随宿主 hostContext.locale，收到之前先用中文。 */
  var lang = CONFIG.lang === 'en' ? 'en' : 'zh';
  var hostContext = {};

  /* ---------- 出错提示 ---------- */
  function fail(msg) {
    var rootEl = document.getElementById('root');
    if (!rootEl) return;
    var box = document.createElement('p');
    box.className = 'tb-msg';
    box.setAttribute('role', 'status');
    box.textContent = msg;
    rootEl.replaceChildren(box);
  }

  /* ---------- cordis 客户端上下文 shim ---------- */
  function makeT(ns) {
    return function t(key) {
      var d = dictionaries[ns];
      if (!d) return key;
      var table = d[lang] || d.zh || {};
      if (table[key] != null) return table[key];
      var zh = d.zh || {};
      return zh[key] != null ? zh[key] : key;
    };
  }

  var shimCtx = {
    locale: {
      bind: function (ns) { return makeT(ns); },
      register: function (ns, dicts) { dictionaries[ns] = dicts; return function () {}; },
    },
    effect: function (fn) {
      try { fn(); } catch (err) { console.error('beyond-token effect failed:', err); }
      return function () {};
    },
    slots: {
      inject: function (name, fn) { return fn(); },
      register: function (spec, comp) {
        if (spec && spec.name === 'main' && typeof comp === 'function') BoardPage = comp;
        return function () {};
      },
    },
  };

  /* ---------- MCP Apps 桥：postMessage 上的 JSON-RPC ---------- */
  var nextId = 1;
  var pending = Object.create(null);
  var ready = null;

  function post(message) {
    window.parent.postMessage(message, '*');
  }

  function request(method, params, timeoutMs) {
    var id = 'bt-' + nextId++;
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        delete pending[id];
        reject(new Error('宿主没有回应 ' + method));
      }, timeoutMs || 30000);
      pending[id] = { resolve: resolve, reject: reject, timer: timer };
      post({ jsonrpc: '2.0', id: id, method: method, params: params || {} });
    });
  }

  function notify(method, params) {
    post({ jsonrpc: '2.0', method: method, params: params || {} });
  }

  function onMessage(event) {
    if (event.source !== window.parent) return;
    var msg = event.data;
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;
    if (msg.id != null && pending[msg.id] && (('result' in msg) || ('error' in msg))) {
      var slot = pending[msg.id];
      delete pending[msg.id];
      clearTimeout(slot.timer);
      if (msg.error) slot.reject(new Error(msg.error.message || '宿主返回错误'));
      else slot.resolve(msg.result);
      return;
    }
    if (typeof msg.method !== 'string') return;
    if (msg.method === 'ui/notifications/host-context-changed') {
      applyContext(msg.params || {});
      return;
    }
    if (msg.id != null) {
      /* 宿主发来的请求：卸载与心跳照常应答，其他的说不支持。 */
      if (msg.method === 'ui/resource-teardown' || msg.method === 'ping') {
        post({ jsonrpc: '2.0', id: msg.id, result: {} });
      } else {
        post({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found: ' + msg.method } });
      }
    }
  }

  /* ---------- 主题、语言、高度 ---------- */
  function applyContext(ctx) {
    for (var key in ctx) if (Object.prototype.hasOwnProperty.call(ctx, key)) hostContext[key] = ctx[key];
    var root = document.documentElement;
    if (ctx.theme === 'light' || ctx.theme === 'dark') root.setAttribute('data-theme', ctx.theme);
    var vars = ctx.styles && ctx.styles.variables;
    if (vars && typeof vars === 'object') {
      for (var name in vars) {
        if (Object.prototype.hasOwnProperty.call(vars, name) && typeof vars[name] === 'string' && name.indexOf('--') === 0) {
          root.style.setProperty(name, vars[name]);
        }
      }
    }
    var fonts = ctx.styles && ctx.styles.css && ctx.styles.css.fonts;
    if (typeof fonts === 'string' && fonts && !document.getElementById('bt-host-fonts')) {
      var style = document.createElement('style');
      style.id = 'bt-host-fonts';
      style.textContent = fonts;
      document.head.appendChild(style);
    }
    if (typeof ctx.locale === 'string') lang = /^en/i.test(ctx.locale) ? 'en' : 'zh';
    if (ctx.displayMode || ctx.containerDimensions) reportSize();
    updateFullscreenButton();
  }

  /** 内联时告诉宿主要多高：宿主给了上限就取上限（不超过 900），否则 760。全屏时由宿主决定。 */
  function reportSize() {
    if (MODE !== 'mcp-app') return;
    var dims = hostContext.containerDimensions || {};
    if (hostContext.displayMode === 'fullscreen' || typeof dims.height === 'number') return;
    var height = typeof dims.maxHeight === 'number' ? Math.min(dims.maxHeight, 900) : 760;
    notify('ui/notifications/size-changed', { height: Math.max(420, Math.round(height)) });
  }

  /* 宿主支持全屏时，右下角给一个切换按钮。 */
  var fullscreenButton = null;
  function updateFullscreenButton() {
    var modes = hostContext.availableDisplayModes;
    if (!Array.isArray(modes) || modes.indexOf('fullscreen') === -1) return;
    if (!fullscreenButton) {
      fullscreenButton = document.createElement('button');
      fullscreenButton.type = 'button';
      fullscreenButton.className = 'bt-fullscreen';
      fullscreenButton.addEventListener('click', function () {
        var next = hostContext.displayMode === 'fullscreen' ? 'inline' : 'fullscreen';
        request('ui/request-display-mode', { mode: next }).then(function (result) {
          if (result && result.mode) applyContext({ displayMode: result.mode });
        }).catch(function () {});
      });
      document.body.appendChild(fullscreenButton);
    }
    fullscreenButton.textContent = hostContext.displayMode === 'fullscreen' ? (lang === 'en' ? 'Exit full screen' : '退出全屏') : (lang === 'en' ? 'Full screen' : '全屏');
  }

  /* iframe 里不能直接跳转：网页链接交给宿主打开。 */
  function interceptLinks() {
    document.addEventListener('click', function (event) {
      var target = event.target;
      while (target && target.nodeName !== 'A') target = target.parentNode;
      if (!target || !target.href || !/^https?:/i.test(target.href)) return;
      event.preventDefault();
      request('ui/open-link', { url: target.href }).catch(function () {
        window.open(target.href, '_blank', 'noopener');
      });
    }, true);
  }

  function connect() {
    window.addEventListener('message', onMessage);
    interceptLinks();
    ready = request('ui/initialize', {
      appInfo: { name: 'beyond-token-board', version: '1' },
      appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
      protocolVersion: APP_PROTOCOL,
    }, 10000).then(function (result) {
      applyContext((result && result.hostContext) || {});
      notify('ui/notifications/initialized', {});
      reportSize();
      return result;
    });
    return ready;
  }

  /* ---------- 数据：/api/beyond-token/<name> ---------- */
  function envelopeFromToolResult(result) {
    if (!result) return { ok: false, error: { code: 'host-error', message: '宿主没有返回数据。' } };
    if (result.isError) {
      var text = (result.content || []).map(function (c) { return c && c.text; }).filter(Boolean).join('\n');
      return { ok: false, error: { code: 'tool-error', message: text || '读取看板数据失败。' } };
    }
    if (result.structuredContent && typeof result.structuredContent === 'object') {
      return { ok: true, value: result.structuredContent };
    }
    return { ok: false, error: { code: 'host-error', message: '宿主返回的结果里没有看板数据（structuredContent）。' } };
  }

  function loadEnvelope(name) {
    if (name !== 'board') {
      return Promise.resolve({ ok: false, error: { code: 'unknown-route', message: '没有名为「' + name + '」的看板路由。' } });
    }
    if (MODE === 'snapshot') {
      return Promise.resolve(CONFIG.envelope || { ok: false, error: { code: 'snapshot-empty', message: '快照里没有数据。' } });
    }
    return (ready || connect()).then(function () {
      return request('tools/call', { name: 'board_data', arguments: { days: CONFIG.days || 30 } }, 60000);
    }).then(envelopeFromToolResult, function (err) {
      return { ok: false, error: { code: 'host-error', message: 'Token之上：没有连上 MCP 宿主（' + ((err && err.message) || err) + '）。这个页面要在支持 MCP Apps 的客户端里打开。' } };
    });
  }

  var originalFetch = window.fetch ? window.fetch.bind(window) : null;
  var API_PREFIX = '/api/beyond-token/';
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var idx = url.indexOf(API_PREFIX);
    if (idx === -1) {
      return originalFetch ? originalFetch(input, init) : Promise.reject(new Error('fetch unavailable: ' + url));
    }
    var rest = url.slice(idx + API_PREFIX.length);
    var q = rest.indexOf('?');
    var name = q === -1 ? rest : rest.slice(0, q);
    return loadEnvelope(name).then(function (answer) {
      return {
        ok: true,
        status: 200,
        headers: { get: function () { return 'application/json'; } },
        json: function () { return Promise.resolve(answer); },
        text: function () { return Promise.resolve(JSON.stringify(answer)); },
      };
    });
  };

  /* ---------- 挂载 ---------- */
  function boot(mod) {
    var require = function (name) {
      if (name === 'react') return React;
      throw new Error('beyond-token: unknown require ' + name);
    };
    var module = mod.factory(require);
    if (module && typeof module.apply === 'function') module.apply(shimCtx);
    if (!BoardPage) {
      fail('Token之上：未能注册看板页。');
      return;
    }
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(BoardPage));
  }

  window.__ModuleLoader__ = {
    load: function (mod) {
      try {
        boot(mod);
      } catch (err) {
        console.error('beyond-token boot failed:', err);
        fail('Token之上加载失败：' + ((err && err.message) || err));
      }
    },
  };

  if (!React || !ReactDOM) {
    fail('Token之上：React 没有加载。');
    return;
  }
  if (MODE === 'mcp-app') connect().catch(function () { /* 数据请求时再报错。 */ });
})();
