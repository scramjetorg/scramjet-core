import scramjet = require("../..");

const numbers = scramjet.fromArray([1, 2, 3]);
const strings = numbers.map(value => value.toString());
const filtered = strings.filter(value => value.length > 0);
const buffers = scramjet.fromArray([Buffer.from("a")]);
const parsed = new scramjet.BufferStream().parse(buffer => buffer.length);
const tapped = numbers.tap();
const mappedMulti = scramjet.MultiStream.from([numbers]).map(stream => stream);
const generatorFactory = numbers.toGenerator();
const generator = generatorFactory();

void scramjet.DataStream.from(["a"]);
void scramjet.from<number>(numbers).toArray();
void filtered.toArray();
void parsed.toArray();
void tapped.toArray();
void mappedMulti;
void generator.next();
void new scramjet.BufferStream().stringify("utf8");
scramjet.ScramjetOptions.declare(scramjet.DataStream, "example", {chained: true});
void new scramjet.StringStream().split("\n").parse(line => line.length);
void new scramjet.BufferStream().breakup(2);
void scramjet.plugin({customMethod() { return this; }});

// These members were present in an older declaration but are not public runtime APIs.
// @ts-expect-error DataStream has no instance fromArray.
numbers.fromArray([1]);
// @ts-expect-error DataStream has no parse.
numbers.parse(value => value);
// @ts-expect-error DataStream has no shift.
numbers.shift(1, value => value);
// @ts-expect-error StringStream has no lines helper.
new scramjet.StringStream().lines();
// @ts-expect-error StringStream has no append helper.
new scramjet.StringStream().append("\n");
// @ts-expect-error MultiStream has no demux.
new scramjet.MultiStream().demux();
// @ts-expect-error tap does not accept a callback.
numbers.tap(value => value);
// @ts-expect-error The root export is an object, not a callable function.
scramjet();
// @ts-expect-error toGenerator returns a generator function, not a generator directly.
numbers.toGenerator().next();
// @ts-expect-error BufferStream.stringify accepts an encoding, not a transform callback.
new scramjet.BufferStream().stringify(buffer => buffer.toString());
