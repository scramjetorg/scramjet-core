import { EventEmitter, once } from "node:events";
import {
  type ArrayOptions,
  Readable,
  Transform,
  type TransformCallback,
  type TransformOptions,
} from "node:stream";

const SKIP = Symbol("scramjet-core-skip");

export type Mapper<Input, Output> = (
  chunk: Input,
  encoding: BufferEncoding,
) => Output | PromiseLike<Output>;

export interface DataStreamOptions<Input = unknown, Output = unknown> extends TransformOptions {
  promiseTransform?: Mapper<Input, Output | typeof SKIP>;
}

export class StreamError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "StreamError";
  }
}

export class PromiseTransformStream<Input = unknown, Output = unknown> extends Transform {
  readonly #promiseTransform?: Mapper<Input, Output | typeof SKIP>;

  constructor(options: DataStreamOptions<Input, Output> = {}) {
    const { promiseTransform, ...streamOptions } = options;
    super(streamOptions);
    this.#promiseTransform = promiseTransform as Mapper<Input, Output | typeof SKIP> | undefined;
  }

  protected async transformValue(
    chunk: Input,
    encoding: BufferEncoding,
  ): Promise<Output | typeof SKIP> {
    return this.#promiseTransform
      ? this.#promiseTransform(chunk, encoding)
      : (chunk as unknown as Output);
  }

  override _transform(
    chunk: Input,
    encoding: BufferEncoding,
    callback: TransformCallback,
  ): void {
    void this.transformValue(chunk, encoding).then(
      (value) => callback(null, value === SKIP ? undefined : value),
      (error: unknown) => callback(error as Error),
    );
  }
}

function isReadable(value: unknown): value is Readable {
  return value instanceof Readable || (
    typeof value === "object" &&
    value !== null &&
    "pipe" in value &&
    typeof value.pipe === "function" &&
    "on" in value &&
    typeof value.on === "function"
  );
}

function isIterable(value: unknown): value is string | AsyncIterable<unknown> | Iterable<unknown> {
  return typeof value === "string" || (
    typeof value === "object" &&
    value !== null &&
    (Symbol.asyncIterator in value || Symbol.iterator in value)
  );
}

async function forwardSource(source: unknown, target: DataStream<unknown>): Promise<void> {
  const resolved = await source;
  if (isReadable(resolved)) {
    resolved.once("error", (error) => target.destroy(error));
    resolved.pipe(target);
    return;
  }

  if (!isIterable(resolved)) {
    throw new TypeError("DataStream.from requires a readable or iterable source");
  }

  for await (const chunk of resolved) {
    if (!target.write(chunk)) await once(target, "drain");
  }
  target.end();
}

export class DataStream<Chunk = unknown> extends PromiseTransformStream<Chunk, Chunk> {
  constructor(options: DataStreamOptions<Chunk, Chunk> = {}) {
    super({
      objectMode: true,
      readableObjectMode: true,
      writableObjectMode: true,
      ...options,
    });
  }

  static from<Chunk>(
    source: Iterable<Chunk> | AsyncIterable<Chunk> | Readable | PromiseLike<Iterable<Chunk> | AsyncIterable<Chunk> | Readable>,
    options?: DataStreamOptions<Chunk, Chunk>,
  ): DataStream<Chunk> {
    if (source instanceof DataStream) return source as DataStream<Chunk>;

    const target = new this(options) as DataStream<Chunk>;
    void forwardSource(source, target as DataStream<unknown>).catch((error: unknown) => {
      target.destroy(error as Error);
    });
    return target;
  }

  static fromArray<Chunk>(array: readonly Chunk[], options?: DataStreamOptions<Chunk, Chunk>): DataStream<Chunk> {
    return DataStream.from(array, options);
  }

  static fromIterator<Chunk>(
    iterator: Iterator<Chunk> | AsyncIterator<Chunk>,
    options?: DataStreamOptions<Chunk, Chunk>,
  ): DataStream<Chunk> {
    const source: AsyncIterable<Chunk> = {
      async *[Symbol.asyncIterator]() {
        while (true) {
          const next = await iterator.next();
          if (next.done) return;
          yield next.value;
        }
      },
    };
    return DataStream.from(source, options);
  }

