import {EventEmitter} from "node:events";
import {Readable, Writable, Transform, TransformOptions} from "node:stream";

declare namespace Scramjet {
    type MaybePromise<T> = T | Promise<T>;
    type Input<T> = T[] | Iterable<T> | AsyncIterable<T> | Readable | DataStream<T> | Promise<Input<T>> | (() => Input<T>) | string;
    interface DataStreamOptions extends TransformOptions {
        promiseTransform?: (chunk: any) => MaybePromise<any>;
        promiseWrite?: (chunk: any) => MaybePromise<void>;
        promiseRead?: (count: number) => MaybePromise<any[]>;
        [key: string]: any;
    }
    type TransformCallback<T, U> = (chunk: T, ...args: any[]) => MaybePromise<U>;
    interface CreateModuleOptions<T = any> { StreamClass?: DataStreamConstructor<T>; [key: string]: any; }
    interface StreamMixin { constructor?: (...args: any[]) => any; [key: string]: any; }
    interface ScramjetPlugin { [key: string]: any; }

    class DataStream<T = any> extends Transform {
        constructor(options?: DataStreamOptions);
        static from<T = any>(input: Input<T>, options?: DataStreamOptions | Writable, ...args: any[]): DataStream<T>;
        static fromArray<T = any>(array: T[], options?: DataStreamOptions): DataStream<T>;
        static fromIterator<T = any>(iterator: Iterator<T> | AsyncIterator<T>, options?: DataStreamOptions): DataStream<T>;
        map<U>(callback: TransformCallback<T, U>): DataStream<U>;
        filter(callback: TransformCallback<T, boolean>): DataStream<T>;
        do(callback: TransformCallback<T, any>): DataStream<T>;
        all<U>(functions: Array<(value: T) => MaybePromise<U>>): DataStream<U[]>;
        race<U>(functions: Array<(value: T) => MaybePromise<U>>): DataStream<U>;
        unorder<U>(callback: TransformCallback<T, U>): DataStream<U>;
        into(callback: (stream: DataStream<any>, value: T) => MaybePromise<any>, into: DataStream<any>): DataStream<any>;
        use(module: any, ...args: any[]): DataStream<any>;
        each(callback: TransformCallback<T, any>): this;
        tap(): this;
        catch(callback: (error: Error) => any): this;
        reduce<U>(callback: (result: U, value: T) => MaybePromise<U>, initial?: U): Promise<U>;
        toArray(): Promise<T[]>;
        run(): Promise<void>;
        bufferify<U>(serializer: TransformCallback<T, Buffer>): BufferStream;
        stringify(serializer?: T extends Buffer ? BufferEncoding : TransformCallback<T, string>): StringStream;
        copy(): DataStream<T>;
        tee(callback: (stream: DataStream<T>) => any): this;
        while(callback: TransformCallback<T, boolean>): DataStream<T>;
        until(callback: TransformCallback<T, boolean>): DataStream<T>;
        toGenerator(): () => Generator<Promise<T>, void, unknown>;
    }
    interface DataStreamConstructor<T = any> { new(options?: DataStreamOptions): DataStream<T>; from: typeof DataStream.from; }

    class BufferStream extends DataStream<Buffer> {
        constructor(options?: DataStreamOptions);
        breakup(size: number): BufferStream;
        parse<U>(callback: TransformCallback<Buffer, U>): DataStream<U>;
        stringify(encoding?: BufferEncoding): StringStream;
    }
    class StringStream extends DataStream<string> {
        constructor(encoding?: BufferEncoding, options?: DataStreamOptions);
        static fromString(value: string, encoding?: BufferEncoding): StringStream;
        shift(count: number, callback: (value: string) => any): StringStream;
        split(separator: string | RegExp): StringStream;
        parse<U>(callback: TransformCallback<string, U>): DataStream<U>;
        toBufferStream(): BufferStream;
        toStringStream(encoding?: BufferEncoding): StringStream;
    }
    class MultiStream extends EventEmitter {
        streams: DataStream<any>[];
        constructor(streams?: Iterable<Readable> | Readable[]);
        static from(streams: any, StreamClass?: DataStreamConstructor): MultiStream;
        add(stream: Readable): this;
        remove(stream: Readable): this;
        map(callback: (stream: DataStream<any>) => any, onRemove?: (stream: DataStream<any>) => any): Promise<MultiStream>;
        each(callback: (stream: DataStream<any>) => any, onRemove?: (stream: DataStream<any>) => any): Promise<this>;
        filter(callback: (stream: DataStream<any>) => any): Promise<MultiStream>;
        find(...args: any[]): DataStream<any> | undefined;
        readonly length: number;
        mux(): DataStream<any>;
    }
    class StreamError extends Error { stream: DataStream<any>; code: string; }
    const errors: {StreamError: typeof StreamError; [key: string]: any};
    class ScramjetOptions extends EventEmitter {
        constructor(owner: Transform, chain?: ScramjetOptions, initial?: Record<string, any>);
        readonly proxy: any;
        static declare(cls: Function, name: string, definition?: {chained?: boolean; value?: any}): void;
    }
    const PromiseTransformStream: typeof Transform;

    function from<T = any>(input: Input<T>, options?: DataStreamOptions | Writable, ...args: any[]): DataStream<T>;
    function fromArray<T = any>(array: T[], options?: DataStreamOptions): DataStream<T>;
    function createTransformModule(transform: any, options?: CreateModuleOptions, ...initialArgs: any[]): (stream: any, ...args: any[]) => DataStream<any>;
    function createReadModule(input: any, options?: CreateModuleOptions, ...initialArgs: any[]): (...args: any[]) => DataStream<any>;
    interface Api {
        readonly DataStream: typeof DataStream;
        readonly BufferStream: typeof BufferStream;
        readonly StringStream: typeof StringStream;
        readonly MultiStream: typeof MultiStream;
        readonly PromiseTransformStream: typeof PromiseTransformStream;
        readonly ScramjetOptions: typeof ScramjetOptions;
        readonly errors: typeof errors;
        from: typeof from;
        fromArray: typeof fromArray;
        createTransformModule: typeof createTransformModule;
        createReadModule: typeof createReadModule;
        plugin(mixins: ScramjetPlugin): Api;
        API(version: number): Api | undefined;
    }
}

declare const scramjet: Scramjet.Api;
export = scramjet;
