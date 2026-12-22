import { describe, it, expect } from 'vitest';
import {
  GitRepoAnalyzerService,
  RepoManifestFiles,
} from './git-repo-analyzer';

describe('GitRepoAnalyzerService — Repository Analysis & Infrastructure Recommender (TDD)', () => {
  const analyzer = new GitRepoAnalyzerService();

  it('detects NestJS / Node.js + PostgreSQL + Dockerfile and recommends compatible Virtual Container resources', () => {
    const manifests: RepoManifestFiles = {
      repoUrl: 'https://github.com/acme/velupi-api.git',
      branch: 'main',
      hasDockerfile: true,
      packageJson: JSON.stringify({
        name: 'acme-api',
        dependencies: {
          '@nestjs/core': '^10.0.0',
          '@prisma/client': '^5.0.0',
          redis: '^4.6.0',
        },
      }),
      envExample: 'PORT=4000\nDATABASE_URL=postgresql://...\nREDIS_URL=redis://...\nJWT_SECRET=changeme',
    };

    const rec = analyzer.analyzeManifests(manifests, {
      planCode: 'cloud-apps-pro',
      availableMemoryMb: 4096,
      availableCpuMilli: 2000,
      hasPhpHosting: false,
      hasVirtualContainers: true,
    });

    expect(rec.detectedStack).toContain('Node.js');
    expect(rec.detectedFramework).toBe('NestJS');
    expect(rec.buildStrategy).toBe('CONTAINER_IMAGE_SPEC');
    expect(rec.defaultPort).toBe(4000);
    expect(rec.requiredServices).toEqual(expect.arrayContaining(['PostgreSQL', 'Redis']));
    expect(rec.suggestedEnvKeys).toEqual(expect.arrayContaining(['PORT', 'DATABASE_URL', 'REDIS_URL', 'JWT_SECRET']));
    expect(rec.recommendedMemoryMb).toBeGreaterThanOrEqual(512);
    expect(rec.planCompatibility.compatible).toBe(true);
    // White-label check: zero mention of Docker
    expect(JSON.stringify(rec).toLowerCase()).not.toContain('docker');
  });

  it('detects Python FastAPI without Dockerfile and recommends managed buildpack', () => {
    const manifests: RepoManifestFiles = {
      repoUrl: 'https://github.com/acme/ml-service.git',
      branch: 'main',
      hasDockerfile: false,
      requirementsTxt: 'fastapi==0.115.0\nuvicorn==0.30.0\npsycopg2-binary==2.9.9\n',
      envExample: 'PORT=8000\nAPI_KEY=',
    };

    const rec = analyzer.analyzeManifests(manifests, {
      planCode: 'cloud-apps-pro',
      availableMemoryMb: 4096,
      availableCpuMilli: 2000,
      hasPhpHosting: false,
      hasVirtualContainers: true,
    });

    expect(rec.detectedStack).toContain('Python');
    expect(rec.detectedFramework).toBe('FastAPI');
    expect(rec.buildStrategy).toBe('MANAGED_RUNTIME');
    expect(rec.defaultPort).toBe(8000);
    expect(rec.requiredServices).toContain('PostgreSQL');
    expect(rec.planCompatibility.compatible).toBe(true);
  });

  it('detects standard PHP / Laravel project and notes compatibility with Hosting PHP', () => {
    const manifests: RepoManifestFiles = {
      repoUrl: 'https://github.com/acme/mi-sitio-php.git',
      branch: 'main',
      hasDockerfile: false,
      composerJson: JSON.stringify({
        require: {
          php: '^8.2',
          'laravel/framework': '^11.0',
        },
      }),
    };

    const rec = analyzer.analyzeManifests(manifests, {
      planCode: 'php-basic',
      availableMemoryMb: 1024,
      availableCpuMilli: 1000,
      hasPhpHosting: true,
      hasVirtualContainers: false,
    });

    expect(rec.detectedStack).toContain('PHP');
    expect(rec.detectedFramework).toBe('Laravel');
    expect(rec.recommendedEngine).toBe('PHP_HOSTING');
    expect(rec.recommendationSummary).toMatch(/Hosting PHP/i);
  });

  it('flags plan upgrade recommendation when repository compose stack exceeds available plan RAM', () => {
    const manifests: RepoManifestFiles = {
      repoUrl: 'https://github.com/acme/heavy-microservices.git',
      branch: 'main',
      hasDockerfile: true,
      hasComposeFile: true,
      composeContent: 'services:\n  api:\n  worker:\n  postgres:\n  redis:\n  search:\n',
    };

    const rec = analyzer.analyzeManifests(manifests, {
      planCode: 'cloud-apps-pro',
      availableMemoryMb: 512,
      availableCpuMilli: 500,
      hasPhpHosting: false,
      hasVirtualContainers: true,
    });

    expect(rec.planCompatibility.compatible).toBe(false);
    expect(rec.planCompatibility.suggestedUpgradePlanCode).toBe('vps-dedicated');
  });

  it('uses OpenRouter LLM when apiKey is provided to analyze multi-service manifests', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                detectedStack: 'Monorepo TypeScript (Next.js + NestJS)',
                detectedFramework: 'Multi-Service',
                defaultPort: 3000,
                requiredServices: ['PostgreSQL (pgvector)', 'Redis'],
                recommendedCpuMilli: 2000,
                recommendedMemoryMb: 2048,
                recommendationSummary:
                  'Monorepo con frontend Next.js, backend API, notificaciones y backup-service.',
              }),
            },
          },
        ],
      }),
    });

    const rec = await analyzer.analyzeWithOpenRouter(
      {
        repoUrl: 'https://github.com/cloudfly2026-byte/GM2.git',
        branch: 'main',
        hasDockerfile: true,
        hasComposeFile: true,
        discoveredPaths: ['frontend/package.json', 'backend/Dockerfile', 'notifications/Dockerfile'],
      },
      {
        availableMemoryMb: 4096,
        availableCpuMilli: 2000,
        hasPhpHosting: false,
        hasVirtualContainers: true,
      },
      {
        apiKey: 'sk-or-v1-test-key',
        model: 'google/gemini-2.0-flash-001',
      },
      mockFetch as any
    );

    expect(rec.detectedStack).toContain('Monorepo TypeScript');
    expect(rec.requiredServices).toContain('PostgreSQL (pgvector)');
    expect(rec.recommendedMemoryMb).toBe(2048);
    expect(rec.planCompatibility.compatible).toBe(true);
  });
});
