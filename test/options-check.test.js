import os from 'os';
import path from 'path';

import webpack from 'webpack';

const threadLoader = require('../dist');

const loader = require.resolve('./options-check/options-check-loader');

const run = (options, mode = 'check') =>
  new Promise((resolve, reject) => {
    webpack(
      {
        mode: 'none',
        context: path.resolve(__dirname, 'options-check'),
        devtool: false,
        entry: `./file.js?${mode}`,
        output: {
          path: path.join(os.tmpdir(), 'thread-loader-options-check', mode),
        },
        module: {
          rules: [
            {
              test: /file\.js$/,
              use: [
                {
                  loader: path.resolve(__dirname, '../dist/index.js'),
                  options: { workers: 1, poolTimeout: 2000 },
                },
                { loader, options },
              ],
            },
          ],
        },
      },
      (err, stats) => (err ? reject(err) : resolve(stats)),
    );
  });

beforeAll(() => {
  threadLoader.warmup({ workers: 1, poolTimeout: 2000 }, [loader]);
});

test('skips the schema when the precompiled check passes', async () => {
  const stats = await run({ trusted: true });

  expect(stats.compilation.errors).toHaveLength(0);
});

test('validates against the schema when the precompiled check fails', async () => {
  const stats = await run({ name: 1 });

  expect(stats.compilation.errors).toHaveLength(1);
  expect(stats.compilation.errors[0].message).toMatch(
    /Invalid options object\. Loader has been initialized using an options object that does not match the API schema\.\n - options\.name should be a string/,
  );
});

test('takes the check after the configuration', async () => {
  expect(
    (await run({ trusted: true }, 'configuration')).compilation.errors,
  ).toHaveLength(0);

  const stats = await run({ name: 1 }, 'configuration');

  expect(stats.compilation.errors).toHaveLength(1);
  expect(stats.compilation.errors[0].message).toMatch(
    /Invalid query object\. Named Loader has been initialized.*\n - query\.name should be a string/,
  );
});

test('reads a schema function only when the check fails', async () => {
  expect(
    (await run({ trusted: true }, 'lazy')).compilation.errors,
  ).toHaveLength(0);

  const stats = await run({ name: 1 }, 'lazy');

  expect(stats.compilation.errors).toHaveLength(1);
  expect(stats.compilation.errors[0].message).toMatch(
    /options\.name should be a string/,
  );
});

test('names the loader by the schema title', async () => {
  const stats = await run({ name: 1 }, 'title');

  expect(stats.compilation.errors).toHaveLength(1);
  expect(stats.compilation.errors[0].message).toMatch(
    /Invalid query object\. Titled Loader has been initialized.*\n - query\.name should be a string/,
  );
});

test('reports a check that rejects what the schema accepts', async () => {
  const write = jest.spyOn(process.stderr, 'write');
  // The worker's stderr reaches this process on its own pipe, so the warning
  // can arrive after the compilation finished
  const warned = () =>
    /\[DEP_WEBPACK_PRE_COMPILED_SCHEMA_INVALID\] DeprecationWarning: Loader pre-compiled schema reports error while real schema is happy/.test(
      write.mock.calls.join(''),
    );

  try {
    const stats = await run({ name: 'valid' }, 'stale');

    expect(stats.compilation.errors).toHaveLength(0);

    for (let i = 0; i < 50 && !warned(); i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    }

    expect(warned()).toBe(true);
  } finally {
    write.mockRestore();
  }
});
