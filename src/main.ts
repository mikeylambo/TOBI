import { bootProceduralVisualManifest } from "./art/procedural/visualManifest";
import {
  createGameApp,
  createArcadeAssembly,
  createThreeStarterAdapter,
  mountBrowserDevConsole
} from "@slu/web-shell";

const rendererAdapter = createThreeStarterAdapter(document.getElementById("game-canvas") as HTMLCanvasElement);

bootProceduralVisualManifest();

const app = await createGameApp({
  gameId: "tobi",
  gameName: "TOBI",
  version: "0.1.0",
  renderer: rendererAdapter,
  root: document.getElementById("ui")!,
  assemblies: [
    (shell) => createArcadeAssembly({ shell })
  ]
});

if (new URLSearchParams(location.search).get("dev") === "1") {
  mountBrowserDevConsole(app.shell.studio.dev, { title: "TOBI DEV" });
}

console.log("SLU game ready", app);
