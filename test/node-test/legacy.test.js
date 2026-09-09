const assert = require("assert");
const fs = require("fs");
const path = require("path");
const {test} = require("node:test");

const root = path.resolve(__dirname, "../v1");

function assertionContext() {
    let expected;
    let count = 0;
    const check = (fn) => (...args) => {
        count++;
        return fn(...args);
    };
    const context = {
        expect(value) { expected = value; },
        ok: check((value, message) => assert.ok(value, message)),
        equal: check((actual, expectedValue, message) => assert.equal(actual, expectedValue, message)),
        equals: check((actual, expectedValue, message) => assert.equal(actual, expectedValue, message)),
        strictEqual: check((actual, expectedValue, message) => assert.strictEqual(actual, expectedValue, message)),
        notStrictEqual: check((actual, expectedValue, message) => assert.notStrictEqual(actual, expectedValue, message)),
        notEqual: check((actual, expectedValue, message) => assert.notEqual(actual, expectedValue, message)),
        deepEqual: check((actual, expectedValue, message) => assert.deepEqual(actual, expectedValue, message)),
        deepEquals: check((actual, expectedValue, message) => assert.deepEqual(actual, expectedValue, message)),
        notDeepEqual: check((actual, expectedValue, message) => assert.notDeepEqual(actual, expectedValue, message)),
        throws: check((fn, error, message) => typeof error === "string"
            ? assert.throws(fn, undefined, error)
            : assert.throws(fn, error, message)),
        doesNotThrow: check((fn, message) => assert.doesNotThrow(fn, message)),
        ifError: check(error => assert.ifError(error)),
        error: check(error => assert.ifError(error)),
        done() {}
    };
    return {context, get expected() { return expected; }, get count() { return count; }};
}

function collect(suite, prefix = [], lifecycle = {}) {
    const hooks = {
        setUp: suite.setUp || lifecycle.setUp,
        tearDown: suite.tearDown || lifecycle.tearDown
    };
    return Object.entries(suite).flatMap(([name, value]) => {
        if (name === "setUp" || name === "tearDown") return [];
        if (typeof value === "function") return [{
            name: [...prefix, name].join("/"),
            fn: value,
            setUp: hooks.setUp,
            tearDown: hooks.tearDown
        }];
        if (value && typeof value === "object") return collect(value, [...prefix, name], hooks);
        return [];
    });
}

function runCallback(fn, context) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const previousDone = context.done;
        const done = error => {
            if (settled) return;
            settled = true;
            context.done = previousDone;
            if (error) reject(error);
            else resolve();
        };
        context.done = done;
        try {
            const result = fn(context, done);
            if (result && typeof result.then === "function") result.then(() => done(), done);
            else if (fn.length === 0) done();
        } catch (error) {
            done(error);
        }
    });
}

function runCase(legacy) {
    const assertions = assertionContext();
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = error => {
            if (settled) return;
            settled = true;
            if (error) return reject(error);
            if (assertions.expected !== undefined) assert.equal(assertions.count, assertions.expected, "legacy assertion count");
            resolve();
        };
        assertions.context.done = finish;
        assertions.context.fail = (error, message) => finish(error instanceof Error
            ? error
            : new assert.AssertionError({message: message || error || "legacy test failure"}));
        runCallback(legacy.setUp || (() => {}), assertions.context)
            .then(() => runCallback(legacy.fn, assertions.context))
            .then(() => runCallback(legacy.tearDown || (() => {}), assertions.context))
            .then(() => finish(), finish);
    });
}

for (const file of fs.readdirSync(root).filter(file => file.endsWith(".js"))) {
    const suite = require(path.join(root, file));
    for (const legacy of collect(suite)) test(`${file}/${legacy.name}`, () => runCase(legacy));
}
