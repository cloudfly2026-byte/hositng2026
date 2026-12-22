import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MailerService, EmailMessage } from './mailer-service';

describe('MailerService — Velupi Transactional Email Service', () => {
  let mailer: MailerService;
  let mockTransport: { sendMail: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockTransport = {
      sendMail: vi.fn().mockResolvedValue({ messageId: 'msg-test-123' }),
    };
    mailer = new MailerService({
      fromEmail: 'noreply@velupi.com',
      fromName: 'Velupi Cloud Platform',
      transport: mockTransport as any,
    });
  });

  it('renders and sends a branded welcome email with activation/access code', async () => {
    const result = await mailer.sendWelcomeEmail({
      toEmail: 'cliente@gmail.com',
      fullName: 'Edwin Guevara',
      accessCode: '849201',
    });

    expect(result.success).toBe(true);
    expect(mockTransport.sendMail).toHaveBeenCalledTimes(1);

    const callArgs = mockTransport.sendMail.mock.calls[0][0];
    expect(callArgs.to).toBe('cliente@gmail.com');
    expect(callArgs.subject).toContain('Bienvenido a Velupi');
    expect(callArgs.html).toContain('849201');
    expect(callArgs.html).toContain('Edwin Guevara');
    expect(callArgs.html).toContain('Velupi Cloud Platform');
  });

  it('renders and sends an OTP login access code email for existing users', async () => {
    const result = await mailer.sendLoginOtpEmail({
      toEmail: 'egbmaster2007@gmail.com',
      accessCode: '319402',
    });

    expect(result.success).toBe(true);
    expect(mockTransport.sendMail).toHaveBeenCalledTimes(1);

    const callArgs = mockTransport.sendMail.mock.calls[0][0];
    expect(callArgs.to).toBe('egbmaster2007@gmail.com');
    expect(callArgs.subject).toContain('Tu código de acceso');
    expect(callArgs.html).toContain('319402');
  });

  it('handles transport failure gracefully and logs message details', async () => {
    mockTransport.sendMail.mockRejectedValue(new Error('SMTP Connection Refused'));

    const result = await mailer.sendLoginOtpEmail({
      toEmail: 'fail@test.com',
      accessCode: '000000',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('SMTP Connection Refused');
  });

  it('renders and sends DNS configuration instructions when hosting is provisioned (HOSTING_PROVISIONED)', async () => {
    const result = await (mailer as any).sendHostingProvisionedDnsEmail({
      toEmail: 'edwin@miempresa.com',
      fullName: 'Edwin Guevara',
      planName: 'WordPress Pro',
      domain: 'miempresa.com',
      orderNumber: 'ORD-2026-999',
      hostingServerIp: '89.117.147.134',
      primaryNameserver: 'ns1.velupi.com',
      secondaryNameserver: 'ns2.velupi.com',
      panelUrl: 'https://app.velupi.com',
    });

    expect(result.success).toBe(true);
    expect(mockTransport.sendMail).toHaveBeenCalledTimes(1);

    const callArgs = mockTransport.sendMail.mock.calls[0][0];
    expect(callArgs.to).toBe('edwin@miempresa.com');
    expect(callArgs.subject).toContain('¡Tu hosting Velupi está preparado! Conecta tu dominio');
    expect(callArgs.html).toContain('miempresa.com');
    expect(callArgs.html).toContain('WordPress Pro');
    expect(callArgs.html).toContain('89.117.147.134');
    expect(callArgs.html).toContain('ns1.velupi.com');
    expect(callArgs.html).toContain('ns2.velupi.com');
    expect(callArgs.html).toContain('https://app.velupi.com');
    expect(callArgs.html).toContain('ORD-2026-999');
  });

  it('renders and sends service activated confirmation email (ACTIVE)', async () => {
    const result = await (mailer as any).sendServiceActiveEmail({
      toEmail: 'edwin@miempresa.com',
      fullName: 'Edwin Guevara',
      planName: 'WordPress Pro',
      domain: 'miempresa.com',
      orderNumber: 'ORD-2026-999',
      panelUrl: 'https://app.velupi.com',
    });

    expect(result.success).toBe(true);
    expect(mockTransport.sendMail).toHaveBeenCalledTimes(1);

    const callArgs = mockTransport.sendMail.mock.calls[0][0];
    expect(callArgs.to).toBe('edwin@miempresa.com');
    expect(callArgs.subject).toContain('Tu sitio web ya está activo en Velupi');
    expect(callArgs.html).toContain('miempresa.com');
    expect(callArgs.html).toContain('WordPress Pro');
    expect(callArgs.html).toContain('https://app.velupi.com');
  });

  it('sends order confirmation, virtual container deployed/failed, domain routing and lifecycle emails with zero Docker leaks', async () => {
    await mailer.sendOrderConfirmationInvoiceEmail({
      toEmail: 'cliente@velupi.com',
      fullName: 'Cliente Prueba',
      planName: 'Velupi Contenedores Virtuales Pro',
      orderNumber: 'VEL-1001',
      totalFormatted: '$65.450 COP',
      panelUrl: 'https://app.velupi.com',
    });

    await mailer.sendVirtualContainerDeployedEmail({
      toEmail: 'cliente@velupi.com',
      fullName: 'Cliente Prueba',
      appName: 'API Pagos',
      repoUrl: 'https://github.com/acme/api.git',
      branch: 'main',
      detectedStack: 'Node.js 20 LTS (NestJS)',
      appUrl: 'https://api.miempresa.com',
      panelUrl: 'https://app.velupi.com',
    });

    await mailer.sendVirtualContainerFailedEmail({
      toEmail: 'cliente@velupi.com',
      fullName: 'Cliente Prueba',
      appName: 'API Pagos',
      stage: 'BUILD',
      logExcerpt: 'Error: Cannot find module @acme/core',
      panelUrl: 'https://app.velupi.com',
    });

    await mailer.sendDomainRoutingInstructionsEmail({
      toEmail: 'cliente@velupi.com',
      fullName: 'Cliente Prueba',
      hostname: 'api.miempresa.com',
      targetType: 'VIRTUAL_CONTAINER',
      targetIp: '169.58.220.244',
      panelUrl: 'https://app.velupi.com',
    });

    await mailer.sendQuotaAndLifecycleAlertEmail({
      toEmail: 'cliente@velupi.com',
      fullName: 'Cliente Prueba',
      alertType: 'GRACE_PERIOD',
      message: 'Tu suscripción entró en período de gracia de 5 días.',
      panelUrl: 'https://app.velupi.com',
    });

    expect(mockTransport.sendMail).toHaveBeenCalledTimes(5);
    for (const call of mockTransport.sendMail.mock.calls) {
      const combined = `${call[0].subject} ${call[0].html}`.toLowerCase();
      expect(combined).not.toContain('docker');
      expect(combined).not.toContain('hestia');
      expect(combined).not.toContain('traefik');
    }
  });
});

