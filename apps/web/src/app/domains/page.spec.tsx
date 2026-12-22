// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import DomainsPage from './page';
import { defaultApiClient } from '../../modules/api-client';

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe('DomainsPage — Independent Multi-Node Domains & Subdomains UI (TDD)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders domain quota counter, registered root domains, subdomain bindings and zero Docker/Hestia leaks', async () => {
    vi.spyOn(defaultApiClient, 'getDomainsOverview').mockResolvedValue({
      organizationId: 'org-combo',
      quota: {
        organizationId: 'org-combo',
        usedRootDomains: 1,
        maxDomains: 3,
        remainingDomains: 2,
      },
      allowedTargets: ['PHP_HOSTING', 'VIRTUAL_CONTAINER'],
      nameservers: ['ns1.velupi.com', 'ns2.velupi.com'],
      routingTargets: {
        PHP_HOSTING: '89.117.147.134',
        VIRTUAL_CONTAINER: '169.58.220.244',
      },
      domains: [
        {
          id: 'dom-1',
          domain: 'miempresa.com',
          dnsMode: 'VELUPI_NS',
          mailEnabled: true,
          bindings: [
            {
              id: 'b-1',
              hostname: 'miempresa.com',
              targetType: 'PHP_HOSTING',
              targetIp: '89.117.147.134',
              sslStatus: 'ACTIVE',
            },
            {
              id: 'b-2',
              hostname: 'api.miempresa.com',
              subdomainPrefix: 'api',
              targetType: 'VIRTUAL_CONTAINER',
              targetIp: '169.58.220.244',
              sslStatus: 'ACTIVE',
            },
          ],
        },
      ],
    });

    const { container } = render(<DomainsPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/miempresa\.com/i).length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getAllByText(/1 de 3/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/api\.miempresa\.com/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Hosting PHP/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Contenedor Virtual/i).length).toBeGreaterThanOrEqual(1);

    const lower = container.textContent?.toLowerCase() || '';
    expect(lower).not.toContain('docker');
    expect(lower).not.toContain('hestia');
    expect(lower).not.toContain('traefik');
  });
});
