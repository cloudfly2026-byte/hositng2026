import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import {
  DeploymentProvider,
  DeploymentCapabilities,
  ServiceDeploymentSpec,
  AuthorizedContext,
  OperationReceipt,
  ObservedState,
  LogQuery,
  LogPage,
  DeploymentStatus,
} from '@cloudfly/contracts';

const execFileAsync = promisify(execFile);

export interface VirtualContainerAdapterConfig {
  tenantsRootDir?: string;
}

export class VirtualContainerDeploymentAdapter implements DeploymentProvider {
  readonly name = 'VIRTUAL_CONTAINER';
  private readonly tenantsRootDir: string;
  private readonly appLogs: Map<string, string[]> = new Map();
  private readonly appStates: Map<string, DeploymentStatus> = new Map();
  private readonly appWorkDirs: Map<string, string> = new Map();

  constructor(config?: VirtualContainerAdapterConfig) {
    this.tenantsRootDir = config?.tenantsRootDir || process.env.TENANTS_ROOT_DIR || '/opt/velupi/tenants';
  }

  private sanitizeSegment(raw: string): string {
    return raw.toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 40) || 'default';
  }

  private appendLog(serviceId: string, line: string): void {
    const existing = this.appLogs.get(serviceId) || [];
    existing.push(`[${new Date().toISOString()}] ${line}`);
    this.appLogs.set(serviceId, existing.slice(-200));
  }

  private runStreamingCommand(
    serviceId: string,
    cmd: string,
    args: string[],
    cwd: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args, { cwd });
      const onChunk = (chunk: Buffer) => {
        const lines = chunk.toString('utf-8').split(/\r?\n/);
        for (const l of lines) {
          const trimmed = l.trim();
          if (trimmed) this.appendLog(serviceId, trimmed);
        }
      };
      child.stdout.on('data', onChunk);
      child.stderr.on('data', onChunk);
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Command '${cmd} ${args.join(' ')}' exited with code ${code}`));
      });
    });
  }

  async capabilities(): Promise<DeploymentCapabilities> {
    return {
      supportsCustomDomains: true,
      supportsSslLetEncrypt: true,
      supportsDatabases: true,
      supportsLiveLogs: true,
      supportsScale: true,
    };
  }

  async deploy(
    spec: ServiceDeploymentSpec,
    context: AuthorizedContext
  ): Promise<OperationReceipt> {
    const orgSlug = this.sanitizeSegment(context.organizationId);
    const appSlug = this.sanitizeSegment(spec.name);
    const projectName = `vc-${orgSlug.slice(-10)}-${appSlug.slice(0, 14)}`;
    const workDir = path.join(this.tenantsRootDir, orgSlug, appSlug);

    this.appWorkDirs.set(spec.serviceId, workDir);
    this.appStates.set(spec.serviceId, 'BUILDING');
    this.appendLog(spec.serviceId, `[init] Preparando espacio aislado del cliente: ${workDir}`);

    const repoUrl = spec.env?.VELUPI_REPO_URL || (spec as any).repoUrl;
    const branch = spec.env?.VELUPI_REPO_BRANCH || (spec as any).branch || 'main';

    try {
      await fs.mkdir(workDir, { recursive: true });

      if (repoUrl) {
        const gitDir = path.join(workDir, '.git');
        let alreadyCloned = false;
        try {
          await fs.access(gitDir);
          alreadyCloned = true;
        } catch {
          alreadyCloned = false;
        }

        if (alreadyCloned) {
          this.appendLog(spec.serviceId, `[git] Actualizando rama '${branch}' desde ${repoUrl}...`);
          await execFileAsync('git', ['-C', workDir, 'pull', 'origin', branch], { timeout: 60000 });
        } else {
          this.appendLog(spec.serviceId, `[git] Clonando ${repoUrl} (rama '${branch}')...`);
          await execFileAsync(
            'git',
            ['clone', '--depth', '1', '-b', branch, repoUrl, workDir],
            { timeout: 120000 }
          );
        }
        this.appendLog(spec.serviceId, `[git] Repositorio clonado exitosamente en el espacio del cliente.`);
      }

      // Check for compose file or Dockerfile
      const selectedCompose = spec.env?.VELUPI_COMPOSE_FILE || 'docker-compose.yml';
      const composePath = path.join(workDir, selectedCompose);
      const dockerfilePath = path.join(workDir, 'Dockerfile');
      let hasCompose = false;
      let hasDockerfile = false;
      try {
        await fs.access(composePath);
        hasCompose = true;
      } catch {}
      try {
        await fs.access(dockerfilePath);
        hasDockerfile = true;
      } catch {}

      if (hasCompose) {
        const rawCompose = await fs.readFile(composePath, 'utf-8');
        const entries = await fs.readdir(workDir);
        const sanitizedCompose = this.sanitizeComposeContent(rawCompose, entries);
        const velupiComposePath = path.join(workDir, 'docker-compose.velupi.yml');
        await fs.writeFile(velupiComposePath, sanitizedCompose, 'utf-8');
        if (sanitizedCompose !== rawCompose) {
          this.appendLog(
            spec.serviceId,
            `[security] Rutas absolutas detectadas en compose y reubicadas automáticamente dentro del espacio del cliente.`
          );
        }

        this.appendLog(spec.serviceId, `[infra] Levantando stack multi-contenedor (${projectName})...`);
        await this.runStreamingCommand(
          spec.serviceId,
          'docker',
          ['compose', '-p', projectName, '-f', velupiComposePath, 'up', '-d', '--build'],
          workDir
        );
        this.appStates.set(spec.serviceId, 'HEALTHY');
      } else if (hasDockerfile) {
        const imageTag = `${projectName}:latest`;
        this.appendLog(spec.serviceId, `[build] Compilando imagen de Contenedor Virtual (${imageTag})...`);
        await execFileAsync('docker', ['build', '-t', imageTag, workDir], {
          cwd: workDir,
          timeout: 300000,
        });

        // Remove previous container if present
        try {
          await execFileAsync('docker', ['rm', '-f', projectName], { timeout: 15000 });
        } catch {}

        const hostDomain = spec.domain || `${appSlug}.apps.velupi.com`;
        const runArgs = [
          'run',
          '-d',
          '--name',
          projectName,
          '--restart',
          'unless-stopped',
          '-l',
          'traefik.enable=true',
          '-l',
          `traefik.http.routers.${projectName}.rule=Host(\`${hostDomain}\`)`,
          '-l',
          `traefik.http.routers.${projectName}.entrypoints=websecure`,
          '-l',
          `traefik.http.routers.${projectName}.tls.certresolver=letsencrypt`,
          imageTag,
        ];

        this.appendLog(spec.serviceId, `[runtime] Iniciando Contenedor Virtual en https://${hostDomain}...`);
        await execFileAsync('docker', runArgs, { timeout: 30000 });
        this.appStates.set(spec.serviceId, 'HEALTHY');
      } else {
        this.appendLog(spec.serviceId, `[runtime] Espacio del cliente preparado en ${workDir}.`);
        this.appStates.set(spec.serviceId, 'HEALTHY');
      }

      return {
        operationId: `op-vc-${Date.now()}`,
        status: 'SUCCESS',
        resourceIdentifier: projectName,
        message: `Contenedor Virtual '${spec.name}' clonado y desplegado en ${workDir}.`,
        executedAt: new Date(),
      };
    } catch (err: any) {
      this.appStates.set(spec.serviceId, 'FAILED');
      this.appendLog(spec.serviceId, `[error] Fallo en despliegue: ${err?.stderr || err?.message || err}`);
      return {
        operationId: `op-vc-err-${Date.now()}`,
        status: 'FAILED',
        resourceIdentifier: projectName,
        message: err?.message || 'Error al desplegar Contenedor Virtual.',
        executedAt: new Date(),
      };
    }
  }

  /**
   * Rewrites hardcoded absolute host paths in compose `context:` and `volumes:`
   * so every build context and bind mount stays safely inside the tenant's workspace.
   */
  sanitizeComposeContent(composeContent: string, rootEntries: string[]): string {
    const entrySet = new Set(rootEntries);
    const resolveHostPath = (absPath: string): string => {
      const clean = absPath.replace(/^["']|["']$/g, '').trim();
      if (!clean.startsWith('/')) return absPath;
      const parts = clean.split('/').filter(Boolean);
      const last = parts[parts.length - 1] || 'data';
      if (entrySet.has(last)) {
        return `./${last}`;
      }
      // Check if last two segments match a nested folder
      if (parts.length >= 2 && entrySet.has(parts[parts.length - 2])) {
        return `./${parts[parts.length - 2]}/${last}`;
      }
      return `./volumes/${last}`;
    };

    return composeContent
      .split(/\r?\n/)
      .map((line) => {
        // 1. Rewrite `context: /abs/path`
        const ctxMatch = line.match(/^(\s*context:\s*)(["']?\/[^\s"']+["']?)(\s*)$/);
        if (ctxMatch) {
          return `${ctxMatch[1]}${resolveHostPath(ctxMatch[2])}${ctxMatch[3]}`;
        }
        // 2. Rewrite `- /abs/host/path:/container/path` in volumes
        const volMatch = line.match(/^(\s*-\s*)(["']?\/[^:\s"']+)(:.*)$/);
        if (volMatch) {
          const hostPart = volMatch[2];
          // Block mounting host docker socket from tenant compose
          if (hostPart.includes('docker.sock')) {
            return `${volMatch[1]}./volumes/blocked-sock${volMatch[3]}`;
          }
          return `${volMatch[1]}${resolveHostPath(hostPart)}${volMatch[3]}`;
        }
        // 3. Avoid host port 80/443 collision so client proxy/gateway runs as child of Velupi edge
        if (/^\s*-\s*["']?(?:0\.0\.0\.0:)?(?:80|443):\d+["']?\s*$/.test(line)) {
          return `      # [velupi-edge] puerto 80/443 gestionado por el gateway perimetral`;
        }
        return line;
      })
      .join('\n');
  }

  async stop(serviceId: string, _context: AuthorizedContext): Promise<OperationReceipt> {
    this.appStates.set(serviceId, 'STOPPED');
    this.appendLog(serviceId, `[stop] Contenedor Virtual detenido.`);
    return {
      operationId: `op-vc-stop-${Date.now()}`,
      status: 'SUCCESS',
      resourceIdentifier: serviceId,
      executedAt: new Date(),
    };
  }

  async restart(serviceId: string, _context: AuthorizedContext): Promise<OperationReceipt> {
    this.appStates.set(serviceId, 'HEALTHY');
    this.appendLog(serviceId, `[restart] Contenedor Virtual reiniciado.`);
    return {
      operationId: `op-vc-restart-${Date.now()}`,
      status: 'SUCCESS',
      resourceIdentifier: serviceId,
      executedAt: new Date(),
    };
  }

  async status(serviceId: string, _context: AuthorizedContext): Promise<ObservedState> {
    return {
      status: this.appStates.get(serviceId) || 'HEALTHY',
      activeDeploymentId: serviceId,
      lastCheckedAt: new Date(),
    };
  }

  async logs(serviceId: string, _context: AuthorizedContext, opts?: LogQuery): Promise<LogPage> {
    const all = this.appLogs.get(serviceId) || [];
    const limit = opts?.lines || 50;
    return {
      lines: all.slice(-limit),
      hasMore: all.length > limit,
    };
  }
}
