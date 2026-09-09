const assert = require("assert");
const test = require("node:test");

test("CommonJS package root exposes the legacy API", () => {
    const scramjet = require("../..");
    assert.equal(typeof scramjet.from, "function");
    assert.equal(typeof scramjet.DataStream, "function");
    assert.equal(typeof scramjet.BufferStream, "function");
    assert.equal(typeof scramjet.StringStream, "function");
    assert.equal(typeof scramjet.MultiStream, "function");
});

test("legacy deep imports remain CommonJS-compatible", () => {
    assert.equal(require("../../lib/index"), require("../.."));
    for (const name of ["data-stream", "buffer-stream", "string-stream", "multi-stream"]) {
        assert.equal(typeof require(`../../lib/${name}`), "function");
    }
    assert.equal(typeof require("../../lib/util/utils"), "object");
});
