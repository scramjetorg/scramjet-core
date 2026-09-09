const { StreamError } = require("./stream-errors");
const {createOfcaTransform} = require("./ofca-transform");


/**
 * Generate transform methods on the stream class.
 *
 * @internal
 * @memberof PromiseTransformStream
 * @param  {DataStreamOptions} newOptions Sanitized options passed to scramjet stream
 * @return {Boolean} returns true if creation of new stream is not necessary (promise can be pushed to queue)
 */
module.exports = ({filter}) => function mkTransform(newOptions) {
    this.setOptions(
        {
            transforms: [],
            beforeTransform: newOptions.beforeTransform,
            afterTransform: newOptions.afterTransform,
            promiseFlush: newOptions.promiseFlush
        }
    );

    this.cork();
    if (newOptions.referrer instanceof this.constructor && !newOptions.referrer._tapped && !newOptions.referrer._options.promiseFlush) {
        return true;
    }

    process.nextTick(this.uncork.bind(this));

    this.pushTransform(newOptions);

    if (this._scramjet_options.transforms.length) {

        let last = Promise.resolve();
        const transform = async (chunk) => {
            try {
                return await this._scramjet_options.transforms.reduce(
                    (prev, current) => prev.then(current),
                    Promise.resolve(chunk)
                );
            } catch (error) {
                if (error === filter) return filter;
                if (error instanceof Error) {
                    return this.raise(new StreamError(error, this, "EXTERNAL", chunk), chunk);
                }
                throw new Error("New stream error raised without cause!");
            }
        };
        let outputWait;
        const runner = createOfcaTransform({
            concurrency: () => this._options.maxParallel,
            transform,
            filter,
            onOutput: async (envelope) => {
                if (envelope === undefined) return;
                if (envelope.dropped) {
                    runner.refund(envelope.entry);
                    return;
                }
                if (envelope.value === undefined) return;
                try {
                    if (!this.push(envelope.value)) {
                        await new Promise(resolve => { outputWait = resolve; });
                    }
                } catch (error) {
                    throw error instanceof StreamError
                        ? error
                        : new StreamError(error, this, "INTERNAL", envelope.chunk);
                }
            },
            onTerminalError: error => this.raise(error)
        });

        const inheritedRead = this.read.bind(this);
        this.read = (size) => {
            if (outputWait) {
                const resume = outputWait;
                outputWait = null;
                resume();
            }
            if (size !== 0 || this.readableLength === 0) runner.demand();
            return inheritedRead(size);
        };

        this._transform = (chunk, encoding, callback) => runner.push(chunk, callback);

        this._flush = (callback) => {
            let called = false;
            const finish = error => {
                if (called) return;
                called = true;
                callback(error);
            };
            if (this._scramjet_options.runFlush) {
                runner.flush()
                    .then(() => last)
                    .then(this._scramjet_options.runFlush)
                    .then(
                        (data) => {
                            if (Array.isArray(data))
                                data.forEach(item => this.push(item));
                            else if (data)
                                this.push(data);
                        },
                        e => this.raise(e).then(() => { throw e; })
                    )
                    .then(() => finish(), error => finish(error));
            } else {
                runner.flush().then(() => last).then(() => finish(), error => finish(error));
            }
        };
    }
};
