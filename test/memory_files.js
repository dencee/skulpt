// Tests for files kept in memory in Sk.files by open() and write().
const assert = require("assert");
const fs = require("fs");
const reqskulpt = require("../support/run/require-skulpt").requireSkulpt;

if (reqskulpt(false) === null) {
    process.exit(1);
}

let output;
const elements = new Map();

// Stand in for a page, as file lookups differ in the browser
global.document = { getElementById: (id) => elements.get(id) || null };

async function run(code, options = {}) {
    output = "";
    Sk.inBrowser = true;
    Sk.configure({
        read: (fname) => fs.readFileSync(fname, "utf8"),
        output: (s) => { output += s; },
        __future__: Sk.python3,
        nonreadopen: true,
        ...options,
    });
    await Sk.misceval.asyncToPromise(() => Sk.importMainWithBody("<stdin>", false, code, true));
    return output;
}

async function fails(code, pattern, options) {
    await assert.rejects(run(code, options), (e) => {
        assert.match(e.toString(), pattern);
        return true;
    });
}

(async () => {
    // write, append and read back, including a last line without a newline
    assert.strictEqual(await run(`
with open("s.txt", "w") as f:
    f.write("Ann,10\\n")
    f.write("Bo,7")
print(open("s.txt").read())
print([line for line in open("s.txt")], open("s.txt").readlines())
f = open("s.txt", "a")
f.write("\\nCy,1\\n")
f.close()
f = open("s.txt")
print([f.readline(), f.readline(), f.readline(), f.readline()])
`), "Ann,10\nBo,7\n['Ann,10\\n', 'Bo,7'] ['Ann,10\\n', 'Bo,7']\n['Ann,10\\n', 'Bo,7\\n', 'Cy,1\\n', '']\n");
    assert.strictEqual(Sk.files["s.txt"], "Ann,10\nBo,7\nCy,1\n");

    // files survive a second run, and "w" empties them
    assert.strictEqual(await run("print(len(open('s.txt').readlines()))\nopen('s.txt', 'w').close()"), "3\n");
    assert.strictEqual(Sk.files["s.txt"], "");

    // files supplied by the page, by either route
    Sk.files["level.txt"] = "one\ntwo";
    elements.set("el.txt", { nodeName: "TEXTAREA", value: "from page\n" });
    assert.strictEqual(await run("print(open('level.txt').readlines(), open('el.txt').read())"), "['one\\n', 'two'] from page\n\n");
    await run("f = open('el.txt', 'a')\nf.write('more')\nf.close()");
    assert.strictEqual(Sk.files["el.txt"], "from page\nmore");
    assert.strictEqual(elements.get("el.txt").value, "from page\n");

    // errors
    await fails("open('missing.txt')", /FileNotFoundError: .*No such file/);
    assert.strictEqual(await run(`
for error in (FileNotFoundError, OSError, IOError):
    try:
        open("missing.txt")
    except error as e:
        print(type(e).__name__, e)
`), "FileNotFoundError [Errno 2] No such file or directory: 'missing.txt'\n".repeat(3));
    await fails("open('toString')", /No such file/);
    await fails("open('level.txt').write('x')", /not open for writing/);
    await fails("f = open('c.txt', 'w')\nf.close()\nf.write('x')", /closed file/);
    await fails("open('n.txt', 'w').write(5)", /must be str, not int/);
    await fails("open('no.txt', 'w')", /non-read opens/, { nonreadopen: false });
    assert.ok(!("no.txt" in Sk.files));

    // a page that handles writes itself is unaffected
    let hooked = "";
    await run("f = open('h.txt', 'w')\nf.write('hi')", { filewrite: (f, s) => { hooked += f.name + ":" + s.v; } });
    assert.strictEqual(hooked, "h.txt:hi");
    assert.ok(!("h.txt" in Sk.files));

    console.log("In-memory file tests passed");
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
