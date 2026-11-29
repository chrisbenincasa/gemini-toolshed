import { commandPrefix, errorLineWords, withoutQuotedStrings } from './events.ts'

const FINISHED_HEREDOC = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g
const UNFINISHED_HEREDOC = /<<(?!<)[\s\S]*$/
const REDIRECT_TO_DESCRIPTOR = /\d*[<>]&\d*-?|&>>?/g
const CHAIN_SPLIT = /(&&|\|\||[|;&\n])/
const GROUPING = /[(){}]/g
const KEYWORD_OPENING_A_COMMAND = /(^|[;&|\n]\s*)(?:if|while|until|then|else|elif|do|time|!)\s+/g
const KEYWORD_CLOSING_A_BLOCK = /(^|[;&|\n]\s*)(?:fi|done|esac)\b/g
const REPEATED_SEPARATORS = /[;\n](?:[ \t]*[;\n])+/g
const PARSED_AT_MOST = 4_000
const TRAILING_SEPARATORS = /[\s;&|]+$/
const EXIT_CODE_LINE = /^(?:Exit code|exit status) (\d+)[^\S\n]*\n?/i
const CD_REPORTING_ITSELF = /(^|\s)cd: /
const REJECTED_BY_PERSON = /^(?:the user doesn.t want to|the user rejected|user denied|\[request interrupted by user)/i
const CUT_SHORT = /^\[(?:tool call|request) interrupted\b/i
const BRACKET_TEST = /^\[\[?\s/
const PATH_SEPARATOR = /[\\/]/
const PLAIN_FILE_NAME = /^[\w.-]{1,24}$/
const ENVIRONMENT_ASSIGNMENT = /^[A-Za-z_]\w*=/
const BANNER_LINE = /^(?:>|TAP version\b|\w+=)/i

const EXIT_ONE_IS_AN_ANSWER = new Set(['grep', 'rg', 'diff', 'test'])
const EXIT_ONE_IS_AN_ANSWER_WITH_SUBCOMMAND = 'git diff'
const CANNOT_FAIL_ON_ITS_OWN = new Set(['echo', 'printf', 'true', ':'])

export const wasRejectedByPerson = (errorText: string): boolean => REJECTED_BY_PERSON.test(errorText.trim())

const firstLineOf = (text: string): string => text.trim().split('\n')[0] ?? ''

export const wasCutShort = (errorText: string): boolean => CUT_SHORT.test(firstLineOf(errorText))

const exitCodeOf = (errorText: string): number | undefined => {
  const digits = EXIT_CODE_LINE.exec(errorText)?.[1]

  return digits === undefined ? undefined : Number(digits)
}

export const errorTextWithoutExitCode = (errorText: string): string => errorText.replace(EXIT_CODE_LINE, '')

const ERROR_OF_THE_ENVIRONMENT =
  /command not found|is not recognized as|permission denied|access is denied|access to the path|operation not permitted|no such file or directory|cannot find path|not a git repository|cannot find module|cannot find package|no module named|address already in use|connection refused|could not connect to server|could not resolve host|connection timed out|operation timed out|authentication failed|not logged in|unknown option|unrecognized option|\b(?:EACCES|EPERM|ENOENT|EADDRINUSE|ECONNREFUSED|ETIMEDOUT|ERR_MODULE_NOT_FOUND)\b/i

const NEVER_THE_ERROR_LINE = /^\s*(?:#|ok\b|not ok\b|fail\b|[✓✔√×✖✗→●❯]|\d+\s*\||throw\b|at\s)/i

const COLOUR_CODE = /\u001b?\[[\d;]*m/g

const withoutColourCodes = (text: string): string => text.replace(COLOUR_CODE, '')

const isAnErrorOfTheEnvironment = (line: string): boolean =>
  ERROR_OF_THE_ENVIRONMENT.test(withoutQuotedStrings(line)) && !NEVER_THE_ERROR_LINE.test(line) && !BANNER_LINE.test(line.trim())

export const errorWordsOf = (errorText: string): string =>
  errorLineWords(withoutColourCodes(errorTextWithoutExitCode(errorText)).split('\n').find(isAnErrorOfTheEnvironment) ?? '')

const withoutHeredocBodies = (command: string): string =>
  command.replace(FINISHED_HEREDOC, '$3').replace(UNFINISHED_HEREDOC, '')

const commandPieces = (command: string): string[] =>
  withoutQuotedStrings(withoutHeredocBodies(command.slice(0, PARSED_AT_MOST)))
    .replace(REDIRECT_TO_DESCRIPTOR, ' ')
    .replace(GROUPING, ' ')
    .replace(KEYWORD_OPENING_A_COMMAND, '$1')
    .replace(KEYWORD_CLOSING_A_BLOCK, '$1')
    .replace(REPEATED_SEPARATORS, ';')
    .replace(TRAILING_SEPARATORS, '')
    .split(CHAIN_SPLIT)

const lastAndRun = (pieces: readonly string[]): string[] => {
  const fromTheEnd = [pieces[pieces.length - 1] ?? '']
  for (let at = pieces.length - 2; at >= 1 && pieces[at] === '&&'; at -= 2) fromTheEnd.push(pieces[at - 1] ?? '')

  return fromTheEnd.reverse()
}

export const commandsThatCouldHaveFailed = (command: string): string[] =>
  lastAndRun(commandPieces(command)).map(piece => piece.trim())

const firstWordOf = (text: string): string => text.split(' ')[0] ?? ''

const scriptNameOf = (piece: string): string => {
  const word = piece.split(/\s+/).find(candidate => !ENVIRONMENT_ASSIGNMENT.test(candidate)) ?? ''
  const lastPart = PATH_SEPARATOR.test(word) ? (word.split(PATH_SEPARATOR).pop() ?? '') : ''

  return PLAIN_FILE_NAME.test(lastPart) ? lastPart.toLowerCase() : ''
}

const nameOf = (piece: string): string => {
  if (BRACKET_TEST.test(piece)) return 'test'

  return scriptNameOf(piece) || commandPrefix(piece)
}

const isExitOneAnAnswer = (name: string): boolean =>
  EXIT_ONE_IS_AN_ANSWER.has(firstWordOf(name)) || name === EXIT_ONE_IS_AN_ANSWER_WITH_SUBCOMMAND

const cannotFailOnItsOwn = (piece: string): boolean =>
  CANNOT_FAIL_ON_ITS_OWN.has(firstWordOf(nameOf(piece))) || piece === ':'

const isAnAnswerPiece = (piece: string): boolean => isExitOneAnAnswer(nameOf(piece))

const isChangeDirectory = (piece: string): boolean => firstWordOf(nameOf(piece)) === 'cd'

const lastIndexOf = (pieces: readonly string[], test: (piece: string) => boolean): number =>
  pieces.map(test).lastIndexOf(true)

const exitOneWasAnAnswer = (pieces: readonly string[]): boolean => {
  const answerAt = lastIndexOf(pieces, isAnAnswerPiece)

  return answerAt >= 0 && pieces.slice(answerAt + 1).every(cannotFailOnItsOwn)
}

const changeDirectoryThatFailed = (pieces: readonly string[], errorText: string): string | undefined =>
  CD_REPORTING_ITSELF.test(errorText) ? pieces.find(isChangeDirectory) : undefined

const silentExitOne = (pieces: readonly string[], errorText: string): string | undefined =>
  exitCodeOf(errorText) === 1 && errorTextWithoutExitCode(errorText).trim() === '' ? pieces.find(isAnAnswerPiece) : undefined

const lastThatCanFail = (pieces: readonly string[]): string =>
  pieces.findLast(piece => !cannotFailOnItsOwn(piece)) ?? pieces[pieces.length - 1] ?? ''

const pieceThatFailed = (pieces: readonly string[], errorText: string): string =>
  changeDirectoryThatFailed(pieces, errorText) ?? silentExitOne(pieces, errorText) ?? lastThatCanFail(pieces)

export const failedCommandName = (command: string, errorText: string): string | undefined => {
  const pieces = commandsThatCouldHaveFailed(command)
  if (exitCodeOf(errorText) === 1 && exitOneWasAnAnswer(pieces)) return undefined
  const name = nameOf(pieceThatFailed(pieces, errorText))

  return exitCodeOf(errorText) === 1 && isExitOneAnAnswer(name) ? undefined : name
}
