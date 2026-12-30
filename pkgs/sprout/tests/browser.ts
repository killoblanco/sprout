import type { Hono } from "hono";
import { superuserStatements } from "../auth/superuser";
import { modelsIn } from "../migrations/generate";
// @ts-ignore: plain JavaScript, it needs Node's types
import { sqlite } from "./d1.mjs";
import * as models from "./models";

export const origin = "http://localhost";
export const password = "correcta-123";
let ip = 0;

/** A browser: keeps the cookies and has its own IP. */
export const browserOf = (app: Hono) => {
  const cookies = new Map<string, string>();
  const address = `10.0.0.${++ip}`;
  const request = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers({ Origin: origin, "cf-connecting-ip": address, ...(init.headers as object) });
    if (cookies.size > 0) headers.set("Cookie", [...cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    const response = await app.request(path, { ...init, headers });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/)!;
      if (/max-age=0/i.test(cookie)) cookies.delete(name!);
      else cookies.set(name!, value!);
    }
    return response;
  };
  const post = (path: string, values: Record<string, string> | [string, string][], headers = {}) =>
    request(path, { method: "POST", body: new URLSearchParams(values), headers });
  const api = (path: string, body: object, headers = {}) =>
    request(`/api/auth${path}`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...headers } });
  return { cookies, get: (path: string, headers = {}) => request(path, { headers }), post, api, login: (email: string, pass = password) => post("/login", { email, password: pass }) };
};

export const createSuperuser = async (email = "Jefa@Example.com") => {
  for (const { sql, params } of await superuserStatements(modelsIn(models), { name: "Jefa", email, password })) {
    sqlite.prepare(sql).run(...params);
  }
};
