#!/usr/bin/env node
// Bundled with esbuild — do not edit directly. Run `npm run build`.


// plugins/quartermaster/hooks/post-tool-use.ts
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join as join2 } from "node:path";

// plugins/quartermaster/core/events.ts
var SHELL_SEPARATOR = /&&|\|\||[|;&\n]/;
var ENVIRONMENT_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
var PLAIN_WORD = /^[A-Za-z][A-Za-z0-9_:-]*$/;
var LONGEST_PLAIN_WORD = 24;
var PREFIX_WORDS = 2;
var isPrefixWord = (word) => PLAIN_WORD.test(word) && word.length <= LONGEST_PLAIN_WORD && !looksLikeSecret(word);
var looksLikeSecret = (word) => /\d/.test(word) && /[A-Za-z]/.test(word) && word.length >= 16;
var QUOTED_STRING = /(["'`])(?:\\.|(?!\1).)*\1?/g;
var withoutQuotedStrings = (command) => command.replace(QUOTED_STRING, " ");
var firstCommandOf = (command) => withoutQuotedStrings(command).split(SHELL_SEPARATOR)[0] ?? "";
var commandPrefix = (command) => firstCommandOf(command).trim().split(/\s+/).filter((word) => !ENVIRONMENT_ASSIGNMENT.test(word)).filter(isPrefixWord).slice(0, PREFIX_WORDS).join(" ").toLowerCase();
var LONGEST_SIGNATURE = 60;
var WORD_BEFORE_A_SECRET = /^(?:password|passwd|token|secret|bearer|key|authorization)\W*$/i;
var HOST_NAME = /[A-Za-z0-9]\.[A-Za-z0-9]/;
var withoutKeptSecrets = (words) => words.filter((word, index) => !HOST_NAME.test(word) && !WORD_BEFORE_A_SECRET.test(words[index - 1] ?? ""));
var wordsOfFirstLine = (errorText) => withoutQuotedStrings(errorText.split("\n")[0] ?? "").split(/\s+/);
var plainWordsOf = (words) => words.filter((word) => /^[A-Za-z][A-Za-z,.:-]*$/.test(word) && word.length <= LONGEST_PLAIN_WORD).join(" ").replace(/[,.:]+$/, "").slice(0, LONGEST_SIGNATURE).toLowerCase();
var failureSignature = (errorText) => plainWordsOf(wordsOfFirstLine(errorText));
var errorLineWords = (line) => plainWordsOf(withoutKeptSecrets(wordsOfFirstLine(line)));
var SHELL_TOOLS = ["run_command", "run_shell_command", "Bash", "PowerShell"];
var isShellTool = (tool) => SHELL_TOOLS.includes(tool);
var SKILL_PATH_PATTERN = /(?:^|[\\/])(?:plugins[\\/]([^\\/]+)[\\/])?skills[\\/]([^\\/]+)[\\/]SKILL\.md$/i;
var skillFromPath = (filePath) => {
  const match = SKILL_PATH_PATTERN.exec(filePath);
  if (!match) return void 0;
  const [, plugin, skill] = match;
  if (!skill) return void 0;
  return plugin ? `${plugin}:${skill}` : skill;
};
var projectSlug = (cwd) => cwd.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
var dayOf = (at) => at.slice(0, 10);
var eventLines = (events) => events.map((event) => `${JSON.stringify(event)}
`).join("");

// plugins/quartermaster/core/node-fs.ts
import { dirname, join } from "node:path";

// plugins/quartermaster/core/detectors.ts
var DAY_MS = 24 * 60 * 60 * 1e3;

// plugins/quartermaster/core/proposals.ts
var DAY_MS2 = 24 * 60 * 60 * 1e3;

// plugins/quartermaster/core/impressions.ts
var DAY_MS3 = 24 * 60 * 60 * 1e3;

// plugins/quartermaster/core/store.ts
var quartermasterDirectory = (cwd) => `${cwd}/.agents/quartermaster`;
var projectEventsDirectory = (cwd) => `${quartermasterDirectory(cwd)}/events`;
var dayFileName = (day, session) => `${day}.${session}.jsonl`;

// plugins/quartermaster/core/node-fs.ts
var defaultEventsDirectory = (cwd, pluginData) => {
  const data = pluginData?.trim();
  if (data) return join(data, "events", projectSlug(cwd) || "default");
  return projectEventsDirectory(cwd);
};

// plugins/quartermaster/core/shell-failure.ts
var FINISHED_HEREDOC = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g;
var UNFINISHED_HEREDOC = /<<(?!<)[\s\S]*$/;
var REDIRECT_TO_DESCRIPTOR = /\d*[<>]&\d*-?|&>>?/g;
var CHAIN_SPLIT = /(&&|\|\||[|;&\n])/;
var GROUPING = /[(){}]/g;
var KEYWORD_OPENING_A_COMMAND = /(^|[;&|\n]\s*)(?:if|while|until|then|else|elif|do|time|!)\s+/g;
var KEYWORD_CLOSING_A_BLOCK = /(^|[;&|\n]\s*)(?:fi|done|esac)\b/g;
var REPEATED_SEPARATORS = /[;\n](?:[ \t]*[;\n])+/g;
var PARSED_AT_MOST = 4e3;
var TRAILING_SEPARATORS = /[\s;&|]+$/;
var EXIT_CODE_LINE = /^(?:Exit code|exit status) (\d+)[^\S\n]*\n?/i;
var CD_REPORTING_ITSELF = /(^|\s)cd: /;
var REJECTED_BY_PERSON = /^(?:the user doesn.t want to|the user rejected|user denied|\[request interrupted by user)/i;
var CUT_SHORT = /^\[(?:tool call|request) interrupted\b/i;
var BRACKET_TEST = /^\[\[?\s/;
var PATH_SEPARATOR = /[\\/]/;
var PLAIN_FILE_NAME = /^[\w.-]{1,24}$/;
var ENVIRONMENT_ASSIGNMENT2 = /^[A-Za-z_]\w*=/;
var BANNER_LINE = /^(?:>|TAP version\b|\w+=)/i;
var EXIT_ONE_IS_AN_ANSWER = /* @__PURE__ */ new Set(["grep", "rg", "diff", "test"]);
var EXIT_ONE_IS_AN_ANSWER_WITH_SUBCOMMAND = "git diff";
var CANNOT_FAIL_ON_ITS_OWN = /* @__PURE__ */ new Set(["echo", "printf", "true", ":"]);
var wasRejectedByPerson = (errorText) => REJECTED_BY_PERSON.test(errorText.trim());
var firstLineOf = (text) => text.trim().split("\n")[0] ?? "";
var wasCutShort = (errorText) => CUT_SHORT.test(firstLineOf(errorText));
var exitCodeOf = (errorText) => {
  const digits = EXIT_CODE_LINE.exec(errorText)?.[1];
  return digits === void 0 ? void 0 : Number(digits);
};
var errorTextWithoutExitCode = (errorText) => errorText.replace(EXIT_CODE_LINE, "");
var ERROR_OF_THE_ENVIRONMENT = /command not found|is not recognized as|permission denied|access is denied|access to the path|operation not permitted|no such file or directory|cannot find path|not a git repository|cannot find module|cannot find package|no module named|address already in use|connection refused|could not connect to server|could not resolve host|connection timed out|operation timed out|authentication failed|not logged in|unknown option|unrecognized option|\b(?:EACCES|EPERM|ENOENT|EADDRINUSE|ECONNREFUSED|ETIMEDOUT|ERR_MODULE_NOT_FOUND)\b/i;
var NEVER_THE_ERROR_LINE = /^\s*(?:#|ok\b|not ok\b|fail\b|[✓✔√×✖✗→●❯]|\d+\s*\||throw\b|at\s)/i;
var COLOUR_CODE = /\u001b?\[[\d;]*m/g;
var withoutColourCodes = (text) => text.replace(COLOUR_CODE, "");
var isAnErrorOfTheEnvironment = (line) => ERROR_OF_THE_ENVIRONMENT.test(withoutQuotedStrings(line)) && !NEVER_THE_ERROR_LINE.test(line) && !BANNER_LINE.test(line.trim());
var errorWordsOf = (errorText) => errorLineWords(withoutColourCodes(errorTextWithoutExitCode(errorText)).split("\n").find(isAnErrorOfTheEnvironment) ?? "");
var withoutHeredocBodies = (command) => command.replace(FINISHED_HEREDOC, "$3").replace(UNFINISHED_HEREDOC, "");
var commandPieces = (command) => withoutQuotedStrings(withoutHeredocBodies(command.slice(0, PARSED_AT_MOST))).replace(REDIRECT_TO_DESCRIPTOR, " ").replace(GROUPING, " ").replace(KEYWORD_OPENING_A_COMMAND, "$1").replace(KEYWORD_CLOSING_A_BLOCK, "$1").replace(REPEATED_SEPARATORS, ";").replace(TRAILING_SEPARATORS, "").split(CHAIN_SPLIT);
var lastAndRun = (pieces) => {
  const fromTheEnd = [pieces[pieces.length - 1] ?? ""];
  for (let at = pieces.length - 2; at >= 1 && pieces[at] === "&&"; at -= 2) fromTheEnd.push(pieces[at - 1] ?? "");
  return fromTheEnd.reverse();
};
var commandsThatCouldHaveFailed = (command) => lastAndRun(commandPieces(command)).map((piece) => piece.trim());
var firstWordOf = (text) => text.split(" ")[0] ?? "";
var scriptNameOf = (piece) => {
  const word = piece.split(/\s+/).find((candidate) => !ENVIRONMENT_ASSIGNMENT2.test(candidate)) ?? "";
  const lastPart = PATH_SEPARATOR.test(word) ? word.split(PATH_SEPARATOR).pop() ?? "" : "";
  return PLAIN_FILE_NAME.test(lastPart) ? lastPart.toLowerCase() : "";
};
var nameOf = (piece) => {
  if (BRACKET_TEST.test(piece)) return "test";
  return scriptNameOf(piece) || commandPrefix(piece);
};
var isExitOneAnAnswer = (name) => EXIT_ONE_IS_AN_ANSWER.has(firstWordOf(name)) || name === EXIT_ONE_IS_AN_ANSWER_WITH_SUBCOMMAND;
var cannotFailOnItsOwn = (piece) => CANNOT_FAIL_ON_ITS_OWN.has(firstWordOf(nameOf(piece))) || piece === ":";
var isAnAnswerPiece = (piece) => isExitOneAnAnswer(nameOf(piece));
var isChangeDirectory = (piece) => firstWordOf(nameOf(piece)) === "cd";
var lastIndexOf = (pieces, test) => pieces.map(test).lastIndexOf(true);
var exitOneWasAnAnswer = (pieces) => {
  const answerAt = lastIndexOf(pieces, isAnAnswerPiece);
  return answerAt >= 0 && pieces.slice(answerAt + 1).every(cannotFailOnItsOwn);
};
var changeDirectoryThatFailed = (pieces, errorText) => CD_REPORTING_ITSELF.test(errorText) ? pieces.find(isChangeDirectory) : void 0;
var silentExitOne = (pieces, errorText) => exitCodeOf(errorText) === 1 && errorTextWithoutExitCode(errorText).trim() === "" ? pieces.find(isAnAnswerPiece) : void 0;
var lastThatCanFail = (pieces) => pieces.findLast((piece) => !cannotFailOnItsOwn(piece)) ?? pieces[pieces.length - 1] ?? "";
var pieceThatFailed = (pieces, errorText) => changeDirectoryThatFailed(pieces, errorText) ?? silentExitOne(pieces, errorText) ?? lastThatCanFail(pieces);
var failedCommandName = (command, errorText) => {
  const pieces = commandsThatCouldHaveFailed(command);
  if (exitCodeOf(errorText) === 1 && exitOneWasAnAnswer(pieces)) return void 0;
  const name = nameOf(pieceThatFailed(pieces, errorText));
  return exitCodeOf(errorText) === 1 && isExitOneAnAnswer(name) ? void 0 : name;
};

// plugins/quartermaster/core/sensing.ts
var shellPrefixOf = (command) => typeof command === "string" ? commandPrefix(command) : "";
var commandFromArgs = (args) => {
  if (typeof args !== "object" || args === null) return void 0;
  const record = args;
  for (const key of ["CommandLine", "command", "cmd"]) {
    if (typeof record[key] === "string") return record[key];
  }
  return void 0;
};
var pathFromArgs = (args) => {
  if (typeof args !== "object" || args === null) return void 0;
  const record = args;
  for (const key of ["Path", "path", "AbsolutePath", "file_path"]) {
    if (typeof record[key] === "string") return record[key];
  }
  return void 0;
};
var typedShellEvents = (commandText, at) => {
  const prefix = shellPrefixOf(commandText);
  return prefix === "" ? [] : [{ kind: "typed", at, prefix }];
};
var shellFailureEvents = (outcome, at) => {
  const command = typeof outcome.command === "string" ? outcome.command : "";
  const signature = failedCommandName(command, outcome.errorText);
  return signature === void 0 ? [] : [{ kind: "failure", at, tool: outcome.tool, signature, error: errorWordsOf(outcome.errorText) }];
};
var failureEventsOf = (outcome, at) => {
  if (!outcome.isError || wasRejectedByPerson(outcome.errorText) || wasCutShort(outcome.errorText)) return [];
  if (isShellTool(outcome.tool)) return shellFailureEvents(outcome, at);
  return [{ kind: "failure", at, tool: outcome.tool, signature: failureSignature(outcome.errorText) }];
};
var toolCallEvents = (outcome, at, verdict) => {
  if (verdict === "denied") return [];
  if (verdict === "nobody-to-ask" && outcome.isError) return [denialEvent(outcome.tool, { command: outcome.command }, at)];
  return failureEventsOf(outcome, at);
};
var denialEvent = (tool, input, at) => ({
  kind: "denial",
  at,
  tool,
  target: isShellTool(tool) ? shellPrefixOf(commandFromArgs(input)) : tool
});
var PERMISSION_DENIED_TOOL_ERROR = /\b(?:permission denied by policy|denied by rule|blocked by hook|not permitted by policy)\b/i;
var eventsFromPostToolUse = (tool, args, errorText, at) => {
  const events = [];
  const isError = typeof errorText === "string" && errorText.trim() !== "";
  const command = commandFromArgs(args);
  if (tool === "read_file" || tool === "view_file") {
    const filePath = pathFromArgs(args);
    const skill = filePath ? skillFromPath(filePath) : void 0;
    if (skill && !isError) {
      events.push({ kind: "skill", at, skill });
    }
  }
  if (isShellTool(tool) && command && !isError) {
    events.push(...typedShellEvents(command, at));
  }
  if (isError) {
    if (PERMISSION_DENIED_TOOL_ERROR.test(errorText)) {
      events.push(denialEvent(tool, args, at));
    } else {
      events.push(...toolCallEvents({ tool, command, isError: true, errorText }, at));
    }
  }
  return events;
};

// plugins/quartermaster/hooks/post-tool-use.ts
var SELF_IGNORE = `# Quartermaster's records stay personal until a team chooses to share them.
# Delete this file to commit them.
*
`;
function sessionKeyOf(conversationId) {
  const cleaned = (conversationId ?? "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 12).toLowerCase();
  return cleaned || "session";
}
function handlePostToolUse(payload, options) {
  const tool = payload.toolCall?.name;
  const cwd = payload.cwd || payload.workspacePaths?.[0];
  if (!tool || !cwd || !existsSync(cwd)) return 0;
  const now = options?.now ?? /* @__PURE__ */ new Date();
  const at = now.toISOString();
  const events = eventsFromPostToolUse(tool, payload.toolCall?.args, payload.error, at);
  if (events.length === 0) return 0;
  const pluginData = options?.pluginData ?? process.env.PLUGIN_DATA;
  const eventsDir = defaultEventsDirectory(cwd, pluginData);
  mkdirSync(eventsDir, { recursive: true });
  const qmDir = quartermasterDirectory(cwd);
  if (eventsDir.startsWith(`${qmDir}/`) || eventsDir === qmDir) {
    const ignorePath = join2(qmDir, ".gitignore");
    if (!existsSync(ignorePath)) writeFileSync(ignorePath, SELF_IGNORE, "utf8");
  }
  const filePath = join2(eventsDir, dayFileName(dayOf(at), sessionKeyOf(payload.conversationId)));
  appendFileSync(filePath, eventLines(events), "utf8");
  return events.length;
}
function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", () => resolve(""));
  });
}
async function main() {
  try {
    const raw = await readStdin();
    if (raw.trim() !== "") {
      const payload = JSON.parse(raw);
      handlePostToolUse(payload);
    }
  } catch {
  }
  process.stdout.write("{}\n");
}
var isMain = process.argv[1]?.endsWith("post-tool-use.mjs") || process.argv[1]?.endsWith("post-tool-use.ts");
if (isMain) {
  await main();
}
export {
  handlePostToolUse,
  sessionKeyOf
};
