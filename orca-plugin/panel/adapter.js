/* Token之上 · Orca 面板适配层（通用加载器，自动更新）。
 *
 * 看板 UI 不再冻结在插件里，而是运行时从共享文件夹动态加载：
 *   1. 向 worker 取共享 5_Token之上/client.js 原文（plugin.request('clientSource')）；
 *   2. 提供 React 模块加载器 + cordis 客户端上下文 shim（locale/effect/slots）；
 *   3. 执行原文，捕获其 'main' 页（BoardPage）并挂载；
 *   4. 把看板所有 fetch('/api/beyond-token/<name>') 通用转发到 worker 的
 *      plugin.request('api', {name,method,params})，由共享 board-host.js 处理。
 * 因此在共享文件夹里改 client.js / board-host.js，插件无需重装即自动生效。
 * 这里不写数据、不启动 Agent；看板只读（收藏写入由 board-host.js 负责）。
 */
(function () {
  'use strict';

  var React = window.React;
  var ReactDOM = window.ReactDOM;
  var dictionaries = Object.create(null);
  var disposers = [];
  var BoardPage = null;

  function currentLang() {
    var loc = (window.orca && window.orca.locale) || 'zh';
    return /^en/i.test(String(loc)) ? 'en' : 'zh';
  }

  function makeT(ns) {
    return function t(key) {
      var d = dictionaries[ns];
      if (!d) return key;
      var table = d[currentLang()] || d.zh || {};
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
      try {
        var d = fn();
        if (typeof d === 'function') disposers.push(d);
      } catch (err) {
        console.error('token-board effect failed:', err);
      }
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

  /* 通用 fetch 拦截：/api/beyond-token/<name> → worker api()。 */
  var originalFetch = window.fetch ? window.fetch.bind(window) : null;
  var API_PREFIX = '/api/beyond-token/';
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var idx = url.indexOf(API_PREFIX);
    if (idx !== -1) {
      var rest = url.slice(idx + API_PREFIX.length);
      var q = rest.indexOf('?');
      var name = q === -1 ? rest : rest.slice(0, q);
      var params = {};
      if (q !== -1) {
        rest.slice(q + 1).split('&').forEach(function (pair) {
          if (!pair) return;
          var kv = pair.split('=');
          params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
        });
      }
      var method = (init && init.method) || 'GET';
      var body = init && init.body;
      if (typeof body === 'string' && body) {
        try {
          var parsed = JSON.parse(body);
          if (parsed && typeof parsed === 'object') {
            Object.keys(parsed).forEach(function (k) { params[k] = parsed[k]; });
          }
        } catch (e) { params.body = body; }
      }
      return window.orca.plugin.request('api', { name: name, method: method, params: params })
        .then(function (answer) {
          return {
            ok: true,
            status: 200,
            headers: { get: function () { return 'application/json'; } },
            json: function () { return Promise.resolve(answer); },
            text: function () { return Promise.resolve(JSON.stringify(answer)); },
          };
        })
        .catch(function (err) {
          var answer = { ok: false, error: { code: 'worker-error', message: String((err && err.message) || err) } };
          return { ok: true, status: 200, json: function () { return Promise.resolve(answer); } };
        });
    }
    if (originalFetch) return originalFetch(input, init);
    return Promise.reject(new Error('fetch unavailable: ' + url));
  };

  function boot(mod) {
    var require = function (name) {
      if (name === 'react') return React;
      throw new Error('token-board: unknown require ' + name);
    };
    var module = mod.factory(require);
    if (module && typeof module.apply === 'function') module.apply(shimCtx);
    var rootEl = document.getElementById('root');
    if (!BoardPage) {
      fail('Token之上：未能注册看板页。');
      return;
    }
    ReactDOM.createRoot(rootEl).render(React.createElement(BoardPage));
  }

  window.__ModuleLoader__ = {
    load: function (mod) {
      try {
        boot(mod);
      } catch (err) {
        console.error('token-board boot failed:', err);
        fail('Token之上加载失败：' + ((err && err.message) || err));
      }
    },
  };

  /* 面板出错或未配置时只显示一段提示文字（样式见 index.html 的 .tb-msg）。 */
  function fail(msg) {
    var rootEl = document.getElementById('root');
    if (!rootEl) return;
    var box = document.createElement('p');
    box.className = 'tb-msg';
    box.setAttribute('role', 'status');
    box.textContent = msg;
    rootEl.replaceChildren(box);
  }

  /* 动态取共享 client.js 原文并执行（自动更新）。 */
  function loadClient() {
    if (!window.orca || !window.orca.plugin || !window.orca.plugin.request) {
      fail('Token之上：Orca 面板 API 不可用。');
      return;
    }
    window.orca.plugin.request('clientSource').then(function (answer) {
      if (!answer || answer.ok !== true || !answer.value || typeof answer.value.source !== 'string') {
        var error = (answer && answer.error) || {};
        var m = error.message || '未知错误';
        // 设置为空：worker 的消息已写明去哪里填，原样显示。
        fail(error.code === 'settings-missing' ? m : 'Token之上：读取共享看板代码失败：' + m);
        return;
      }
      try {
        // 面板 CSP 禁 eval / new Function（script-src 无 'unsafe-eval'）。
        // 改用内联 <script>（'unsafe-inline' 允许）执行原文，同步触发
        // window.__ModuleLoader__.load(...) → boot → 挂载看板。
        var s = document.createElement('script');
        s.textContent = answer.value.source;
        document.head.appendChild(s);
        s.remove();
      } catch (err) {
        console.error('token-board client inject failed:', err);
        fail('Token之上：执行共享看板代码失败：' + ((err && err.message) || err));
      }
    }).catch(function (err) {
      fail('Token之上：请求共享看板代码失败：' + ((err && err.message) || err));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadClient);
  } else {
    loadClient();
  }
})();
