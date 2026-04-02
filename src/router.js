"use strict";
// Lightweight router — matches method + path pattern, supports :param and middleware chains.

class Router {
  constructor(prefix = "") {
    this.prefix = prefix;
    this.routes = [];
    this.middlewares = [];
  }

  use(...fns) {
    this.middlewares.push(...fns);
  }

  _add(method, path, ...handlers) {
    this.routes.push({ method, path: this.prefix + path, handlers });
  }

  get(path, ...h)    { this._add("GET",    path, ...h); }
  post(path, ...h)   { this._add("POST",   path, ...h); }
  patch(path, ...h)  { this._add("PATCH",  path, ...h); }
  delete(path, ...h) { this._add("DELETE", path, ...h); }

  match(method, pathname) {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const params = matchPath(route.path, pathname);
      if (params !== null) return { handlers: [...this.middlewares, ...route.handlers], params };
    }
    return null;
  }
}

function matchPath(pattern, pathname) {
  const patParts = pattern.split("/").filter(Boolean);
  const urlParts = pathname.split("/").filter(Boolean);
  if (patParts.length !== urlParts.length) return null;
  const params = {};
  for (let i = 0; i < patParts.length; i++) {
    if (patParts[i].startsWith(":")) {
      params[patParts[i].slice(1)] = decodeURIComponent(urlParts[i]);
    } else if (patParts[i] !== urlParts[i]) {
      return null;
    }
  }
  return params;
}

module.exports = { Router };
