import { defineConfig } from "vite";
import { worldPublicCatalog } from "../preview/world/vite.ts";
export default defineConfig({plugins:[worldPublicCatalog()],root:new URL(".",import.meta.url).pathname,build:{outDir:"dist",emptyOutDir:true,assetsDir:"family-assets",manifest:true}});
