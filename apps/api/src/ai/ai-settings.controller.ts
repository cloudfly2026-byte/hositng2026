import {
  Controller,
  Get,
  Put,
  Delete,
  Body,
  Req,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { OpenRouterConfig } from '@cloudfly/domain';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { HttpRolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

export const openRouterOrgConfigs = new Map<string, OpenRouterConfig>();

function maskApiKey(key: string): string {
  if (!key || key.length < 10) return '••••••••';
  return `${key.slice(0, 8)}...${key.slice(-4)}`;
}

@Controller('ai/openrouter')
@UseGuards(JwtAuthGuard, HttpRolesGuard)
export class AiSettingsController {
  @Get()
  @Roles('OWNER', 'SUPER_ADMIN')
  async getSettings(@Req() req: any) {
    const orgId = req?.user?.organizationId;
    const cfg = orgId ? openRouterOrgConfigs.get(orgId) : undefined;
    return {
      configured: Boolean(cfg?.apiKey),
      maskedKey: cfg?.apiKey ? maskApiKey(cfg.apiKey) : null,
      model: cfg?.model || 'google/gemini-2.0-flash-001',
    };
  }

  @Put()
  @Roles('OWNER', 'SUPER_ADMIN')
  async saveSettings(
    @Body() body: { apiKey: string; model?: string },
    @Req() req: any
  ) {
    const orgId = req?.user?.organizationId;
    if (!orgId) {
      throw new BadRequestException('organizationId requerido.');
    }
    const cleanKey = (body?.apiKey || '').trim();
    if (!cleanKey) {
      throw new BadRequestException('La API Key de OpenRouter es obligatoria.');
    }
    const model = (body?.model || '').trim() || 'google/gemini-2.0-flash-001';
    openRouterOrgConfigs.set(orgId, { apiKey: cleanKey, model });

    return {
      configured: true,
      maskedKey: maskApiKey(cleanKey),
      model,
      message: 'API Key de OpenRouter guardada correctamente.',
    };
  }

  @Delete()
  @Roles('OWNER', 'SUPER_ADMIN')
  async deleteSettings(@Req() req: any) {
    const orgId = req?.user?.organizationId;
    if (orgId) {
      openRouterOrgConfigs.delete(orgId);
    }
    return { configured: false, maskedKey: null };
  }
}
