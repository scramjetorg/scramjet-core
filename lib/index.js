/**
 * Public root entry for scramjet-core. Extension registries are intentionally
 * not part of the supported API.
 * @module scramjet
 */
module.exports = {
    from(...args) { return this.DataStream.from(...args); },
    fromArray(...args) { return this.DataStream.fromArray(...args); },
    get ScramjetOptions() { return require("./util/options"); },
    get errors() { return require("./util/stream-errors"); },
    get BufferStream() { return require("./buffer-stream"); },
    get DataStream() { return require("./data-stream"); },
    get MultiStream() { return require("./multi-stream"); },
    get StringStream() { return require("./string-stream"); },
    get PromiseTransformStream() { return require("./util/promise-transform-stream").PromiseTransformStream; },
    createTransformModule(transform, {StreamClass = module.exports.DataStream} = {}, ...initialArgs) {
        return (stream, ...extraArgs) => StreamClass.from(stream).use(transform, ...initialArgs, ...extraArgs);
    },
    createReadModule(input, {StreamClass = module.exports.DataStream} = {}, ...initialArgs) {
        StreamClass ||= this.DataStream;
        return (...extraArgs) => StreamClass.from(input, ...initialArgs, ...extraArgs);
    }
};
