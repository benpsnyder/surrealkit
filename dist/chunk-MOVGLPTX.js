import {
  loadSurqlModule
} from "./chunk-34BFHXMV.js";

// src/mapper/bun.ts
var surqlBunPlugin = (options = {}) => ({
  name: "effect-surrealkit-surql",
  setup: (build) => {
    build.onLoad({ filter: /\.surql$/u }, ({ path }) => ({
      contents: loadSurqlModule(path, options),
      loader: "ts"
    }));
  }
});

export {
  surqlBunPlugin
};
//# sourceMappingURL=chunk-MOVGLPTX.js.map