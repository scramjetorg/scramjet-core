import { Readable, Transform } from "node:stream";
import core, {
  type BufferStream,
  DataStream,
  type DataStreamOptions,
  errors,
  from,
  fromArray,
  type Mapper,
  MultiStream,
  PromiseTransformStream,
  pipeline,
  type StreamError,
  StringStream,
} from "scramjet-core";

const assertType = <Expected>(_value: Expected): void => {};

const mapper: Mapper<number, string> = (value, encoding) => `${encoding}:${value}`;
const streamOptions: DataStreamOptions<number, number> = {
  concurrency: 2,
  objectMode: true,
  promiseTransform: (value) => value * 2,
};
const numbers = DataStream.from([1, 2], streamOptions);
const fromArrayNumbers = DataStream.fromArray([3, 4] as const);
const fromIteratorNumbers = DataStream.fromIterator([5, 6].values());
const fromReadable = DataStream.from(Readable.from([7, 8]));
const fromPromise = DataStream.from(Promise.resolve([9, 10]));
const labels = numbers.map(mapper);
const filtered = numbers.filter((value) => value > 0);
const effected = numbers.each(async (value) => value.toFixed());
const reduced = numbers.reduce((total, value) => total + value, 0);
const collected = numbers.toArray();
const collectedWithInitial = numbers.toArray([0]);
const consumed = numbers.run();
const ended = numbers.whenEnd();
const endedStream = new DataStream<number>().end(1);
const buffered = numbers.bufferify((value) => Buffer.from(String(value)));
const stringified = numbers.stringify();

const transforms = new PromiseTransformStream<number, string>({
  concurrency: 2,
  objectMode: true,
  promiseTransform: (value, encoding) => `${encoding}:${value}`,
});
const passThrough = new PromiseTransformStream<number, number>({ objectMode: true });

const buffers: BufferStream = StringStream.fromString("value").toBufferStream();
const broken = buffers.breakup(2);
const parsedBuffer = buffers.parse((value) => value.toString());
const decoded = buffers.stringify("utf8");
const serializedBuffer = buffers.stringify((value) => value.toString("hex"));
const strings = StringStream.fromString("first\nsecond");
const split = strings.split(StringStream.SPLIT_LINE);
const parsedString = strings.parse((value) => value.length);
const encoded = strings.toBufferStream();

const group = new MultiStream([numbers]);
const added = group.add(fromArrayNumbers);
const removed = group.remove(fromArrayNumbers);
const muxed = group.mux();
const piped = pipeline([1, 2], (value) => String(value), new Transform({ objectMode: true }));
const aliased = from([1, 2]);
const aliasedArray = fromArray([1, 2]);
const streamError = new errors.StreamError("failed", { cause: new Error("cause") });

assertType<DataStream<number>>(numbers);
assertType<DataStream<3 | 4>>(fromArrayNumbers);
assertType<DataStream<number>>(fromIteratorNumbers);
assertType<DataStream<unknown>>(fromReadable);
assertType<DataStream<number>>(fromPromise);
assertType<DataStream<string>>(labels);
assertType<DataStream<number>>(filtered);
assertType<DataStream<number>>(effected);
assertType<Promise<number>>(reduced);
assertType<Promise<number[]>>(collected);
assertType<Promise<number[]>>(collectedWithInitial);
assertType<Promise<void>>(consumed);
assertType<Promise<void>>(ended);
assertType<DataStream<number>>(endedStream);
assertType<BufferStream>(buffered);
assertType<StringStream>(stringified);
assertType<PromiseTransformStream<number, string>>(transforms);
assertType<PromiseTransformStream<number, number>>(passThrough);
assertType<BufferStream>(broken);
assertType<DataStream<string>>(parsedBuffer);
assertType<StringStream>(decoded);
assertType<StringStream>(serializedBuffer);
assertType<StringStream>(split);
assertType<DataStream<number>>(parsedString);
assertType<BufferStream>(encoded);
assertType<MultiStream>(added);
assertType<MultiStream>(removed);
assertType<DataStream<unknown>>(muxed);
assertType<DataStream<unknown>>(piped);
assertType<DataStream<number>>(aliased);
assertType<DataStream<number>>(aliasedArray);
assertType<StreamError>(streamError);
assertType<typeof DataStream>(core.DataStream);
assertType<typeof StringStream>(core.StringStream);
assertType<DataStream<Buffer>>(core.BufferStream.from([Buffer.from("value")]));
assertType<typeof MultiStream>(core.MultiStream);
assertType<typeof PromiseTransformStream>(core.PromiseTransformStream);
assertType<typeof StreamError>(core.StreamError);
assertType<typeof errors>(core.errors);
assertType<typeof from>(core.from);
assertType<typeof fromArray>(core.fromArray);
assertType<typeof pipeline>(core.pipeline);

// @ts-expect-error mapper must be callable
numbers.map("not-a-mapper");
// @ts-expect-error predicate must be callable
numbers.filter("not-a-predicate");
// @ts-expect-error reducers require an initial accumulator of the declared result type
numbers.reduce<string>((total, value) => total + value, 0);
// @ts-expect-error breakup size is numeric
buffers.breakup("2");
// @ts-expect-error Buffer parsers must be callable
buffers.parse("not-a-parser");
// @ts-expect-error string source values must be strings
StringStream.fromString(1);
// @ts-expect-error concurrency is numeric
new PromiseTransformStream({ concurrency: "2" });
// @ts-expect-error promise transforms receive the declared input type
new PromiseTransformStream<number, number>({ promiseTransform: (value: string) => value.length });
// @ts-expect-error MultiStream accepts readable streams only
group.add({});
// @ts-expect-error pipeline transforms must be mapper functions or Transform streams
pipeline([1], "not-a-transform");
// @ts-expect-error aliases preserve DataStream source requirements
from(1);

void streamOptions;
