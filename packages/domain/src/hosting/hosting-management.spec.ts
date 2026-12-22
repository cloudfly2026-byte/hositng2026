import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  HostingManagementService,
  CreateWebSiteSpec,
  InvalidPhpVersionError,
  WebSiteNotFoundError,
  DomainAlreadyExistsError,
} from './hosting-management';
import { AuthorizedContext } from '@cloudfly/contracts';
import { CrossTenantViolationError } from '../identity/rbac';

describe('HostingManagementService (White-Label Hosting Management)', () => {
  let service: HostingManagementService;
  let mockHestiaTransport: any;

  const tenantAContext: AuthorizedContext = {
    userId: 'usr-tenant-a',
    organizationId: 'org-tenant-a',
    roles: ['OWNER'],
    permissions: [],
  };

  const tenantBContext: AuthorizedContext = {
    userId: 'usr-tenant-b',
    organizationId: 'org-tenant-b',
    roles: ['OWNER'],
    permissions: [],
  };

  beforeEach(() => {
    mockHestiaTransport = {
      executeCommand: vi.fn().mockImplementation(async (command: string, args: string[]) => {
        if (command === 'v-list-web-domain') {
          return {
            returnCode: 0,
            output: JSON.stringify({
              [args[1]]: {
                IP: '89.117.147.134',
                SSL: 'yes',
                BACKEND: 'php-8.3',
                U_DISK: '420',
              },
            }),
          };
        }
        if (command === 'v-search-domain-owner') {
          if (args[0] === 'registered.com' || args[0] === 'duplicate.com') {
            return { returnCode: 0, output: 'admin' };
          }
          return { returnCode: 3, output: 'Error: not found' };
        }
        return { returnCode: 0, output: 'Success' };
      }),
    };

    service = new HostingManagementService(mockHestiaTransport);
  });

  describe('Website Provisioning & Management', () => {
    it('creates a new website for organization with default PHP 8.3 and SSL', async () => {
      const spec: CreateWebSiteSpec = {
        domain: 'acme-corp.com',
        type: 'WordPress Pro',
        phpVersion: '8.3',
      };

      const result = await service.createWebSite(spec, tenantAContext);

      expect(result.domain).toBe('acme-corp.com');
      expect(result.organizationId).toBe('org-tenant-a');
      expect(result.phpVersion).toBe('8.3');
      expect(result.sslStatus).toBe('ACTIVE');
      expect(result.status).toBe('HEALTHY');

      // Verify idempotent underlying calls without provider branding leaked
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-add-web-domain',
        expect.arrayContaining(['acme-corp.com'])
      );
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-add-letsencrypt-domain',
        expect.arrayContaining(['acme-corp.com'])
      );
    });

    it('rejects unsupported or dangerous PHP version strings', async () => {
      const spec: CreateWebSiteSpec = {
        domain: 'legacy.com',
        type: 'Custom PHP',
        phpVersion: '5.2; rm -rf /',
      };

      await expect(service.createWebSite(spec, tenantAContext)).rejects.toThrow(
        InvalidPhpVersionError
      );
    });

    it('rejects domain creation if the domain already exists on the platform', async () => {
      await service.createWebSite({ domain: 'duplicate.com' }, tenantAContext);

      await expect(
        service.createWebSite({ domain: 'duplicate.com' }, tenantBContext)
      ).rejects.toThrow(DomainAlreadyExistsError);
    });

    it('checks domain availability correctly', async () => {
      await service.createWebSite({ domain: 'registered.com' }, tenantAContext);

      const taken = await service.checkDomainAvailability('registered.com');
      expect(taken.available).toBe(false);

      const available = await service.checkDomainAvailability('completely-new-domain.com');
      expect(available.available).toBe(true);

      // Edge case: Hestia returns returnCode 0 but output is '3' (E_NOTEXIST from returncode=yes)
      mockHestiaTransport.executeCommand.mockResolvedValueOnce({ returnCode: 0, output: '3' });
      const testCode3 = await service.checkDomainAvailability('not-existing-domain.com');
      expect(testCode3.available).toBe(true);

      // Edge case: Hestia returns returnCode 400 with empty output (from returncode=no)
      mockHestiaTransport.executeCommand.mockResolvedValueOnce({ returnCode: 400, output: '' });
      const testHttp400 = await service.checkDomainAvailability('another-new-domain.com');
      expect(testHttp400.available).toBe(true);

      // Edge case: Domain exists on Hestia with owner
      mockHestiaTransport.executeCommand.mockResolvedValueOnce({ returnCode: 0, output: 'u_another_tenant' });
      const testTakenOnHestia = await service.checkDomainAvailability('taken-on-hestia.com');
      expect(testTakenOnHestia.available).toBe(false);
      expect(testTakenOnHestia.reason).toContain('ya se encuentra configurado');
    });

    it('lists only websites belonging to caller organization (Strict Tenant Isolation)', async () => {
      await service.createWebSite({ domain: 'site-a.com' }, tenantAContext);
      await service.createWebSite({ domain: 'site-b.com' }, tenantBContext);

      const sitesTenantA = await service.listWebSites('org-tenant-a');
      expect(sitesTenantA.length).toBe(1);
      expect(sitesTenantA[0].domain).toBe('site-a.com');

      const sitesTenantB = await service.listWebSites('org-tenant-b');
      expect(sitesTenantB.length).toBe(1);
      expect(sitesTenantB[0].domain).toBe('site-b.com');
    });

    it('prevents tenant B from modifying website of tenant A', async () => {
      await service.createWebSite({ domain: 'target.com' }, tenantAContext);

      await expect(
        service.updatePhpVersion('target.com', '8.2', tenantBContext)
      ).rejects.toThrow(CrossTenantViolationError);
    });

    it('updates PHP version successfully for site owner', async () => {
      await service.createWebSite({ domain: 'valid-php.com', phpVersion: '8.1' }, tenantAContext);

      const receipt = await service.updatePhpVersion('valid-php.com', '8.3', tenantAContext);
      expect(receipt.status).toBe('SUCCESS');

      const site = await service.getWebSiteDetail('valid-php.com', tenantAContext);
      expect(site.phpVersion).toBe('8.3');
    });

    it('imports an existing website idempotently and prevents cross-tenant takeover', async () => {
      const imported = await service.importExistingWebSite(
        { domain: 'cloudfly.com.co', phpVersion: '8.3' },
        tenantAContext
      );
      expect(imported.domain).toBe('cloudfly.com.co');
      expect(imported.organizationId).toBe('org-tenant-a');
      expect(imported.sslStatus).toBe('ACTIVE');

      // Re-importing returns same record
      const reimported = await service.importExistingWebSite(
        { domain: 'cloudfly.com.co' },
        tenantAContext
      );
      expect(reimported.domain).toBe('cloudfly.com.co');

      // Tenant B cannot import or take over Tenant A's domain
      await expect(
        service.importExistingWebSite({ domain: 'cloudfly.com.co' }, tenantBContext)
      ).rejects.toThrow(CrossTenantViolationError);
    });

    it('synchronizes real websites from Hestia transport when listing for organization with linked user', async () => {
      mockHestiaTransport.executeCommand.mockImplementation(async (command: string, args: string[]) => {
        if (command === 'v-list-web-domains' && args[0] === 'velupi') {
          return {
            returnCode: 0,
            output: JSON.stringify({
              'velupi.com': {
                IP: '89.117.147.134',
                SSL: 'yes',
                BACKEND: 'php-8.3',
                U_DISK: '250',
                SUSPENDED: 'no',
              },
            }),
          };
        }
        return { returnCode: 0, output: 'Success' };
      });

      const sites = await service.listWebSites('org-velupi', 'velupi');
      expect(sites.length).toBe(1);
      expect(sites[0].domain).toBe('velupi.com');
      expect(sites[0].organizationId).toBe('org-velupi');
      expect(sites[0].sslStatus).toBe('ACTIVE');
      expect(sites[0].status).toBe('HEALTHY');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-list-web-domains',
        ['velupi', 'json']
      );
    });
  });

  describe('Databases Management', () => {
    it('creates and lists databases scoped to organization', async () => {
      const db = await service.createDatabase(
        {
          databaseName: 'app_production',
          dbUser: 'app_user',
          password: 'DbPassword2026!',
          type: 'MYSQL',
        },
        tenantAContext
      );

      expect(db.databaseName).toContain('app_production');
      expect(db.type).toBe('MYSQL');
      expect(db.organizationId).toBe('org-tenant-a');

      const list = await service.listDatabases('org-tenant-a');
      expect(list.length).toBe(1);
      expect(list[0].databaseName).toContain('app_production');

      // Tenant B sees no databases
      const listB = await service.listDatabases('org-tenant-b');
      expect(listB.length).toBe(0);
    });
  });

  describe('Email Accounts Management', () => {
    it('creates email account for web domain owned by tenant', async () => {
      await service.createWebSite({ domain: 'emaildomain.com' }, tenantAContext);

      const emailReceipt = await service.createEmailAccount(
        {
          domain: 'emaildomain.com',
          account: 'contact',
          password: 'EmailSecret2026!',
          quotaMb: 1024,
        },
        tenantAContext
      );

      expect(emailReceipt.status).toBe('SUCCESS');

      const emails = await service.listEmailAccounts('emaildomain.com', tenantAContext);
      expect(emails.length).toBe(1);
      expect(emails[0].email).toBe('contact@emaildomain.com');
    });

    it('rejects email account creation for domain of another tenant', async () => {
      await service.createWebSite({ domain: 'tenant-a-mail.com' }, tenantAContext);

      await expect(
        service.createEmailAccount(
          {
            domain: 'tenant-a-mail.com',
            account: 'hacker',
            password: 'BadPassword!',
            quotaMb: 500,
          },
          tenantBContext
        )
      ).rejects.toThrow(CrossTenantViolationError);
    });
  });

  describe('Hosting Quotas', () => {
    it('returns calculated disk, domain, database, and email quota usages', async () => {
      await service.createWebSite({ domain: 'quota-test.com' }, tenantAContext);
      await service.createDatabase(
        { databaseName: 'db1', dbUser: 'u1', password: 'P1!', type: 'MYSQL' },
        tenantAContext
      );

      const quotas = await service.getHostingQuotas('org-tenant-a');
      expect(quotas.sitesCount).toBe(1);
      expect(quotas.databasesCount).toBe(1);
      expect(quotas.diskUsedMb).toBeGreaterThanOrEqual(0);
      expect(quotas.diskLimitMb).toBe(10240); // 10 GB default
    });
  });

  describe('White-Label Sanitization', () => {
    it('ensures no provider brands or server paths leak in site detail or logs', async () => {
      await service.createWebSite({ domain: 'clean-brand.com' }, tenantAContext);
      const site = await service.getWebSiteDetail('clean-brand.com', tenantAContext);

      const serialized = JSON.stringify(site).toLowerCase();
      expect(serialized).not.toContain('hestia');
      expect(serialized).not.toContain('8083');
      expect(serialized).not.toContain('/usr/local/hestia');
    });
  });

  describe('Web Domain Options (Aliases, Redirects, Force SSL, Document Root)', () => {
    it('adds and removes web domain aliases and configures force-HTTPS / custom document root', async () => {
      await service.createWebSite({ domain: 'laravel-app.co' }, tenantAContext);

      const aliasRes = await service.addWebDomainAlias('laravel-app.co', 'www.laravel-app.co', tenantAContext);
      expect(aliasRes.status).toBe('SUCCESS');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-add-web-domain-alias',
        expect.arrayContaining(['laravel-app.co', 'www.laravel-app.co'])
      );

      const docrootRes = await service.updateWebDomainDocroot('laravel-app.co', '/public', tenantAContext);
      expect(docrootRes.status).toBe('SUCCESS');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-change-web-domain-docroot',
        expect.arrayContaining(['laravel-app.co', '/public'])
      );

      const forceSslRes = await service.setWebDomainForceSsl('laravel-app.co', true, tenantAContext);
      expect(forceSslRes.status).toBe('SUCCESS');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-add-web-domain-ssl-force',
        expect.arrayContaining(['laravel-app.co'])
      );
    });
  });

  describe('FTP Accounts Management', () => {
    it('creates, lists, updates password and deletes FTP accounts scoped to a web domain', async () => {
      await service.createWebSite({ domain: 'ftp-site.com' }, tenantAContext);

      const created = await service.createFtpAccount(
        { domain: 'ftp-site.com', ftpUser: 'deploy', password: 'FtpSecret123!', path: '/public_html/uploads' },
        tenantAContext
      );
      expect(created.username).toContain('deploy');
      expect(created.domain).toBe('ftp-site.com');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-add-web-domain-ftp',
        expect.arrayContaining(['ftp-site.com', 'deploy', 'FtpSecret123!', '/public_html/uploads'])
      );

      const list = await service.listFtpAccounts('ftp-site.com', tenantAContext);
      expect(list.length).toBeGreaterThanOrEqual(1);

      const pwdRes = await service.changeFtpPassword('ftp-site.com', 'deploy', 'NewFtpPass456!', tenantAContext);
      expect(pwdRes.status).toBe('SUCCESS');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-change-web-domain-ftp-password',
        expect.arrayContaining(['ftp-site.com', 'deploy', 'NewFtpPass456!'])
      );

      const delRes = await service.deleteFtpAccount('ftp-site.com', 'deploy', tenantAContext);
      expect(delRes.status).toBe('SUCCESS');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-delete-web-domain-ftp',
        expect.arrayContaining(['ftp-site.com', 'deploy'])
      );
    });
  });

  describe('MySQL Databases Lifecycle (Password Change & Deletion)', () => {
    it('changes database password and deletes database with tenant isolation', async () => {
      const db = await service.createDatabase(
        { databaseName: 'tienda', dbUser: 'tienda_usr', password: 'OldPassword1!', type: 'MYSQL' },
        tenantAContext
      );

      const pwdRes = await service.changeDatabasePassword(db.databaseName, 'NewDbPass2026!', tenantAContext);
      expect(pwdRes.status).toBe('SUCCESS');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-change-database-password',
        expect.arrayContaining([db.databaseName, 'NewDbPass2026!'])
      );

      // Cross-tenant delete blocked
      await expect(service.deleteDatabase(db.databaseName, tenantBContext)).rejects.toThrow(
        CrossTenantViolationError
      );

      const delRes = await service.deleteDatabase(db.databaseName, tenantAContext);
      expect(delRes.status).toBe('SUCCESS');
      expect(mockHestiaTransport.executeCommand).toHaveBeenCalledWith(
        'v-delete-database',
        expect.arrayContaining([db.databaseName])
      );
    });
  });
});
