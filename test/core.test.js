import assert from "node:assert/strict";
import { once } from "node:events";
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
