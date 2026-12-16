// The unit tests read the German texts; Node reports "en-US", which would pick English.
Object.defineProperty(globalThis.navigator, "language", { value: "de-DE", configurable: true });
// Node's own localStorage warns on every access and holds nothing; the language code treats it as blocked.
Object.defineProperty(globalThis, "localStorage", { value: undefined, configurable: true });
