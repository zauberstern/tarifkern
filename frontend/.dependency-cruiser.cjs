/** Frontend layer rules. `ui` is presentation only; `app` wires things together. */
module.exports = {
  forbidden: [
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    {
      name: "ui-is-pure",
      comment: "Components in src/ui receive data as props. They never fetch, stream or load WASM.",
      severity: "error",
      from: { path: "^src/ui/" },
      to: { path: "^src/(transport|kernel|app)/" },
    },
    {
      name: "transport-and-kernel-are-leaves",
      severity: "error",
      from: { path: "^src/(transport|kernel)/" },
      to: { path: "^src/(ui|app)/" },
    },
    { name: "no-orphans", severity: "warn", from: { orphan: true, pathNot: "\\.d\\.ts$" }, to: {} },
  ],
  options: {
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    exclude: { path: "rust-kernel/pkg" },
  },
};
