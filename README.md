<div align="center">
  <a href="https://webpack.js.org/">
    <img width="200" height="200" hspace="25" src="https://cdn.rawgit.com/webpack/media/e7485eb2/logo/icon-square-big.svg">
  </a>
</div>

[![npm][npm]][npm-url]
[![node][node]][node-url]
[![tests][tests]][tests-url]
[![coverage][cover]][cover-url]
[![discussion][discussion]][discussion-url]
[![size][size]][size-url]

# thread-loader

> [!WARNING] > **thread-loader is deprecated.** webpack 5.114.0 and later run loader chains on worker threads without a loader.
> Remove `thread-loader` and turn on built-in loader threads instead: see [Migrating to built-in loader threads](#migrating-to-built-in-loader-threads).
> The package still works, but it receives no new features.

Runs the specified loaders in a worker pool.

## Getting Started

```bash
npm install --save-dev thread-loader
```

or

```bash
yarn add -D thread-loader
```

or

```bash
pnpm add -D thread-loader
```

Put this loader in front of other loaders.
The following loaders run in a worker pool.

Loaders running in a worker pool have limitations. Examples:

- Loaders cannot emit files.
- Loaders cannot use custom loader APIs (i.e. by plugins).
- Loaders cannot access webpack options.

Each worker is a separate Node.js process, which has an overhead of ~600ms. There is also additional overhead from inter-process communication.

> Use this loader only for expensive operations!

### Examples

**webpack.config.js**

```js
module.exports = {
  module: {
    rules: [
      {
        test: /\.js$/,
        include: path.resolve('src'),
        use: [
          'thread-loader',
          // your expensive loader (e.g babel-loader)
        ],
      },
    ],
  },
};
```

**with options**

```js
use: [
  {
    loader: 'thread-loader',
    // loaders with equal options will share worker pools
    options: {
      // the number of spawned workers, defaults to (number of cpus - 1) or
      // fallback to 1 when require('os').cpus() is undefined
      workers: 2,

      // number of jobs a worker processes in parallel
      // defaults to 20
      workerParallelJobs: 50,

      // additional node.js arguments
      workerNodeArgs: ['--max-old-space-size=1024'],

      // Allow to respawn a dead worker pool
      // respawning slows down the entire compilation
      // and should be set to false for development
      poolRespawn: false,

      // timeout for killing the worker processes when idle
      // defaults to 500 (ms)
      // can be set to Infinity for watching builds to keep workers alive
      poolTimeout: 2000,

      // number of jobs the pool distributes to the workers
      // defaults to 200
      // decrease for less efficient but more fair distribution
      poolParallelJobs: 50,

      // name of the pool
      // can be used to create different pools with otherwise identical options
      name: 'my-pool',
    },
  },
  // your expensive loader (e.g babel-loader)
];
```

**prewarming**

To prevent the high delays when booting workers, it is possible to warm up the worker pool.

This boots the max number of workers in the pool and loads the specified modules into the Node.js module cache.

```js
const threadLoader = require('thread-loader');

threadLoader.warmup(
  {
    // pool options, like passed to loader options
    // must match loader options to boot the correct pool
  },
  [
    // modules to load
    // can be any module, i.e.
    'babel-loader',
    '@babel/preset-env',
    'sass-loader',
  ],
);
```

## Migrating to built-in loader threads

webpack 5.114.0 added loader threads: with `experiments.threads` on, a rule with `threads: true` runs its modules' loader chains on the worker threads webpack keeps for the compiler.

### 1. Update webpack and remove the package

```bash
npm install --save-dev webpack@^5.114.0
npm uninstall thread-loader
```

### 2. Update the configuration

Remove `thread-loader` from `use`, turn on `experiments.threads` and set `threads: true` on the rule.

Before:

```js
module.exports = {
  module: {
    rules: [
      {
        test: /\.js$/,
        include: path.resolve('src'),
        use: [
          {
            loader: 'thread-loader',
            options: { workers: 4 },
          },
          'babel-loader',
        ],
      },
    ],
  },
};
```

After:

```js
module.exports = {
  experiments: {
    threads: { max: 4 },
  },
  module: {
    rules: [
      {
        test: /\.js$/,
        include: path.resolve('src'),
        use: ['babel-loader'],
        threads: true,
      },
    ],
  },
};
```

`experiments.threads: true` uses the default thread count (one less than the number of CPUs).

### 3. Remove `threadLoader.warmup()`

Delete calls to `require('thread-loader').warmup(...)`. webpack starts one thread when the compilation starts, adds threads only when they pay for their start-up, and sends a job to a thread that already loaded its loaders.

### Options

| thread-loader option | Built-in replacement                                                                                                                                               |
| :------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workers`            | `experiments.threads.max` (`0` runs loaders on the main thread)                                                                                                    |
| `workerNodeArgs`     | Memory flags: `experiments.threads.resourceLimits` (`maxOldGenerationSizeMb`, `maxYoungGenerationSizeMb`). Threads inherit the other flags of the webpack process. |
| `poolRespawn`        | Not needed: a job whose thread exits runs again on another thread, then on the main thread.                                                                        |
| `poolTimeout`        | Not needed: the threads live until `compiler.close()`, so watch mode keeps them warm.                                                                              |
| `workerParallelJobs` | Not needed: each thread runs one job at a time.                                                                                                                    |
| `poolParallelJobs`   | Not needed: webpack schedules jobs across the threads.                                                                                                             |
| `name`               | Not needed: all compilers in one process share one pool.                                                                                                           |
| `warmup()`           | Not needed: see [step 3](#3-remove-threadloaderwarmup).                                                                                                            |
| —                    | `experiments.threads.idleMemoryLimit`: retire a thread whose heap grows past a limit.                                                                              |

### What changes

- **Threads, not processes.** webpack uses `worker_threads`, so a worker starts faster than thread-loader's ~600ms child process.
- **Fewer loader limits.** Loaders in a thread can call `this.emitFile()`, use loader-context APIs that plugins add (such as `mini-css-extract-plugin`'s) and read `this._compiler`, `this._compilation` and `this._module`. Each of those reads is a call to the main thread, so a loader that reads many fields runs slower.
- **The whole chain moves.** thread-loader moved only the loaders after it. A rule with `threads: true` moves every loader of the module, including loaders listed before `thread-loader` (such as `MiniCssExtractPlugin.loader`).
- **The rule flag merges like other rule flags.** A later matching rule can set `threads: false` to keep a module on the main thread:

  ```js
  rules: [
    { test: /\.js$/, use: ['babel-loader'], threads: true },
    { test: /\.legacy\.js$/, threads: false },
  ];
  ```

- **Fallback instead of failure.** A module whose job cannot cross threads builds on the main thread, and the build still works. This happens with functions or symbols in loader options, a custom `inputFileSystem` (such as `memfs`) or a loader that passes its own function to `this._compilation` (such as a hook tap). webpack's infrastructure logger names the loader.
- **One pool for all compilers.** In a multi-compiler build, `max` sets how large the shared pool may grow, not a per-compiler cap.
- **Persistent cache.** Add the configuration file to `cache.buildDependencies` (webpack-cli does), so changing `threads` invalidates cached modules.

Keep the loader on the main thread (no `threads: true`) when it loads a native addon or changes process-global state; webpack does not support those loaders in a thread. thread-loader still works for them, but receives no new features.

## Contributing

We welcome all contributions!
If you're new here, please take a moment to review our contributing guidelines before submitting issues or pull requests.

[CONTRIBUTING](https://github.com/webpack/thread-loader?tab=contributing-ov-file#contributing)

## License

[MIT](./LICENSE)

[npm]: https://img.shields.io/npm/v/thread-loader.svg
[npm-url]: https://npmjs.com/package/thread-loader
[node]: https://img.shields.io/node/v/thread-loader.svg
[node-url]: https://nodejs.org
[tests]: https://github.com/webpack/thread-loader/workflows/thread-loader/badge.svg
[tests-url]: https://github.com/webpack/thread-loader/actions
[cover]: https://codecov.io/gh/webpack/thread-loader/branch/main/graph/badge.svg
[cover-url]: https://codecov.io/gh/webpack/thread-loader
[discussion]: https://img.shields.io/github/discussions/webpack/webpack
[discussion-url]: https://github.com/webpack/webpack/discussions
[size]: https://packagephobia.now.sh/badge?p=thread-loader
[size-url]: https://packagephobia.now.sh/result?p=thread-loader
