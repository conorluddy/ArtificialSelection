import { McpServer } from "@modelcontextprotocol/server";
import { PRODUCT_ID, PRODUCT_NAME } from "../product.js";
import { SERVER_INSTRUCTIONS } from "./guidance.js";
import { registerTools, type ToolDependencies } from "./tools.js";

/** The MCP server: its identity, the loop in its instructions, and the seven tools. */
export function createMcpServer(version: string, dependencies: ToolDependencies): McpServer {
  const server = new McpServer(
    { name: PRODUCT_ID, title: PRODUCT_NAME, version },
    { instructions: SERVER_INSTRUCTIONS, capabilities: { tools: {} } },
  );
  registerTools(server, dependencies);
  return server;
}
