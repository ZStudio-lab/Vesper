import { McpServerConfig, McpServerState, McpToolInfo } from '../../shared/types';

// Dynamic imports resolved at runtime from @modelcontextprotocol/sdk
type SdkClient = {
  connect: (transport: unknown) => Promise<void>;
  close: () => Promise<void>;
  listTools: () => Promise<{ tools?: Array<{ name: string; description?: string; inputSchema?: Record<string, unknown> }> }>;
  callTool: (params: { name: string; arguments?: Record<string, unknown> }) => Promise<{
    content?: Array<{ type: string; text?: string; [k: string]: unknown }>;
    isError?: boolean;
  }>;
};

interface ConnectedClient {
  config: McpServerConfig;
  client: SdkClient;
  state: McpServerState;
}

export class McpManager {
  private clients = new Map<string, ConnectedClient>();
  private states = new Map<string, McpServerState>();
  private onStateChange: (states: McpServerState[]) => void;
  private connectPromises = new Map<string, Promise<McpServerState>>();
  private generations = new Map<string, number>();

  constructor(onStateChange: (states: McpServerState[]) => void) {
    this.onStateChange = onStateChange;
  }

  private bumpGeneration(name: string): number {
    const next = (this.generations.get(name) || 0) + 1;
    this.generations.set(name, next);
    return next;
  }

  private isCurrentGeneration(name: string, generation: number): boolean {
    return (this.generations.get(name) || 0) === generation;
  }

  public syncConfigs(configs: McpServerConfig[]) {
    const names = new Set(configs.map((c) => c.name));
    for (const name of new Set([...this.clients.keys(), ...this.connectPromises.keys(), ...this.states.keys()])) {
      if (!names.has(name)) {
        this.bumpGeneration(name);
        this.connectPromises.delete(name);
        if (this.clients.has(name)) void this.disconnect(name);
      }
    }
    for (const cfg of configs) {
      if (!this.states.has(cfg.name)) {
        this.states.set(cfg.name, {
          name: cfg.name,
          status: 'disconnected',
          tools: [],
        });
      }
      if (!cfg.enabled && (this.clients.has(cfg.name) || this.connectPromises.has(cfg.name))) {
        void this.disconnect(cfg.name);
      }
    }
    for (const [name] of this.states) {
      if (!names.has(name)) {
        this.states.delete(name);
      }
    }
    this.emit();
  }

  public async connectAllEnabled(configs: McpServerConfig[]) {
    this.syncConfigs(configs);
    await Promise.all(
      configs.filter((c) => c.enabled).map((c) => this.connect(c).catch(() => undefined))
    );
  }

  public getStates(): McpServerState[] {
    return [...this.states.values()];
  }

  public getToolsForServers(serverNames: string[]): McpToolInfo[] {
    const allowed = new Set(serverNames);
    const all: McpToolInfo[] = [];
    for (const [name, state] of this.states) {
      if (allowed.has(name) && state.status === 'connected') {
        all.push(...state.tools);
      }
    }
    return all;
  }

  private emit() {
    this.onStateChange(this.getStates());
  }

  public connect(config: McpServerConfig): Promise<McpServerState> {
    const inFlight = this.connectPromises.get(config.name);
    if (inFlight) return inFlight;
    const promise = this.doConnect(config).finally(() => {
      if (this.connectPromises.get(config.name) === promise) {
        this.connectPromises.delete(config.name);
      }
    });
    this.connectPromises.set(config.name, promise);
    return promise;
  }

