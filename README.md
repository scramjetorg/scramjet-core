# Scramjet Core

Scramjet Core v5 is a dependency-free ESM stream-transform foundation for Node.js 22 and newer. It provides object, string, buffer, and grouped stream primitives with ordered asynchronous transforms.

```js
import { DataStream } from "scramjet-core";

const values = await DataStream
  .from([1, 2, 3])
  .map(async (value) => value * 2)
  .filter((value) => value !== 4)
  .toArray();
// [2, 6]
```

## Public API

- `DataStream`: object-mode transforms with `from`, `map`, `filter`, `each`, `reduce`, `toArray`, and `run`; `pipeline` is also available as a top-level export.
- `StringStream`: string normalization, `fromString`, `split`, and conversion to `BufferStream`.
- `BufferStream`: buffer normalization, `breakup`, parsing, and conversion to `StringStream`.
- `MultiStream`: a group of readable streams with `add`, `remove`, and `mux`.
- `PromiseTransformStream` and `StreamError`: lower-level transform and error primitives.

Mapper and predicate promises are processed in input order. Source conversion accepts Node readable streams, synchronous iterables, asynchronous iterables, and promises resolving to those sources. Mapper failures destroy the derived stream and are observable through normal Node stream error handling.

## v5 migration

v5 intentionally replaces the legacy CommonJS/plugin/module-loader surface and its broad historical helper set. It preserves the foundational stream classes and mapping/filtering/source-conversion model, but does not retain Gulp-generated documentation, plugin mutation, dynamic module-name loading, or legacy runner integration.

## Development

The repository package is private development input. `dist/` is the self-contained publishable package.

```sh
npm install
npm run build
npm test
npm run coverage
npm run typecheck
npm run check
npm run pack:check
```

`dist/` contains only compiled ESM, generated declarations, a sanitized package manifest, this README, and the MIT license.

## License

MIT. See [LICENSE](LICENSE).