  map<Output>(mapper: Mapper<Chunk, Output>): DataStream<Output>;
  map(
    mapper: (chunk: unknown, options?: Pick<ArrayOptions, "signal">) => unknown,
    options?: ArrayOptions,
  ): Readable;
  map(
    mapper: Mapper<Chunk, unknown> | ((chunk: unknown, options?: Pick<ArrayOptions, "signal">) => unknown),
    _options?: ArrayOptions,
  ): DataStream<unknown> | Readable {
    const StreamClass = this.constructor as new (options?: DataStreamOptions) => DataStream<unknown>;
    const output = new StreamClass({
      promiseTransform: mapper as Mapper<unknown, unknown>,
    });
    this.pipe(output);
    return output;
  }

  filter(predicate: Mapper<Chunk, boolean>): DataStream<Chunk>;
  filter(
    predicate: (chunk: unknown, options?: Pick<ArrayOptions, "signal">) => boolean | Promise<boolean>,
    options?: ArrayOptions,
  ): Readable;
  filter(
    predicate: Mapper<Chunk, boolean> | ((chunk: unknown, options?: Pick<ArrayOptions, "signal">) => boolean | Promise<boolean>),
    _options?: ArrayOptions,
  ): DataStream<Chunk> | Readable {
    const StreamClass = this.constructor as new (options?: DataStreamOptions) => DataStream<Chunk>;
    const output = new StreamClass({
      promiseTransform: async (chunk, encoding) =>
        await predicate(chunk as Chunk, encoding) ? chunk : SKIP,
    });
    this.pipe(output);
    return output;
  }

  each(effect: Mapper<Chunk, unknown>): DataStream<Chunk> {
    return this.map(async (chunk, encoding) => {
      await effect(chunk, encoding);
      return chunk;
    });
  }

  async reduce<Result>(
    reducer: (accumulator: Result, chunk: Chunk) => Result | PromiseLike<Result>,
    initial: Result,
  ): Promise<Result> {
    let accumulator = initial;
    for await (const chunk of this) {
      accumulator = await reducer(accumulator, chunk as Chunk);
    }
    return accumulator;
  }

  toArray(initial?: Chunk[]): Promise<Chunk[]>;
  toArray(options?: Pick<ArrayOptions, "signal">): Promise<unknown[]>;
  async toArray(initial: Chunk[] | Pick<ArrayOptions, "signal"> = []): Promise<Chunk[]> {
    const output = Array.isArray(initial) ? initial : [];
    for await (const chunk of this) output.push(chunk as Chunk);
    return output;
  }

  async run(): Promise<void> {
    for await (const _chunk of this) {
      // Consume the stream while retaining Node's backpressure and error semantics.
    }
  }

  whenEnd(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.once("end", resolve);
      this.once("error", reject);
    });
  }

  bufferify(serializer: Mapper<Chunk, Buffer>): BufferStream {
    const output = new BufferStream();
    this.map(serializer).pipe(output);
    return output;
  }

  stringify(serializer: Mapper<Chunk, string> = (chunk) => String(chunk)): StringStream {
    const output = new StringStream();
    this.map(serializer).pipe(output);
    return output;
  }
}

export function pipeline<Chunk>(
  source: Iterable<Chunk> | AsyncIterable<Chunk> | Readable,
  ...transforms: Array<Mapper<unknown, unknown> | Transform>
): DataStream<unknown> {
  let current = DataStream.from(source) as unknown as DataStream<unknown>;
  for (const transform of transforms) {
    if (transform instanceof Transform) {
      const output = new DataStream<unknown>();
      current.pipe(transform).pipe(output);
      current = output;
    } else {
      current = current.map(transform);
    }
  }
  return current;
}

export class BufferStream extends DataStream<Buffer> {
  constructor(options: DataStreamOptions<Buffer, Buffer> = {}) {
    super({
      objectMode: false,
      readableObjectMode: false,
      writableObjectMode: false,
      ...options,
    });
  }

  protected override async transformValue(
    chunk: Buffer | string,
    encoding: BufferEncoding,
  ): Promise<Buffer | typeof SKIP> {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
    return super.transformValue(buffer, encoding);
  }