  private async doConnect(config: McpServerConfig): Promise<McpServerState> {
    const generation = this.bumpGeneration(config.name);

    const previous = this.clients.get(config.name);
    if (previous) {
      this.clients.delete(config.name);
      try {
        await previous.client.close();
      } catch {
        // Ignore close error
      }
    }

    this.states.set(config.name, { name: config.name, status: 'connecting', tools: [] });
    this.emit();

    let client: SdkClient | null = null;
    try {
      const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
      let transport: unknown;

      if (config.transport === 'stdio') {
        if (!config.command) throw new Error('Missing command for stdio MCP server');
        const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
        transport = new StdioClientTransport({
          command: config.command,
          args: config.args || [],
          env: {
            ...process.env,
            ...(config.env || {}),
          } as Record<string, string>,
        });
      } else if (config.transport === 'http') {
        if (!config.url) throw new Error('Missing URL for Streamable HTTP MCP server');
        const { StreamableHTTPClientTransport } = await import(
          '@modelcontextprotocol/sdk/client/streamableHttp.js'
        );
        transport = new StreamableHTTPClientTransport(new URL(config.url), {
          requestInit: config.headers ? { headers: config.headers } : undefined,
        });
      } else {
        if (!config.url) throw new Error('Missing URL for SSE MCP server');
        const { SSEClientTransport } = await import('@modelcontextprotocol/sdk/client/sse.js');
        transport = new SSEClientTransport(new URL(config.url), {
          requestInit: config.headers ? { headers: config.headers } : undefined,
        });
      }

      client = new Client(
        { name: 'vesper-desktop', version: '1.0.0' },
        { capabilities: {} }
      ) as unknown as SdkClient;

      await client.connect(transport);
      if (!this.isCurrentGeneration(config.name, generation)) {
        try {
          await client.close();
        } catch {
          // Ignore close error
        }
        return (
          this.states.get(config.name) || {
            name: config.name,
            status: 'disconnected',
            tools: [],
          }
        );
      }

      const toolsResp = await client.listTools();
      if (!this.isCurrentGeneration(config.name, generation)) {
        try {
          await client.close();
        } catch {
          // Ignore close error
        }
        return (
          this.states.get(config.name) || {
            name: config.name,
            status: 'disconnected',
            tools: [],
          }
        );
      }

      const tools: McpToolInfo[] = (toolsResp.tools || []).map((t) => ({
        serverName: config.name,
        name: t.name,
        description: t.description || '',
        inputSchema: (t.inputSchema as Record<string, unknown>) || { type: 'object', properties: {} },
      }));

      const nextState: McpServerState = {
        name: config.name,
        status: 'connected',
        tools,
      };
      this.clients.set(config.name, { config, client, state: nextState });
      this.states.set(config.name, nextState);
      this.emit();
      return nextState;
    } catch (err) {
      if (client) {
        try {
          await client.close();
        } catch {
          // Ignore close error
        }
      }
      if (!this.isCurrentGeneration(config.name, generation)) {
        return (
          this.states.get(config.name) || {
            name: config.name,
            status: 'disconnected',
            tools: [],
          }
        );
      }
      const msg = err instanceof Error ? err.message : String(err);
      const errState: McpServerState = {
        name: config.name,
        status: 'error',
        error: msg,
        tools: [],
      };
      this.states.set(config.name, errState);
      this.emit();
      return errState;
    }
  }

  public async disconnect(name: string): Promise<void> {
    this.bumpGeneration(name);
    this.connectPromises.delete(name);
    const entry = this.clients.get(name);
    if (entry) {
      this.clients.delete(name);
      try {
        await entry.client.close();
      } catch {
        // Ignore close error
      }
    }
    if (this.states.has(name) || entry) {
      this.states.set(name, { name, status: 'disconnected', tools: [] });
      this.emit();
    }
  }

  public async disconnectAll(): Promise<void> {
    const names = new Set([
      ...this.clients.keys(),
      ...this.connectPromises.keys(),
      ...this.states.keys(),
    ]);
    await Promise.all([...names].map((k) => this.disconnect(k)));
  }

  public async callTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<{ result: string; isError: boolean }> {
    const entry = this.clients.get(serverName);
    if (!entry) {
      return { result: `MCP server "${serverName}" is not connected.`, isError: true };
    }
    try {
      const resp = await entry.client.callTool({ name: toolName, arguments: args });
      const text = (resp.content || [])
        .map((item) => {
          if (item.type === 'text' && typeof item.text === 'string') return item.text;
          return JSON.stringify(item);
        })
        .join('\n');
      return {
        result: text || '(empty tool output)',
        isError: Boolean(resp.isError),
      };
    } catch (err) {
      return {
        result: err instanceof Error ? err.message : String(err),
        isError: true,
      };
    }
  }
}
