export interface RepoManifestFiles {
  repoUrl: string;
  branch?: string;
  hasDockerfile?: boolean;
  hasComposeFile?: boolean;
  composeContent?: string;
  packageJson?: string;
  requirementsTxt?: string;
  pyprojectToml?: string;
  composerJson?: string;
  pomXml?: string;
  goMod?: string;
  envExample?: string;
}

export interface PlanQuotaContext {
  planCode?: string;
  availableMemoryMb: number;
  availableCpuMilli: number;
  hasPhpHosting: boolean;
  hasVirtualContainers: boolean;
}

export interface DeploymentRecommendation {
  repoUrl: string;
  branch: string;
  detectedStack: string;
  detectedFramework: string;
  buildStrategy: 'CONTAINER_IMAGE_SPEC' | 'MANAGED_RUNTIME' | 'MULTI_SERVICE';
  recommendedEngine: 'VIRTUAL_CONTAINER' | 'PHP_HOSTING';
  defaultPort: number;
  requiredServices: string[];
  suggestedEnvKeys: string[];
  recommendedCpuMilli: number;
  recommendedMemoryMb: number;
  recommendationSummary: string;
  planCompatibility: {
    compatible: boolean;
    reason?: string;
    suggestedUpgradePlanCode?: string;
  };
}

export class GitRepoAnalyzerService {
  /**
   * Fetches public GitHub repository manifests via raw.githubusercontent.com
   * without executing any repository code.
   */
  async analyzeRemoteRepo(
    repoUrl: string,
    branch: string = 'main',
    quotaContext: PlanQuotaContext
  ): Promise<DeploymentRecommendation> {
    const manifests: RepoManifestFiles = {
      repoUrl: repoUrl.trim(),
      branch: branch.trim() || 'main',
    };

    const ghMatch = repoUrl
      .trim()
      .match(/github\.com\/([^/]+)\/([^/.]+)(?:\.git)?/i);

    if (ghMatch) {
      const owner = ghMatch[1];
      const repo = ghMatch[2];
      const baseRaw = `https://raw.githubusercontent.com/${owner}/${repo}/${manifests.branch}`;

      const fetchRaw = async (file: string): Promise<string | undefined> => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          const res = await fetch(`${baseRaw}/${file}`, { signal: controller.signal });
          clearTimeout(timer);
          if (res.ok) {
            return await res.text();
          }
        } catch {
          // Ignore missing file or network timeout
        }
        return undefined;
      };

      const [
        dockerfile,
        composeYml,
        packageJson,
        requirementsTxt,
        composerJson,
        goMod,
        envExample,
      ] = await Promise.all([
        fetchRaw('Dockerfile'),
        fetchRaw('docker-compose.yml'),
        fetchRaw('package.json'),
        fetchRaw('requirements.txt'),
        fetchRaw('composer.json'),
        fetchRaw('go.mod'),
        fetchRaw('.env.example'),
      ]);

