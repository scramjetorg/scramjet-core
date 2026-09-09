let ofcaModule;

const loadOfca = () => ofcaModule || (ofcaModule = import("@scramjet/ofca"));

const normalizeError = error => error instanceof Error ? error : new Error("OFCA operation failed", {cause: error});

/** A single long-lived OFCA source with explicit admission credits. */
const createOfcaTransform = ({concurrency, transform, filter, onOutput, onTerminalError, loader = loadOfca}) => {
    const limit = typeof concurrency === "function" ? concurrency() : concurrency;
    if (!Number.isSafeInteger(limit) || limit < 1)
        throw new RangeError("concurrency must be a positive safe integer");

    const queue = [];
    let waiting;
    let closed = false;
    let terminalFailure;
    let started = false;
    let running;
    let terminalNotified = false;
    let initialCredits = limit;
    let demandCredit = false;

    const fail = error => {
        const normalized = normalizeError(error);
        terminalFailure ||= normalized;
        return terminalFailure;
    };

    const settle = (entry, error) => {
        if (entry.settled) return;
        entry.settled = true;
        entry.callback(error);
    };

    const admit = () => {
        if (!queue.length) return;
        let credit;
        if (initialCredits > 0) {
            initialCredits--;
            credit = "initial";
        } else if (demandCredit) {
            demandCredit = false;
            credit = "demand";
        } else {
            return;
        }

        const entry = queue.shift();
        entry.credit = credit;
        settle(entry);
        return entry;
    };

    const source = {
        next() {
            const entry = admit();
            if (entry) return Promise.resolve({done: false, value: entry});
            if (closed) return Promise.resolve({done: true, value: undefined});
            return new Promise((resolve, reject) => { waiting = {resolve, reject}; });
        },
        return() {
            closed = true;
            if (waiting) {
                const waiter = waiting;
                waiting = undefined;
                waiter.resolve({done: true, value: undefined});
            }
            return Promise.resolve({done: true, value: undefined});
        },
        [Symbol.asyncIterator]() { return this; }
    };

    const wakeSource = () => {
        if (!waiting) return;
        const waiter = waiting;
        waiting = undefined;
        const entry = admit();
        if (!entry && !closed) {
            waiting = waiter;
            return;
        }
        waiter.resolve(entry ? {done: false, value: entry} : {done: true, value: undefined});
    };

    const failQueued = error => {
        const callbackError = onTerminalError ? undefined : error;
        while (queue.length) settle(queue.shift(), callbackError);
        if (waiting) {
            const waiter = waiting;
            waiting = undefined;
            waiter.reject(error);
        }
    };

    const start = () => {
        if (started) return;
        started = true;
        running = (async () => {
            const {ofca} = await loader();
            for await (const envelope of ofca(source, async entry => {
                const value = await transform(entry.chunk);
                return {
                    entry,
                    value,
                    dropped: value === filter || typeof value === "undefined"
                };
            }, {concurrency: limit})) {
                await onOutput(envelope);
            }
        })().catch(error => {
            const normalized = fail(error);
            failQueued(normalized);
            if (onTerminalError && !terminalNotified) {
                terminalNotified = true;
                return Promise.resolve(onTerminalError(normalized)).catch(() => undefined);
            }
        });
    };

    return {
        push(chunk, callback) {
            const entry = {chunk, callback, settled: false};
            if (terminalFailure || closed) {
                settle(entry, onTerminalError ? undefined : terminalFailure || new Error("OFCA input is closed"));
                return;
            }
            queue.push(entry);
            start();
            wakeSource();
        },
        demand() {
            if (terminalFailure) return;
            demandCredit = true;
            wakeSource();
        },
        refund(entry) {
            if (!entry) return;
            if (entry.credit === "initial") initialCredits = Math.min(limit, initialCredits + 1);
            else if (entry.credit === "demand") demandCredit = true;
            wakeSource();
        },
        async flush() {
            if (!started) return;
            closed = true;
            wakeSource();
            await running;
            if (terminalFailure && !onTerminalError) throw terminalFailure;
        }
    };
};

module.exports = {createOfcaTransform, loadOfca};
