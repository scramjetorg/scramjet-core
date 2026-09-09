const assert = require("node:assert/strict");
const {test} = require("node:test");
const {DataStream, errors: {StreamError}} = require("../..");
const {createOfcaTransform} = require("../../lib/util/ofca-transform");

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const within = (promise, milliseconds, message) => Promise.race([
    promise,
    delay(milliseconds).then(() => { throw new Error(message); })
]);

test("OFCA transform work is bounded by maxParallel and remains ordered", async () => {
    let active = 0;
    let peak = 0;
    const output = await DataStream.fromArray([0, 1, 2, 3, 4, 5], {maxParallel: 2})
        .map(async value => {
            active++;
            peak = Math.max(peak, active);
            await delay((5 - value) * 3);
            active--;
            return value;
        })
        .toArray();

    assert.ok(peak <= 2, `peak concurrency was ${peak}`);
    assert.deepEqual(output, [0, 1, 2, 3, 4, 5]);
});

test("OFCA-backed filters preserve drop and output ordering", async () => {
    const output = await DataStream.fromArray([0, 1, 2, 3, 4, 5], {maxParallel: 3})
        .filter(async value => {
            await delay((5 - value) * 2);
            return value % 2 === 1;
        })
        .toArray();

    assert.deepEqual(output, [1, 3, 5]);
});

test("concurrency is an additive alias for maxParallel", async () => {
    assert.deepEqual(
        await DataStream.fromArray([1, 2, 3], {concurrency: 2}).map(value => value * 2).toArray(),
        [2, 4, 6]
    );
});

test("OFCA-backed transform errors retain StreamError cause and chunk", async () => {
    await assert.rejects(
        DataStream.fromArray([1, 2, 3], {maxParallel: 2})
            .map(value => {
                if (value === 2) throw new Error("boom");
                return value;
            })
            .toArray(),
        error => error.code === "ERR_SCRAMJET_EXTERNAL" &&
            error.cause.message === "boom" &&
            error.chunk === 2
    );
});

test("OFCA-backed transforms honor readable backpressure", async () => {
    const source = new DataStream({maxParallel: 2, highWaterMark: 1});
    const stream = source.map(async value => {
        await delay(1);
        return value;
    });
    const writes = Array.from({length: 20}, (_, value) => source.write(value));
    source.end();
    assert.ok(writes.includes(false), "source should apply writable backpressure");
    assert.equal(source.writableHighWaterMark, 1);
    const output = [];
    for await (const value of stream) {
        output.push(value);
        await delay(2);
    }
    assert.deepEqual(output, Array.from({length: 20}, (_, value) => value));
});

test("OFCA-backed transform emits a live item before a second input arrives", async () => {
    const source = new DataStream({maxParallel: 2});
    const stream = source.map(value => value);
    const first = new Promise((resolve, reject) => {
        stream.once("data", resolve);
        stream.once("error", reject);
    });
    source.write(1);
    assert.equal(await first, 1);
    await new Promise((resolve, reject) => {
        stream.once("error", reject);
        stream.once("end", resolve);
        source.end(2);
    });
});

test("OFCA rolling refill starts the third item before the first completes", async () => {
    let releaseFirst;
    const firstDone = new Promise(resolve => { releaseFirst = resolve; });
    const started = [];
    const outputPromise = DataStream.fromArray([0, 1, 2], {maxParallel: 2})
        .map(async value => {
            started.push(value);
            if (value === 0) await firstDone;
            return value;
        })
        .toArray();

    await within((async () => {
        while (started.length < 2) await delay(1);
    })(), 500, "the first two items were not admitted");
    await delay(10);
    assert.deepEqual(started, [0, 1, 2]);

    releaseFirst();
    assert.deepEqual(await within(outputPromise, 500, "rolling output did not finish"), [0, 1, 2]);
});

