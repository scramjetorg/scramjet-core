import { type BufferStream, DataStream, MultiStream, PromiseTransformStream, StringStream } from "scramjet-core";

const numbers: DataStream<number> = DataStream.from([1, 2]);
const labels: DataStream<string> = numbers.map((value) => String(value));
const strings: StringStream = StringStream.fromString("value");
const buffers: BufferStream = strings.toBufferStream();
const transforms: PromiseTransformStream<number, number> = new PromiseTransformStream({
  concurrency: 2,
  objectMode: true,
  promiseTransform: (value: number) => value * 2,
});
const group = new MultiStream([numbers]);

// @ts-expect-error mapper must be callable
numbers.map("not-a-mapper");
// @ts-expect-error breakup size is numeric
buffers.breakup("2");
// @ts-expect-error concurrency is numeric
new PromiseTransformStream({ concurrency: "2" });

void labels;
void transforms;
void group;
