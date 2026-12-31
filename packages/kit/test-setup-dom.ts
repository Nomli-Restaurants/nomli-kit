import { afterEach } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

// Bun's network globals stay: the DOM's own versions do not mix with them.
const NATIVE = [
  "AbortController",
  "AbortSignal",
  "Blob",
  "DOMException",
  "File",
  "FormData",
  "Headers",
  "ReadableStream",
  "Request",
  "Response",
  "TransformStream",
  "URL",
  "URLSearchParams",
  "WebSocket",
  "WritableStream",
  "fetch",
] as const;
const native = Object.fromEntries(NATIVE.map((name) => [name, globalThis[name]]));
GlobalRegistrator.register({ url: "https://site.example.com/" });
Object.assign(globalThis, native);

// A test that replaces one of these must not leave it to the next test.
const pristine = (["document", "window", "navigator"] as const).map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);
afterEach(() => {
  for (const [name, descriptor] of pristine) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  }
});

// Printed in full, a mounted element is React's whole tree, so failed checks show it short.
Object.defineProperty(Node.prototype, Symbol.for("nodejs.util.inspect.custom"), {
  configurable: true,
  value(this: Node) {
    const html = this instanceof Element ? this.outerHTML : `${this.nodeName} ${this.nodeValue}`;
    return html.length > 200 ? `${html.slice(0, 200)}...` : html;
  },
});