test("OFCA keeps paused readable work bounded until demand resumes", async () => {
    const source = new DataStream({maxParallel: 2, highWaterMark: 64});
    let active = 0;
    let peak = 0;
    let starts = 0;
    const stream = source.map(async value => {
        starts++;
        active++;
        peak = Math.max(peak, active);
        await delay(5);
        active--;
        return value;
    });
    const values = Array.from({length: 12}, (_, value) => value);
    for (const value of values) source.write(value);
    source.end();

    await delay(30);
    assert.ok(starts <= 2, `paused readable admitted ${starts} items`);
    assert.ok(active <= 2, `paused readable had ${active} active items`);
    assert.ok(peak <= 2, `paused readable peak was ${peak}`);

    const output = await within((async () => {
        const result = [];
        for await (const value of stream) result.push(value);
        return result;
    })(), 1000, "resumed readable did not finish");
    assert.deepEqual(output, values);
});

test("OFCA refunds demand credits for filtered outputs", async () => {
    const source = new DataStream({maxParallel: 2, highWaterMark: 64});
    let starts = 0;
    const stream = source.filter(async () => {
        starts++;
        return false;
    });
    const values = Array.from({length: 8}, (_, value) => value);
    for (const value of values) source.write(value);
    source.end();

    const output = await within(stream.toArray(), 1000, "filtered stream did not finish");
    assert.deepEqual(output, []);
    assert.equal(starts, values.length);
});

test("OFCA completes an unread all-filtered stream", async () => {
    const source = new DataStream({maxParallel: 2, highWaterMark: 64});
    let starts = 0;
    const stream = source.filter(async () => {
        starts++;
        return false;
    });
    for (let value = 0; value < 8; value++) source.write(value);
    source.end();

    await within(new Promise((resolve, reject) => {
        stream.once("finish", resolve);
        stream.once("error", reject);
    }), 1000, "unread filtered stream did not finish");
    assert.equal(starts, 8);
});

test("OFCA runner settles one callback and one flush failure", async () => {
    const failure = new Error("loader failure");
    const runner = createOfcaTransform({
        concurrency: 1,
        transform: value => value,
        filter: Symbol("filter"),
        onOutput: async () => {},
        loader: async () => ({
            ofca: async function* () {
                throw failure;
            }
        })
    });
    let callbacks = 0;
    let callbackError;
    runner.push(1, error => {
        callbacks++;
        callbackError = error;
    });
    await assert.rejects(runner.flush(), error => error === failure);
    assert.equal(callbacks, 1);
    assert.equal(callbackError, failure);
});

test("OFCA reports an unread admitted failure without starting the sentinel", async () => {
    const failure = new Error("admitted failure");
    const started = [];
    const stream = DataStream.fromArray(["success", "failure", "sentinel"], {
        maxParallel: 2,
        highWaterMark: 64
    }).map(async value => {
        started.push(value);
        if (value === "failure") throw failure;
        return value;
    });

    const error = await within(new Promise((resolve, reject) => {
        stream.once("error", resolve);
        stream.once("end", () => reject(new Error("unread stream unexpectedly ended")));
    }), 1000, "unread admitted failure was not emitted");

    assert.ok(error instanceof StreamError);
    assert.equal(error.cause, failure);
    assert.equal(error.chunk, "failure");
    assert.deepEqual(started, ["success", "failure"]);
});

test("OFCA runner reports a live admitted failure once through its terminal hook", async () => {
    const failure = new Error("live failure");
    let hookCalls = 0;
    const callbacks = [];
    const runner = createOfcaTransform({
        concurrency: 1,
        transform: value => value,
        filter: Symbol("filter"),
        onOutput: async () => {},
        onTerminalError: async error => {
            hookCalls++;
            assert.equal(error, failure);
        },
        loader: async () => ({
            ofca: async function* (source) {
                const input = source[Symbol.asyncIterator]();
                await input.next();
                throw failure;
            }
        })
    });

    runner.push(1, error => callbacks.push(error));
    runner.push(2, error => callbacks.push(error));
    await within(runner.flush(), 500, "live terminal failure did not settle");
    assert.equal(hookCalls, 1);
    assert.equal(callbacks.length, 2);
    assert.equal(callbacks[0], undefined);
    assert.equal(callbacks[1], undefined);
    let postFailureCallback;
    runner.push(3, error => { postFailureCallback = error; });
    assert.equal(postFailureCallback, undefined);
});
