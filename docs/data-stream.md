![Scramjet Logo](https://scramjet.org/logos/scramjet-logo-light.svg)

# DataStream

## module:scramjet.DataStream#from

Returns a DataStream from pretty much anything sensibly possible.

Depending on type:
* `self` will return self immediately
* `Readable` stream will get piped to the current stream with errors forwarded
* `Array` will get iterated and all items will be pushed to the returned stream.
  The stream will also be ended in such case.
* `GeneratorFunction` will get executed to return the iterator which will be used as source for items
* `AsyncGeneratorFunction` will also work as above (including generators) in node v10.
* `Iterable`s iterator will be used as a source for streams

You can also pass a `Function` or `AsyncFunction` that will be executed and it's outcome will be
passed again to `from` and piped to the initially returned stream. Any additional arguments will be
passed as arguments to the function.

If a `String` is passed, scramjet will attempt to resolve it as a module and use the outcome
as an argument to `from` as in the Function case described above. For more information see {@link modules.md}

A simple example from a generator:

```javascript
DataStream
  .from(function* () {
     while(x < 100) yield {x: x++};
  })
  .each(console.log)
  // {x: 0}
  // {x: 1}
  // ...
  // {x: 99}
```

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| input | Array | Iterable.<any> | AsyncGeneratorFunction | GeneratorFunction | AsyncFunction | Promise.<any> | function | string | Readable | argument to be turned into new stream |
| options | DataStreamOptions | Writable | options for creation of a new stream or the target stream |
| ...args | Array.<any> | additional arguments for the stream - will be passed to the function or generator |

**Returns:** DataStream

## module:scramjet.DataStream#map

Transforms stream objects into new ones, just like Array.prototype.map
does.

Map takes an argument which is the Function function operating on every element
of the stream. If the function returns a Promise or is an AsyncFunction then the
stream will await for the outcome of the operation before pushing the data forwards.

A simple example that turns stream of urls into stream of responses

```javascript
stream.map(async url => fetch(url));
```

Multiple subsequent map operations (as well as filter, do, each and other simple ops)
will be merged together into a single operation to improve performance. Such behaviour
can be suppressed by chaining `.tap()` after `.map()`.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | MapCallback | The function that creates the new object |
| ClassType | function | The class to be mapped to. |

## module:scramjet.DataStream#filter

Filters object based on the function outcome, just like Array.prototype.filter.

Filter takes a Function argument which should be a Function or an AsyncFunction that
will be called on each stream item. If the outcome of the operation is `falsy` (`0`, `''`,
`false`, `null` or `undefined`) the item will be filtered from subsequent operations
and will not be pushed to the output of the stream. Otherwise the item will not be affected.

A simple example that filters out non-2xx responses from a stream

```javascript
stream.filter(({statusCode}) => !(statusCode >= 200 && statusCode < 300));
```

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | FilterCallback | The function that filters the object |

## module:scramjet.DataStream#reduce

Reduces the stream into a given accumulator

Works similarly to Array.prototype.reduce, so whatever you return in the
former operation will be the first operand to the latter. The result is a
promise that's resolved with the return value of the last transform executed.

A simple example that sums values from a stream

```javascript
stream.reduce((accumulator, {value}) => accumulator + value);
```

This method is serial - meaning that any processing on an entry will
occur only after the previous entry is fully processed. This does mean
it's much slower than parallel functions.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | ReduceCallback | The into object will be passed as the  first argument, the data object from the stream as the second. |
| into | object | Any object passed initially to the transform function |

## module:scramjet.DataStream#do

Perform an asynchronous operation without changing or resuming the stream.

In essence the stream will use the call to keep the backpressure, but the resolving value
has no impact on the streamed data (except for possible mutation of the chunk itself)

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | DoCallback | the async function |

## module:scramjet.DataStream#all

Processes a number of functions in parallel, returns a stream of arrays of results.

This method is to allow running multiple asynchronous operations and receive all the
results at one, just like Promise.all behaves.

Keep in mind that if one of your methods rejects, this behaves just like Promise.all
you won't be able to receive partial results.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| functions | Array.<function()> | list of async functions to run |

## module:scramjet.DataStream#race

Processes a number of functions in parallel, returns the first resolved.

This method is to allow running multiple asynchronous operations awaiting just the
result of the quickest to execute, just like Promise.race behaves.

Keep in mind that if one of your methods it will only raise an error if that was
the first method to reject.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| functions | Array.<function()> | list of async functions to run |

## module:scramjet.DataStream#unorder

Allows processing items without keeping order

This method useful if you are not concerned about the order in which the
chunks are being pushed out of the operation. The `maxParallel` option is
still used for keeping a number of simultaneous number of parallel operations
that are currently happening.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | MapCallback | the async function that will be unordered |

## module:scramjet.DataStream#into

Allows own implementation of stream chaining.

The async Function is called on every chunk and should implement writes in it's own way. The
resolution will be awaited for flow control. The passed `into` argument is passed as the first
argument to every call.

It returns the DataStream passed as the second argument.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | IntoCallback | the method that processes incoming chunks |
| into | DataStream | the DataStream derived class |

## module:scramjet.DataStream#use

Calls the passed method in place with the stream as first argument, returns result.

The main intention of this method is to run scramjet modules - transforms that allow complex transforms of
streams. These modules can also be run with [scramjet-cli](https://github.com/signicode/scramjet-cli) directly
from the command line.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | AsyncGeneratorFunction | GeneratorFunction | UseCallback | string | Readable | if passed, the function will be called on self to add an option to inspect the stream in place, while not breaking the transform chain. Alternatively this can be a relative path to a scramjet-module. Lastly it can be a Transform stream. |
| ...parameters | Array.<any> | any additional parameters top be passed to the module |

## module:scramjet.DataStream#run

Consumes all stream items doing nothing. Resolves when the stream is ended.

This is very convienient if you're looking to use up the stream in operations that work on each entry like `map`. This uncorks the stream
and allows all preceding operations to be run at any speed.

All the data of the current stream will be discarded.

The function returns a promise that is resolved when the stream ends.

## module:scramjet.DataStream#pipeline

Creates a pipeline of streams and returns a scramjet stream.

This is similar to node.js stream pipeline method, but also takes scramjet modules
as possibilities in an array of transforms. It may be used to run a series of non-scramjet
transform streams.

The first argument is anything streamable and will be sanitized by {@link DataStream..from}.

Each following argument will be understood as a transform and can be any of:
* AsyncFunction or Function - will be executed by {@link DataStream..use}
* A transform stream that will be piped to the preceding stream

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| readable | Array | Iterable.<any> | AsyncGeneratorFunction | GeneratorFunction | AsyncFunction | function | string | Readable | the initial readable argument that is streamable by scramjet.from |
| ...transforms | Array.<(AsyncFunction|function()|Transform)> | Transform functions (as in {@link DataStream..use}) or Transform streams (any number of these as consecutive arguments) |

**Returns:** DataStream — a new DataStream instance of the resulting pipeline

## module:scramjet.DataStream#tap

Stops merging transform Functions at the current place in the command chain.

## module:scramjet.DataStream#whenRead

Reads a chunk from the stream and resolves the promise when read.

## module:scramjet.DataStream#whenWrote

Writes a chunk to the stream and returns a Promise resolved when more chunks can be written.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| chunk | * | a chunk to write |
| ...more | Array.<any> | more chunks to write |

## module:scramjet.DataStream#whenEnd

Resolves when stream ends - rejects on uncaught error

## module:scramjet.DataStream#whenDrained

Returns a promise that resolves when the stream is drained

## module:scramjet.DataStream#whenError

Returns a promise that resolves (!) when the stream is errors

## module:scramjet.DataStream#setOptions

Allows resetting stream options.

It's much easier to use this in chain than constructing new stream:

```javascript
    stream.map(myMapper).filter(myFilter).setOptions({maxParallel: 2})
```

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| options | DataStreamOptions |  |

## module:scramjet.DataStream#copy

Returns a copy of the stream

Creates a new stream and pushes all the data from the current one to the new one.
This can be called serveral times.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | TeeCallback | Writable | The duplicate stream will be passed as first argument. |

## module:scramjet.DataStream#tee

Duplicate the stream

Creates a duplicate stream instance and passes it to the Function.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | TeeCallback | Writable | The duplicate stream will be passed as first argument. |

## module:scramjet.DataStream#each

Performs an operation on every chunk, without changing the stream

This is a shorthand for ```stream.on("data", func)``` but with flow control.
Warning: this resumes the stream!

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | MapCallback | a Function called for each chunk. |

## module:scramjet.DataStream#while

Reads the stream while the function outcome is truthy.

Stops reading and emits end as soon as it finds the first chunk that evaluates
to false. If you're processing a file until a certain point or you just need to
confirm existence of some data, you can use it to end the stream before reaching end.

Keep in mind that whatever you piped to the stream will still need to be handled.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | FilterCallback | The condition check |

## module:scramjet.DataStream#until

Reads the stream until the function outcome is truthy.

Works opposite of while.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| func | FilterCallback | The condition check |

## module:scramjet.DataStream#catch

Provides a way to catch errors in chained streams.

The handler will be called as asynchronous
 - if it resolves then the error will be muted.
 - if it rejects then the error will be passed to the next handler

If no handlers will resolve the error, an `error` event will be emitted

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| callback | function | Error handler (async function) |

## module:scramjet.DataStream#raise

Executes all error handlers and if none resolves, then emits an error.

The returned promise will always be resolved even if there are no successful handlers.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| err | Error | The thrown error |

## module:scramjet.DataStream#bufferify

Creates a BufferStream.

The passed serializer must return a buffer.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| serializer | MapCallback | A method that converts chunks to buffers |

**Returns:** BufferStream — the resulting stream

## module:scramjet.DataStream#stringify

Creates a StringStream.

The passed serializer must return a string. If no serializer is passed chunks
toString method will be used.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| serializer | MapCallback | never | A method that converts chunks to strings |

**Returns:** StringStream — the resulting stream

## module:scramjet.DataStream#fromArray

Create a DataStream from an Array

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| array | Array.<*> | list of chunks |
| options | DataStreamOptions | the read stream options |

**Returns:** DataStream

## module:scramjet.DataStream#fromIterator

Create a DataStream from an Iterator

Doesn't end the stream until it reaches end of the iterator.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| iterator | Iterator.<any> | the iterator object |
| options | DataStreamOptions | the read stream options |

**Returns:** DataStream

## module:scramjet.DataStream#toArray

Aggregates the stream into a single Array

In fact it's just a shorthand for reducing the stream into an Array.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| initial | Array | Array to begin with (defaults to an empty array). |

**Returns:** Array.<any>

## module:scramjet.DataStream#toGenerator

Returns an async generator

**Returns:** Generator.<Promise.<any>> — Returns an iterator that returns a promise for each item.

## module:scramjet.DataStream#toBufferStream

Creates a BufferStream.

The passed serializer must return a buffer.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| serializer | MapCallback | A method that converts chunks to buffers |

**Returns:** BufferStream — the resulting stream

## module:scramjet.DataStream#toStringStream

Creates a StringStream.

The passed serializer must return a string. If no serializer is passed chunks
toString method will be used.

### Parameters

| Name | Type | Description |
| --- | --- | --- |
| serializer | MapCallback | never | A method that converts chunks to strings |

**Returns:** StringStream — the resulting stream

<!-- Generated by scripts/docs.js; do not edit. -->
