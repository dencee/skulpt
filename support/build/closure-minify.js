const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

/**
 * Run Closure Compiler and collect its exit code and diagnostics.
 */
async function runCompiler(flags) {
    const { getNativeImagePath } = await import("google-closure-compiler/lib/utils.js");
    const { JAR_PATH, javaPath } = await import("google-closure-compiler");
    const native = getNativeImagePath();
    const [command, prefix] = native ? [native, []] : [javaPath, ["-jar", JAR_PATH]];

    const args = Object.entries(flags).flatMap(([flag, value]) =>
        [].concat(value).map((item) => `--${flag}=${item}`)
    );

    return new Promise((resolve, reject) => {
        const child = spawn(command, [...prefix, ...args], { stdio: ["ignore", "ignore", "pipe"] });
        let diagnostics = "";
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk) => { diagnostics += chunk; });
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, diagnostics: diagnostics.trim() }));
    });
}

/**
 * Closure Compiler resolves source map sources as file paths, and "webpack://"
 * is not a valid path on Windows. Swap in safe names, numbered so that
 * restoreSources can recover the originals.
 */
function makeSourcesPathSafe(sourceMap) {
    const sources = sourceMap.sources.map((source, idx) =>
        `source-${idx}/` + source.replace(/^webpack:\/\//, "").replace(/[^\w./-]/g, "_").replace(/^[./]+/, "")
    );
    return { ...sourceMap, sources };
}

function restoreSources(outputMap, sourceMap) {
    const sources = outputMap.sources.map((source) => {
        const match = /(?:^|\/)source-(\d+)\//.exec(source);
        return match ? sourceMap.sources[match[1]] : source;
    });
    return { ...outputMap, sources };
}

/**
 * Create a `minify` function for terser-webpack-plugin that uses Closure
 * Compiler. closure-webpack-plugin does not support webpack 5.
 *
 * @param {Object} compilerFlags Closure Compiler flags, in snake_case
 */
module.exports = function closureMinify(compilerFlags) {
    return async function (input, sourceMap) {
        const [[filename, code]] = Object.entries(input);
        // Closure Compiler only matches source_map_input to the input file when
        // the path uses forward slashes, including on Windows.
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skulpt-closure-")).replace(/\\/g, "/");
        const inFile = `${dir}/input.js`;
        const outFile = `${dir}/output.js`;
        const mapFile = `${dir}/output.js.map`;

        try {
            // A sourceMappingURL comment left in a bundled dependency would
            // override source_map_input. Keep the length so positions hold.
            fs.writeFileSync(inFile, code.replace(/^\/\/# (?=sourceMappingURL=)/gm, "//  "));
            const flags = {
                language_in: "ECMASCRIPT_NEXT",
                ...compilerFlags,
                js: inFile,
                js_output_file: outFile,
            };
            if (sourceMap) {
                fs.writeFileSync(inFile + ".map", JSON.stringify(makeSourcesPathSafe(sourceMap)));
                flags.source_map_input = `${inFile}|${inFile}.map`;
                flags.create_source_map = mapFile;
                flags.source_map_include_content = "true";
            }

            const { code: exitCode, diagnostics } = await runCompiler(flags);
            if (exitCode !== 0) {
                return { errors: [new Error(`Closure Compiler failed on ${filename}\n${diagnostics}`)] };
            }
            return {
                code: fs.readFileSync(outFile, "utf8"),
                map: sourceMap ? restoreSources(JSON.parse(fs.readFileSync(mapFile, "utf8")), sourceMap) : undefined,
                warnings: diagnostics ? [diagnostics] : [],
            };
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    };
};
