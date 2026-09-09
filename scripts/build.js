const fs = require("fs");
const path = require("path");
const {spawnSync} = require("child_process");

function javascriptFiles(dir) {
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
        const file = path.join(dir, entry.name);
        return entry.isDirectory() ? javascriptFiles(file) : file.endsWith(".js") ? [file] : [];
    });
}

for (const file of javascriptFiles(path.resolve(__dirname, "../lib"))) {
    const result = spawnSync(process.execPath, ["--check", file], {stdio: "inherit"});
    if (result.status !== 0) process.exit(result.status || 1);
}

require(path.resolve(__dirname, "../lib"));
console.log("CommonJS build check passed.");
