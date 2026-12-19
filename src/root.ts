import { accessSync, constants, existsSync, statSync } from "node:fs";
import { parse, resolve } from "node:path";
import { DEFAULT_PORT, PORT_ENVIRONMENT_VARIABLE, PRODUCT_ID, ROOT_ENVIRONMENT_VARIABLE } from "./product.js";
import { SESSION_PATHS } from "./session/contract.js";
import { fail, ok, type Result } from "./session/result.js";

// Where sessions live and which port the review page prefers, from the command line, the environment, or the
// directory the server was started in. Desktop hosts start servers with no project directory, so an unusable
// root is reported with how to set one.

// === TYPES ===

export interface ServerSettings {
  /** Sessions are at <rootDirectory>/selection/<session>/. Unusable roots carry the reason instead. */
  root: Result<string>;
  preferredPort: number;
}

// === PUBLIC API ===

/** --root and --port win over the environment variables, which win over the working directory and the default port. */
export function readServerSettings(
  argumentList: string[],
  environment: NodeJS.ProcessEnv,
  workingDirectory: string,
): ServerSettings {
  const explicitRoot = readOption(argumentList, "--root") ?? nonEmpty(environment[ROOT_ENVIRONMENT_VARIABLE]);
  const port = Number(
    readOption(argumentList, "--port") ?? nonEmpty(environment[PORT_ENVIRONMENT_VARIABLE]) ?? Number.NaN,
  );
  return {
    root: checkRoot(resolve(workingDirectory, explicitRoot ?? "."), explicitRoot !== undefined),
    preferredPort: Number.isInteger(port) && port >= 0 && port <= 65535 ? port : DEFAULT_PORT,
  };
}

// === PRIVATE HELPERS ===

function checkRoot(directory: string, isExplicit: boolean): Result<string> {
  const howToSet = `Set the sessions root in the MCP server configuration: add the arguments \`--root /path/to/project\` after \`${PRODUCT_ID}\`, or set the environment variable ${ROOT_ENVIRONMENT_VARIABLE}. Sessions are stored in a \`${SESSION_PATHS.root}/\` folder inside it.`;
  const problem = rootProblem(directory, isExplicit);
  return problem ? fail("STUDIO_ROOT_UNUSABLE", `${problem} ${howToSet}`) : ok(directory);
}

function rootProblem(directory: string, isExplicit: boolean): string | undefined {
  if (!existsSync(directory) || !statSync(directory).isDirectory()) {
    return `The sessions root ${directory} is not a directory.`;
  }
  if (!isExplicit && directory === parse(directory).root) {
    return `This server was started in ${directory}, with no project directory, so there is nowhere to keep sessions.`;
  }
  try {
    accessSync(directory, constants.W_OK);
  } catch {
    return `The sessions root ${directory} is not writable.`;
  }
  return undefined;
}

function readOption(argumentList: string[], name: string): string | undefined {
  const index = argumentList.indexOf(name);
  const inline = argumentList.find((argument) => argument.startsWith(`${name}=`));
  return inline
    ? nonEmpty(inline.slice(name.length + 1))
    : index >= 0
      ? optionValue(argumentList[index + 1])
      : undefined;
}

/** The token after a flag, unless it is another flag. */
function optionValue(value: string | undefined): string | undefined {
  return value?.startsWith("--") ? undefined : nonEmpty(value);
}

function nonEmpty(value: string | undefined): string | undefined {
  return value && value.trim() !== "" ? value : undefined;
}
