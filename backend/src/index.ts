import { loadConfig } from "./config.js";
import { buildServer } from "./server.js";

const config = loadConfig();
const app = await buildServer({ config });

try {
  const address = await app.listen({ port: config.PORT, host: config.HOST });
  app.log.info(`baby-stool-analyzer backend listening on ${address} (engine: ${config.engine})`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
