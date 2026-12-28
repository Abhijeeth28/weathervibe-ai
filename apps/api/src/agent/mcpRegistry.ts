import fs from "node:fs";
import path from "node:path";
import { MultiServerMCPClient } from "@langchain/mcp-adapters";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { config, REPO_ROOT } from "../config.js";

function resolveMcpEntry(pkgName: string): { command: string; args: string[] } {
  const distPath = path.join(REPO_ROOT, "packages", pkgName, "dist", "index.js");
  if (fs.existsSync(distPath)) {
    return { command: process.execPath, args: [distPath] };
  }
  const srcPath = path.join(REPO_ROOT, "packages", pkgName, "src", "index.ts");
  const tsxBin = path.join(REPO_ROOT, "node_modules", ".bin", "tsx");
  if (fs.existsSync(tsxBin)) {
    return { command: tsxBin, args: [srcPath] };
  }
  return { command: "npx", args: ["tsx", srcPath] };
}

function extractTextFromMcpResult(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    const texts = raw
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "text" in item) {
          return String((item as { text: unknown }).text);
        }
        return JSON.stringify(item);
      })
      .filter(Boolean);
    return texts.join("\n");
  }
  if (raw && typeof raw === "object" && "content" in raw) {
    return extractTextFromMcpResult((raw as { content: unknown }).content);
  }
  return JSON.stringify(raw);
}

/**
 * Manages connections to the Weather MCP and Spotify MCP servers via @langchain/mcp-adapters.
 */
export class McpRegistry {
  private client: MultiServerMCPClient | null = null;
  private toolsByName = new Map<string, StructuredToolInterface>();
  private initPromise: Promise<void> | null = null;

  async init(): Promise<void> {
    if (this.client) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const weatherEntry = resolveMcpEntry("mcp-weather");
      const spotifyEntry = resolveMcpEntry("mcp-spotify");

      const sharedEnv: Record<string, string> = {};
      for (const [k, v] of Object.entries(process.env)) {
        if (typeof v === "string") sharedEnv[k] = v;
      }
      sharedEnv.SPOTIFY_CLIENT_ID = config.spotifyClientId;
      sharedEnv.SPOTIFY_CLIENT_SECRET = config.spotifyClientSecret;
      sharedEnv.SPOTIFY_TOKEN_FILE = config.spotifyTokenFile;
      if (config.lastFmApiKey) {
        sharedEnv.LASTFM_API_KEY = config.lastFmApiKey;
      }

      const client = new MultiServerMCPClient({
        prefixToolNameWithServerName: false,
        mcpServers: {
          weather: {
            transport: "stdio",
            command: weatherEntry.command,
            args: weatherEntry.args,
            env: sharedEnv,
          },
          spotify: {
            transport: "stdio",
            command: spotifyEntry.command,
            args: spotifyEntry.args,
            env: sharedEnv,
          },
        },
      });

      const tools = await client.getTools();
      this.toolsByName.clear();
      for (const tool of tools) {
        this.toolsByName.set(tool.name, tool);
      }
      this.client = client;
      console.log(
        `[mcpRegistry] Connected MCP tools (${tools.length}): ${tools.map((t) => t.name).join(", ")}`
      );
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  getToolNames(): string[] {
    return Array.from(this.toolsByName.keys());
  }

  private findTool(name: string): StructuredToolInterface {
    const exact = this.toolsByName.get(name);
    if (exact) return exact;

    for (const [key, tool] of this.toolsByName.entries()) {
      if (key.endsWith(`_${name}`) || key.endsWith(`__${name}`)) {
        return tool;
      }
    }
    throw new Error(
      `MCP tool "${name}" not found. Loaded tools: ${Array.from(this.toolsByName.keys()).join(", ")}`
    );
  }

  async callTool<T>(name: string, args: Record<string, unknown>): Promise<T> {
    await this.init();
    const tool = this.findTool(name);
    const raw = await tool.invoke(args);
    const text = extractTextFromMcpResult(raw);

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`MCP tool "${name}" returned non-JSON payload: ${text.slice(0, 200)}`);
    }

    if (parsed && typeof parsed === "object" && "error" in parsed) {
      throw new Error(String((parsed as { error: unknown }).error));
    }

    return parsed as T;
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.toolsByName.clear();
      this.initPromise = null;
    }
  }
}

export const mcpRegistry = new McpRegistry();
