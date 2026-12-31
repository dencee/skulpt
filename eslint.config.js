module.exports = [
    {
        ignores: [
            "node_modules/", "dist/", "support/", "gen/",
            "src/tokenize.js", "src/symtable.js", "src/compile.js", "src/ast.js", "src/internalpython.js",
        ],
    },
    {
        files: ["**/*.js"],
        languageOptions: {
            ecmaVersion: 2019,
            sourceType: "commonjs",
        },
        linterOptions: {
            reportUnusedDisableDirectives: "off",
        },
        rules: {
            "no-mixed-spaces-and-tabs": "error",
            "indent": ["error", 4, {
                "SwitchCase": 1,
                "ArrayExpression": "first",
                "CallExpression": {"arguments": "first"},
                "flatTernaryExpressions": true
            }],
            "curly": ["error", "all"],
            "semi": ["error", "always"],
            "brace-style": ["error", "1tbs", {"allowSingleLine": true}],
            "quotes": ["error", "double", {"avoidEscape": true}]
        },
    },
];