      manifests.hasDockerfile = Boolean(dockerfile);
      manifests.hasComposeFile = Boolean(composeYml);
      manifests.composeContent = composeYml;
      manifests.packageJson = packageJson;
      manifests.requirementsTxt = requirementsTxt;
      manifests.composerJson = composerJson;
      manifests.goMod = goMod;
      manifests.envExample = envExample;
    }

    return this.analyzeManifests(manifests, quotaContext);
  }

  analyzeManifests(
    manifests: RepoManifestFiles,
    quotaContext: PlanQuotaContext
  ): DeploymentRecommendation {
    const branch = manifests.branch || 'main';
    let detectedStack = 'Contenedor Virtual Personalizado';
    let detectedFramework = 'Custom Runtime';
    let recommendedEngine: 'VIRTUAL_CONTAINER' | 'PHP_HOSTING' = 'VIRTUAL_CONTAINER';
    let defaultPort = 3000;
    let recommendedCpuMilli = 500;
    let recommendedMemoryMb = 512;
    const requiredServices = new Set<string>();

    // 1. Parse .env.example keys & port
    const suggestedEnvKeys: string[] = [];
    if (manifests.envExample) {
      for (const rawLine of manifests.envExample.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx > 0) {
          const key = line.substring(0, eqIdx).trim();
          const val = line.substring(eqIdx + 1).trim();
          suggestedEnvKeys.push(key);
          if (key === 'PORT' && /^\d+$/.test(val)) {
            defaultPort = parseInt(val, 10);
          }
        }
      }
    }

    // 2. Analyze Node.js (package.json)
    if (manifests.packageJson) {
      detectedStack = 'Node.js 20 LTS';
      try {
        const pkg = JSON.parse(manifests.packageJson);
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        if (deps['@nestjs/core']) {
          detectedFramework = 'NestJS';
          recommendedMemoryMb = 512;
        } else if (deps['next']) {
          detectedFramework = 'Next.js';
          recommendedMemoryMb = 1024;
          recommendedCpuMilli = 1000;
        } else if (deps['express']) {
          detectedFramework = 'Express';
        } else if (deps['fastify']) {
          detectedFramework = 'Fastify';
        } else {
          detectedFramework = 'Node.js App';
        }

        if (deps['pg'] || deps['@prisma/client'] || deps['typeorm']) {
          requiredServices.add('PostgreSQL');
        }
        if (deps['mysql2'] || deps['mysql']) {
          requiredServices.add('MySQL');
        }
        if (deps['redis'] || deps['ioredis'] || deps['bullmq']) {
          requiredServices.add('Redis');
        }
      } catch {
        detectedFramework = 'Node.js App';
      }
    } else if (manifests.requirementsTxt || manifests.pyprojectToml) {
      // 3. Analyze Python
      detectedStack = 'Python 3.12';
      const pyContent = `${manifests.requirementsTxt || ''}\n${manifests.pyprojectToml || ''}`.toLowerCase();
      defaultPort = defaultPort === 3000 ? 8000 : defaultPort;
      if (pyContent.includes('fastapi')) {
        detectedFramework = 'FastAPI';
      } else if (pyContent.includes('django')) {
        detectedFramework = 'Django';
        recommendedMemoryMb = 1024;
      } else if (pyContent.includes('flask')) {
        detectedFramework = 'Flask';
      } else {
        detectedFramework = 'Python App';
      }
      if (pyContent.includes('psycopg') || pyContent.includes('asyncpg')) {
        requiredServices.add('PostgreSQL');
      }
      if (pyContent.includes('redis') || pyContent.includes('celery')) {
        requiredServices.add('Redis');
      }
    } else if (manifests.composerJson) {
      // 4. Analyze PHP
      detectedStack = 'PHP 8.3';
      const phpContent = manifests.composerJson.toLowerCase();
      detectedFramework = phpContent.includes('laravel/framework') ? 'Laravel' : 'PHP App';
      if (quotaContext.hasPhpHosting && !manifests.hasDockerfile && !manifests.hasComposeFile) {
        recommendedEngine = 'PHP_HOSTING';
      }
    } else if (manifests.goMod) {
      detectedStack = 'Go 1.22';
      detectedFramework = 'Go Service';
      defaultPort = 8080;
    } else if (manifests.pomXml) {
      detectedStack = 'Java 21';
      detectedFramework = 'Spring Boot';
      defaultPort = 8080;
      recommendedMemoryMb = 1024;
      recommendedCpuMilli = 1000;
    }

    // 5. Multi-service compose detection
    let buildStrategy: 'CONTAINER_IMAGE_SPEC' | 'MANAGED_RUNTIME' | 'MULTI_SERVICE' =
      manifests.hasDockerfile ? 'CONTAINER_IMAGE_SPEC' : 'MANAGED_RUNTIME';
    if (manifests.hasComposeFile) {
      buildStrategy = 'MULTI_SERVICE';
      recommendedMemoryMb = Math.max(recommendedMemoryMb, 2048);
      recommendedCpuMilli = Math.max(recommendedCpuMilli, 2000);
    }

    // 6. Plan compatibility check
    const compatible =
      recommendedMemoryMb <= quotaContext.availableMemoryMb &&
      recommendedCpuMilli <= quotaContext.availableCpuMilli;

    const servicesList = Array.from(requiredServices);
    const servicesText =
      servicesList.length > 0 ? ` + ${servicesList.join(', ')}` : '';
    const recommendationSummary =
      recommendedEngine === 'PHP_HOSTING'
        ? `Detectado ${detectedStack} (${detectedFramework}). Este proyecto es compatible directamente con tu plan Hosting PHP.`
        : `Detectado ${detectedStack} (${detectedFramework})${servicesText}. Recomendado: Contenedor Virtual con ${recommendedCpuMilli}m vCPU y ${recommendedMemoryMb} MB RAM en puerto ${defaultPort}.`;

    return {
      repoUrl: manifests.repoUrl,
      branch,
      detectedStack,
      detectedFramework,
      buildStrategy,
      recommendedEngine,
      defaultPort,
      requiredServices: servicesList,
      suggestedEnvKeys,
      recommendedCpuMilli,
      recommendedMemoryMb,
      recommendationSummary,
      planCompatibility: compatible
        ? { compatible: true }
        : {
            compatible: false,
            reason: `El stack requiere ${recommendedMemoryMb} MB RAM y ${recommendedCpuMilli}m vCPU, superando la cuota disponible de tu plan (${quotaContext.availableMemoryMb} MB RAM).`,
            suggestedUpgradePlanCode: 'vps-dedicated',
          },
    };
  }
}
