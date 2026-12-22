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
  discoveredPaths?: string[];
}

export interface OpenRouterConfig {
  apiKey: string;
  model?: string;
}

export interface PlanQuotaContext {
  planCode?: string;
  availableMemoryMb: number;
  availableCpuMilli: number;
  hasPhpHosting: boolean;
  hasVirtualContainers: boolean;
}

export interface DeploymentOptionPreset {
  tier: 'ECONOMY' | 'RECOMMENDED' | 'HIGH_PERFORMANCE';
  label: string;
  containers: number;
  cpuMilli: number;
  memoryMb: number;
  diskMb: number;
  description: string;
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
  recommendedDiskMb: number;
  recommendedContainers: number;
  recommendationSummary: string;
  discoveredComposeFiles?: string[];
  detectedProxyService?: string;
  recommendedOptions?: DeploymentOptionPreset[];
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
    quotaContext: PlanQuotaContext,
    openRouterConfig?: OpenRouterConfig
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

      // Discover recursive tree paths for monorepos / multi-service repos
      try {
        const treeRes = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(manifests.branch || 'main')}?recursive=1`
        );
        if (treeRes.ok) {
          const treeData = (await treeRes.json()) as { tree?: Array<{ path: string; type: string }> };
          if (Array.isArray(treeData.tree)) {
            manifests.discoveredPaths = treeData.tree
              .filter(
                (t) =>
                  t.type === 'blob' &&
                  /(Dockerfile|docker-compose|package\.json|requirements\.txt|pyproject\.toml|composer\.json|go\.mod|pom\.xml|\.env\.example)/i.test(
                    t.path
                  )
              )
              .map((t) => t.path)
              .slice(0, 40);
          }
        }
      } catch {
        // Non-blocking fallback
      }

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

    if (openRouterConfig?.apiKey) {
      try {
        return await this.analyzeWithOpenRouter(manifests, quotaContext, openRouterConfig);
      } catch {
        // Fallback to deterministic heuristic analyzer
      }
    }

    return this.analyzeManifests(manifests, quotaContext);
  }

  async analyzeWithOpenRouter(
    manifests: RepoManifestFiles,
    quotaContext: PlanQuotaContext,
    openRouterConfig: OpenRouterConfig,
    fetchImpl: typeof fetch = fetch
  ): Promise<DeploymentRecommendation> {
    const baseRec = this.analyzeManifests(manifests, quotaContext);
    const model = openRouterConfig.model || 'google/gemini-2.0-flash-001';

    const prompt = `Analiza este repositorio Git para desplegarlo en Velupi Contenedores Virtuales (NO menciones la palabra Docker).
Repo: ${manifests.repoUrl} (rama ${manifests.branch || 'main'})
Archivos detectados: ${(manifests.discoveredPaths || []).join(', ') || 'solo raíz'}
package.json: ${(manifests.packageJson || '').slice(0, 1200)}
requirements.txt: ${(manifests.requirementsTxt || '').slice(0, 600)}
compose: ${(manifests.composeContent || '').slice(0, 1200)}

Responde EXCLUSIVAMENTE un JSON válido con:
{
  "detectedStack": "string",
  "detectedFramework": "string",
  "defaultPort": number,
  "requiredServices": ["string"],
  "recommendedCpuMilli": number,
  "recommendedMemoryMb": number,
  "recommendedDiskMb": number,
  "recommendedContainers": number,
  "recommendationSummary": "string breve en español"
}`;

    const res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openRouterConfig.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) {
      return baseRec;
    }

    const data = (await res.json()) as any;
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return baseRec;

    const parsed = JSON.parse(content);
    const recMem = Number(parsed.recommendedMemoryMb) || baseRec.recommendedMemoryMb;
    const recCpu = Number(parsed.recommendedCpuMilli) || baseRec.recommendedCpuMilli;
    const recDisk = Number(parsed.recommendedDiskMb) || baseRec.recommendedDiskMb;
    const recContainers = Number(parsed.recommendedContainers) || baseRec.recommendedContainers;
    const compatible =
      recMem <= quotaContext.availableMemoryMb && recCpu <= quotaContext.availableCpuMilli;

    return {
      ...baseRec,
      detectedStack: parsed.detectedStack || baseRec.detectedStack,
      detectedFramework: parsed.detectedFramework || baseRec.detectedFramework,
      defaultPort: Number(parsed.defaultPort) || baseRec.defaultPort,
      requiredServices: Array.isArray(parsed.requiredServices)
        ? parsed.requiredServices
        : baseRec.requiredServices,
      recommendedCpuMilli: recCpu,
      recommendedMemoryMb: recMem,
      recommendedDiskMb: recDisk,
      recommendedContainers: recContainers,
      recommendationSummary: parsed.recommendationSummary || baseRec.recommendationSummary,
      planCompatibility: compatible
        ? { compatible: true }
        : {
            compatible: false,
            reason: `El stack requiere ${recMem} MB RAM y ${recCpu}m vCPU, superando la cuota disponible de tu plan (${quotaContext.availableMemoryMb} MB RAM).`,
            suggestedUpgradePlanCode: 'vps-dedicated',
          },
    };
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
    let recommendedContainers = 1;
    let recommendedDiskMb = 2048;
    if (manifests.hasComposeFile) {
      buildStrategy = 'MULTI_SERVICE';
      recommendedMemoryMb = Math.max(recommendedMemoryMb, 2048);
      recommendedCpuMilli = Math.max(recommendedCpuMilli, 2000);
      recommendedDiskMb = 10240;
      recommendedContainers = Math.max(2, (manifests.discoveredPaths || []).filter((p) => /Dockerfile$/i.test(p)).length || 2);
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

    const discoveredComposeFiles = (manifests.discoveredPaths || []).filter((p) =>
      /(docker-compose|compose).*\.ya?ml$/i.test(p)
    );
    const hasProxyDir = (manifests.discoveredPaths || []).some((p) =>
      /(apache2|nginx|gateway|proxy)/i.test(p)
    );
    const detectedProxyService = hasProxyDir ? 'Proxy / API Gateway detectado (enrutable como hijo de Velupi)' : undefined;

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
      recommendedDiskMb,
      recommendedContainers,
      recommendationSummary,
      discoveredComposeFiles,
      detectedProxyService,
      recommendedOptions: [
        {
          tier: 'ECONOMY',
          label: 'Económica (Inicio / Dev)',
          containers: recommendedContainers,
          cpuMilli: Math.max(500, Math.round(recommendedCpuMilli / 2)),
          memoryMb: Math.max(512, Math.round(recommendedMemoryMb / 2)),
          diskMb: Math.max(2048, Math.round(recommendedDiskMb / 2)),
          description: 'Ideal para pruebas o tráfico inicial con menor consumo.',
        },
        {
          tier: 'RECOMMENDED',
          label: 'Recomendada (Producción)',
          containers: recommendedContainers,
          cpuMilli: recommendedCpuMilli,
          memoryMb: recommendedMemoryMb,
          diskMb: recommendedDiskMb,
          description: 'Balance óptimo para operar en producción sin cuellos de botella.',
        },
        {
          tier: 'HIGH_PERFORMANCE',
          label: 'Alto Rendimiento (Escala)',
          containers: recommendedContainers,
          cpuMilli: recommendedCpuMilli * 2,
          memoryMb: recommendedMemoryMb * 2,
          diskMb: recommendedDiskMb * 2,
          description: 'Capacidad ampliada para alta concurrencia y picos de carga.',
        },
      ],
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
