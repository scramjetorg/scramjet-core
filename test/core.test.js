import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import test from "node:test";

import core, {
  BufferStream,
  DataStream,
  MultiStream,
  PromiseTransformStream,
  StringStream,
} from "../dist/index.js";

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

test("exports the foundational stream classes through named and default entrypoints", () => {
  assert.equal(core.DataStream, DataStream);
  assert.equal(core.StringStream, StringStream);
  assert.equal(core.BufferStream, BufferStream);
  assert.equal(core.MultiStream, MultiStream);
  assert.equal(core.PromiseTransformStream, PromiseTransformStream);
});

test("build artifact remains private and declares the scoped OFCA dependency", async () => {
  const manifest = JSON.parse(await readFile(new URL("../dist/package.json", import.meta.url), "utf8"));
  assert.equal(manifest.private, true);
  assert.equal(manifest.dependencies["@scramjet/ofca"], "^0.1.0");
});

test("maps and filters asynchronous transforms in input order", async () => {
  const output = await DataStream
    .from([1, 2, 3])
    .map(async (value) => {
      await delay((4 - value) * 2);
      return value * 2;
    })
    .filter(async (value) => value !== 4)
    .toArray();

  assert.deepEqual(output, [2, 6]);
});

test("PromiseTransformStream bounds concurrent mapping and preserves output order", async () => {
  let active = 0;
  let peak = 0;
  const stream = new PromiseTransformStream({
    concurrency: 2,
    objectMode: true,
    promiseTransform: async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await delay([30, 5, 20, 10][value]);
      active -= 1;
      return value * 10;
    },
  });

  const output = [];
  stream.on("data", (value) => output.push(value));
  const ended = once(stream, "end");
  Readable.from([0, 1, 2, 3], { objectMode: true }).pipe(stream);
  await ended;

  assert.deepEqual(output, [0, 10, 20, 30]);
  assert.equal(peak, 2);
});

test("PromiseTransformStream pauses OFCA admission for readable backpressure", async () => {
  let started = 0;
  const stream = new PromiseTransformStream({
    concurrency: 2,
    objectMode: true,
    readableHighWaterMark: 1,
    promiseTransform: (value) => {
      started += 1;
      return value;
    },
  });

  Readable.from([1, 2, 3, 4], { objectMode: true }).pipe(stream);
  await delay(5);
  assert.equal(started, 2);

  const output = [];
  for await (const value of stream) output.push(value);
  assert.deepEqual(output, [1, 2, 3, 4]);
});

test("OFCA-backed transforms drop filters, propagate failures, and finish after pending work", async () => {
  const filtered = DataStream.from([1, 2, 3]).filter(async (value) => {
    await delay((4 - value) * 2);
    return value !== 2;
  });
  assert.deepEqual(await filtered.toArray(), [1, 3]);

  const failure = new Error("mapper failed");
  const failing = new PromiseTransformStream({
    concurrency: 2,
    objectMode: true,
    promiseTransform: async (value) => {
      if (value === 2) throw failure;
      await delay(5);
      return value;
    },
  });
  Readable.from([1, 2, 3], { objectMode: true }).pipe(failing);
  await assert.rejects(
    async () => {
      for await (const _value of failing) {
        // Consume the readable side so the transform can complete.
      }
    },
    failure,
  );
});

test("converts synchronous, asynchronous, and Node readable sources", async () => {
  async function* numbers() {
    yield 2;
    yield 3;
  }

  assert.deepEqual(await DataStream.from(new Set([1, 2])).toArray(), [1, 2]);
  assert.deepEqual(await DataStream.from(numbers()).toArray(), [2, 3]);
  assert.deepEqual(await DataStream.from(Readable.from([4, 5])).toArray(), [4, 5]);
});

test("converts primitive string and promised iterable sources", async () => {
  assert.deepEqual(await DataStream.from("abc").toArray(), ["a", "b", "c"]);
  assert.deepEqual(
    await DataStream.from(Promise.resolve(new Set([6, 7]))).toArray(),
    [6, 7],
  );
});

test("normalizes buffer and string stream data", async () => {
  const buffers = new BufferStream();
  const broken = buffers.breakup(2);
  const pieces = [];
  broken.on("data", (chunk) => pieces.push(chunk.toString()));
  const ended = once(broken, "end");
  buffers.end(Buffer.from("abcde"));
  await ended;
  assert.deepEqual(pieces, ["ab", "cd", "e"]);

  assert.deepEqual(
    await StringStream.fromString("first\nsecond").split(StringStream.SPLIT_LINE).toArray(),
    ["first", "second"],
  );
});

test("propagates mapper failures and ends muxed stream lifecycles", async () => {
  const failure = new Error("mapper failed");
  await assert.rejects(
    DataStream.from([1]).map(() => {
      throw failure;
    }).toArray(),
    failure,
  );

  const muxed = new MultiStream([
    DataStream.from(["a"]),
    DataStream.from(["b"]),
  ]).mux();
  assert.deepEqual((await muxed.toArray()).sort(), ["a", "b"]);
});
