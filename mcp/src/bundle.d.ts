// The type of what bundle-samples.ts writes. See index.ts.
declare module "mcp-bundle" {
  const bundle: import("./bundle-types.ts").Bundle;
  export default bundle;
}
