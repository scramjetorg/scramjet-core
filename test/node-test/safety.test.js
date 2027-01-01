const assert = require("node:assert/strict");
const {test} = require("node:test");
const {DataStream, StringStream} = require("../..");

test("string module inputs are rejected without resolution", async () => {
    assert.throws(() => DataStream.from("./does-not-exist"), TypeError);
    assert.throws(() => DataStream.fromArray([1]).use("./does-not-exist"), TypeError);
    await assert.rejects(DataStream.pipeline([1], "./does-not-exist").toArray(), /String transforms are unsupported/);
    assert.deepEqual(await StringStream.from("literal").toArray(), ["literal"]);
});

test("the default parallelism is four times the available CPUs", () => {
    const expected = require("node:os").cpus().length * 4;
    assert.equal(new DataStream()._options.maxParallel, expected);
});
