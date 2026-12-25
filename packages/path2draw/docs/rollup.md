# One file with Rollup

With Vite, `path2draw/ui` builds without any setting. With Rollup, set `inlineDynamicImports` to put your page and the app into one file:

```js
// rollup.config.mjs
import { nodeResolve } from "@rollup/plugin-node-resolve";

export default {
  input: "src/main.js",
  output: {
    file: "dist/app.js",
    format: "iife", // or "es"
    inlineDynamicImports: true,
  },
  plugins: [nodeResolve()], // nodeResolve({ browser: true }) works too
};
```

Without it, the build stops with an error, also with `trace: false`: the app loads **Convert to shapes** with `import()`, which Rollup makes a file of its own. If you write several files (`output.dir` with `format: "es"`), you do not need it.
