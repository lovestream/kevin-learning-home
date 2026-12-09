declare module "virtual:world-catalog" {
  const catalog: import("../../../packages/world/catalog.ts").WorldCatalog;
  export default catalog;
}

declare module "virtual:world-search" {
  const index: ReturnType<
    typeof import("../../../packages/world/catalog.ts").buildWorldSearch
  >;
  export default index;
}

declare module "virtual:world-archive" {
  const archive: ReturnType<
    typeof import("../../../packages/world/release.ts").readWorldArchive
  >;
  export default archive;
}