  breakup(size: number): BufferStream {
    if (!Number.isSafeInteger(size) || size <= 0) {
      throw new RangeError("Buffer breakup size must be a positive safe integer");
    }

    let remainder = Buffer.alloc(0);
    const splitter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        const input = Buffer.concat([remainder, chunk]);
        const complete = input.length - (input.length % size);
        for (let offset = 0; offset < complete; offset += size) {
          this.push(input.subarray(offset, offset + size));
        }
        remainder = input.subarray(complete);
        callback();
      },
      flush(callback) {
        if (remainder.length > 0) this.push(remainder);
        callback();
      },
    });
    const output = new BufferStream();
    this.pipe(splitter).pipe(output);
    return output;
  }

  parse<Output>(parser: Mapper<Buffer, Output>): DataStream<Output> {
    return this.map(parser);
  }

  stringify(encoding?: BufferEncoding): StringStream;
  stringify(serializer?: Mapper<Buffer, string>): StringStream;
  stringify(encoding: BufferEncoding | Mapper<Buffer, string> = "utf8"): StringStream {
    if (typeof encoding === "function") return super.stringify(encoding);
    const output = new StringStream(encoding);
    this.pipe(output);
    return output;
  }
}

export class StringStream extends DataStream<string> {
  readonly encoding: BufferEncoding;

  constructor(
    encodingOrOptions: BufferEncoding | DataStreamOptions<string, string> = "utf8",
    options: DataStreamOptions<string, string> = {},
  ) {
    const encoding: BufferEncoding = typeof encodingOrOptions === "string" ? encodingOrOptions : "utf8";
    super(typeof encodingOrOptions === "string" ? options : encodingOrOptions);
    this.encoding = encoding;
  }

  protected override async transformValue(
    chunk: string | Buffer,
    encoding: BufferEncoding,
  ): Promise<string | typeof SKIP> {
    return super.transformValue(String(chunk), encoding);
  }

  static fromString(value: string, encoding: BufferEncoding = "utf8"): StringStream {
    const output = new this(encoding);
    output.end(value);
    return output;
  }

  static get SPLIT_LINE(): RegExp {
    return /\r\n?|\n/;
  }

  split(splitter: string | RegExp): StringStream {
    let remainder = "";
    const split = new Transform({
      objectMode: true,
      transform(chunk: string, _encoding, callback) {
        const parts = `${remainder}${chunk}`.split(splitter);
        remainder = parts.pop() ?? "";
        for (const part of parts) this.push(part);
        callback();
      },
      flush(callback) {
        this.push(remainder);
        callback();
      },
    });
    const output = new StringStream(this.encoding);
    this.pipe(split).pipe(output);
    return output;
  }

  toBufferStream(): BufferStream {
    const output = new BufferStream();
    this.pipe(output);
    return output;
  }

  parse<Output>(parser: Mapper<string, Output>): DataStream<Output> {
    return this.map(parser);
  }
}

export class MultiStream extends EventEmitter {
  readonly streams: Readable[] = [];

  constructor(streams: Iterable<Readable> = []) {
    super();
    for (const stream of streams) this.add(stream);
  }

  get length(): number {
    return this.streams.length;
  }

  add(stream: Readable): this {
    this.streams.push(stream);
    stream.once("end", () => this.remove(stream));
    this.emit("add", stream);
    return this;
  }

  remove(stream: Readable): this {
    const index = this.streams.indexOf(stream);
    if (index >= 0) {
      this.streams.splice(index, 1);
      this.emit("remove", stream);
      if (this.streams.length === 0) this.emit("empty");
    }
    return this;
  }

  mux(): DataStream<unknown> {
    const output = new DataStream<unknown>();
    const sources = [...this.streams];
    if (sources.length === 0) {
      queueMicrotask(() => output.end());
      return output;
    }

    let remaining = sources.length;
    for (const source of sources) {
      source.once("error", (error) => output.destroy(error));
      source.once("end", () => {
        remaining -= 1;
        if (remaining === 0) output.end();
      });
      source.pipe(output, { end: false });
    }
    return output;
  }
}

export const errors = { StreamError };
export const from = DataStream.from.bind(DataStream);
export const fromArray = DataStream.fromArray.bind(DataStream);

const scramjet = {
  BufferStream,
  DataStream,
  MultiStream,
  PromiseTransformStream,
  StringStream,
  StreamError,
  errors,
  from,
  fromArray,
  pipeline,
};

export default scramjet;
