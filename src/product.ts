// Every name the product goes by, in one place, so a rename is one edit.

/** The npm package, the bin and the MCP server identity. */
export const PRODUCT_ID = "artificialselection";
export const PRODUCT_NAME = "Artificial Selection";

/** Everything the review page asks the server for lives under this path; the rest of the URL space is the page. */
export const API_PREFIX = "/__selection";
/** A custom header on every write forces a browser preflight, so another site's page cannot write judgments. */
export const WRITE_HEADER = "x-artificialselection";

export const ROOT_ENVIRONMENT_VARIABLE = "ARTIFICIAL_SELECTION_ROOT";
export const PORT_ENVIRONMENT_VARIABLE = "ARTIFICIAL_SELECTION_PORT";
export const DEFAULT_PORT = 5174;
