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

test("unsupported extension and deep-import surfaces are unavailable", () => {
    assert.equal("plugin" in require("../.."), false);
    assert.throws(() => require("scramjet-core/lib/data-stream"), {code: "ERR_PACKAGE_PATH_NOT_EXPORTED"});
});
